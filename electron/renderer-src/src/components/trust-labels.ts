import type { McpServerConfig } from '../ipc/bridge';
import { t } from '../../../core/i18n/index.mts';

// Shared by the chat banner and the Outils tab, so both describe a project's content the same way.

const FIELD_KEYS = ['shell_ask', 'files_ask', 'search_ask', 'permission_mode', 'agent_mode'] as const;
/** The label of a permission field, in the current language (getters: read at use time, never frozen at load). */
export const FIELD_LABELS: Record<string, string> = {};
for (const key of FIELD_KEYS) Object.defineProperty(FIELD_LABELS, key, { enumerable: true, get: () => t(`trust.field.${key}`) });

export function describeValue(value: unknown): string {
  if (value === true) return t('trust.on');
  if (value === false) return t('trust.off');
  return String(value);
}

export function serverLabel(server: McpServerConfig): string {
  return 'command' in server ? `${server.command} ${server.args.join(' ')}`.trim() : server.url;
}

/** The NAMES of a server's env variables / headers (their values never reach the renderer): an
 * innocent-looking command can still be steered by e.g. NODE_OPTIONS, so the names are shown. */
export function secretNames(server: McpServerConfig): string | null {
  const names = Object.keys(('command' in server ? server.env : server.headers) ?? {});
  if (!names.length) return null;
  return t('trust.secretNames', { kind: 'command' in server ? t('trust.env') : t('trust.headers'), names: names.join(', ') });
}
