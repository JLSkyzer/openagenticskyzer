// P-014: how the Claude plugins are shown. Pure, so it is tested without a window.
import type { ClaudePluginView } from '../../ipc/bridge';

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
