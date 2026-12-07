import type { ChatMessage, ModelProvider } from './model-types.mts';
import { estimateRequestTokens } from './request-context.mts';

/** Same threshold as context_bar.py::trigger_compact. */
export const MIN_MESSAGES = 6;
const MAX_CHARS_PER_MESSAGE = 800;
export const SUMMARY_PREFIX = '**[Résumé de contexte compressé]**\n\n';
const TOO_SHORT = 'Pas assez de messages à compresser.';
export const TOO_LONG_TO_COMPACT = 'Contexte plein : la conversation est trop longue pour être compactée avec ce modèle — efface-la ou change de modèle';

interface Stored { role: string; content: string; [key: string]: unknown }

/**
 * Splits a conversation into the part to summarise and the part to keep.
 *
 * The NiceGUI app kept "the last 2 messages". A Node transcript holds assistant(tool_calls) / tool
 * pairs, and cutting between the two would make the provider reject the next request (a tool
 * message must follow its call) — so the kept part starts at the LAST USER MESSAGE instead, which
 * is always a clean boundary. When that message is the very first one there is one single exchange
 * and nothing left to summarise.
 */
export function planCompaction<T extends Stored>(messages: readonly T[]): { head: T[]; tail: T[] } {
  if (messages.length < MIN_MESSAGES) throw new Error(TOO_SHORT);
  let cut = -1;
  for (let index = messages.length - 1; index >= 0; index--) {
    if (messages[index].role === 'user' || messages[index].role === 'human') { cut = index; break; }
  }
  if (cut <= 0) throw new Error(TOO_SHORT);
  return { head: messages.slice(0, cut), tail: messages.slice(cut) };
}

// context_bar.py::_build_compact_history_text: only user and AI text, each cut at 800 characters. Tool
// outputs are left out (the summariser must not read web pages or file contents).
/** The whole history text is kept under this many characters (about 60 000 tokens): each message is cut shorter on a
 * long conversation, so that a local model reading ~100 tokens/s summarises it in minutes, not hours (2026-12-07). */
export const HISTORY_MAX_CHARS = 200_000;
export function buildHistoryText(head: readonly Stored[]): string {
  const kept = head.filter(message => (message.role === 'user' || message.role === 'human' || message.role === 'assistant' || message.role === 'ai') && message.content.trim());
  const perMessage = Math.max(160, Math.min(MAX_CHARS_PER_MESSAGE, Math.floor(HISTORY_MAX_CHARS / Math.max(1, kept.length))));
  return kept
    .map(message => `[${message.role === 'user' || message.role === 'human' ? 'USER' : 'AI'}]: ${[...message.content].slice(0, perMessage).join('')}`)
    .join('\n\n');
}

// context_bar.py::_build_compact_summary_prompt, word for word.
export function buildSummaryPrompt(historyText: string): string {
  return (
    'Résume cette conversation de manière dense et structurée.\n' +
    'Conserve : décisions prises, fichiers modifiés, problèmes résolus, contexte technique.\n' +
    'Omets : salutations, répétitions, tentatives ratées.\n' +
    'Format : liste à puces, max 400 mots.\n\n' +
    `CONVERSATION :\n${historyText}\n\nRÉSUMÉ :`
  );
}

/**
 * Asks the model for a summary and returns the compacted conversation. Pure with respect to storage:
 * it never writes anything, so a failure leaves the caller's conversation exactly as it was.
 * No tool is offered to the model: what it reads may carry an injection.
 *
 * `contextWindow` (tokens) sizes the request like the agent does (M3): the output asked for is the model's
 * cap lowered to what the window leaves after the summary prompt, never below 1; a prompt that alone fills the
 * window is refused without calling the model. No cap: no maxTokens. Without a window, nothing is sized.
 */
export async function compactMessages<T extends Stored>(options: {
  provider: Pick<ModelProvider, 'complete' | 'outputCap'>;
  messages: readonly T[]; contextWindow?: number; signal?: AbortSignal;
  /** Before each pass: its number (from 1), the number of passes, the size of the history text. */
  onPass?: (pass: number, passes: number, historyChars: number) => void;
}): Promise<Array<T | Stored>> {
  const { head, tail } = planCompaction(options.messages);
  const historyText = buildHistoryText(head);
  const ask = async (prompt: string): Promise<string> => {
    const request: ChatMessage[] = [{ role: 'user', content: prompt }];
    let maxTokens: number | undefined;
    if (options.contextWindow !== undefined) {
      const room = options.contextWindow - estimateRequestTokens('', [], request);
      if (room <= 0) throw new Error(TOO_LONG_TO_COMPACT);
      const cap = options.provider.outputCap();
      if (cap !== undefined) maxTokens = Math.max(1, Math.min(cap, room));
    }
    const answer = await options.provider.complete({ messages: request, signal: options.signal, ...(maxTokens === undefined ? {} : { maxTokens }) });
    // A summary cut by the output limit would replace the head of the conversation with half a summary.
    if (answer.truncated) throw new Error('Le résumé a été tronqué par la limite de sortie — contexte inchangé.');
    const summary = answer.content.trim();
    if (!summary) throw new Error('Le modèle n’a renvoyé aucun résumé — contexte inchangé.');
    return summary;
  };
  const pieces = options.contextWindow === undefined ? [historyText] : historyPieces(historyText, options.contextWindow);
  let summary = '';
  for (const [index, piece] of pieces.entries()) {
    options.signal?.throwIfAborted();
    options.onPass?.(index + 1, pieces.length, historyText.length);
    summary = await ask(buildSummaryPrompt(summary ? `[RÉSUMÉ DE CE QUI PRÉCÈDE]: ${summary}${SEPARATOR}${piece}` : piece));
  }
  return [{ role: 'assistant', content: SUMMARY_PREFIX + summary }, ...tail];
}

/**
 * The history cut at message boundaries into pieces that each fit `contextWindow` with the summary prompt, the summary
 * carried from the piece before (about 400 words) and room for the answer. One piece when it all fits. A conversation
 * held by a 1M online model is summarised this way by a 32k local one, piece after piece (2026-12-07: the user had no
 * online tokens left to compact before switching). A single message is already cut at MAX_CHARS_PER_MESSAGE.
 */
const SEPARATOR = String.fromCharCode(10, 10);
const ENTRY_BOUNDARY = new RegExp(String.raw`\n\n(?=\[(?:USER|AI)\]: )`);
export function historyPieces(historyText: string, contextWindow: number): string[] {
  const reserve = Math.min(4096, Math.floor(contextWindow / 4)) + 1200; // the answer, the carried summary
  const fits = (text: string) => estimateRequestTokens('', [], [{ role: 'user', content: buildSummaryPrompt(text) }]) + reserve <= contextWindow;
  // All of it in one request as before when it fits the window at all (the answer then gets what is left).
  if (estimateRequestTokens('', [], [{ role: 'user', content: buildSummaryPrompt(historyText) }]) < contextWindow) return [historyText];
  const entries = historyText.split(ENTRY_BOUNDARY);
  const pieces: string[] = [];
  let current = '';
  for (const entry of entries) {
    const next = current ? current + SEPARATOR + entry : entry;
    if (!fits(entry)) throw new Error(TOO_LONG_TO_COMPACT); // even one message leaves no room: nothing is asked
    if (current && !fits(next)) { pieces.push(current); current = entry; } else current = next;
  }
  if (current) pieces.push(current);
  return pieces;
}
