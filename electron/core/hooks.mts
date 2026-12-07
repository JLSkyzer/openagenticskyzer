// P-010 idea 35: hooks — commands the USER declares, run before a tool call. A hook can only RESTRICT: exit code 2 refuses the
// call; it can never allow one the permissions deny. Declared in `<data home>/hooks.json` (global) and
// `<project>/.openagent/hooks.json` (the project's own, run only once the user approved that exact file: a cloned repository
// must not run commands by itself). Read-only here: nothing in this module writes a hooks file.
import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { JsonStore } from './json-store.mts';
import { runProcess } from './process.mts';
import { scrubbedEnv } from './shell-tool.mts';

export const HOOKS_FILE_MAX_BYTES = 64 * 1024;
export const HOOKS_MAX = 20;
export const HOOK_COMMAND_MAX = 2000;
export const HOOK_TIMEOUT_DEFAULT = 10;
export const HOOK_TIMEOUT_MAX = 60;
/** Exit code that refuses the call (the same convention as Claude Code's PreToolUse). */
export const HOOK_BLOCK_CODE = 2;

export interface Hook { event: 'before_tool'; tool: string; command: string; timeout: number; scope: 'global' | 'projet' }
export interface HooksFile { file: string; scope: Hook['scope']; hooks: Hook[]; fingerprint: string | null; error?: string }

/** The hooks a file declares, or why it declares none. Strict: one bad entry rejects the whole file (nothing half-applied). */
export function parseHooks(text: string, scope: Hook['scope']): { hooks: Hook[]; error?: string } {
  let data: unknown;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { return { hooks: [], error: 'JSON illisible' }; }
  const list = (data as { hooks?: unknown } | null)?.hooks;
  if (!Array.isArray(list)) return { hooks: [], error: 'la clé « hooks » (une liste) est absente' };
  if (list.length > HOOKS_MAX) return { hooks: [], error: `plus de ${HOOKS_MAX} crochets` };
  const hooks: Hook[] = [];
  for (const [index, entry] of list.entries()) {
    const where = `crochet ${index + 1}`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return { hooks: [], error: `${where} : un objet est attendu` };
    const { event, tool = '*', command, timeout = HOOK_TIMEOUT_DEFAULT } = entry as Record<string, unknown>;
    if (event !== 'before_tool') return { hooks: [], error: `${where} : « event » doit valoir « before_tool »` };
    if (typeof tool !== 'string' || !/^(\*|[\w.-]{1,128})$/.test(tool)) return { hooks: [], error: `${where} : « tool » doit être un nom d’outil ou *` };
    if (typeof command !== 'string' || !command.trim() || command.length > HOOK_COMMAND_MAX || /[\r\n\0]/.test(command)) {
      return { hooks: [], error: `${where} : « command » doit tenir sur une ligne (${HOOK_COMMAND_MAX} caractères au plus)` };
    }
    if (!Number.isInteger(timeout) || (timeout as number) < 1 || (timeout as number) > HOOK_TIMEOUT_MAX) {
      return { hooks: [], error: `${where} : « timeout » doit être un entier de 1 à ${HOOK_TIMEOUT_MAX} secondes` };
    }
    hooks.push({ event, tool, command: command.trim(), timeout: timeout as number, scope });
  }
  return { hooks };
}

async function readHooksFile(file: string, scope: Hook['scope']): Promise<HooksFile | null> {
  let bytes: Buffer;
  try {
    const info = await lstat(file);
    if (info.isSymbolicLink() || !info.isFile()) return { file, scope, hooks: [], fingerprint: null, error: 'ce n’est pas un fichier ordinaire' };
    if (info.size > HOOKS_FILE_MAX_BYTES) return { file, scope, hooks: [], fingerprint: null, error: 'fichier trop gros' };
    bytes = await readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    return { file, scope, hooks: [], fingerprint: null, error: 'fichier illisible' };
  }
  const parsed = parseHooks(bytes.toString('utf8'), scope);
  return { file, scope, hooks: parsed.hooks, fingerprint: createHash('sha256').update(bytes).digest('hex'), ...(parsed.error ? { error: parsed.error } : {}) };
}

/** The global file, then the project's (when the folder has one). Order is the order hooks run in. */
export async function loadHookFiles(home: string, folder: string): Promise<HooksFile[]> {
  const files = await Promise.all([
    readHooksFile(join(home, 'hooks.json'), 'global'),
    readHooksFile(join(folder, '.openagent', 'hooks.json'), 'projet'),
  ]);
  return files.filter((file): file is HooksFile => file !== null);
}

// ── approval of a project's hooks file ────────────────────────────────────────────
// Keyed by the project's real path, valued by the file's SHA-256: editing the file un-approves it. Kept in the data home,
// never in the project (a repository could otherwise ship its own approval).
const approvalsPath = (home: string) => join(home, 'hooks-approved.json');
const store = new JsonStore();

export async function isHooksFileApproved(home: string, folder: string, fingerprint: string): Promise<boolean> {
  try {
    const all = await store.read<Record<string, unknown>>(approvalsPath(home), {});
    return !!all && typeof all === 'object' && all[await realpath(folder)] === fingerprint;
  } catch { return false; }
}
export async function approveHooksFile(home: string, folder: string, fingerprint: string): Promise<void> {
  const key = await realpath(folder);
  await store.update<Record<string, unknown>>(approvalsPath(home), {}, current => ({ ...(current && typeof current === 'object' ? current : {}), [key]: fingerprint }));
}

/** What Réglages shows: every hooks file with its commands, whether it is valid and, for a project's, whether it is approved. */
export async function hooksStatus(home: string, folder: string | null) {
  const files = folder ? await loadHookFiles(home, folder) : (await loadHookFiles(home, home)).filter(file => file.scope === 'global');
  return Promise.all(files.map(async file => ({
    scope: file.scope, file: file.file, error: file.error ?? null,
    approved: file.scope === 'global' ? true : file.fingerprint !== null && !!folder && await isHooksFileApproved(home, folder, file.fingerprint),
    hooks: file.hooks.map(hook => ({ tool: hook.tool, command: hook.command, timeout: hook.timeout })),
  })));
}

// ── running ──────────────────────────────────────────────────────────────────────
export interface HookCall { folder: string; tool: string; category?: string; arguments: Record<string, unknown> }
export interface HookVerdict { block?: string; warnings: string[] }
const MAX_ARGS_ENV = 8000;
const MAX_REASON = 500;

/** Runs, in order, the hooks that match the call. The first to exit with HOOK_BLOCK_CODE refuses it (its message, stderr first,
 * tells the model why). Any other failure — another exit code, a timeout, a missing program — does not refuse: it becomes a
 * warning appended to the tool's result, so a broken hook is never silent and never a hidden permission. An abort propagates. */
export async function runBeforeToolHooks(hooks: readonly Hook[], call: HookCall, signal: AbortSignal): Promise<HookVerdict> {
  const warnings: string[] = [];
  const base = scrubbedEnv();
  const env = {
    ...base, OPENAGENT_HOOK_EVENT: 'before_tool', OPENAGENT_TOOL: call.tool, OPENAGENT_TOOL_CATEGORY: call.category ?? '',
    OPENAGENT_PROJECT: call.folder, OPENAGENT_TOOL_ARGS: (JSON.stringify(call.arguments) ?? '{}').slice(0, MAX_ARGS_ENV),
  };
  for (const hook of hooks) {
    if (hook.event !== 'before_tool' || (hook.tool !== '*' && hook.tool !== call.tool)) continue;
    let result;
    try { result = await runProcess(hook.command, [], { cwd: call.folder, env, timeout: hook.timeout * 1000, signal, shell: true, maxBytes: 64 * 1024 }); }
    catch (error) {
      if (signal.aborted) throw error;
      warnings.push(`[crochet « ${hook.command} » : ${error instanceof Error ? error.message : 'échec'}]`);
      continue;
    }
    if (result.timedOut) { warnings.push(`[crochet « ${hook.command} » : délai de ${hook.timeout} s dépassé, appel non refusé]`); continue; }
    if (result.code === HOOK_BLOCK_CODE) {
      const said = (result.stderr.trim() || result.stdout.trim()).slice(0, MAX_REASON);
      return { block: said || `refusé par le crochet « ${hook.command} »`, warnings };
    }
    if (result.code !== 0) warnings.push(`[crochet « ${hook.command} » : code de sortie ${result.code}, appel non refusé (seul le code ${HOOK_BLOCK_CODE} refuse)]`);
  }
  return { warnings };
}
