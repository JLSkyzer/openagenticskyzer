// P-014 idea 63: the sub-agents of the Claude plugins the user enabled (`<plugin>/agents/*.md`) and the `run_agent` tool.
// An agent is a markdown file: a front matter (`name`, `description`, `tools`) and a body that is its system prompt. `run_agent`
// runs ONE separate turn (a second runAgent) with that prompt and the task, and returns its final answer to the main agent.
// Safety: a sub-agent gets the tools its `tools` line names (every read tool when it names none), never `run_agent` itself (no
// recursion). Its calls use the main turn's own permission prompt and hooks, so a write is asked, allowed or refused exactly as for
// the main agent (in « Auto » mode it is allowed, as for the main agent). It stops after SUB_AGENT_MAX_STEPS calls.
import { lstat, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { AgentOptions, AgentSettings, AgentTool } from './agent.mts';
import { runAgent } from './agent.mts';
import type { ChatMessage, ModelProvider } from './model-types.mts';
import { CLAUDE_TO_OPENAGENT, translateToolNames } from './claude-tool-names.mts';
import { isInside, listClaudePlugins } from './claude-plugins.mts';
import { parseFrontMatter } from './plugin-commands.mts';
import { defineTool } from './tool-kit.mts';

export const AGENT_MAX_BYTES = 64 * 1024;
export const AGENTS_MAX = 200;
export const SUB_AGENT_MAX_STEPS = 30;
export const SUB_AGENT_ANSWER_MAX = 20_000;

export interface PluginAgent { id: string; plugin: string; name: string; description: string; tools: string[]; file: string }

/** The tools a front matter `tools` value names (`Read, Grep` or `["Read","Grep"]`), as openagent tool names. Empty line: null (= every read tool). */
export function agentToolNames(value: string | undefined): string[] | null {
  const words = (value ?? '').replace(/[\[\]"']/g, '').split(',').map(word => word.trim()).filter(Boolean);
  if (words.length === 0) return null;
  const names = new Set<string>();
  for (const word of words) for (const mapped of CLAUDE_TO_OPENAGENT[word] ?? [word]) names.add(mapped);
  return [...names];
}

export async function listPluginAgents(plugin: { id: string; name: string; installPath: string }): Promise<PluginAgent[]> {
  const root = join(plugin.installPath, 'agents');
  let entries: string[];
  try { entries = (await readdir(root)).filter(entry => /\.md$/i.test(entry)).sort(); } catch { return []; }
  const found: PluginAgent[] = [];
  for (const entry of entries) {
    const file = join(root, entry);
    try {
      const info = await lstat(file);
      if (!info.isFile() || info.isSymbolicLink() || info.size > AGENT_MAX_BYTES || !isInside(plugin.installPath, file)) continue;
      const { meta } = parseFrontMatter(await readFile(file, 'utf8'));
      const name = (meta.name || entry.replace(/\.md$/i, '')).toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '');
      if (!name) continue;
      found.push({ id: `${plugin.name.toLowerCase()}:${name}`, plugin: plugin.id, name, description: (meta.description ?? '').slice(0, 300), tools: agentToolNames(meta.tools) ?? [], file });
    } catch { /* an unreadable file is skipped */ }
  }
  return found;
}

/** The built-in agent, offered even with no plugin (Claude's `Task` / `Agent`): read tools only, like every sub-agent. Empty `file` = built-in. */
export const GENERIC_AGENT: PluginAgent = {
  id: 'general', plugin: '', name: 'general', file: '', tools: [],
  description: 'Agent généraliste en lecture seule : explore le projet, cherche, puis résume',
};
const GENERIC_PROMPT = 'Tu es un agent d’exploration : tu lis les fichiers du projet, tu cherches, puis tu résumes ce que tu as trouvé.';

/** The agents of the enabled plugins (blocked ones never). */
export async function enabledAgents(claudeHome: string, enabled: readonly string[]): Promise<PluginAgent[]> {
  const out: PluginAgent[] = [];
  for (const plugin of (await listClaudePlugins(claudeHome)).filter(candidate => enabled.includes(candidate.id) && !candidate.blocked)) {
    out.push(...await listPluginAgents(plugin));
    if (out.length >= AGENTS_MAX) break;
  }
  return out.slice(0, AGENTS_MAX);
}

/** The tools a sub-agent may use: those its `tools` line names (any category: its calls go through the turn's own permission
 * prompt and hooks), or every read tool when it names none. Never `run_agent` itself (no recursion). */
export function subAgentTools(parentTools: readonly AgentTool[], wanted: readonly string[]): AgentTool[] {
  return parentTools.filter(tool => tool.name !== 'run_agent' && (wanted.length === 0 ? tool.category === 'read' : wanted.includes(tool.name)));
}

export interface SubAgentContext {
  provider: ModelProvider; contextWindow?: number; settings: AgentSettings; parentTools: readonly AgentTool[];
  // The turn's own permission prompt and hooks: a sub-agent's call is asked, refused or allowed exactly like the main agent's.
  confirm: AgentOptions['confirm']; beforeTool?: AgentOptions['beforeTool']; afterTool?: AgentOptions['afterTool'];
}

/** The last assistant text of a finished sub-turn. */
export function finalAnswer(messages: readonly ChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.role === 'assistant' && typeof message.content === 'string' && message.content.trim()) return message.content.trim().slice(0, SUB_AGENT_ANSWER_MAX);
  }
  return '(le sous-agent n’a rien répondu)';
}

/** `run_agent`: category `read`, since the sub-turn can only read. `context()` gives the live model of the turn (it is set once the model is ready). */
export function agentTools(agents: readonly PluginAgent[], context: () => SubAgentContext | null): AgentTool[] {
  if (agents.length === 0) return [];
  const list = agents.slice(0, 40).map(agent => `${agent.id}${agent.description ? ` : ${agent.description}` : ''}`).join(' | ').slice(0, 3000);
  return [defineTool({
    name: 'run_agent',
    description: `Confier une tâche à un sous-agent (il lit, cherche, puis répond ; il n’écrit que si l’agent déclare ces outils, avec les mêmes validations). Agents : ${list}`,
    category: 'read',
    properties: { agent: { type: 'string', maxLength: 120 }, task: { type: 'string', maxLength: 8000 } },
    required: ['agent', 'task'],
    execute: async (args, signal) => {
      const agent = agents.find(candidate => candidate.id === String(args.agent).toLowerCase());
      if (!agent) return `Agent inconnu : ${String(args.agent).slice(0, 120)}. Disponibles : ${agents.map(candidate => candidate.id).join(', ').slice(0, 1000)}.`;
      const live = context();
      if (!live) return 'Le modèle n’est pas encore prêt pour un sous-agent.';
      let body = GENERIC_PROMPT;
      if (agent.file) try {
        const info = await lstat(agent.file);
        if (!info.isFile() || info.isSymbolicLink() || info.size > AGENT_MAX_BYTES) return 'Fichier d’agent illisible.';
        body = translateToolNames(parseFrontMatter(await readFile(agent.file, 'utf8')).body).trim();
      } catch { return 'Fichier d’agent introuvable.'; }
      const tools = subAgentTools(live.parentTools, agent.tools);
      const messages = await runAgent({
        provider: live.provider, messages: [{ role: 'user', content: String(args.task) }],
        instructions: `${body}\n\nTu es un sous-agent : tu n’as que les outils fournis, et chaque modification passe par la validation de l’utilisateur. Réponds à la tâche, brièvement.`,
        tools, settings: live.settings, maxSteps: SUB_AGENT_MAX_STEPS, signal,
        contextWindow: live.contextWindow, confirm: live.confirm, beforeTool: live.beforeTool, afterTool: live.afterTool,
      });
      return finalAnswer(messages);
    },
  })];
}
