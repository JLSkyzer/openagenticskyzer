// OpenRouter and Google AI Studio through the user's own API key: ModelProviders speaking the OpenAI-compatible chat
// API (streamed). The app's history is already in that shape, so it goes out as it is; only generation happens online.
// The key is sent to one fixed address per provider and never appears in a message, an error or a log.
import type { ChatMessage, CompletionOptions, ModelProvider, ToolCall } from './model-types.mts';

export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
export const GOOGLE_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';
export type CloudProviderId = 'openrouter' | 'google';
export const CLOUD_PROVIDERS: Record<CloudProviderId, { name: string; baseUrl: string; defaultModel: string }> = {
  openrouter: { name: 'OpenRouter', baseUrl: OPENROUTER_BASE_URL, defaultModel: 'openrouter/free' },
  google: { name: 'Google AI Studio', baseUrl: GOOGLE_BASE_URL, defaultModel: 'gemini-2.5-flash' },
};
const OUTPUT_CAP = 16_000;
const WINDOW_CAP = 128_000;

/** The free quota is spent (HTTP 429, or a quota message): the next provider of the order may take over. */
export class QuotaExhaustedError extends Error {
  readonly quota = true;
  constructor(provider: string, message?: string) { super(message ?? `${provider} : quota gratuit épuisé pour le moment.`); this.name = 'QuotaExhaustedError'; }
}

/** The model the router picked cannot answer right now (5xx, a timeout, « no endpoints »): another call may be routed
 * elsewhere (OpenRouter's free models), and the fallback order may move on after a few tries. */
export class ProviderUnavailableError extends Error {
  readonly unavailable = true;
  constructor(message: string) { super(message); this.name = 'ProviderUnavailableError'; }
}

export interface CloudOptions { provider: CloudProviderId; apiKey: string; model: string; baseURL?: string }

const keyError = (name: string) => new Error(`Clé API ${name} refusée : vérifie-la dans Réglages › Modèles en ligne.`);

/** A refusal in the user's words. Only the status and a short, key-free excerpt of the reply are used. */
export function cloudError(name: string, status: number, body: string): Error {
  const text = body.replace(/\s+/g, ' ').slice(0, 200);
  if (status === 429 || /quota|rate.?limit|resource.?exhausted/i.test(text) && status !== 401 && status !== 403) return new QuotaExhaustedError(name);
  if (status === 401 || status === 403) return keyError(name);
  if (status >= 500 || status === 408 || /no endpoints|provider returned error|temporarily unavailable|overloaded/i.test(text)) return new ProviderUnavailableError(`${name} : le modèle choisi ne répond pas pour le moment (${status}).`);
  if (status === 404) return new Error(`${name} : modèle introuvable pour ta clé.`);
  return new Error(`${name} a refusé la requête (${status}).`);
}

function wireMessages(messages: readonly ChatMessage[]): unknown[] {
  return messages.map(m => {
    const role = (m.role as string) === 'ai' ? 'assistant' : m.role;
    return { ...m, role };
  });
}

export function cloudProvider(options: CloudOptions): ModelProvider {
  const preset = CLOUD_PROVIDERS[options.provider];
  const baseUrl = (options.baseURL ?? preset.baseUrl).replace(/\/+$/, '');
  return {
    outputCap: () => OUTPUT_CAP,
    contextWindow: async () => WINDOW_CAP,
    async complete({ messages, tools = [], signal, onDelta, onReasoning, onStats, maxTokens }: CompletionOptions) {
      const started = Date.now();
      let firstAt: number | null = null;
      let response: Response;
      try {
        response = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST', signal, redirect: 'error',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${options.apiKey}` },
          body: JSON.stringify({
            model: options.model, stream: true, stream_options: { include_usage: true },
            max_tokens: Math.min(maxTokens ?? OUTPUT_CAP, OUTPUT_CAP), messages: wireMessages(messages),
            ...(tools.length ? { tools, tool_choice: 'auto' } : {}),
          }),
        });
      } catch (error) {
        if (signal?.aborted) throw signal.reason ?? error;
        throw new Error(`${preset.name} injoignable : vérifie ta connexion à internet.`);
      }
      if (!response.ok || !response.body) throw cloudError(preset.name, response.status, await response.text().catch(() => ''));

      let content = '';
      let finish: string | null = null;
      let usage: { prompt_tokens?: number; completion_tokens?: number } | null = null;
      const calls: { id: string; name: string; args: string }[] = [];
      const decoder = new TextDecoder();
      let buffer = '';
      const handle = (data: string) => {
        if (data === '[DONE]') return;
        let chunk: any;
        try { chunk = JSON.parse(data); } catch { return; }
        if (chunk.error) throw cloudError(preset.name, Number(chunk.error.code) || 500, JSON.stringify(chunk.error));
        if (chunk.usage) usage = chunk.usage;
        const choice = chunk.choices?.[0];
        if (!choice) return;
        const delta = choice.delta ?? {};
        if (typeof delta.content === 'string' && delta.content) { firstAt ??= Date.now(); content += delta.content; onDelta?.(delta.content); }
        const reasoning = delta.reasoning ?? delta.reasoning_content;
        if (typeof reasoning === 'string' && reasoning) { firstAt ??= Date.now(); onReasoning?.({ text: reasoning }); }
        for (const call of delta.tool_calls ?? []) {
          const slot = (calls[call.index ?? 0] ??= { id: '', name: '', args: '' });
          if (call.id) slot.id = call.id;
          if (call.function?.name) slot.name += call.function.name;
          if (call.function?.arguments) slot.args += call.function.arguments;
        }
        if (choice.finish_reason) finish = choice.finish_reason;
      };
      try {
        for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
          buffer += decoder.decode(part, { stream: true });
          let cut: number;
          while ((cut = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, cut).trim();
            buffer = buffer.slice(cut + 1);
            if (line.startsWith('data:')) handle(line.slice(5).trim());
          }
        }
        if (buffer.trim().startsWith('data:')) handle(buffer.trim().slice(5).trim());
      } catch (error) {
        if (signal?.aborted) throw signal.reason ?? error;
        throw error instanceof Error ? error : new Error(String(error));
      }
      const u = usage as { prompt_tokens?: number; completion_tokens?: number } | null;
      onStats?.({
        inputTokens: u?.prompt_tokens ?? 0, outputTokens: u?.completion_tokens ?? 0,
        generationMs: Date.now() - (firstAt ?? started), promptMs: firstAt === null ? null : firstAt - started,
      });
      const toolCalls: ToolCall[] = calls.filter(c => c.name).map((c, i) => ({
        id: c.id || `call_${i}`, type: 'function', function: { name: c.name, arguments: c.args || '{}' },
      }));
      const truncated = finish === 'length';
      if (truncated && toolCalls.length) toolCalls[toolCalls.length - 1].truncated = true;
      return { role: 'assistant', content, ...(toolCalls.length ? { tool_calls: toolCalls } : {}), ...(truncated ? { truncated: true } : {}) };
    },
  };
}
