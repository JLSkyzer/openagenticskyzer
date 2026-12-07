// P-014 idea 64: the user's consent to run ONE plugin's hooks. Linked to a fingerprint of the commands the plugin would run (and its
// version): a plugin update that changes a command, or adds one, un-approves it. Kept in the data home, never in the plugin.
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { JsonStore } from './json-store.mts';
import type { PluginHook } from './plugin-hooks.mts';

const path = (home: string) => join(home, 'plugin-trust.json');
const store = new JsonStore();

/** SHA-256 over the plugin id, its version and every applicable hook (event, matcher, command, timeout), order-independent. */
export function hooksFingerprint(pluginId: string, version: string, hooks: readonly PluginHook[]): string {
  const lines = hooks.filter(hook => hook.applicable).map(hook => `${hook.event}\t${hook.matcher}\t${hook.timeout}\t${hook.command}`).sort();
  return createHash('sha256').update(`${pluginId}\n${version}\n${lines.join('\n')}`).digest('hex');
}

export async function isPluginTrusted(home: string, pluginId: string, fingerprint: string): Promise<boolean> {
  try {
    const all = await store.read<Record<string, unknown>>(path(home), {});
    return !!all && typeof all === 'object' && all[pluginId] === fingerprint;
  } catch { return false; }
}

export async function trustPlugin(home: string, pluginId: string, fingerprint: string): Promise<void> {
  await store.update<Record<string, unknown>>(path(home), {}, current => ({ ...(current && typeof current === 'object' ? current : {}), [pluginId]: fingerprint }));
}

export async function revokePlugin(home: string, pluginId: string): Promise<void> {
  await store.update<Record<string, unknown>>(path(home), {}, current => {
    const next = { ...(current && typeof current === 'object' ? current : {}) };
    delete next[pluginId];
    return next;
  });
}
