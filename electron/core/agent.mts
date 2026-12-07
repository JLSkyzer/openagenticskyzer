import type { ChatMessage, ModelProvider, ToolSchema } from './model-types.mts';
import { object } from './json-store.mts';
import { estimateRequestTokens, fitToBudget, requestPlan } from './request-context.mts';
import { contextBudget } from './context-budget.mts';
import { createLoopWatch, LOOP_REFUSED } from './loop-watch.mts';

/** A tool result with details kept beside its text: `content` is what the model reads, `saved.perception` goes on
 * the saved `tool` message (core/perception-report.mts) and is never sent. */
export interface ToolOutput { content: string; saved?: { perception?: unknown; sent?: unknown } }
export interface AgentTool {
  name: string; description: string; parameters: Record<string, unknown>;
  category: 'read' | 'write' | 'shell' | 'network' | 'extension';
  validate(args: Record<string, unknown>): void;
  execute(args: Record<string, unknown>, signal: AbortSignal): Promise<string | ToolOutput>;
}
export interface AgentSettings {
  mode: 'ask' | 'auto' | 'plan'; permission_mode: 'demander' | 'auto' | 'strict';
  files_ask?: boolean; shell_ask?: boolean; search_ask?: boolean; reserved_tokens?: number;
}
export interface AgentOptions {
  // The model: the built-in engine (local-engine.mts::localProvider). The window is passed apart (contextWindow).
  provider: ModelProvider; messages: ChatMessage[]; instructions: string;
  tools: AgentTool[]; settings: AgentSettings; signal?: AbortSignal; maxSteps?: number;
  // The model's context window in tokens (core/context-budget.mts). Absent: no budget is applied.
  contextWindow?: number;
  confirm: (request: { tool: string; arguments: Record<string, unknown> }, signal: AbortSignal) => Promise<boolean>;
  emit?: (event: { type: string; [key: string]: unknown }) => void;
  // P-010 idea 35: asked before a validated call runs (and before its permission prompt). It can only restrict: a `block`
  // refuses the call with that reason; `warnings` are appended to the result. It never grants anything.
  beforeTool?: (call: { tool: string; category: string; arguments: Record<string, unknown> }, signal: AbortSignal) => Promise<{ block?: string; warnings: string[] }>;
  // P-014 (PostToolUse): asked after a tool ran, with its result. It cannot undo the call: `context` and `warnings` are appended to the
  // result the model reads. A failure inside it never fails the turn.
  afterTool?: (call: { tool: string; category: string; arguments: Record<string, unknown>; result: string }, signal: AbortSignal) => Promise<{ context: string[]; warnings: string[] }>;
}

/** The one rule for a tool name, from any source. Exported so the plugin loader rejects a bad name
 * up front (one file's error) instead of letting it reach runAgent, which fails the whole turn. */
export const TOOL_NAME_PATTERN = /^[\w.-]{1,128}$/;
/** Model calls per turn: the guard against a loop that never ends. 100 stopped long autonomous work (a task of a few
 * hours), so the default is 400 and the user sets it in Réglages › Contexte, up to MAX_STEPS_LIMIT. */
export const DEFAULT_MAX_STEPS = 400;
export const MAX_STEPS_LIMIT = 2000;
export const EMPTY_NUDGES = 2;
export const EMPTY_REPLY_NUDGE = '[Rappel automatique de l’app] Ta réponse était vide. Continue la tâche : appelle un outil, ou réponds à l’utilisateur si elle est terminée.';
export const TRUNCATED_NOTICE = '[Réponse tronquée : limite de sortie atteinte]';
export const TRUNCATED_ARGUMENTS = 'arguments tronqués par la limite de sortie — découpe le travail en appels plus petits';
/** Cut calls in a row after which the turn ends (audit A2): a model that keeps writing too long a call cannot loop. */
export const MAX_CUTS_IN_A_ROW = 3;
/** Cut replies in one turn after which it ends, whatever came between them. */
export const MAX_CUTS_IN_A_TURN = 6;

/** What a tool returned that is not a ToolOutput, as the text the model reads; throws (a tool error) when it is nothing
 * or cannot be written as JSON. */
function resultText(returned: unknown): string {
  if (typeof returned === 'string') return returned;
  if (returned === undefined || returned === null) throw new Error('l’outil n’a rien renvoyé');
  if (typeof returned === 'number' || typeof returned === 'boolean' || typeof returned === 'bigint') return String(returned);
  let text: string | undefined;
  try { text = JSON.stringify(returned); } catch { /* a cycle */ }
  if (typeof text !== 'string') throw new Error('l’outil a renvoyé une valeur illisible');
  return text;
}

function isJsonObject(text: string): boolean {
  try { const value: unknown = JSON.parse(text); return typeof value === 'object' && value !== null && !Array.isArray(value); }
  catch { return false; }
}

async function approval<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  let cancel!: () => void;
  const interrupted = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason); signal.addEventListener('abort', cancel, { once: true });
  });
  try { return await Promise.race([promise, interrupted]); }
  finally { signal.removeEventListener('abort', cancel); }
}
function policy(tool: AgentTool, settings: AgentSettings): 'allow' | 'ask' | 'deny' {
  if (!['read', 'write', 'shell', 'network', 'extension'].includes(tool.category)) return 'deny';
  if ((settings.mode !== 'auto' || settings.permission_mode === 'strict') && tool.category !== 'read') return 'deny';
  if (settings.permission_mode === 'auto' || tool.category === 'read') return 'allow';
  if (tool.category === 'write' && settings.files_ask === false) return 'allow';
  if (tool.category === 'network' && settings.search_ask === false) return 'allow';
  // The "Exécution shell" setting: only an explicit false skips the prompt (unset asks). Plan,
  // ask and strict were already denied above, so this can never widen them.
  if (tool.category === 'shell' && settings.shell_ask === false) return 'allow';
  // Arbitrary extensions always ask unless the user enabled auto mode.
  return 'ask';
}

/** The tools the model is offered under these settings: all but what the policy denies outright. The
 * system prompt lists exactly these (core/system-prompt.mts), so it never names a tool the model lacks. */
export function offeredTools(tools: readonly AgentTool[], settings: AgentSettings): AgentTool[] {
  return tools.filter(tool => policy(tool, settings) !== 'deny');
}

/** The tool definitions the model is sent under these settings: the offered tools (offeredTools) as schemas. */
export function toolSchemas(tools: readonly AgentTool[], settings: AgentSettings): ToolSchema[] {
  return offeredTools(tools, settings).map(tool => ({
    type: 'function' as const, function: { name: tool.name, description: tool.description, parameters: tool.parameters },
  }));
}

export async function runAgent(options: AgentOptions): Promise<ChatMessage[]> {
  const { provider, instructions, tools, confirm, emit } = options;
  const settings = structuredClone(options.settings);
  if (!['ask', 'auto', 'plan'].includes(settings.mode) || !['demander', 'auto', 'strict'].includes(settings.permission_mode)) throw new Error('Politique agent invalide');
  const maxSteps = options.maxSteps ?? DEFAULT_MAX_STEPS;
  if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > MAX_STEPS_LIMIT) throw new Error('Limite de tours invalide');
  const signal = options.signal ?? new AbortController().signal;
  if (options.contextWindow !== undefined && !(Number.isInteger(options.contextWindow) && options.contextWindow > 0)) throw new Error('Fenêtre de contexte invalide');
  const budgetTokens = options.contextWindow === undefined ? undefined : contextBudget(options.contextWindow, settings.reserved_tokens ?? 0);
  const messages: ChatMessage[] = [{ role: 'system', content: instructions }, ...structuredClone(options.messages.filter(m => m.role !== 'system'))];
  const registry = new Map<string, AgentTool>();
  for (const tool of tools) {
    if (!TOOL_NAME_PATTERN.test(tool.name) || registry.has(tool.name)) throw new Error('Nom outil invalide ou dupliqué');
    registry.set(tool.name, tool);
  }
  const schemas = toolSchemas(tools, settings);
  const executed = new Set<string>();
  // Refuses only the SAME call repeated back to back: counting identical calls over the whole run refused a
  // legitimate git_status before and after every edit. Other circles are warned about (loop-watch.mts).
  const loops = createLoopWatch();
  let cutsInARow = 0;
  let cutsInTurn = 0;
  // An empty reply (no text, no call) after tools ended the turn as « done » in the middle of a task (a small local
  // model, 2026-12-07): it is asked again, with a reminder that is sent but never saved, at most EMPTY_NUDGES times.
  let nudges = 0;
  let nudge: ChatMessage | null = null;
  for (let step = 0; step < maxSteps; step++) {
    signal.throwIfAborted();
    emit?.({ type: 'turn', step });
    // `messages` keeps the saved shape (files beside the typed text); the request is built here (H3): earlier
    // turns condensed, the turn in progress whole with its files expanded, fitted to the budget — or
    // CONTEXT_FULL, sending nothing. reserved_tokens only sizes that budget (H1).
    const { messages: outgoing, plainer } = requestPlan(messages.slice(1));
    const fitted = budgetTokens === undefined ? outgoing : fitToBudget(outgoing, { system: instructions, tools: schemas, budgetTokens, plainer });
    // M3: the output asked for must fit in the window beside the request — the model's cap (H1), lowered to
    // what the window leaves after the estimated request, never below 1. No window known, or no cap: nothing is
    // passed and the model applies its own.
    const cap = options.contextWindow === undefined ? undefined : provider.outputCap();
    const maxTokens = cap === undefined ? undefined
      : Math.max(1, Math.min(cap, options.contextWindow! - estimateRequestTokens(instructions, schemas, fitted)));
    const answer = await provider.complete({ messages: [messages[0], ...fitted, ...(nudge ? [nudge] : [])], tools: schemas, signal,
      ...(maxTokens === undefined ? {} : { maxTokens }),
      onDelta: text => emit?.({ type: 'delta', text }),
      // The reasoning apart from the answer (`moved`: what was streamed as the answer was reasoning; `movedBack`:
      // the reverse), and the
      // generation's figures. The reply keeps `reasoning`/`reasoningMs`, saved, never sent back (request-context.mts).
      onReasoning: piece => emit?.({ type: 'thinking', ...piece }),
      onStats: stats => emit?.({ type: 'stats', ...stats }),
    });
    signal.throwIfAborted();
    nudge = null;
    const empty = !answer.content?.trim() && !answer.tool_calls?.length && !answer.truncated;
    if (empty && step > 0 && nudges < EMPTY_NUDGES) {
      nudges++;
      nudge = { role: 'user', content: EMPTY_REPLY_NUDGE };
      continue;
    }
    // Counted in a row, not over the run: a small local model answers nothing now and then all along a long task
    // (three times in one run, 2026-12-07); only EMPTY_NUDGES empty replies in a row end the turn.
    if (!empty) nudges = 0;
    // The cut is the provider's report: the conversation keeps a visible notice, never the flag itself.
    const { truncated, ...reply } = answer;
    if (truncated) reply.content = reply.content ? `${reply.content}\n\n${TRUNCATED_NOTICE}` : TRUNCATED_NOTICE;
    // The call the limit cut: marked by the engine, or — a provider that does not mark it — one whose arguments are not
    // a JSON object in a cut reply. Only it is refused (TRUNCATED_ARGUMENTS); the finished calls before it run.
    const cut = new Set<string>();
    if (reply.tool_calls?.length) {
      reply.tool_calls = reply.tool_calls.map(({ truncated: marked, ...call }) => {
        if (marked || (truncated && !isJsonObject(call.function.arguments))) cut.add(call.id);
        return call;
      });
    }
    // Bounded: the third cut reply in a row, or the sixth of the turn (a good call between cuts reset the row: review
    // I1), ends the turn on the notice, its calls dropped (none of them runs).
    cutsInARow = cut.size ? cutsInARow + 1 : 0;
    if (cut.size) cutsInTurn++;
    if (cutsInARow >= MAX_CUTS_IN_A_ROW || cutsInTurn >= MAX_CUTS_IN_A_TURN) {
      delete reply.tool_calls;
      if (!truncated) reply.content = reply.content ? `${reply.content}\n\n${TRUNCATED_NOTICE}` : TRUNCATED_NOTICE;
    }
    messages.push(reply); emit?.({ type: 'message', message: reply });
    if (!reply.tool_calls?.length) return messages.slice(1);
    for (const call of reply.tool_calls) {
      signal.throwIfAborted();
      const tool = registry.get(call.function.name);
      let output: string;
      let perception: unknown;
      let sent: unknown;
      let warning: string | undefined;
      try {
        // A call cut by the output limit has incomplete arguments: never executed, whatever the permissions.
        if (cut.has(call.id)) throw new Error(TRUNCATED_ARGUMENTS);
        if (!tool) throw new Error('Outil inconnu : exécution refusée');
        if (executed.has(call.id)) throw new Error('Appel outil dupliqué : exécution refusée');
        executed.add(call.id);
        const verdict = loops.record(call.function.name, call.function.arguments);
        if (verdict.refused) throw new Error(LOOP_REFUSED);
        warning = verdict.warning;
        // The refusal names the field and the rule (tool-kit.mts), so the model can fix its call.
        let args: Record<string, unknown>;
        try { args = JSON.parse(call.function.arguments); }
        catch { throw new Error(`Arguments invalides pour ${tool.name} : JSON illisible`); }
        try { object(args); tool.validate(args); }
        catch (e) { throw new Error(`Arguments invalides pour ${tool.name} : ${e instanceof Error ? e.message : 'refusés'}`); }
        const decision = policy(tool, settings);
        // A hook runs only for a call the permissions do not already refuse, and only restricts.
        if (decision !== 'deny' && options.beforeTool) {
          const hooked = await options.beforeTool({ tool: tool.name, category: tool.category, arguments: structuredClone(args) }, signal);
          if (hooked.warnings.length) warning = [warning, ...hooked.warnings].filter(Boolean).join('\n');
          if (hooked.block !== undefined) throw new Error(`Exécution refusée par un crochet : ${hooked.block}`);
        }
        if (decision === 'deny' || (decision === 'ask' && !await approval(confirm({ tool: tool.name, arguments: structuredClone(args) }, signal), signal))) {
          throw new Error('Exécution refusée par les permissions');
        }
        signal.throwIfAborted();
        emit?.({ type: 'tool-start', id: call.id, tool: tool.name });
        const returned = await tool.execute(args, signal);
        signal.throwIfAborted();
        // A ToolOutput, or the result text itself; anything else a plugin or MCP tool returns becomes text or a tool
        // error (audit A6: an undefined failed the whole turn).
        if (typeof returned === 'object' && returned !== null && typeof (returned as ToolOutput).content === 'string') {
          output = (returned as ToolOutput).content; perception = (returned as ToolOutput).saved?.perception; sent = (returned as ToolOutput).saved?.sent;
        } else output = resultText(returned);
        if (options.afterTool) {
          try {
            const after = await options.afterTool({ tool: tool.name, category: tool.category, arguments: structuredClone(args), result: output }, signal);
            const extra = [...after.context, ...after.warnings].filter(Boolean);
            if (extra.length) warning = [warning, ...extra].filter(Boolean).join('\n');
          } catch (error) { signal.throwIfAborted(); /* a hook that fails never fails the call it follows */ }
        }
      } catch (e: any) {
        signal.throwIfAborted();
        output = `Erreur : ${e instanceof Error ? e.message : 'échec de l’outil'}`;
      }
      if (output.length > 50000) output = output.slice(0, 50000) + '\n[Sortie tronquée]';
      if (warning) output = `${output}\n\n${warning}`;
      // The tool's name and category ride with its result (parity row 6): a reopened conversation shows the same card.
      // An unknown tool gets no category, never a guessed one. Of what a tool saves beside its text, only `perception`
      // is kept. requestPlan never sends any of these fields.
      const result: ChatMessage = { role: 'tool', tool_call_id: call.id, name: call.function.name, ...(tool ? { category: tool.category } : {}), content: output,
        ...(perception === undefined ? {} : { perception }), ...(sent === undefined ? {} : { sent }) };
      messages.push(result); emit?.({ type: 'message', message: result });
    }
  }
  throw new Error(`Limite de tours atteinte (${maxSteps} appels au modèle). La génération a été arrêtée — réponds « continue » pour reprendre.`);
}
