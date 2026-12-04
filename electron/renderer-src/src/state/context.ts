// The budget rule and the estimate are the worker's own (core/context-budget.mts): one source, imported as is —
// Vite bundles the core file into the renderer (verified with a real build), so there is no copy to keep in step.
import { characters, contextBudget, effectiveWindow, tokensFor } from '../../../core/context-budget.mts';
// The perception reports too, in the very texts the worker sends (core/attachments.mts, core/request-context.mts).
import { earlierReport, notSeen, reportFor, wireReport } from '../../../core/perception-report.mts';
// Explicit `.ts`: the unit tests load this file with Node itself.
import { lastUserIndex } from './editing.ts';

interface RoleContent {
  role: string;
  content: string;
  // A user message's files and perception reports, as saved: read defensively.
  attachments?: unknown;
  perception?: unknown;
}

export interface ContextUsage {
  tokens: number;
  pct: number;
}

/** What a user message's perception reports add to a request: in the turn in progress, each report in the place of its
 * image (a failed one as the « not seen » statement); before it, only a report that succeeded, shortened. */
function reportCharacters(message: RoleContent, current: boolean): number {
  if (!Array.isArray(message.attachments)) return 0;
  let total = 0;
  let image = 0;
  for (const file of message.attachments as ({ content_type?: unknown; name?: unknown } | null)[]) {
    if (file?.content_type !== 'image') continue;
    const report = reportFor(message.perception, image++);
    if (!report) continue;
    const name = typeof file.name === 'string' ? file.name : '';
    if (current) total += characters(report.status === 'ok' ? wireReport(report) : notSeen(name, report.text));
    else if (report.status === 'ok') total += characters(earlierReport(name, report));
  }
  return total;
}

// storage.py::compute_context_pct: user + assistant text, 4 characters per token. Since 2026-10-03 this is also
// what the next request sends of the earlier turns (core/request-context.mts drops their tool calls and results),
// their files' name lines aside. While a turn runs (`running`), the last user message is the turn in progress, its
// perception reports counted in full; once it has ended, it is an earlier one for the next request — what the automatic
// compaction judges. The system prompt and the tool schemas, sent on top of it, are not counted here.
export function estimateTokens(messages: readonly RoleContent[], running = false): number {
  const current = running ? lastUserIndex(messages) : -1;
  let total = 0;
  messages.forEach((message, index) => {
    if (message.role === 'user' || message.role === 'assistant' || message.role === 'human' || message.role === 'ai') {
      total += characters(message.content);
    }
    if (message.role === 'user' || message.role === 'human') total += reportCharacters(message, index === current);
  });
  return tokensFor(total);
}

// The worker's rule (worker.mjs::windowFor): the engine window (the 'model' event / model-status), capped by max_tokens
// when the user set one — never raised by it — minus reserved_tokens.
export function contextLimit(contextWindow: number, maxTokens: number | null, reservedTokens: number): number {
  return contextBudget(effectiveWindow(contextWindow, maxTokens), reservedTokens);
}

export function computeContext(
  messages: readonly RoleContent[],
  settings: { contextWindow: number; max_tokens: number | null; reserved_tokens: number },
  running = false,
): ContextUsage {
  const tokens = estimateTokens(messages, running);
  const limit = contextLimit(settings.contextWindow, settings.max_tokens, settings.reserved_tokens);
  return { tokens, pct: Math.min(100, (tokens / limit) * 100) };
}

export type ContextLevel = 'normal' | 'warning' | 'critical';

// context_bar.py: purple under 70 %, yellow under 90 %, red beyond.
export function contextLevel(pct: number): ContextLevel {
  return pct < 70 ? 'normal' : pct < 90 ? 'warning' : 'critical';
}

export function shouldCompact(pct: number, threshold: number): boolean {
  return pct >= threshold;
}

// input_bar.py: the automatic compaction needs the setting AND the threshold; the manual button
// (shouldCompact alone) does not depend on the setting.
export function shouldAutoCompact(settings: { auto_compact: boolean; compact_threshold: number }, pct: number): boolean {
  return settings.auto_compact && shouldCompact(pct, settings.compact_threshold);
}

export function formatContextLabel(usage: ContextUsage): string {
  return `${Math.round(usage.pct)}% · ~${usage.tokens.toLocaleString('en-US')} tokens`;
}
