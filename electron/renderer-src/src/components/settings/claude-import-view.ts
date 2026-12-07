// P-011: how the other categories of the synchronisation with Claude are shown (notes, conversations, MCP servers, hooks). Pure.
import type { FilesSyncReport, ImportPlan, McpCandidate, TranscriptsReport } from '../../ipc/bridge';
import { t } from '../../../../core/i18n/index.mts';

export function filesSummary(report: FilesSyncReport | null): string {
  if (!report) return '';
  if (!report.items.length) return t('ci.filesNone');
  const verb = report.dryRun ? t('ci.verbFilesDry') : t('ci.verbFilesDone');
  const conflicts = report.conflicts ? t('ci.filesConflicts', { count: report.conflicts }) : '';
  return t('ci.filesSummary', { copied: report.copied, verb, conflicts });
}

const megabytes = (bytes: number) => Math.max(1, Math.round(bytes / 1_000_000));
export function transcriptsSummary(report: TranscriptsReport | null): string {
  if (!report) return '';
  const verb = report.dryRun ? t('ci.verbTrDry') : t('ci.verbTrDone');
  const parts = [t('ci.trCopied', { count: report.copied, verb, size: megabytes(report.bytes) }), t('ci.trThere', { count: report.alreadyThere })];
  if (report.tooBig) parts.push(t('ci.trBig', { count: report.tooBig }));
  return `${parts.join(', ')}.`;
}

/** What is asked before a server is added: the command or URL, and which secret values will have to be typed again. */
export function mcpConfirmation(server: McpCandidate): string {
  const secrets = server.secretKeys.length ? t('ci.mcpSecrets', { keys: server.secretKeys.join(', ') }) : '';
  return t('ci.mcpConfirm', { name: server.name, summary: server.summary, secrets });
}

export function importPlanSummary(plan: ImportPlan | null): string {
  if (!plan) return '';
  if (plan.error) return plan.error;
  return t('ci.planSummary', { mcp: plan.mcp.length, hooks: plan.hooks.length });
}
