// P-011: how the other categories of the synchronisation with Claude are shown (notes, conversations, MCP servers, hooks). Pure.
import type { FilesSyncReport, ImportPlan, McpCandidate, TranscriptsReport } from '../../ipc/bridge';

export function filesSummary(report: FilesSyncReport | null): string {
  if (!report) return '';
  if (!report.items.length) return 'Aucun fichier à copier (active au moins une catégorie ci-dessus).';
  const verb = report.dryRun ? 'seraient copié(s)' : 'copié(s)';
  return `${report.copied} ${verb}${report.conflicts ? `, ${report.conflicts} conflit(s) laissé(s) tel(s) quel(s)` : ''}.`;
}

const megabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1_000_000))} Mo`;
export function transcriptsSummary(report: TranscriptsReport | null): string {
  if (!report) return '';
  const verb = report.dryRun ? 'seraient copiée(s)' : 'copiée(s)';
  const parts = [`${report.copied} conversation(s) ${verb} (${megabytes(report.bytes)})`, `${report.alreadyThere} déjà gardée(s)`];
  if (report.tooBig) parts.push(`${report.tooBig} trop volumineuse(s), non copiée(s)`);
  return `${parts.join(', ')}.`;
}

/** What is asked before a server is added: the command or URL, and which secret values will have to be typed again. */
export function mcpConfirmation(server: McpCandidate): string {
  const secrets = server.secretKeys.length
    ? ` Les valeurs secrètes (${server.secretKeys.join(', ')}) ne sont pas copiées : à ressaisir dans openagent.`
    : '';
  return `Ajouter le serveur « ${server.name} » (${server.summary}) à openagent ? Il pourra lancer cette commande.${secrets}`;
}

export function importPlanSummary(plan: ImportPlan | null): string {
  if (!plan) return '';
  if (plan.error) return plan.error;
  return `${plan.mcp.length} serveur(s) MCP et ${plan.hooks.length} crochet(s) trouvé(s) dans la configuration de Claude.`;
}
