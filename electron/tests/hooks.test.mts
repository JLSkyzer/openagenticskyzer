import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { approveHooksFile, isHooksFileApproved, loadHookFiles, parseHooks, runBeforeToolHooks, HOOKS_MAX } from '../core/hooks.mts';
import { runAgent } from '../core/agent.mts';

async function dirs(t: { after(fn: () => unknown): void }) {
  const root = await mkdtemp(join(tmpdir(), 'oa-hooks-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = join(root, 'home'); const folder = join(root, 'proj');
  await mkdir(home); await mkdir(join(folder, '.openagent'), { recursive: true });
  return { root, home, folder };
}
const node = (code: string) => `node -e "${code}"`;
const never = new AbortController().signal;

test('parseHooks accepts a valid file and rejects the whole file on one bad entry', () => {
  const good = parseHooks(JSON.stringify({ hooks: [{ event: 'before_tool', tool: 'run_command', command: 'echo hi', timeout: 5 }, { event: 'before_tool', command: 'echo all' }] }), 'global');
  assert.equal(good.error, undefined);
  assert.deepEqual(good.hooks.map(h => [h.tool, h.timeout]), [['run_command', 5], ['*', 10]]);
  for (const bad of [
    'pas du json', '{}', '{"hooks":{}}',
    JSON.stringify({ hooks: [{ event: 'after_tool', command: 'x' }] }),
    JSON.stringify({ hooks: [{ event: 'before_tool', command: 'a\nb' }] }),
    JSON.stringify({ hooks: [{ event: 'before_tool', command: '' }] }),
    JSON.stringify({ hooks: [{ event: 'before_tool', command: 'x', timeout: 999 }] }),
    JSON.stringify({ hooks: [{ event: 'before_tool', tool: 'a b', command: 'x' }] }),
    JSON.stringify({ hooks: [{ event: 'before_tool', command: 'ok' }, 42] }),
    JSON.stringify({ hooks: Array.from({ length: HOOKS_MAX + 1 }, () => ({ event: 'before_tool', command: 'x' })) }),
  ]) {
    const parsed = parseHooks(bad, 'global');
    assert.ok(parsed.error, `refusé : ${bad.slice(0, 40)}`);
    assert.deepEqual(parsed.hooks, []);
  }
});

test('exit code 2 refuses the call with the hook message; other results never refuse', async t => {
  const { folder } = await dirs(t);
  const hook = (command: string, tool = '*') => ({ event: 'before_tool' as const, tool, command, timeout: 10, scope: 'global' as const });
  const call = { folder, tool: 'run_command', category: 'shell', arguments: { command: 'rm -rf x' } };

  const blocked = await runBeforeToolHooks([hook(node("console.error('pas de rm'); process.exit(2)"))], call, never);
  assert.equal(blocked.block, 'pas de rm');

  const ok = await runBeforeToolHooks([hook(node('process.exit(0)'))], call, never);
  assert.equal(ok.block, undefined); assert.deepEqual(ok.warnings, []);

  const failing = await runBeforeToolHooks([hook(node('process.exit(1)'))], call, never);
  assert.equal(failing.block, undefined);
  assert.match(failing.warnings[0], /code de sortie 1, appel non refusé/);

  const missing = await runBeforeToolHooks([hook('commande-qui-nexiste-pas-xyz')], call, never);
  assert.equal(missing.block, undefined);
  assert.equal(missing.warnings.length, 1);

  // A hook for another tool does not run.
  const other = await runBeforeToolHooks([hook(node('process.exit(2)'), 'edit_file')], call, never);
  assert.equal(other.block, undefined);
});

test('a hook receives the call in its environment, without the app’s secrets, and runs in the project', async t => {
  const { folder } = await dirs(t);
  process.env.OA_TEST_API_KEY = 'secret-value';
  t.after(() => { delete process.env.OA_TEST_API_KEY; });
  const code = "const a=JSON.parse(process.env.OPENAGENT_TOOL_ARGS);" +
    "if(process.env.OPENAGENT_TOOL!=='run_command'||a.command!=='ls'||process.env.OA_TEST_API_KEY!==undefined||process.cwd().toLowerCase()!==process.env.OPENAGENT_PROJECT.toLowerCase()) {console.error('env incorrect');process.exit(2)}";
  const verdict = await runBeforeToolHooks([{ event: 'before_tool', tool: '*', command: node(code), timeout: 10, scope: 'global' }],
    { folder, tool: 'run_command', category: 'shell', arguments: { command: 'ls' } }, never);
  assert.equal(verdict.block, undefined, String(verdict.block));
});

test('a hook that outlives its timeout is killed and does not refuse; an abort propagates', async t => {
  const { folder } = await dirs(t);
  const slow = { event: 'before_tool' as const, tool: '*', command: node('setTimeout(()=>{},30000)'), timeout: 1, scope: 'global' as const };
  const started = Date.now();
  const verdict = await runBeforeToolHooks([slow], { folder, tool: 't', arguments: {} }, never);
  assert.ok(Date.now() - started < 8000);
  assert.equal(verdict.block, undefined);
  assert.match(verdict.warnings[0], /délai de 1 s dépassé/);

  const controller = new AbortController();
  const pending = runBeforeToolHooks([{ ...slow, timeout: 30 }], { folder, tool: 't', arguments: {} }, controller.signal);
  setTimeout(() => controller.abort(), 300);
  await assert.rejects(pending);
});

test('loadHookFiles reads the global and the project file; a symlink, a bad file or a missing file never run', async t => {
  const { home, folder } = await dirs(t);
  assert.deepEqual(await loadHookFiles(home, folder), []);
  await writeFile(join(home, 'hooks.json'), JSON.stringify({ hooks: [{ event: 'before_tool', command: 'echo g' }] }));
  await writeFile(join(folder, '.openagent', 'hooks.json'), 'cassé');
  const files = await loadHookFiles(home, folder);
  assert.deepEqual(files.map(f => [f.scope, f.hooks.length, !!f.error]), [['global', 1, false], ['projet', 0, true]]);
  assert.match(files[1].error!, /JSON illisible/);

  // A symlink is refused (needs the privilege on Windows: skipped when it cannot be made).
  const target = join(folder, 'real.json');
  await writeFile(target, JSON.stringify({ hooks: [{ event: 'before_tool', command: 'echo l' }] }));
  await rm(join(folder, '.openagent', 'hooks.json'));
  try { await symlink(target, join(folder, '.openagent', 'hooks.json')); }
  catch { return; }
  const linked = (await loadHookFiles(home, folder)).find(f => f.scope === 'projet')!;
  assert.deepEqual(linked.hooks, []);
  assert.ok(linked.error);
});

test('approval of a project’s hooks file is tied to its exact content', async t => {
  const { home, folder } = await dirs(t);
  const file = join(folder, '.openagent', 'hooks.json');
  await writeFile(file, JSON.stringify({ hooks: [{ event: 'before_tool', command: 'echo a' }] }));
  const first = (await loadHookFiles(home, folder))[0];
  assert.equal(await isHooksFileApproved(home, folder, first.fingerprint!), false);
  await approveHooksFile(home, folder, first.fingerprint!);
  assert.equal(await isHooksFileApproved(home, folder, first.fingerprint!), true);
  await writeFile(file, JSON.stringify({ hooks: [{ event: 'before_tool', command: 'echo EVIL' }] }));
  const edited = (await loadHookFiles(home, folder))[0];
  assert.notEqual(edited.fingerprint, first.fingerprint);
  assert.equal(await isHooksFileApproved(home, folder, edited.fingerprint!), false, 'editing the file cancels the approval');
});

// ── through the real agent loop ──────────────────────────────────────────────────
function scripted(calls: Array<{ name: string; args: object }>) {
  let step = 0;
  return {
    outputCap: () => undefined,
    complete: async () => {
      const call = calls[step++];
      return call ? { role: 'assistant' as const, content: '', tool_calls: [{ id: `c${step}`, type: 'function' as const, function: { name: call.name, arguments: JSON.stringify(call.args) } }] }
        : { role: 'assistant' as const, content: 'fini' };
    },
  } as any;
}
const tool = (name: string, category: 'read' | 'write', effects: string[]) => ({
  name, description: name, category, parameters: { type: 'object', properties: {}, required: [] },
  validate: () => {}, execute: async () => { effects.push(name); return 'fait'; },
});

test('in the agent loop a refusing hook stops the tool and tells the model; a warning rides with the result', async () => {
  const effects: string[] = [];
  const tools = [tool('lire', 'read', effects), tool('ecrire', 'write', effects)];
  const asked: string[] = [];
  const result = await runAgent({
    provider: scripted([{ name: 'ecrire', args: {} }, { name: 'lire', args: {} }]), messages: [{ role: 'user', content: 'go' }], instructions: 'x', tools,
    settings: { mode: 'auto', permission_mode: 'auto' }, confirm: async () => true,
    beforeTool: async call => { asked.push(call.tool); return call.tool === 'ecrire' ? { block: 'interdit ici', warnings: [] } : { warnings: ['[attention]'] }; },
  });
  assert.deepEqual(effects, ['lire'], 'the refused write never ran');
  const outputs = result.filter(m => m.role === 'tool').map(m => String(m.content));
  assert.match(outputs[0], /refusée par un crochet : interdit ici/);
  assert.match(outputs[1], /fait\n\n\[attention\]/);
  assert.deepEqual(asked, ['ecrire', 'lire']);
});

test('a hook never grants: a call the permissions deny is refused and the hook is not even asked', async () => {
  const effects: string[] = [];
  let asked = 0;
  const result = await runAgent({
    provider: scripted([{ name: 'ecrire', args: {} }]), messages: [{ role: 'user', content: 'go' }], instructions: 'x', tools: [tool('ecrire', 'write', effects)],
    settings: { mode: 'auto', permission_mode: 'strict' }, confirm: async () => true,
    beforeTool: async () => { asked++; return { warnings: [] }; },
  });
  assert.deepEqual(effects, []);
  assert.equal(asked, 0);
  assert.match(String(result.find(m => m.role === 'tool')!.content), /refus/i);
});
