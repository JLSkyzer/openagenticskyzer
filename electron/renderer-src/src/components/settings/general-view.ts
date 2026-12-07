// The « Général » settings tab's text, in French. Pure: tested from electron/tests.
// A type-only import: core/turn-log.mts uses node:fs, which the page must never load (Vite erases this import).
import type { TurnLogLevel } from '../../../../core/turn-log.mts';
import type { PerformanceSummary } from '../../../../core/perf-summary.mts';

/** « Journal des tours » (core/turn-log.mts): the setting's three levels, in the order of TURN_LOG_LEVELS. */
export const TURN_LOG_OPTIONS: ReadonlyArray<{ value: TurnLogLevel; label: string }> = [
  { value: 'full', label: 'Complet (défaut)' },
  { value: 'metadata', label: 'Sans contenu' },
  { value: 'off', label: 'Désactivé' },
];

/** « Performances locales » (core/perf-summary.mts): one line per figure, ready to show. A figure the log never held is
 * « — », never a made-up zero. */
export function performanceRows(summary: PerformanceSummary | null): Array<{ label: string; value: string }> {
  const dash = '—';
  const seconds = (ms: number | null) => (ms === null ? dash : `${(ms / 1000).toFixed(1).replace('.', ',')} s`);
  if (!summary || summary.turns === 0) return [{ label: 'Tours', value: 'Aucun tour dans le journal' }];
  const rows = [
    { label: 'Tours', value: `${summary.turns} sur ${summary.days.length} jour${summary.days.length > 1 ? 's' : ''}${summary.stopped ? ` · ${summary.stopped} arrêté${summary.stopped > 1 ? 's' : ''}` : ''}${summary.errors ? ` · ${summary.errors} en erreur` : ''}` },
    { label: 'Vitesse de génération', value: summary.tokensPerSecond === null ? dash : `${summary.tokensPerSecond.toFixed(1).replace('.', ',')} tokens/s` },
    { label: 'Lecture du prompt', value: seconds(summary.promptMs) },
    { label: 'Chargement du modèle', value: summary.loads === 0 ? dash : `${seconds(summary.loadMs)} (${summary.loads} fois)` },
  ];
  for (const model of summary.byModel.slice(0, 5)) {
    rows.push({ label: model.model, value: `${model.turns} tour${model.turns > 1 ? 's' : ''} · ${model.tokensPerSecond === null ? dash : `${model.tokensPerSecond.toFixed(1).replace('.', ',')} tokens/s`}` });
  }
  return rows;
}

/** « Dernière purge automatique » (core/data-maintenance.mts): when it ran at start-up and what it did. `now` is a
 * parameter for tests. A missing or unreadable date reads as never run. */
export function lastCleanupText(
  status: { lastCleanup: string | null; archived: number; failed: number; logsRemoved: number } | null,
  now: Date = new Date(),
): string {
  if (!status || !status.lastCleanup) return 'Pas encore lancée';
  const at = new Date(status.lastCleanup);
  if (Number.isNaN(at.getTime())) return 'Pas encore lancée';
  const days = Math.floor((now.getTime() - at.getTime()) / 86_400_000);
  const when = days <= 0 ? 'aujourd’hui' : days === 1 ? 'hier' : `il y a ${days} jours`;
  const parts = [
    `${status.archived} historique${status.archived > 1 ? 's' : ''} archivé${status.archived > 1 ? 's' : ''}`,
    `${status.logsRemoved} ${status.logsRemoved > 1 ? 'journaux supprimés' : 'journal supprimé'}`,
  ];
  if (status.failed > 0) parts.push(`${status.failed} échec${status.failed > 1 ? 's' : ''}`);
  return `${when} (${at.toLocaleString('fr-FR')}) : ${parts.join(', ')}`;
}
