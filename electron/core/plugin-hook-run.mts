// P-014 lots 3-4 (ideas 60, 61, 62, 63): run a Claude plugin's hook the way Claude does — `${CLAUDE_PLUGIN_ROOT}` replaced, the
// event as JSON on standard input, the plugin's environment variables — and read what it answers. A hook can RESTRICT (exit 2, or
// `decision: "block"`) and can ADD context (`additionalContext`); it can never grant a permission. Any other failure is a warning.
import { runProcess } from './process.mts';
import { scrubbedEnv } from './shell-tool.mts';
import { matchTools } from './claude-tool-names.mts';
import type { PluginHook } from './plugin-hooks.mts';

export const CONTEXT_MAX = 8000;
const OUTPUT_MAX = 64 * 1024;
export interface PluginHookPlugin { id: string; installPath: string; userConfig: Record<string, { default?: unknown }> }
export interface PluginHookResult { block?: string; context: string[]; warnings: string[] }

/** `${CLAUDE_PLUGIN_ROOT}` and `${CLAUDE_PLUGIN_DATA}` (and the bare `$VAR` form) replaced inside a command. */
export function expandVariables(command: string, root: string, data: string): string {
  return command.replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, root).replace(/\$\{CLAUDE_PLUGIN_DATA\}/g, data);
}

/** Environment a plugin hook sees: the scrubbed one (no openagent secret) plus Claude's plugin variables and `userConfig` defaults. */
export function hookEnvironment(plugin: PluginHookPlugin, data: string, project: string, userValues: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...scrubbedEnv(), CLAUDE_PLUGIN_ROOT: plugin.installPath, CLAUDE_PLUGIN_DATA: data, CLAUDE_PROJECT_DIR: project };
  for (const [key, spec] of Object.entries(plugin.userConfig)) {
    const value = userValues[key] ?? (typeof spec?.default === 'string' ? spec.default : undefined);
    if (value !== undefined && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(key)) env[`CLAUDE_PLUGIN_OPTION_${key.toUpperCase()}`] = value;
  }
  return env;
}

/** What a hook printed: JSON with `hookSpecificOutput.additionalContext`, `decision`, `reason`; or plain text taken as context. */
export function readHookOutput(stdout: string): { context?: string; block?: string } {
  const text = stdout.trim();
  if (!text) return {};
  try {
    const json = JSON.parse(text);
    if (json && typeof json === 'object') {
      const out: { context?: string; block?: string } = {};
      const context = json.hookSpecificOutput?.additionalContext ?? json.additionalContext;
      if (typeof context === 'string' && context.trim()) out.context = context.trim().slice(0, CONTEXT_MAX);
      if (json.decision === 'block' || json.hookSpecificOutput?.permissionDecision === 'deny') {
        out.block = String(json.reason ?? json.hookSpecificOutput?.permissionDecisionReason ?? 'refusé par un crochet de plugin').slice(0, 500);
      }
      return out;
    }
  } catch { /* plain text */ }
  return { context: text.slice(0, CONTEXT_MAX) };
}

export interface HookEventInput {
  event: string; folder: string; data: string; available?: readonly string[];
  /** The tool call for the tool events. */ tool?: { name: string; arguments: Record<string, unknown>; result?: string };
  prompt?: string; source?: string;
}

/** Runs, in order, the applicable hooks of one event that match. Never throws except for an abort. */
export async function runPluginHooks(hooks: readonly PluginHook[], plugins: readonly PluginHookPlugin[], input: HookEventInput, signal: AbortSignal): Promise<PluginHookResult> {
  const result: PluginHookResult = { context: [], warnings: [] };
  for (const hook of hooks) {
    if (!hook.applicable || hook.event !== input.event) continue;
    const plugin = plugins.find(item => item.id === hook.plugin);
    if (!plugin) continue;
    if (input.tool && !matchTools(hook.matcher, input.available ?? [input.tool.name]).includes(input.tool.name)) continue;
    // SessionStart's matcher selects startup / resume / clear / compact: openagent has only « startup ».
    if (input.event === 'SessionStart' && hook.matcher && !new RegExp(`^(?:${hook.matcher})$`).test(input.source ?? 'startup')) continue;
    const payload = JSON.stringify({
      hook_event_name: input.event, cwd: input.folder, session_id: 'openagent',
      ...(input.tool ? { tool_name: input.tool.name, tool_input: input.tool.arguments, ...(input.tool.result === undefined ? {} : { tool_response: input.tool.result }) } : {}),
      ...(input.prompt === undefined ? {} : { prompt: input.prompt }), ...(input.event === 'SessionStart' ? { source: input.source ?? 'startup' } : {}),
    });
    const label = `[crochet de ${hook.plugin}]`;
    let run;
    try {
      run = await runProcess(expandVariables(hook.command, plugin.installPath, input.data), [], {
        cwd: input.folder, env: hookEnvironment(plugin, input.data, input.folder), timeout: hook.timeout * 1000, signal, shell: true, maxBytes: OUTPUT_MAX, input: payload,
      });
    } catch (error) {
      if (signal.aborted) throw error;
      result.warnings.push(`${label} ${error instanceof Error ? error.message : 'échec'}`);
      continue;
    }
    if (run.timedOut) { result.warnings.push(`${label} délai de ${hook.timeout} s dépassé`); continue; }
    if (run.code === 2) { result.block = (run.stderr.trim() || run.stdout.trim() || `refusé par ${hook.plugin}`).slice(0, 500); return result; }
    if (run.code !== 0) { result.warnings.push(`${label} code de sortie ${run.code}, ignoré (seul le code 2 refuse)`); continue; }
    const read = readHookOutput(run.stdout);
    if (read.block) { result.block = read.block; return result; }
    if (read.context) result.context.push(read.context);
  }
  return result;
}
