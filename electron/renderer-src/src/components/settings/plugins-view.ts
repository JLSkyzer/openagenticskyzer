// P-014: how the Claude plugins are shown. Pure, so it is tested without a window.
import type { ClaudePluginView, PluginMcpView } from '../../ipc/bridge';

/** What is asked before a plugin's MCP server is added: the command or URL, the secrets to retype, the OAuth warning. */
export function pluginMcpConfirmation(server: PluginMcpView): string {
  const secrets = server.secretKeys.length ? ` Les valeurs secrètes (${server.secretKeys.join(', ')}) ne sont pas copiées : à ressaisir dans openagent.` : '';
  const oauth = server.mayNeedOAuth ? ' Ce serveur demande une connexion (OAuth) : openagent ne sait pas la faire, il risque de répondre « non autorisé ».' : '';
  return `Ajouter le serveur « ${server.label} » (${server.summary}) à openagent ? Il pourra lancer cette commande ou joindre cette adresse.${secrets}${oauth}`;
}

/** The note under a server: why it may not work, or why it cannot be added at all. */
export function pluginMcpNote(server: PluginMcpView): string {
  if (server.needsPluginVariables) return 'utilise des variables de plugin (${CLAUDE_PLUGIN_ROOT}…) : non géré, ne peut pas être ajouté';
  if (server.mayNeedOAuth) return 'demande une connexion OAuth : non gérée par openagent';
  return '';
}

/** What the user is told about a plugin's licence before copying anything from it (P-014 idea 68). */
export function licenseLabel(plugin: Pick<ClaudePluginView, 'license'>): string {
  return plugin.license ? `licence : ${plugin.license}` : 'licence non trouvée : à vérifier avant de copier';
}

/** Toggle one id in the enabled list: keeps order, never duplicates. */
export function togglePlugin(enabled: readonly string[], id: string, on: boolean): string[] {
  const without = enabled.filter(item => item !== id);
  return on ? [...without, id] : without;
}

/** A blocked plugin cannot be enabled: Claude's own blocklist says so. */
export const canEnable = (plugin: Pick<ClaudePluginView, 'blocked'>): boolean => !plugin.blocked;

export function pluginsSummary(plugins: readonly ClaudePluginView[], enabled: readonly string[]): string {
  if (!plugins.length) return 'Aucun plugin trouvé dans le dossier de Claude.';
  const on = plugins.filter(plugin => enabled.includes(plugin.id)).length;
  return `${plugins.length} plugin(s) installé(s) dans Claude, ${on} activé(s) ici.`;
}
