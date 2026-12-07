// An ordered chain of ModelProviders (cloud providers first, the chosen local model last). When a provider answers that
// its free quota is spent (QuotaExhaustedError) before anything was streamed, the next one takes the same request, so the
// conversation goes on. Any other error, a key refused above all, is shown as it is: never a silent switch. After the
// first streamed text the chain cannot switch (the user already saw part of an answer) and the error goes up.
import type { CompletionOptions, ModelProvider } from './model-types.mts';
import { ProviderUnavailableError, QuotaExhaustedError } from './openai-compatible-provider.mts';

/** windowHint: the entry's context size when it is known without calling it (a local model must not be loaded just to size a request). */
export interface ChainEntry { id: string; name: string; provider: ModelProvider; windowHint?: number; /** Calls again before moving on: OpenRouter routes a free request to another model each time. */ retries?: number }

const movesOn = (error: unknown) => error instanceof QuotaExhaustedError || error instanceof ProviderUnavailableError;

export function providerChain(entries: readonly ChainEntry[], onFallback?: (from: ChainEntry, to: ChainEntry) => void): ModelProvider {
  if (!entries.length) throw new Error('Aucun modèle disponible dans l’ordre choisi.');
  return {
    outputCap: () => {
      const caps = entries.map(e => e.provider.outputCap()).filter((c): c is number => typeof c === 'number');
      return caps.length ? Math.min(...caps) : undefined;
    },
    contextWindow: async options => Math.min(...(await Promise.all(entries.map(e => e.windowHint ?? e.provider.contextWindow(options))))),
    async complete(options: CompletionOptions) {
      let streamed = false;
      const wrapped: CompletionOptions = {
        ...options,
        onDelta: options.onDelta ? d => { streamed = true; options.onDelta!(d); } : d => { streamed = true; void d; },
        onReasoning: options.onReasoning ? r => { streamed = true; options.onReasoning!(r); } : undefined,
      };
      for (let i = 0; i < entries.length; i++) {
        for (let attempt = 0; ; attempt++) {
          try {
            return await entries[i].provider.complete(wrapped);
          } catch (error) {
            if (!movesOn(error) || streamed || options.signal?.aborted) throw error;
            if (attempt < (entries[i].retries ?? 0)) continue; // the same provider again: its router may pick another model
            if (i === entries.length - 1) throw error;
            onFallback?.(entries[i], entries[i + 1]);
            break;
          }
        }
      }
      throw new Error('Aucun modèle disponible dans l’ordre choisi.');
    },
  };
}
