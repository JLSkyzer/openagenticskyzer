// What the provider receives, built from the conversation as it is saved (audit H3/H4, 2026-10-03). The
// saved and displayed conversation never changes; only the request does.
import { toWireMessage, type Attachment } from './attachments.mts';
import { characters, tokensFor } from './context-budget.mts';
import { earlierReport, reportFor } from './perception-report.mts';
import type { ChatMessage, ToolSchema } from './model-types.mts';

export const CONTEXT_FULL = 'Contexte plein : compacte ou efface la conversation';

const isUser = (message: ChatMessage) => message.role === 'user' || (message.role as string) === 'human';
const isAssistant = (message: ChatMessage) => message.role === 'assistant' || (message.role as string) === 'ai';
const textOf = (content: ChatMessage['content']) => (typeof content === 'string' ? content : '');

/** Where the turn in progress starts: the last user message (-1 when there is none: everything is current). */
function currentTurnStart(messages: readonly ChatMessage[]): number {
  for (let index = messages.length - 1; index >= 0; index--) if (isUser(messages[index])) return index;
  return -1;
}

/** An earlier user message: what was typed, each of its files reduced to one `[pièce jointe : <nom>]` line — or, for
 * an image with a perception report that succeeded and `reports` set, to that line with the report shortened. */
function withPlaceholders(message: ChatMessage, reports: boolean): string {
  const files = Array.isArray(message.attachments) ? (message.attachments as Attachment[]) : [];
  let image = 0;
  const lines = files.map(file => {
    const report = file.content_type === 'image' ? reportFor(message.perception, image++) : null;
    return reports && report?.status === 'ok' ? earlierReport(file.name, report) : `[pièce jointe : ${file.name}]`;
  });
  return [...lines, textOf(message.content)].filter(Boolean).join('\n');
}

function isJsonObject(text: string): boolean {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  } catch { return false; }
}

/** A call whose arguments are not a JSON object — cut by the output limit, or refused as « JSON illisible » —
 * goes out with `{}`: providers that parse the assistant's arguments answer 400 to the whole request otherwise.
 * Its result (the error the model must read) is unchanged. */
function withSendableArguments(message: ChatMessage): ChatMessage {
  if (!message.tool_calls?.some(call => !isJsonObject(call.function.arguments))) return message;
  return {
    ...message,
    tool_calls: message.tool_calls.map(call => isJsonObject(call.function.arguments) ? call : { ...call, function: { ...call.function, arguments: '{}' } }),
  };
}

/** A tool result as the provider receives it: role, tool_call_id and content — the OpenAI format's fields. The `name`
 * and `category` saved beside it for the screen (agent.mts) never leave. */
function wireToolResult(message: ChatMessage): ChatMessage {
  if (message.role !== 'tool') return message;
  return { role: 'tool', ...(message.tool_call_id === undefined ? {} : { tool_call_id: message.tool_call_id }), content: message.content };
}

/** An assistant message as the provider receives it: the reasoning, its duration and the turn's figures, saved for the
 * screen, never leave. */
function wireAssistant(message: ChatMessage): ChatMessage {
  if (!('reasoning' in message || 'reasoningMs' in message || 'timing' in message)) return message;
  const { reasoning: _reasoning, reasoningMs: _reasoningMs, timing: _timing, ...sent } = message;
  return sent;
}

/** A request, and for each of its messages that holds earlier perception reports — keyed by its index in `messages` —
 * the form without them, for when context runs short (fitToBudget). */
export interface RequestPlan { messages: ChatMessage[]; plainer: ReadonlyMap<number, ChatMessage> }

/**
 * The messages to send (system message excluded). Earlier turns — before the last user message — keep only
 * the user messages and the TEXT of the assistant ones (tool calls, tool results and text-less assistant
 * messages are dropped, as Python sent them), an image's perception report shortened beside its file name; the turn in
 * progress is sent whole, its attachments expanded, unreadable call arguments replaced by `{}`, its tool results
 * reduced to the OpenAI fields and its assistant messages stripped of their reasoning and timing (in the request only:
 * the saved transcript keeps everything).
 */
export function requestPlan(messages: readonly ChatMessage[]): RequestPlan {
  const start = Math.max(0, currentTurnStart(messages));
  const earlier: ChatMessage[] = [];
  const plainer = new Map<number, ChatMessage>();
  for (const message of messages.slice(0, start)) {
    if (isUser(message)) {
      const content = withPlaceholders(message, true);
      const bare = withPlaceholders(message, false);
      if (bare !== content) plainer.set(earlier.length, { role: 'user', content: bare });
      earlier.push({ role: 'user', content });
    } else if (isAssistant(message) && textOf(message.content).trim()) earlier.push({ role: 'assistant', content: textOf(message.content) });
  }
  const current = messages.slice(start).map(message => wireAssistant(wireToolResult(withSendableArguments(toWireMessage(message as never) as unknown as ChatMessage))));
  return { messages: [...earlier, ...current], plainer };
}

export const requestMessages = (messages: readonly ChatMessage[]): ChatMessage[] => requestPlan(messages).messages;

function messageCharacters(message: ChatMessage): number {
  let total = 0;
  if (typeof message.content === 'string') total += characters(message.content);
  else if (Array.isArray(message.content)) {
    // An image part is not text: providers bill it in their own unit, it is not estimated here.
    for (const part of message.content as Array<{ type?: string; text?: unknown }>) {
      if (part?.type === 'text' && typeof part.text === 'string') total += characters(part.text);
    }
  }
  for (const call of message.tool_calls ?? []) total += characters(call.function.name) + characters(call.function.arguments);
  return total;
}

/** Estimated tokens of a whole request: system prompt, tool schemas and messages (text, arguments, results). */
export function estimateRequestTokens(system: string, tools: readonly ToolSchema[], messages: readonly ChatMessage[]): number {
  let total = characters(system) + (tools.length ? characters(JSON.stringify(tools)) : 0);
  for (const message of messages) total += messageCharacters(message);
  return tokensFor(total);
}

/**
 * `messages` (from requestPlan) fitted into `budgetTokens`, one replacement at a time until the request fits: first
 * the earlier messages holding perception reports take their `plainer` form, the oldest first; then the oldest tool
 * results OF THE TURN IN PROGRESS are replaced by a short notice. Nothing else of the earlier turns is cut here: if
 * the request still does not fit, nothing is sent (CONTEXT_FULL). The input array is not modified.
 */
export function fitToBudget(messages: readonly ChatMessage[], options: { system: string; tools: readonly ToolSchema[]; budgetTokens: number; plainer?: ReadonlyMap<number, ChatMessage> }): ChatMessage[] {
  const fitted = messages.slice();
  const fits = () => estimateRequestTokens(options.system, options.tools, fitted) <= options.budgetTokens;
  if (fits()) return fitted;
  for (const [index, bare] of [...options.plainer ?? []].sort(([a], [b]) => a - b)) {
    fitted[index] = bare;
    if (fits()) return fitted;
  }
  const start = Math.max(0, currentTurnStart(fitted));
  const names = new Map<string, string>();
  for (const message of fitted.slice(start)) for (const call of message.tool_calls ?? []) names.set(call.id, call.function.name);
  for (let index = start; index < fitted.length; index++) {
    const message = fitted[index];
    if (message.role !== 'tool' || typeof message.content !== 'string') continue;
    const tool = names.get(message.tool_call_id ?? '') ?? 'outil';
    fitted[index] = { ...message, content: `[sortie de ${tool} retirée pour tenir dans le contexte : ${characters(message.content)} caractères]` };
    if (fits()) return fitted;
  }
  throw new Error(CONTEXT_FULL);
}

/**
 * Every tool call left without a result (Stop during a permission prompt or a running tool, an error) gets
 * one, placed right after the results its message already has, in call order: the saved transcript stays a
 * valid sequence for providers that enforce the pairing. `added` lists what was created, in order.
 */
export function closeDanglingCalls(messages: readonly ChatMessage[], reason: string): { messages: ChatMessage[]; added: ChatMessage[] } {
  const answered = new Set(messages.filter(message => message.role === 'tool' && message.tool_call_id).map(message => message.tool_call_id));
  const repaired: ChatMessage[] = [];
  const added: ChatMessage[] = [];
  for (let index = 0; index < messages.length; index++) {
    const message = messages[index];
    repaired.push(message);
    if (!isAssistant(message) || !message.tool_calls?.length) continue;
    while (index + 1 < messages.length && messages[index + 1].role === 'tool') repaired.push(messages[++index]);
    for (const call of message.tool_calls) {
      if (answered.has(call.id)) continue;
      const closing: ChatMessage = { role: 'tool', tool_call_id: call.id, content: reason };
      repaired.push(closing); added.push(closing); answered.add(call.id);
    }
  }
  return { messages: repaired, added };
}
