// P-014 lots 3-4 (ideas 60, 61, 63): the hooks a Claude plugin declares in `hooks/hooks.json`. READ-ONLY here: this module parses
// and describes them; running is in plugin-hook-run.mts. Only command hooks are read. Events openagent has no moment for are
// listed as « non applicable », never silently dropped.
import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export type PluginHookEvent = 'SessionStart' | 'UserPromptSubmit' | 'PreToolUse' | 'PostToolUse' | 'SessionEnd';
/** Events openagent can fire. SubagentStart / SubagentStop / Stop / Notification… have no moment here (no sub-agents yet). */
export const SUPPORTED_EVENTS: readonly string[] = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'SessionEnd'];
export const HOOKS_FILE_MAX = 256 * 1024;
export const PLUGIN_HOOKS_MAX = 120;
export const PLUGIN_HOOK_TIMEOUT_DEFAULT = 30;
export const PLUGIN_HOOK_TIMEOUT_MAX = 60;

export interface PluginHook {
  plugin: string; event: string; matcher: string; command: string; timeout: number;
  /** false: the event has no moment in openagent, or the command is unusable. Never run. */
  applicable: boolean; reason: string;
}

/** Parses a plugin's hooks.json. Never throws: a bad file gives no hook and an error text. */
export function parsePluginHooks(plugin: string, text: string): { hooks: PluginHook[]; error?: string } {
  let data: any;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { return { hooks: [], error: 'hooks.json illisible' }; }
  const byEvent = data?.hooks;
  if (!byEvent || typeof byEvent !== 'object' || Array.isArray(byEvent)) return { hooks: [], error: 'la clé « hooks » est absente' };
  const hooks: PluginHook[] = [];
  for (const [event, groups] of Object.entries(byEvent as Record<string, unknown>)) {
    if (!Array.isArray(groups)) continue;
    for (const group of groups) {
      const matcher = typeof (group as any)?.matcher === 'string' ? (group as any).matcher : '';
      for (const entry of Array.isArray((group as any)?.hooks) ? (group as any).hooks : []) {
        if (hooks.length >= PLUGIN_HOOKS_MAX) return { hooks, error: `plus de ${PLUGIN_HOOKS_MAX} crochets : les suivants sont ignorés` };
        if (entry?.type !== 'command' || typeof entry.command !== 'string' || !entry.command.trim()) continue;
        const timeout = Number.isFinite(entry.timeout) ? Math.min(Math.max(Math.round(entry.timeout), 1), PLUGIN_HOOK_TIMEOUT_MAX) : PLUGIN_HOOK_TIMEOUT_DEFAULT;
        let applicable = SUPPORTED_EVENTS.includes(event);
        let reason = applicable ? '' : `l’événement ${event} n’existe pas dans openagent`;
        if (applicable && entry.async === true) { applicable = false; reason = 'crochet asynchrone : non géré'; }
        if (applicable && /[\0]/.test(entry.command)) { applicable = false; reason = 'commande invalide'; }
        hooks.push({ plugin, event, matcher, command: entry.command.trim().slice(0, 12000), timeout, applicable, reason });
      }
    }
  }
  return { hooks };
}

export async function readPluginHooks(plugin: string, installPath: string): Promise<{ hooks: PluginHook[]; error?: string }> {
  const file = join(installPath, 'hooks', 'hooks.json');
  try {
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || info.size > HOOKS_FILE_MAX) return { hooks: [], error: 'hooks.json refusé (lien ou trop gros)' };
    return parsePluginHooks(plugin, await readFile(file, 'utf8'));
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? { hooks: [] } : { hooks: [], error: 'hooks.json illisible' };
  }
}
