import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { agentToolNames, agentTools, enabledAgents, finalAnswer, subAgentTools } from '../core/plugin-agents.mts';
import type { AgentTool } from '../core/agent.mts';
import type { ChatMessage, CompletionOptions, ModelProvider } from '../core/model-types.mts';

async function claudeHome(): Promise<string> {
  const home = await mkdtemp(join(tmpdir(), 'oa-agent-'));
  const install = join(home, 'plugins', 'cache', 'rev');
  await mkdir(join(install, 'agents'), { recursive: true });
  await mkdir(join(install, '.claude-plugin'), { recursive: true });
  await writeFile(join(install, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'rev', version: '1' }));
  await writeFile(join(install, 'agents', 'Reviewer.md'), '---\nname: Reviewer\ndescription: Relit du code\ntools: Read, Grep\n---\nTu relis du code.\n');
  await writeFile(join(home, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'rev@m': [{ scope: 'user', installPath: install, version: '1' }] } }));
  return home;
}

const tool = (name: string, category: AgentTool['category'], run: (args: Record<string, unknown>) => string = () => 'ok'): AgentTool => ({
  name, description: name, parameters: { type: 'object', properties: {} }, category, validate() {}, execute: async args => run(args),
});

/** A scripted model: each call answers the next prepared reply and remembers what it was sent. */
function scripted(replies: Array<Partial<ChatMessage>>): { provider: ModelProvider; sent: CompletionOptions[] } {
  const sent: CompletionOptions[] = [];
  let index = 0;
  return {
    sent,
    provider: {
      complete: async options => { sent.push(options); return { role: 'assistant', content: '', ...replies[Math.min(index++, replies.length - 1)] } as ChatMessage & { content: string }; },
      contextWindow: async () => 32768,
      outputCap: () => undefined,
    },
  };
}
const settings = { mode: 'auto', permission_mode: 'auto' } as const;

test('tool names of a front matter are translated; none means every read tool', () => {
  assert.deepEqual(agentToolNames('Read, Grep'), ['read_file', 'grep_file', 'grep_codebase']);
  assert.deepEqual(agentToolNames('["Read","Bash"]'), ['read_file', 'run_command']);
  assert.equal(agentToolNames(''), null);
});

test('a sub-agent gets the tools it names, else every read tool; never run_agent', () => {
  const parent = [tool('read_file', 'read'), tool('grep_file', 'read'), tool('run_agent', 'read'), tool('run_command', 'shell'), tool('edit_file', 'write'), tool('mcp_x', 'extension')];
  assert.deepEqual(subAgentTools(parent, []).map(t => t.name), ['read_file', 'grep_file']);
  assert.deepEqual(subAgentTools(parent, ['read_file', 'run_command', 'edit_file', 'run_agent']).map(t => t.name), ['read_file', 'run_command', 'edit_file']);
});

test('a sub-agent write goes through the turn permission prompt: refused when the user refuses, run when accepted', async () => {
  for (const answer of [false, true]) {
    const asked: string[] = [];
    let ran = 0;
    const model = scripted([
      { content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'edit_file', arguments: '{}' } }] },
      { content: 'fini' },
    ]);
    const parentTools = [tool('edit_file', 'write', () => { ran++; return 'ok'; })];
    const [run] = agentTools([{ id: 'general', plugin: '', name: 'general', description: '', file: '', tools: ['edit_file'] }], () => ({
      provider: model.provider, settings: { mode: 'auto', permission_mode: 'demander' }, parentTools, confirm: async request => { asked.push(request.tool); return answer; },
    }));
    const args = { agent: 'general', task: 'modifie' };
    run.validate(args);
    assert.equal(await run.execute(args, new AbortController().signal), 'fini');
    assert.deepEqual(asked, ['edit_file']);
    assert.equal(ran, answer ? 1 : 0);
  }
});

test('only enabled plugins offer agents', async () => {
  const home = await claudeHome();
  try {
    assert.deepEqual(await enabledAgents(home, []), []);
    const [agent] = await enabledAgents(home, ['rev@m']);
    assert.equal(agent.id, 'rev:reviewer');
    assert.equal(agent.description, 'Relit du code');
    assert.ok(agent.tools.includes('read_file'));
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('run_agent runs a separate turn with the agent prompt, reads, and returns only the final answer', async () => {
  const home = await claudeHome();
  try {
    const agents = await enabledAgents(home, ['rev@m']);
    const model = scripted([
      { content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{}' } }] },
      { content: 'Tout va bien.' },
    ]);
    const parentTools = [tool('read_file', 'read', () => 'contenu du fichier'), tool('run_command', 'shell')];
    const [run] = agentTools(agents, () => ({ provider: model.provider, settings, parentTools, confirm: async () => false }));
    assert.equal(run.category, 'read');
    const args = { agent: 'rev:reviewer', task: 'relis a.txt' };
    run.validate(args);
    assert.equal(await run.execute(args, new AbortController().signal), 'Tout va bien.');
    const first = model.sent[0];
    assert.match(String(first.messages[0].content), /Tu relis du code/);
    assert.deepEqual((first.tools ?? []).map(t => t.function.name), ['read_file']);
    assert.equal(model.sent.length, 2);
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('run_agent refuses an unknown agent and reports a model that is not ready', async () => {
  const home = await claudeHome();
  try {
    const agents = await enabledAgents(home, ['rev@m']);
    const [run] = agentTools(agents, () => null);
    assert.match(String(await run.execute({ agent: 'nope', task: 'x' }, new AbortController().signal)), /Agent inconnu/);
    assert.match(String(await run.execute({ agent: 'rev:reviewer', task: 'x' }, new AbortController().signal)), /pas encore prêt/);
    assert.deepEqual(agentTools([], () => null), []);
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('finalAnswer takes the last assistant text', () => {
  assert.equal(finalAnswer([{ role: 'assistant', content: 'a' }, { role: 'tool', content: 'x' }, { role: 'assistant', content: 'b ' }]), 'b');
  assert.match(finalAnswer([]), /n’a rien répondu/);
});
