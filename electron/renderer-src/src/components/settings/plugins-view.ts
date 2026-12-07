// P-014: how the Claude plugins are shown. Pure, so it is tested without a window.
import type { ClaudePluginView, PluginMcpView } from '../../ipc/bridge';
import { t } from '../../../../core/i18n/index.mts';

/** What is asked before a plugin's MCP server is added: the command or URL, the secrets to retype, the OAuth warning. */
export function pluginMcpConfirmation(server: PluginMcpView): string {
  const secrets = server.secretKeys.length ? t('ci.mcpSecrets', { keys: server.secretKeys.join(', ') }) : '';
  const oauth = server.mayNeedOAuth ? t('pl.mcpOauthWarn') : '';
  return t('pl.mcpConfirm', { name: server.label, summary: server.summary, secrets, oauth });
}

/** The note under a server: why it may not work, or why it cannot be added at all. */
export function pluginMcpNote(server: PluginMcpView): string {
  if (server.needsPluginVariables) return t('pl.mcpVars', { vars: '${CLAUDE_PLUGIN_ROOT}' });
  if (server.mayNeedOAuth) return t('pl.mcpOauth');
  return '';
}

/** What the user is told about a plugin's licence before copying anything from it (P-014 idea 68). */
export function licenseLabel(plugin: Pick<ClaudePluginView, 'license'>): string {
  return plugin.license ? t('pl.license', { license: plugin.license }) : t('pl.noLicense');
}

/** Toggle one id in the enabled list: keeps order, never duplicates. */
export function togglePlugin(enabled: readonly string[], id: string, on: boolean): string[] {
  const without = enabled.filter(item => item !== id);
  return on ? [...without, id] : without;
}

/** A blocked plugin cannot be enabled: Claude's own blocklist says so. */
export const canEnable = (plugin: Pick<ClaudePluginView, 'blocked'>): boolean => !plugin.blocked;

export function pluginsSummary(plugins: readonly ClaudePluginView[], enabled: readonly string[]): string {
  if (!plugins.length) return t('pl.none');
  const on = plugins.filter(plugin => enabled.includes(plugin.id)).length;
  return t('pl.summary', { count: plugins.length, on });
}
