// P-011: how the skills synchronisation (core/skills-sync.mts) is shown. Pure, so it is tested without a window.
import type { SyncAction, SyncItem as SyncItemView, SyncReport as SyncReportView } from '../../../../core/skills-sync.mts';
export type { SyncAction, SyncItemView, SyncReportView };

const LABELS: Record<SyncAction, string> = {
  'copier': 'à copier',
  'mettre-a-jour': 'à mettre à jour',
  'inchange': 'à jour',
  'garder-la-copie': 'ta copie est gardée',
  'conflit': 'conflit',
};

export const syncActionLabel = (action: SyncAction): string => LABELS[action];

/** One line for the result: what was (or would be) done. */
export function syncSummary(report: SyncReportView | null): string {
  if (!report) return '';
  if (report.error) return report.error;
  if (!report.items.length) return 'Aucune compétence trouvée dans le dossier de Claude.';
  const verb = report.dryRun ? 'seraient copiée(s)' : 'copiée(s)';
  const conflicts = report.conflicts ? `, ${report.conflicts} conflit(s) laissé(s) tel(s) quel(s)` : '';
  return `${report.copied} ${verb}${conflicts}.`;
}

/** Conflicts first: they are what the user has to look at. */
export function syncRows(report: SyncReportView | null): SyncItemView[] {
  if (!report || report.error) return [];
  const rank = (item: SyncItemView) => (item.action === 'conflit' ? 0 : item.action === 'copier' || item.action === 'mettre-a-jour' ? 1 : 2);
  return [...report.items].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
