// The « Général » settings tab's text, in French. Pure: tested from electron/tests.
// A type-only import: core/turn-log.mts uses node:fs, which the page must never load (Vite erases this import).
import type { TurnLogLevel } from '../../../../core/turn-log.mts';

/** « Journal des tours » (core/turn-log.mts): the setting's three levels, in the order of TURN_LOG_LEVELS. */
export const TURN_LOG_OPTIONS: ReadonlyArray<{ value: TurnLogLevel; label: string }> = [
  { value: 'full', label: 'Complet (défaut)' },
  { value: 'metadata', label: 'Sans contenu' },
  { value: 'off', label: 'Désactivé' },
];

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
