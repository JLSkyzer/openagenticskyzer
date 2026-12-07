// P-011 ideas 49 and 50: what Claude has configured that openagent could take over — MCP servers (from `~/.claude.json`) and
// hooks (from `~/.claude/settings.json`). READ-ONLY and pure: it only describes candidates. Nothing here is enabled; the
// user accepts each MCP server one by one (the existing McpConfigStore.add / addRemote do the writing), and a hook is only
// shown as a ready-to-copy `hooks.json` snippet, because a hook runs a command (P-010 idea 35 keeps their activation manual).
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface McpCandidate {
  name: string;
  kind: 'stdio' | 'remote';
  /** What the user is asked to accept: the command line, or the URL. Secret values are never put here. */
  summary: string;
  commandLine?: string; url?: string; remoteType?: 'sse' | 'http';
  /** Names only: the values stay in Claude's file. They have to be typed again in openagent, so they are never copied silently. */
  secretKeys: string[];
}
export interface HookCandidate { event: string; tool: string; command: string; mappable: boolean; reason: string }
export interface ImportPlan { mcp: McpCandidate[]; hooks: HookCandidate[]; hooksSnippet: string; error?: string }

const quote = (part: string) => (/[\s"']/.test(part) ? `"${part.replace(/"/g, '')}"` : part);

export function mcpCandidates(raw: unknown): McpCandidate[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out: McpCandidate[] = [];
  for (const [name, value] of Object.entries(raw as Record<string, unknown>).slice(0, 50)) {
    if (!value || typeof value !== 'object') continue;
    const server = value as Record<string, unknown>;
    const secretKeys = [...Object.keys((server.env as object) ?? {}), ...Object.keys((server.headers as object) ?? {})];
    if (typeof server.url === 'string' && server.url.trim()) {
      const remoteType = server.type === 'sse' ? 'sse' : 'http';
      out.push({ name, kind: 'remote', summary: `${remoteType} ${server.url}`, url: server.url.trim(), remoteType, secretKeys });
    } else if (typeof server.command === 'string' && server.command.trim()) {
      const args = Array.isArray(server.args) ? server.args.filter((a): a is string => typeof a === 'string') : [];
      const commandLine = [server.command, ...args].map(quote).join(' ');
      out.push({ name, kind: 'stdio', summary: commandLine, commandLine, secretKeys });
    }
  }
  return out;
}

/** Claude's PreToolUse hooks that map onto openagent's `before_tool`; every other event has no equivalent and is listed, not mapped. */
export function hookCandidates(raw: unknown): HookCandidate[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out: HookCandidate[] = [];
  for (const [event, groups] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(groups)) continue;
    for (const group of groups) {
      const matcher = typeof (group as any)?.matcher === 'string' ? (group as any).matcher : '*';
      for (const hook of Array.isArray((group as any)?.hooks) ? (group as any).hooks : []) {
        if (hook?.type !== 'command' || typeof hook.command !== 'string') continue;
        const isPre = event === 'PreToolUse';
        // Claude's tool names (Bash, Edit…) are not openagent's: only a catch-all matcher maps without guessing.
        const mappable = isPre && (matcher === '*' || matcher === '') && !/[\r\n\0]/.test(hook.command) && hook.command.length <= 2000;
        out.push({
          event, tool: matcher || '*', command: hook.command, mappable,
          reason: !isPre ? 'openagent n’a que l’événement « avant un outil »' : mappable ? 'à copier dans hooks.json après relecture' : 'les noms d’outils de Claude ne sont pas ceux d’openagent : à adapter à la main',
        });
      }
    }
  }
  return out;
}

export async function claudeImportPlan(claudeHome: string, claudeJson: string): Promise<ImportPlan> {
  const read = async (file: string) => { try { return JSON.parse(await readFile(file, 'utf8')); } catch { return null; } };
  const settings = await read(join(claudeHome, 'settings.json'));
  const config = await read(claudeJson);
  const hooks = hookCandidates(settings?.hooks);
  const mappable = hooks.filter(h => h.mappable).map(h => ({ event: 'before_tool', tool: '*', command: h.command, timeout: 10 }));
  return {
    mcp: mcpCandidates(config?.mcpServers), hooks,
    hooksSnippet: mappable.length ? JSON.stringify({ hooks: mappable }, null, 2) : '',
    ...(settings === null && config === null ? { error: 'Aucune configuration de Claude trouvée.' } : {}),
  };
}
