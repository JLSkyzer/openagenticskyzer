// P-014 idea 62: the slash commands of the Claude plugins the user enabled (`<plugin>/commands/**/*.md`), READ-ONLY.
// A command is a markdown file with an optional front matter (`description`, `argument-hint`); its body is a prompt where
// `$ARGUMENTS` (and `$1`, `$2`…) stand for what the user typed after the command. The renderer inserts the expanded text into
// the message box: nothing is run here, and `!`bash`` lines of a command body are left as plain text, never executed.
import { lstat, readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { listClaudePlugins, isInside, type ClaudePlugin } from './claude-plugins.mts';
import { translateToolNames } from './claude-tool-names.mts';

export const COMMAND_MAX_BYTES = 64 * 1024;
export const COMMANDS_MAX = 400;

export interface PluginCommand { name: string; plugin: string; description: string; argumentHint: string; file: string }

/** `name: value` lines of a leading `---` block (quotes stripped). Anything else is ignored. */
export function parseFrontMatter(text: string): { meta: Record<string, string>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text.replace(/^\uFEFF/, ''));
  if (!match) return { meta: {}, body: text };
  const meta: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const pair = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (pair) meta[pair[1].toLowerCase()] = pair[2].trim().replace(/^(["'])(.*)\1$/, '$2');
  }
  return { meta, body: text.slice(match[0].length) };
}

/** The word typed after `/`: lower case letters, digits, `-`, `_`, `:`. A plugin command is `plugin:command`. */
export function commandName(plugin: string, relativeFile: string): string | null {
  const base = relativeFile.split(sep).join('/').replace(/\.md$/i, '').replace(/\//g, '-');
  const name = `${plugin}:${base}`.toLowerCase();
  return /^[a-z0-9][a-z0-9_:.-]{0,120}$/.test(name) ? name : null;
}

async function markdownFiles(root: string, dir: string, out: string[], depth = 0): Promise<void> {
  if (depth > 3 || out.length >= COMMANDS_MAX) return;
  let entries: string[];
  try { entries = (await readdir(dir)).sort(); } catch { return; }
  for (const entry of entries) {
    const path = join(dir, entry);
    let info; try { info = await lstat(path); } catch { continue; }
    if (info.isSymbolicLink()) continue;
    if (info.isDirectory()) await markdownFiles(root, path, out, depth + 1);
    else if (info.isFile() && /\.md$/i.test(entry) && info.size <= COMMAND_MAX_BYTES && isInside(root, path) && out.length < COMMANDS_MAX) out.push(path);
  }
}

export async function listPluginCommands(plugin: ClaudePlugin): Promise<PluginCommand[]> {
  const root = join(plugin.installPath, 'commands');
  const files: string[] = [];
  await markdownFiles(root, root, files);
  const found: PluginCommand[] = [];
  for (const file of files) {
    const name = commandName(plugin.name, relative(root, file));
    if (!name) continue;
    let text: string; try { text = await readFile(file, 'utf8'); } catch { continue; }
    const { meta } = parseFrontMatter(text);
    found.push({ name, plugin: plugin.id, description: (meta.description ?? '').slice(0, 300), argumentHint: (meta['argument-hint'] ?? '').slice(0, 120), file });
  }
  return found;
}

/** The commands of the plugins the user enabled (blocked plugins never). Files are not sent to the renderer: only their name. */
export async function enabledCommands(claudeHome: string, enabled: readonly string[]): Promise<PluginCommand[]> {
  const plugins = (await listClaudePlugins(claudeHome)).filter((plugin) => enabled.includes(plugin.id) && !plugin.blocked);
  const all: PluginCommand[] = [];
  for (const plugin of plugins) all.push(...await listPluginCommands(plugin));
  return all.slice(0, COMMANDS_MAX);
}

/** Splits what the user typed after the command into words, keeping "quoted groups" together. */
export function splitArguments(raw: string): string[] {
  const words: string[] = [];
  for (const m of raw.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)) words.push(m[1] ?? m[2] ?? m[3]);
  return words;
}

/** The prompt text: `$ARGUMENTS` = everything typed, `$1`…`$9` = the n-th word. With no placeholder, the arguments are appended. */
export function expandCommand(body: string, rawArguments: string): string {
  const words = splitArguments(rawArguments);
  const used = /\$ARGUMENTS|\$[1-9]/.test(body);
  const text = body.replace(/\$ARGUMENTS/g, rawArguments.trim()).replace(/\$([1-9])/g, (_, n) => words[Number(n) - 1] ?? '');
  return (used || !rawArguments.trim() ? text : `${text.trimEnd()}\n\n${rawArguments.trim()}`).trim();
}

/** Resolves a typed command by name among the enabled plugins and returns its expanded text; null when unknown. */
export async function resolveCommand(claudeHome: string, enabled: readonly string[], name: string, rawArguments: string): Promise<string | null> {
  const command = (await enabledCommands(claudeHome, enabled)).find((candidate) => candidate.name === name.toLowerCase());
  if (!command) return null;
  try {
    const info = await lstat(command.file);
    if (!info.isFile() || info.isSymbolicLink() || info.size > COMMAND_MAX_BYTES) return null;
    return expandCommand(translateToolNames(parseFrontMatter(await readFile(command.file, 'utf8')).body), rawArguments);
  } catch { return null; }
}
