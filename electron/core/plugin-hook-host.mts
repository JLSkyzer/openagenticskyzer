// P-014 lots 3-4: the glue between a tour and the plugins' hooks. Loads, for the plugins the user turned on, the hooks that apply
// and are trusted (idea 64), then answers the tour's four moments. A hook cannot grant anything; a plugin the user did not accept
// is listed as « à accepter », never run.
import { join } from 'node:path';
import { listClaudePlugins } from './claude-plugins.mts';
import { readPluginHooks, type PluginHook } from './plugin-hooks.mts';
import { hooksFingerprint, isPluginTrusted } from './plugin-trust.mts';
import { runPluginHooks, type PluginHookPlugin } from './plugin-hook-run.mts';

export interface LoadedPluginHooks { hooks: PluginHook[]; plugins: PluginHookPlugin[]; untrusted: { id: string; fingerprint: string; commands: string[] }[]; errors: string[] }

/** The hooks of the enabled, non-blocked plugins that the user trusts. An untrusted plugin is returned in `untrusted` with what it would run. */
export async function loadPluginHooks(home: string, claudeHome: string, enabled: readonly string[]): Promise<LoadedPluginHooks> {
  const loaded: LoadedPluginHooks = { hooks: [], plugins: [], untrusted: [], errors: [] };
  if (!enabled.length) return loaded;
  for (const plugin of await listClaudePlugins(claudeHome)) {
    if (!enabled.includes(plugin.id) || plugin.blocked) continue;
    const read = await readPluginHooks(plugin.id, plugin.installPath);
    if (read.error) loaded.errors.push(`${plugin.id} : ${read.error}`);
    const applicable = read.hooks.filter(hook => hook.applicable);
    if (!applicable.length) continue;
    const fingerprint = hooksFingerprint(plugin.id, plugin.version, read.hooks);
    if (!(await isPluginTrusted(home, plugin.id, fingerprint))) {
      loaded.untrusted.push({ id: plugin.id, fingerprint, commands: applicable.map(hook => `${hook.event}${hook.matcher ? ` (${hook.matcher})` : ''} → ${hook.command.slice(0, 200)}`) });
      continue;
    }
    loaded.hooks.push(...read.hooks);
    loaded.plugins.push({ id: plugin.id, installPath: plugin.installPath, userConfig: plugin.userConfig });
  }
  return loaded;
}

/** The directory a plugin may keep its own files in (`${CLAUDE_PLUGIN_DATA}`): under the data home, never under Claude's. */
export const pluginDataDir = (home: string, pluginId: string) => join(home, 'plugin-data', pluginId.replace(/[^\w@-]/g, '_'));

export interface PluginHookHost {
  /** Context to add at the start of the tour (SessionStart, then UserPromptSubmit) and the first refusal. */
  start(prompt: string, signal: AbortSignal): Promise<{ context: string[]; warnings: string[]; block?: string }>;
  before(call: { tool: string; arguments: Record<string, unknown> }, available: readonly string[], signal: AbortSignal): Promise<{ block?: string; warnings: string[] }>;
  after(call: { tool: string; arguments: Record<string, unknown>; result: string }, available: readonly string[], signal: AbortSignal): Promise<{ context: string[]; warnings: string[] }>;
  end(signal: AbortSignal): Promise<{ warnings: string[] }>;
}

export function pluginHookHost(loaded: LoadedPluginHooks, folder: string, home: string): PluginHookHost {
  const data = (id?: string) => pluginDataDir(home, id ?? 'shared');
  const run = (event: string, extra: Record<string, unknown>, signal: AbortSignal) =>
    runPluginHooks(loaded.hooks, loaded.plugins, { event, folder, data: data(), ...extra }, signal);
  return {
    async start(prompt, signal) {
      const session = await run('SessionStart', { source: 'startup' }, signal);
      if (session.block) return session;
      const submit = await run('UserPromptSubmit', { prompt }, signal);
      return { context: [...session.context, ...submit.context], warnings: [...session.warnings, ...submit.warnings], ...(submit.block ? { block: submit.block } : {}) };
    },
    async before(call, available, signal) {
      const result = await run('PreToolUse', { available, tool: { name: call.tool, arguments: call.arguments } }, signal);
      return { ...(result.block ? { block: result.block } : {}), warnings: [...result.warnings, ...result.context] };
    },
    async after(call, available, signal) {
      const result = await run('PostToolUse', { available, tool: { name: call.tool, arguments: call.arguments, result: call.result } }, signal);
      return { context: result.context, warnings: result.warnings };
    },
    async end(signal) { return { warnings: (await run('SessionEnd', {}, signal)).warnings }; },
  };
}
