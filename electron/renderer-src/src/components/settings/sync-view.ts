// P-011: how the skills synchronisation (core/skills-sync.mts) is shown. Pure, so it is tested without a window.
import type { SyncAction, SyncItem as SyncItemView, SyncReport as SyncReportView } from '../../../../core/skills-sync.mts';
export type { SyncAction, SyncItemView, SyncReportView };

import { t } from '../../../../core/i18n/index.mts';

export const syncActionLabel = (action: SyncAction): string => t(`sync.action.${action}`);

/** One line for the result: what was (or would be) done. */
export function syncSummary(report: SyncReportView | null): string {
  if (!report) return '';
  if (report.error) return report.error;
  if (!report.items.length) return t('sync.none');
  const verb = report.dryRun ? t('sync.verbDry') : t('sync.verbDone');
  const conflicts = report.conflicts ? t('sync.conflicts', { count: report.conflicts }) : '';
  return `${report.copied} ${verb}${conflicts}.`;
}

/** Conflicts first: they are what the user has to look at. */
export function syncRows(report: SyncReportView | null): SyncItemView[] {
  if (!report || report.error) return [];
  const rank = (item: SyncItemView) => (item.action === 'conflit' ? 0 : item.action === 'copier' || item.action === 'mettre-a-jour' ? 1 : 2);
  return [...report.items].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
