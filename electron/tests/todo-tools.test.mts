import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTodos, renderTodos, todoTools } from '../core/todo-tools.mts';
import { translateToolNames } from '../core/claude-tool-names.mts';
import { agentTools, GENERIC_AGENT } from '../core/plugin-agents.mts';

test('parseTodos reads states, bullets and bare lines', () => {
  const items = parseTodos('[x] a\n- [~] b\n[ ] c\n\nd\n[X]   ');
  assert.deepEqual(items.map(i => [i.state, i.text]), [['x', 'a'], ['-', 'b'], [' ', 'c'], [' ', 'd']]);
});

test('todo_write renders the list with a count and validates its argument', async () => {
  const [tool] = todoTools();
  assert.equal(tool.category, 'read');
  const args: Record<string, unknown> = { todos: '[x] a\n[ ] b' };
  tool.validate(args);
  assert.equal(await tool.execute(args, new AbortController().signal), 'Tâches (1/2 faites) :\n[x] a\n[ ] b');
  assert.throws(() => tool.validate({}), /todos est requis/);
  assert.equal(renderTodos([]), 'Liste de tâches vide.');
});

test('TodoWrite, Task and Agent are translated in documents', () => {
  assert.equal(translateToolNames('Utilise `TodoWrite` puis `Task` ou `Agent`.'), 'Utilise `todo_write` puis `run_agent` ou `run_agent`.');
  assert.match(translateToolNames('tools: Read, Task, TodoWrite'), /read_file, run_agent, todo_write/);
});

test('the general agent works with no plugin and no file', async () => {
  const [run] = agentTools([GENERIC_AGENT], () => ({
    provider: { complete: async () => ({ role: 'assistant', content: 'ok' }) } as never, settings: { mode: 'ask', permission_mode: 'strict' } as never, parentTools: [],
  }));
  assert.ok(run);
  assert.match(String(await run.execute({ agent: 'general', task: 'x' }, new AbortController().signal)), /./);
});
