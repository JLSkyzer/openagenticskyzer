// The « Général » settings tab's text, in French. Pure: tested from electron/tests.
// A type-only import: core/turn-log.mts uses node:fs, which the page must never load (Vite erases this import).
import type { TurnLogLevel } from '../../../../core/turn-log.mts';
import type { PerformanceSummary } from '../../../../core/perf-summary.mts';
import { getLanguage, t } from '../../../../core/i18n/index.mts';

const dateLocale = () => (getLanguage() === 'fr' ? 'fr-FR' : 'en-US');

/** « Journal des tours » (core/turn-log.mts): the setting's three levels, in the order of TURN_LOG_LEVELS. A function,
 * so the labels follow the current language. */
export function turnLogOptions(): ReadonlyArray<{ value: TurnLogLevel; label: string }> {
  return [
    { value: 'full', label: t('gv.logFull') },
    { value: 'metadata', label: t('gv.logMeta') },
    { value: 'off', label: t('gv.logOff') },
  ];
}

/** « Performances locales » (core/perf-summary.mts): one line per figure, ready to show. A figure the log never held is
 * « — », never a made-up zero. */
export function performanceRows(summary: PerformanceSummary | null): Array<{ label: string; value: string }> {
  const dash = '—';
  // French writes « 1,5 », English « 1.5 ».
  const decimal = (value: number) => (getLanguage() === 'fr' ? value.toFixed(1).replace('.', ',') : value.toFixed(1));
  const seconds = (ms: number | null) => (ms === null ? dash : `${decimal(ms / 1000)} s`);
  const speed = (tokensPerSecond: number | null) => (tokensPerSecond === null ? dash : t('gv.tokPerSec', { value: decimal(tokensPerSecond) }));
  if (!summary || summary.turns === 0) return [{ label: t('gv.turns'), value: t('gv.noTurns') }];
  const rows = [
    {
      label: t('gv.turns'),
      value: t('gv.daysSpan', { turns: summary.turns, count: summary.days.length })
        + (summary.stopped ? ` · ${t('gv.stopped', { count: summary.stopped })}` : '')
        + (summary.errors ? ` · ${t('gv.errored', { count: summary.errors })}` : ''),
    },
    { label: t('gv.speed'), value: speed(summary.tokensPerSecond) },
    { label: t('gv.promptRead'), value: seconds(summary.promptMs) },
    { label: t('gv.modelLoad'), value: summary.loads === 0 ? dash : t('gv.loadTimes', { seconds: seconds(summary.loadMs), count: summary.loads }) },
  ];
  for (const model of summary.byModel.slice(0, 5)) {
    rows.push({ label: model.model, value: t('gv.modelTurns', { count: model.turns, speed: speed(model.tokensPerSecond) }) });
  }
  return rows;
}

/** « Dernière purge automatique » (core/data-maintenance.mts): when it ran at start-up and what it did. `now` is a
 * parameter for tests. A missing or unreadable date reads as never run. */
export function lastCleanupText(
  status: { lastCleanup: string | null; archived: number; failed: number; logsRemoved: number } | null,
  now: Date = new Date(),
): string {
  if (!status || !status.lastCleanup) return t('gv.neverRun');
  const at = new Date(status.lastCleanup);
  if (Number.isNaN(at.getTime())) return t('gv.neverRun');
  const days = Math.floor((now.getTime() - at.getTime()) / 86_400_000);
  const when = days <= 0 ? t('gv.today') : days === 1 ? t('gv.yesterday') : t('gv.daysAgo', { count: days });
  const parts = [t('gv.archived', { count: status.archived }), t('gv.logsRemoved', { count: status.logsRemoved })];
  if (status.failed > 0) parts.push(t('gv.failures', { count: status.failed }));
  return t('gv.cleanupLine', { when, date: at.toLocaleString(dateLocale()), parts: parts.join(', ') });
}
