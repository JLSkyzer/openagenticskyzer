// P-014 ideas 56, 57 and 68: read the plugins Claude installed (`~/.claude/plugins/installed_plugins.json`), READ-ONLY.
// A plugin is a folder with a manifest (`.claude-plugin/plugin.json`, `plugin.json` or `skill.json`), and skills / commands /
// agents / hooks / `.mcp.json`. Nothing here writes to Claude's folder, and nothing is enabled: the user turns on each plugin
// (setting `claude_plugins_enabled`). A plugin's install path must stay under `<claude home>/plugins`, whatever the registry says.
import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { SKILL_MAX_BYTES, SKILL_NAME } from './skills.mts';
import { syncSkillSources, type SkillSource, type SyncReport } from './skills-sync.mts';
import { mcpCandidates, type McpCandidate } from './claude-import-plan.mts';

export const PLUGIN_SKILLS_MAX = 600;
const MANIFEST_MAX_BYTES = 256 * 1024;

export interface ClaudePlugin {
  /** `name@marketplace`, the registry key: what the user enables. */
  id: string; name: string; marketplace: string; version: string; scope: string; projectPath: string | null;
  installPath: string; description: string; license: string | null; blocked: string | null;
  userConfig: Record<string, { default?: string }>;
}
export interface PluginSkill { name: string; plugin: string; skillName: string; file: string }

async function readJson(file: string): Promise<any> {
  try {
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || info.size > MANIFEST_MAX_BYTES) return null;
    return JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
  } catch { return null; }
}

/** True when `target` is inside `root` (after resolving both), never equal to a parent of it. */
export function isInside(root: string, target: string): boolean {
  const rel = relative(resolve(root), resolve(target));
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel) && !rel.split(sep).includes('..');
}

const LICENSE_NAMES = [['MIT', /\bMIT License\b|Permission is hereby granted, free of charge/i], ['Apache-2.0', /Apache License/i],
  ['BSD', /\bBSD\b|Redistribution and use in source and binary forms/i], ['ISC', /\bISC License\b/i], ['GPL', /GNU (Lesser |Affero )?General Public License/i],
  ['MPL-2.0', /Mozilla Public License/i], ['Unlicense', /unlicense|public domain/i]] as const;

/** The licence a plugin declares: its manifest's `license`, else a LICENSE file recognised by its text. null: not found. */
export async function licenseOf(installPath: string, manifest: any): Promise<string | null> {
  const declared = typeof manifest?.license === 'string' ? manifest.license : typeof manifest?.license?.type === 'string' ? manifest.license.type : null;
  if (declared && declared.trim()) return declared.trim().slice(0, 60);
  for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING']) {
    try {
      const info = await lstat(join(installPath, name));
      if (!info.isFile() || info.isSymbolicLink() || info.size > 200_000) continue;
      const text = await readFile(join(installPath, name), 'utf8');
      return LICENSE_NAMES.find(([, pattern]) => pattern.test(text))?.[0] ?? 'licence présente (type non reconnu)';
    } catch { /* next name */ }
  }
  return null;
}

export async function readPluginManifest(installPath: string): Promise<any> {
  for (const file of [join(installPath, '.claude-plugin', 'plugin.json'), join(installPath, 'plugin.json'), join(installPath, 'skill.json')]) {
    const found = await readJson(file);
    if (found && typeof found === 'object') return found;
  }
  return {};
}

/** The plugins Claude lists, minus nothing: blocked ones are flagged, not hidden. Install paths outside `<claude home>/plugins` are dropped. */
export async function listClaudePlugins(claudeHome: string): Promise<ClaudePlugin[]> {
  const registry = await readJson(join(claudeHome, 'plugins', 'installed_plugins.json'));
  if (!registry || typeof registry.plugins !== 'object' || registry.plugins === null) return [];
  const blocklist = await readJson(join(claudeHome, 'plugins', 'blocklist.json'));
  const blocked = new Map<string, string>();
  for (const entry of Array.isArray(blocklist?.plugins) ? blocklist.plugins : []) {
    if (typeof entry?.plugin === 'string') blocked.set(entry.plugin, String(entry.reason ?? entry.text ?? 'bloqué'));
  }
  const root = join(claudeHome, 'plugins');
  const out: ClaudePlugin[] = [];
  for (const [id, installs] of Object.entries(registry.plugins as Record<string, unknown>).slice(0, 200)) {
    const entry = Array.isArray(installs) ? installs[0] : null;
    if (!entry || typeof entry.installPath !== 'string' || !isInside(root, entry.installPath)) continue;
    // A symlink or junction could point the install path out of the plugins folder: compare the real path too.
    let real: string;
    try { real = await realpath(entry.installPath); } catch { continue; }
    if (!isInside(await realpath(root).catch(() => root), real)) continue;
    const manifest = await readPluginManifest(entry.installPath);
    const [name, ...rest] = id.split('@');
    out.push({
      id, name: String(manifest.name ?? name), marketplace: rest.join('@'), version: String(entry.version ?? manifest.version ?? ''), scope: String(entry.scope ?? 'user'),
      projectPath: typeof entry.projectPath === 'string' ? entry.projectPath : null, installPath: entry.installPath,
      description: String(manifest.description ?? '').slice(0, 300), license: await licenseOf(entry.installPath, manifest),
      blocked: blocked.get(id) ?? null,
      userConfig: manifest.userConfig && typeof manifest.userConfig === 'object' ? manifest.userConfig : {},
    });
  }
  return out;
}

/** Plan or copy the skills of the plugins the user enabled (by registry id). A blocked plugin is never copied, whatever is enabled. */
export async function syncPluginSkills(home: string, claudeHome: string, enabled: readonly string[], opts: { dryRun?: boolean } = {}): Promise<SyncReport & { skipped: { id: string; reason: string }[] }> {
  const skipped: { id: string; reason: string }[] = [];
  const sources: SkillSource[] = [];
  const plugins = await listClaudePlugins(claudeHome);
  for (const id of enabled) {
    const plugin = plugins.find(item => item.id === id);
    if (!plugin) { skipped.push({ id, reason: 'plugin introuvable dans Claude' }); continue; }
    if (plugin.blocked) { skipped.push({ id, reason: `plugin bloqué par Claude (${plugin.blocked})` }); continue; }
    sources.push(...(await listPluginSkills(plugin)).map(skill => ({ name: skill.name, file: skill.file })));
  }
  return { ...(await syncSkillSources(home, 'plugins de Claude', sources, opts)), skipped };
}

// ── P-014 lot 2 (idea 58): the MCP servers a plugin declares ──────────────────────
export interface PluginMcpCandidate extends McpCandidate {
  plugin: string; label: string;
  /** `${CLAUDE_PLUGIN_ROOT}` or another plugin variable is in the command: openagent does not resolve it, so the server is listed but cannot be added. */
  needsPluginVariables: boolean;
  /** The plugin says the server needs a sign-in (OAuth): openagent has no such flow, the server will answer 401. */
  mayNeedOAuth: boolean;
}

/** The `.mcp.json` of a plugin: either `{ mcpServers: {…} }` or the servers directly. Read-only, size-capped. */
export async function pluginMcpServers(plugin: ClaudePlugin): Promise<PluginMcpCandidate[]> {
  const raw = await readJson(join(plugin.installPath, '.mcp.json'));
  if (!raw || typeof raw !== 'object') return [];
  const servers = raw.mcpServers && typeof raw.mcpServers === 'object' ? raw.mcpServers : raw;
  return mcpCandidates(servers).map(candidate => {
    const original = (servers as Record<string, any>)[candidate.name] ?? {};
    const text = JSON.stringify(original);
    // `name` stays the server's own name (the key the renderer sends back, with the plugin id); `label` is what is displayed.
    return {
      ...candidate, label: `${plugin.name} › ${candidate.name}`, plugin: plugin.id,
      needsPluginVariables: /\$\{(CLAUDE_PLUGIN_[A-Z_]+|user_config\.[\w.]+)\}/.test(text),
      mayNeedOAuth: /oauth/i.test(String(original.note ?? '')) || original.oauth !== undefined || original.type === 'oauth',
    };
  });
}

/** Every MCP candidate of the plugins the user enabled (a blocked plugin is left out). Names only: secrets are never read out. */
export async function pluginMcpPlan(claudeHome: string, enabled: readonly string[]): Promise<PluginMcpCandidate[]> {
  const out: PluginMcpCandidate[] = [];
  for (const plugin of await listClaudePlugins(claudeHome)) {
    if (!enabled.includes(plugin.id) || plugin.blocked) continue;
    out.push(...await pluginMcpServers(plugin));
  }
  return out;
}

/** The name a plugin's skill takes in openagent: `plugin--skill` (a colon is refused by the skill-name rule and by Windows). */
export function namespacedSkill(plugin: string, skill: string): string | null {
  const clean = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const name = `${clean(plugin)}--${clean(skill)}`;
  return SKILL_NAME.test(name) ? name : null;
}

async function isRegularSkill(file: string): Promise<boolean> {
  try { const info = await lstat(file); return info.isFile() && !info.isSymbolicLink() && info.size <= SKILL_MAX_BYTES; } catch { return false; }
}

/** The folders a manifest names for its skills (a string or a list), kept inside the plugin; else the usual places. */
async function skillRoots(plugin: ClaudePlugin, manifest: any): Promise<string[]> {
  const declared = manifest.skills === undefined ? [] : Array.isArray(manifest.skills) ? manifest.skills : [manifest.skills];
  const roots = declared.filter((value: unknown): value is string => typeof value === 'string').map((value: string) => resolve(plugin.installPath, value)).filter((path: string) => isInside(plugin.installPath, path) || path === resolve(plugin.installPath));
  if (roots.length) return roots;
  return [join(plugin.installPath, 'skills'), plugin.installPath];
}

/** Every skill of a plugin, each under its namespaced name. A root holding `SKILL.md` is one skill; otherwise its sub-folders are. */
export async function listPluginSkills(plugin: ClaudePlugin): Promise<PluginSkill[]> {
  const manifest = await readPluginManifest(plugin.installPath);
  const found = new Map<string, PluginSkill>();
  const add = (skillName: string, file: string) => {
    const name = namespacedSkill(plugin.name, skillName);
    if (name && !found.has(name) && found.size < PLUGIN_SKILLS_MAX) found.set(name, { name, plugin: plugin.id, skillName, file });
  };
  for (const root of await skillRoots(plugin, manifest)) {
    const direct = join(root, 'SKILL.md');
    if (await isRegularSkill(direct)) { add(root === resolve(plugin.installPath) ? plugin.name : root.split(sep).pop() ?? plugin.name, direct); continue; }
    let entries: string[];
    try { entries = (await readdir(root)).sort(); } catch { continue; }
    for (const entry of entries) {
      const file = join(root, entry, 'SKILL.md');
      if (await isRegularSkill(file)) add(entry, file);
    }
  }
  return [...found.values()];
}
