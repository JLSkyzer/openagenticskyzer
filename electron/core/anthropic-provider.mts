// Claude through the user's own API key: the second ModelProvider, beside the built-in .gguf engine. The agent loop,
// its tools and its permission requests are the same; only the generation happens at Anthropic.
// Thinking blocks are never replayed: the history sent is rebuilt (and trimmed) by the app on every request, which a
// replayed block would not survive, and adaptive thinking does not require them.
import Anthropic from '@anthropic-ai/sdk';
import type { ChatMessage, CompletionOptions, ModelProvider, ToolCall, ToolSchema } from './model-types.mts';
import { QuotaExhaustedError } from './openai-compatible-provider.mts';

export const ANTHROPIC_BASE_URL = 'https://api.anthropic.com';
export const ANTHROPIC_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type AnthropicEffort = typeof ANTHROPIC_EFFORTS[number];
export const NO_ANTHROPIC_KEY = 'Aucune clé API Claude : ajoute-la dans Réglages › Claude.';
// The window the requests are sized against, whatever larger one the model offers: every token of it is billed.
const WINDOW_CAP = 200_000;
const OUTPUT_CAP = 32_000;
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

/** Haiku 4.5 and the models before the 4.6 family take neither `effort` nor adaptive thinking. */
const takesEffort = (model: string) => !/^claude-(3|haiku-4-5|sonnet-4-5|opus-4-5|opus-4-1|(opus|sonnet)-4-0|(opus|sonnet)-4-2025)/.test(model);
/** The models for which a refusal can be re-served by another one on Anthropic's side. */
const takesFallback = (model: string) => /^claude-(fable-5|opus-5|sonnet-5-5)/.test(model);

type Block = Anthropic.Beta.BetaContentBlockParam;
type Turn = Anthropic.Beta.BetaMessageParam;

const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, '_') || 'call';
const textBlock = (text: string): Block[] => (text.trim() ? [{ type: 'text', text }] : []);

function contentBlocks(content: ChatMessage['content']): Block[] {
  if (typeof content === 'string') return textBlock(content);
  if (!Array.isArray(content)) return [];
  return content.flatMap((part): Block[] => {
    const p = part as { type?: string; text?: string; image_url?: { url?: string } };
    if (p.type === 'text') return textBlock(p.text ?? '');
    const image = p.type === 'image_url' ? /^data:(image\/(?:png|jpeg|gif|webp));base64,(.+)$/s.exec(p.image_url?.url ?? '') : null;
    if (!image) return p.type === 'image_url' ? textBlock('[image jointe dans un format non pris en charge]') : [];
    return [{ type: 'image', source: { type: 'base64', media_type: image[1] as 'image/png', data: image[2] } }];
  });
}

function inputOf(call: ToolCall): Record<string, unknown> {
  try {
    const value = JSON.parse(call.function.arguments);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}

/** The app's flat history → Anthropic's: system apart, tool results gathered in the user turn that follows. */
export function toAnthropicMessages(messages: readonly ChatMessage[]): { system: string; messages: Turn[] } {
  const system: string[] = [];
  const turns: { role: 'user' | 'assistant'; content: Block[] }[] = [];
  const push = (role: 'user' | 'assistant', blocks: Block[]) => {
    if (!blocks.length) return;
    const last = turns.at(-1);
    if (last?.role === role) last.content.push(...blocks);
    else turns.push({ role, content: blocks });
  };
  for (const message of messages) {
    const role = message.role as string;
    if (role === 'system') {
      if (typeof message.content === 'string' && message.content.trim()) system.push(message.content);
    } else if (role === 'tool') {
      const content = typeof message.content === 'string' ? message.content : '';
      push('user', [{ type: 'tool_result', tool_use_id: safeId(message.tool_call_id ?? ''), content: content || '(aucune sortie)' }]);
    } else if (role === 'assistant' || role === 'ai') {
      push('assistant', [...contentBlocks(message.content), ...(message.tool_calls ?? []).map((call): Block =>
        ({ type: 'tool_use', id: safeId(call.id), name: call.function.name, input: inputOf(call) }))]);
    } else {
      push('user', contentBlocks(message.content));
    }
  }
  return { system: system.join('\n\n'), messages: turns };
}

function toAnthropicTools(tools: readonly ToolSchema[]): Anthropic.Beta.BetaTool[] {
  return tools.map(tool => ({
    name: tool.function.name,
    description: tool.function.description,
    input_schema: { ...tool.function.parameters, type: 'object' } as Anthropic.Beta.BetaTool.InputSchema,
  }));
}

/** A refusal of the API in the user's words. The SDK's errors never carry the key. */
export function anthropicError(error: unknown): Error {
  if (error instanceof Anthropic.AuthenticationError) return new Error('Clé API Claude refusée : vérifie-la dans Réglages › Claude.');
  if (error instanceof Anthropic.PermissionDeniedError) return new Error(`Accès refusé par l’API Claude : ${error.message}`);
  if (error instanceof Anthropic.NotFoundError) return new Error('Modèle Claude introuvable pour ta clé : choisis-en un autre dans Réglages › Claude.');
  // A spent quota (429, or the 400 « You have reached your specified API usage limits » / « credit balance is too low »)
  // is a QuotaExhaustedError: the fallback order (provider-chain.mts) goes on to the next provider instead of stopping.
  if (error instanceof Anthropic.RateLimitError) return new QuotaExhaustedError('Claude', 'Limite de requêtes de l’API Claude atteinte : passage au modèle suivant de l’ordre de repli.');
  if (error instanceof Anthropic.APIError && /usage limits|credit balance|billing|quota/i.test(error.message)) return new QuotaExhaustedError('Claude', `Quota de l’API Claude épuisé : ${error.message}`);
  if (error instanceof Anthropic.APIConnectionError) return new Error('API Claude injoignable : vérifie ta connexion à internet.');
  if (error instanceof Anthropic.APIError) return new Error(`L’API Claude a refusé la requête (${error.status ?? '?'}) : ${error.message}`);
  return error instanceof Error ? error : new Error(String(error));
}

export interface AnthropicOptions { apiKey: string; model: string; effort: AnthropicEffort; baseURL?: string; maxRetries?: number }

// `authToken: null` and a fixed address: nothing in the environment can add a credential or send the key elsewhere.
const client = ({ apiKey, baseURL, maxRetries }: { apiKey: string; baseURL?: string; maxRetries?: number }) =>
  new Anthropic({ apiKey, authToken: null, baseURL: baseURL ?? ANTHROPIC_BASE_URL, ...(maxRetries === undefined ? {} : { maxRetries }) });

export async function listAnthropicModels(options: { apiKey: string; baseURL?: string; maxRetries?: number }): Promise<{ id: string; name: string }[]> {
  try {
    const models: { id: string; name: string }[] = [];
    for await (const model of client(options).models.list({ limit: 100 })) models.push({ id: model.id, name: model.display_name });
    return models;
  } catch (error) { throw anthropicError(error); }
}

export function anthropicProvider(options: AnthropicOptions): ModelProvider {
  const api = client(options);
  const { model, effort } = options;
  return {
    outputCap: () => OUTPUT_CAP,
    contextWindow: async () => WINDOW_CAP,
    async complete({ messages, tools = [], signal, onDelta, onReasoning, onStats, maxTokens }: CompletionOptions) {
      const history = toAnthropicMessages(messages);
      const started = Date.now();
      let firstAt: number | null = null;
      try {
        const stream = api.beta.messages.stream({
          model,
          max_tokens: Math.min(maxTokens ?? OUTPUT_CAP, OUTPUT_CAP),
          messages: history.messages,
          ...(history.system ? { system: history.system } : {}),
          ...(tools.length ? { tools: toAnthropicTools(tools) } : {}),
          cache_control: { type: 'ephemeral' },
          ...(takesEffort(model) ? { thinking: { type: 'adaptive', display: 'summarized' }, output_config: { effort } } : {}),
          ...(takesFallback(model) ? { betas: [FALLBACK_BETA], fallbacks: 'default' as const } : {}),
        }, { signal });
        stream.on('text', delta => { firstAt ??= Date.now(); onDelta?.(delta); });
        stream.on('thinking', delta => { firstAt ??= Date.now(); onReasoning?.({ text: delta }); });
        const reply = await stream.finalMessage();
        const usage = reply.usage;
        onStats?.({
          inputTokens: usage.input_tokens + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
          outputTokens: usage.output_tokens,
          generationMs: Date.now() - (firstAt ?? started),
          promptMs: firstAt === null ? null : firstAt - started,
        });
        if (reply.stop_reason === 'refusal') throw new Error('Claude a refusé de répondre à cette demande.');
        const truncated = reply.stop_reason === 'max_tokens' || (reply.stop_reason as string) === 'model_context_window_exceeded';
        let content = '';
        const calls: ToolCall[] = [];
        for (const block of reply.content) {
          if (block.type === 'text') content += block.text;
          else if (block.type === 'tool_use') calls.push({ id: block.id, type: 'function', function: { name: block.name, arguments: JSON.stringify(block.input ?? {}) } });
        }
        // Cut by the output limit: the last block, if it is a call, may be incomplete and must not run.
        if (truncated && reply.content.at(-1)?.type === 'tool_use' && calls.length) calls[calls.length - 1].truncated = true;
        return { role: 'assistant', content, ...(calls.length ? { tool_calls: calls } : {}), ...(truncated ? { truncated: true } : {}) };
      } catch (error) {
        if (signal?.aborted) throw signal.reason ?? error;
        throw anthropicError(error);
      }
    },
  };
}
