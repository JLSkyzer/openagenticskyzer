// What the conversation shows of perception: the reports saved beside a message (components/PerceptionReports.tsx) and
// the notice for images that were not seen. Saved values are untrusted: they are read by core/perception-report.mts, the
// reader the worker and the export use (a pure file, which Vite bundles into the page, as core/context-budget.mts).
import type { ChatMessage } from '../ipc/bridge';
// Explicit extensions: the unit tests load this file with Node itself (type stripping).
import { readReport, reportSourceName, type PerceptionReport } from '../../../core/perception-report.mts';
import { formatDuration } from './turn-status.ts';
import { t } from '../../../core/i18n/index.mts';

export type { PerceptionReport };

/** A report's folded line. */
export function reportSummary(report: PerceptionReport): string {
  return report.status === 'ok'
    ? t('perception.summaryOk', { model: report.model.name, duration: formatDuration(report.durationMs) })
    : t('perception.summaryFailed', { model: report.model.name });
}

/** The image a report is about: an attachment's name, or a project file's path (`look_at_image`). */
export function reportName(report: PerceptionReport): string {
  return reportSourceName(report.source);
}

/** The reports saved with a message: a user message carries a list (one per image), a `look_at_image` result a single report.
 * Only the tool named `look_at_image` shows one (as in the export): what another tool saves under `perception` is not a report.
 * What cannot be read as a report is left out. */
export function reportsOf(message: ChatMessage): PerceptionReport[] {
  const saved = message.perception;
  let values: unknown[] = [];
  if (message.role === 'user' || (message.role as string) === 'human') values = Array.isArray(saved) ? saved : [];
  // `_tool`: the card's name (tool-cards.ts), for a result saved without its own.
  else if (message.role === 'tool' && (message._tool ?? message.name) === 'look_at_image') values = [saved];
  return values.map(readReport).filter(report => report !== null);
}

/** What a tool result's card shows: its report folded, and its raw body only when there is no report — the body of a
 * `look_at_image` result is the block sent to the model, which repeats the report. */
export function toolCardParts(message: ChatMessage): { reports: PerceptionReport[]; rawBody: boolean } {
  const reports = reportsOf(message);
  return { reports, rawBody: reports.length === 0 };
}

export interface PerceptionNotice {
  text: string;
  /** The button under the notice, and the settings tab it opens (bridge.ts openSettings). */
  action: { label: string; tab: 'perception' };
}

/** The notice of a message whose images went to the chat model unseen; `reason`: the worker's sentence (NOT_READY_TEXT). */
export function unseenNotice(reason: string): PerceptionNotice {
  return { text: t('perception.unseen', { reason }), action: { label: t('perception.open'), tab: 'perception' } };
}
