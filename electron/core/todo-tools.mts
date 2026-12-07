// `todo_write`: the agent's task list for the current turn (Claude's TodoWrite). Nothing is written to disk: the list lives in the
// tool's closure for the turn and is returned rendered, so the model (and the user, in the tool card) sees where it stands.
import type { AgentTool } from './agent.mts';
import { defineTool } from './tool-kit.mts';

export const TODO_MAX = 50;
const MARKS: Record<string, string> = { ' ': '[ ]', x: '[x]', '-': '[~]' };

export interface TodoItem { text: string; state: ' ' | 'x' | '-' }

/** Lines `[ ] a`, `[x] b` (done), `[~] c` or `[-] c` (in progress); a bare line is a pending task. Blank lines are dropped. */
export function parseTodos(text: string): TodoItem[] {
  const items: TodoItem[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^[-*]\s+(?=\[)/, '');
    if (!line) continue;
    const match = /^\[([ xX~-])\]\s*(.*)$/.exec(line);
    const mark = match ? match[1].toLowerCase() : ' ';
    const body = (match ? match[2] : line).trim();
    if (body) items.push({ text: body.slice(0, 300), state: mark === 'x' ? 'x' : mark === ' ' ? ' ' : '-' });
  }
  return items.slice(0, TODO_MAX);
}

export function renderTodos(items: readonly TodoItem[]): string {
  if (items.length === 0) return 'Liste de tâches vide.';
  const done = items.filter(item => item.state === 'x').length;
  return `Tâches (${done}/${items.length} faites) :\n${items.map(item => `${MARKS[item.state]} ${item.text}`).join('\n')}`;
}

export function todoTools(): AgentTool[] {
  return [defineTool({
    name: 'todo_write',
    description: 'Tenir la liste des tâches du tour : une par ligne, « [ ] à faire », « [~] en cours », « [x] fait ». Envoie la liste complète à chaque mise à jour.',
    category: 'read',
    properties: { todos: { type: 'string', maxLength: 20000 } },
    required: ['todos'],
    execute: async args => renderTodos(parseTodos(String(args.todos))),
  })];
}
