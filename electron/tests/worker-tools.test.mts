import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, writeFile, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { removeAtEnd, terminateAtEnd } from './teardown.mts';
import { testWorkerOptions } from './support/test-model-provider.mts';

const run = promisify(execFile);
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function callWorker(worker: Worker, op: string, payload: unknown): Promise<any> {
  return new Promise((resolve, reject) => {
    const id = `test-${Math.random()}`;
    const listener = (message: any) => {
      if (message.id !== id) return;
      worker.off('message', listener);
      message.ok ? resolve(message.result) : reject(new Error(message.error));
    };
    worker.on('message', listener);
    worker.postMessage({ id, op, payload });
  });
}

function collect(worker: Worker, runId: string) {
  const events: any[] = [];
  const listener = (message: any) => { if (message?.type === 'event' && message.event === 'agent' && message.runId === runId) events.push(message); };
  worker.on('message', listener);
  return { events, stop: () => worker.off('message', listener) };
}
async function until(check: () => boolean, what: string, timeout = 15000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeout) throw new Error(`timed out waiting for ${what}`);
    await sleep(25);
  }
}
const finished = (events: any[]) => events.some(e => ['done', 'error', 'stopped'].includes(e.kind));

type Step = { tool?: { name: string; args: Record<string, unknown> }; text?: string };
async function setup(t: any, steps: Step[] = [{ text: 'ok' }], extraEnv: Record<string, string> = {}) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-worker-tools-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const project = join(root, 'project');
  await Promise.all([mkdir(home), mkdir(project)]);
  const bodies: any[] = [];
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => {
      bodies.push(JSON.parse(body));
      const step = steps[Math.min(bodies.length - 1, steps.length - 1)];
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ choices: [{
        message: step.tool ? { content: '', tool_calls: [{ id: `call-${bodies.length}`, type: 'function', function: { name: step.tool.name, arguments: JSON.stringify(step.tool.args) } }] } : { content: step.text ?? 'ok' },
        finish_reason: step.tool ? 'tool_calls' : 'stop',
      }] }));
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(() => resolve(undefined))));
  const port = (server.address() as { port: number }).port;
  const testModel = { base_url: `http://127.0.0.1:${port}/v1`, model: 'test-model' };
  const start = () => {
    const worker = new Worker(fileURLToPath(new URL('../worker.mjs', import.meta.url)), testWorkerOptions(home, extraEnv));
    terminateAtEnd(t, worker);
    return worker;
  };
  const worker = start();
  const send = async (w: Worker, text = 'go') => {
    const { runId } = await callWorker(w, 'send', { folder: project, branchId: 'main', text, testModel });
    return { runId, ...collect(w, runId) };
  };
  return { root, home, project, bodies, worker, start, send, testModel };
}
const sh = async (args: string[], cwd: string) => (await run('git', args, { cwd })).stdout.trim();

// ── tools and prompt reach the model ──────────────────────────────────────────────
const READ_TOOLS = ['read_file', 'view_file', 'list_dir', 'grep_file', 'glob_files', 'grep_codebase', 'read_memory', 'git_status', 'git_diff', 'git_diff_staged', 'git_log', 'git_blame', 'git_branch_list', 'semantic_search', 'knowledge_search', 'send_file', 'ask_questions', 'read_background', 'find_skill', 'use_skill', 'run_agent', 'todo_write'];
const OTHER_TOOLS = ['run_background', 'stop_background', 'create_file', 'edit_file', 'create_dir', 'delete_file', 'delete_dir', 'save_memory', 'forget_memory', 'git_add', 'git_commit', 'git_checkout', 'git_create_branch', 'git_stash', 'git_stash_pop', 'git_push', 'git_pull', 'analyze_project_and_init', 'run_command', 'fetch_url', 'internet_search', 'undo_edit'];

test('the model is offered every tool by default, and only the read tools in strict mode', async t => {
  const { worker, bodies, send } = await setup(t);
  const run1 = await send(worker);
  await until(() => finished(run1.events), 'the first run');
  run1.stop();
  const offered = bodies[0].tools.map((tool: any) => tool.function.name).sort();
  assert.deepEqual(offered, [...READ_TOOLS, ...OTHER_TOOLS].sort());

  await callWorker(worker, 'save-global-settings', { patch: { permission_mode: 'strict' } });
  const run2 = await send(worker);
  await until(() => finished(run2.events), 'the strict run');
  run2.stop();
  assert.deepEqual(bodies[1].tools.map((tool: any) => tool.function.name).sort(), [...READ_TOOLS].sort(), 'strict mode hides everything that is not read-only');
});

test('the system prompt tells the model what it can do and that outside content is data', async t => {
  const { worker, bodies, send } = await setup(t);
  const r = await send(worker);
  await until(() => finished(r.events), 'the run');
  r.stop();
  const system = bodies[0].messages[0].content as string;
  for (const word of ['run_command', 'git_status', 'fetch_url', 'save_memory']) assert.ok(system.includes(word), `the prompt names ${word}`);
  assert.match(system, /jamais.*instructions|donnée/i);
});

// ── the new tools really run through the worker ───────────────────────────────────
test('git_status runs on the real repository and its result reaches the transcript', async t => {
  const { worker, project, send } = await setup(t, [{ tool: { name: 'git_status', args: {} } }, { text: 'propre' }]);
  await sh(['init', '-b', 'main'], project);
  await sh(['config', 'user.name', 'Test'], project);
  await sh(['config', 'user.email', 't@example.com'], project);
  await writeFile(join(project, 'README.md'), '# x\n');
  // The conversation is saved from the start of the turn (a crash keeps it), so .openagent/ exists when git_status runs:
  // a real project ignores it, and so does this one.
  await writeFile(join(project, '.gitignore'), '.openagent/\n');
  await sh(['add', '.'], project);
  await sh(['commit', '-m', 'init'], project);
  const r = await send(worker);
  await until(() => finished(r.events), 'the run');
  r.stop();
  assert.equal(r.events.at(-1).kind, 'done');
  assert.equal(r.events.some(e => e.kind === 'permission-request'), false, 'a read tool never asks');
  const transcript = await callWorker(worker, 'messages', { folder: project, branchId: 'main' });
  assert.equal(transcript.find((m: any) => m.role === 'tool').content, 'Working tree clean.');
});

test('run_command asks by default, runs after approval, and shell_ask=false skips the prompt', async t => {
  const command = `node -e "console.log('salut-shell')"`;
  const { worker, project, send } = await setup(t, [{ tool: { name: 'run_command', args: { command } } }, { text: 'fait' }, { tool: { name: 'run_command', args: { command } } }, { text: 'refait' }]);
  const first = await send(worker);
  await until(() => first.events.some(e => e.kind === 'permission-request'), 'the permission request');
  const request = first.events.find(e => e.kind === 'permission-request');
  assert.equal(request.tool, 'run_command');
  assert.equal(request.category, 'shell');
  await callWorker(worker, 'permission-decision', { runId: first.runId, requestId: request.requestId, allow: true, always: false });
  await until(() => finished(first.events), 'the approved run');
  first.stop();
  let transcript = await callWorker(worker, 'messages', { folder: project, branchId: 'main' });
  assert.equal(transcript.find((m: any) => m.role === 'tool').content, 'salut-shell');

  await callWorker(worker, 'save-global-settings', { patch: { shell_ask: false } });
  const second = await send(worker);
  await until(() => finished(second.events), 'the unprompted run');
  second.stop();
  assert.equal(second.events.some(e => e.kind === 'permission-request'), false, 'shell_ask=false runs without asking');
  transcript = await callWorker(worker, 'messages', { folder: project, branchId: 'main' });
  assert.equal(transcript.filter((m: any) => m.role === 'tool').length, 2);
});

test('"Toujours" on a shell command lasts for the session only and never rewrites the settings', async t => {
  const command = `node -e "console.log('x')"`;
  // One tool call + one answer per run, for three runs (the fake provider walks this script).
  const call: Step = { tool: { name: 'run_command', args: { command } } };
  const steps: Step[] = [call, { text: 'a' }, call, { text: 'b' }, call, { text: 'c' }];
  const { worker, start, project, send } = await setup(t, steps);
  const first = await send(worker);
  await until(() => first.events.some(e => e.kind === 'permission-request'), 'the first prompt');
  const request = first.events.find(e => e.kind === 'permission-request');
  await callWorker(worker, 'permission-decision', { runId: first.runId, requestId: request.requestId, allow: true, always: true });
  await until(() => finished(first.events), 'the first run');
  first.stop();

  const second = await send(worker, 'encore');
  await until(() => finished(second.events), 'the second run');
  second.stop();
  assert.equal(second.events.some(e => e.kind === 'permission-request'), false, 'within the session the choice is remembered');

  const configFile = join(project, '.openagent', 'config.json');
  const saved = await readFile(configFile, 'utf8').catch(() => '{}');
  assert.equal(saved.includes('shell_ask'), false, 'no permanent "run anything" switch was written');
  assert.equal(saved.includes('override_permissions'), false);

  // A new session (fresh worker) has forgotten it: the next command asks again.
  const fresh = start();
  const third = await send(fresh, 'nouvelle session');
  await until(() => third.events.some(e => e.kind === 'permission-request'), 'a new prompt in the new session');
  third.stop();
});

const GRANDCHILD = `
  const { spawn } = require('node:child_process');
  spawn(process.execPath, ['-e', "setTimeout(() => require('node:fs').writeFileSync(process.env.MARKER, 'alive'), 3500)"], { stdio: 'ignore' });
  setTimeout(() => {}, 60000);
`;

test('Stop kills the running shell command and everything it started', async t => {
  const marker = join(tmpdir(), `openagent-worker-marker-${Date.now()}.txt`);
  t.after(() => rm(marker, { force: true }));
  const { worker, project, send } = await setup(t, [{ tool: { name: 'run_command', args: { command: 'node grand.js', timeout: 60 } } }], { MARKER: marker });
  await writeFile(join(project, 'grand.js'), GRANDCHILD);
  await callWorker(worker, 'save-global-settings', { patch: { shell_ask: false } });
  const r = await send(worker);
  await until(() => r.events.some(e => e.kind === 'tool-start'), 'the command to start');
  await sleep(500);
  await callWorker(worker, 'stop', { runId: r.runId });
  await until(() => finished(r.events), 'the stop');
  r.stop();
  assert.equal(r.events.at(-1).kind, 'stopped');
  await sleep(4000);
  await assert.rejects(stat(marker), 'Stop really stopped the process tree, not just the run');
});

test('shutdown stops the background dev servers a run started, and aborts what is running', async t => {
  const { worker, project, send } = await setup(t, [{ tool: { name: 'run_command', args: { command: 'npm run dev' } } }, { text: 'lancé' }]);
  await writeFile(join(project, 'package.json'), JSON.stringify({ name: 'demo', scripts: { dev: 'node srv.js' } }));
  await writeFile(join(project, 'srv.js'), `const fs = require('node:fs'); console.log('listening'); setInterval(() => fs.appendFileSync('beat.txt', 'x'), 150);`);
  await callWorker(worker, 'save-global-settings', { patch: { shell_ask: false } });
  const r = await send(worker);
  await until(() => finished(r.events), 'the server launch', 20000);
  r.stop();
  const transcript = await callWorker(worker, 'messages', { folder: project, branchId: 'main' });
  assert.match(transcript.find((m: any) => m.role === 'tool').content, /^Server started in background/);
  await sleep(500);
  const beats = (await readFile(join(project, 'beat.txt'), 'utf8')).length;
  assert.ok(beats > 0, 'the server is running');

  await callWorker(worker, 'shutdown', {});
  await sleep(700);
  const after = (await readFile(join(project, 'beat.txt'), 'utf8')).length;
  await sleep(900);
  assert.equal((await readFile(join(project, 'beat.txt'), 'utf8')).length, after, 'no process of the server tree is still running');
});

// ── writes ask by default; « Toujours » covers one tool, one project, this worker only (H5) ─────
test('by default a file write asks first, and nothing is written before the decision', async t => {
  const { worker, project, send } = await setup(t, [{ tool: { name: 'create_file', args: { path: 'a.txt', content: 'x' } } }, { text: 'fait' }]);
  const r = await send(worker);
  await until(() => r.events.some(e => e.kind === 'permission-request'), 'the write prompt');
  const request = r.events.find(e => e.kind === 'permission-request');
  assert.equal(request.tool, 'create_file');
  assert.equal(request.category, 'write');
  await assert.rejects(stat(join(project, 'a.txt')), 'nothing written before the decision');
  await callWorker(worker, 'permission-decision', { runId: r.runId, requestId: request.requestId, allow: true, always: false });
  await until(() => finished(r.events), 'the approved run');
  r.stop();
  assert.equal(await readFile(join(project, 'a.txt'), 'utf8'), 'x');
});

test('"Toujours" on create_file covers create_file only, for this worker only, and writes no setting', async t => {
  const steps: Step[] = [
    { tool: { name: 'create_file', args: { path: 'a.txt', content: '1' } } }, { text: 'a' },
    { tool: { name: 'create_file', args: { path: 'b.txt', content: '2' } } }, { text: 'b' },
    { tool: { name: 'git_commit', args: { message: 'x' } } }, { text: 'c' },
    { tool: { name: 'create_file', args: { path: 'c.txt', content: '3' } } }, { text: 'd' },
  ];
  const { worker, start, home, project, send } = await setup(t, steps);
  const first = await send(worker);
  await until(() => first.events.some(e => e.kind === 'permission-request'), 'the first prompt');
  const request = first.events.find(e => e.kind === 'permission-request');
  await callWorker(worker, 'permission-decision', { runId: first.runId, requestId: request.requestId, allow: true, always: true });
  await until(() => finished(first.events), 'the first run');
  first.stop();

  const second = await send(worker, 'encore');
  await until(() => finished(second.events), 'the second run');
  second.stop();
  assert.equal(second.events.some(e => e.kind === 'permission-request'), false, 'create_file is remembered in this session');
  assert.equal(await readFile(join(project, 'b.txt'), 'utf8'), '2');

  const commit = await send(worker, 'commite');
  await until(() => commit.events.some(e => e.kind === 'permission-request'), 'the git_commit prompt');
  const commitRequest = commit.events.find(e => e.kind === 'permission-request');
  assert.equal(commitRequest.tool, 'git_commit', '« Toujours » on create_file does not cover git_commit');
  await callWorker(worker, 'permission-decision', { runId: commit.runId, requestId: commitRequest.requestId, allow: false, always: false });
  await until(() => finished(commit.events), 'the refused commit');
  commit.stop();

  const projectConfig = await readFile(join(project, '.openagent', 'config.json'), 'utf8').catch(() => '{}');
  assert.equal(projectConfig.includes('files_ask'), false, 'no project setting was written');
  assert.equal(projectConfig.includes('override_permissions'), false);
  const globalConfig = await readFile(join(home, 'config.json'), 'utf8').catch(() => '{}');
  assert.equal(globalConfig.includes('files_ask'), false, 'nor a global one');

  const fresh = start();
  const fourth = await send(fresh, 'nouvelle session');
  await until(() => fourth.events.some(e => e.kind === 'permission-request'), 'a new prompt after a restart');
  fourth.stop();
  await assert.rejects(stat(join(project, 'c.txt')), 'nothing written without a decision');
});

test('a saved files_ask: false is respected: the write runs without asking', async t => {
  const { worker, project, send } = await setup(t, [{ tool: { name: 'create_file', args: { path: 'a.txt', content: 'x' } } }, { text: 'fait' }]);
  await callWorker(worker, 'save-global-settings', { patch: { files_ask: false } });
  const r = await send(worker);
  await until(() => finished(r.events), 'the run');
  r.stop();
  assert.equal(r.events.some(e => e.kind === 'permission-request'), false);
  assert.equal(await readFile(join(project, 'a.txt'), 'utf8'), 'x');
});

test('the prompt lists exactly the tools sent, states the mode (ask, plan) and, on Windows, the shell', async t => {
  const { worker, bodies, send } = await setup(t);
  for (const mode of ['ask', 'plan', 'auto']) {
    await callWorker(worker, 'save-global-settings', { patch: { agent_mode: mode } });
    const r = await send(worker);
    await until(() => finished(r.events), `the ${mode} run`);
    r.stop();
    const body = bodies.at(-1);
    const system = body.messages[0].content as string;
    const listed = /Outils disponibles : ([^.]*)\./.exec(system)?.[1].split(', ').sort();
    assert.deepEqual(listed, body.tools.map((tool: any) => tool.function.name).sort(), `${mode}: the prompt lists exactly the tools sent`);
    assert.equal(system.includes('Mode question : réponds et explique sans rien modifier.'), mode === 'ask');
    assert.equal(system.includes("Mode plan : produis un plan détaillé, étape par étape, sans rien modifier ; l'utilisateur passera en mode agent pour l'appliquer."), mode === 'plan');
    assert.equal(system.includes('passent par cmd.exe'), mode === 'auto' && process.platform === 'win32');
    if (mode !== 'auto') for (const unsent of ['create_file', 'run_command', 'save_memory', 'git_commit']) assert.equal(system.includes(unsent), false, `${mode}: ${unsent} is not offered, so not named`);
  }
});

// ── row 6: a saved tool result keeps its card (2026-10-05) ──────────────────────────
test('a saved tool result keeps its tool name and category, and the next request sends neither', async t => {
  const { worker, project, bodies, send } = await setup(t, [{ tool: { name: 'list_dir', args: { path: '.' } } }, { text: 'vu' }]);
  const r = await send(worker);
  await until(() => finished(r.events), 'the run');
  r.stop();
  const live = r.events.find(e => e.kind === 'message' && e.message.role === 'tool').message;
  assert.equal(live.name, 'list_dir');
  assert.equal(live.category, 'read');
  const saved = (await callWorker(worker, 'messages', { folder: project, branchId: 'main' })).find((m: any) => m.role === 'tool');
  assert.equal(saved.name, 'list_dir');
  assert.equal(saved.category, 'read');
  const sent = bodies[1].messages.filter((m: any) => m.role === 'tool');
  assert.equal(sent.length, 1);
  assert.deepEqual(Object.keys(sent[0]).sort(), ['content', 'role', 'tool_call_id']);
});

// ── row 18: search_ask (2026-10-05) ──────────────────────────────────────────────
// fetch_url to the loopback is refused by the SSRF policy only WHEN IT RUNS: that error proves the tool ran, and no
// packet leaves the machine.
test('search_ask: true asks before a network tool runs — refused, it never runs; approved, it runs — and false (the default) runs it without asking', async t => {
  const fetch: Step = { tool: { name: 'fetch_url', args: { url: 'http://127.0.0.1:9/page' } } };
  const { worker, project, send } = await setup(t, [fetch, { text: 'a' }, fetch, { text: 'b' }, fetch, { text: 'c' }]);
  const RAN = 'Erreur : Adresse réseau interne ou privée refusée';
  const lastTool = async () => (await callWorker(worker, 'messages', { folder: project, branchId: 'main' })).filter((m: any) => m.role === 'tool').at(-1);

  const byDefault = await send(worker);
  await until(() => finished(byDefault.events), 'the default run');
  byDefault.stop();
  assert.equal(byDefault.events.some(e => e.kind === 'permission-request'), false, 'search_ask is false by default: no prompt');
  assert.ok(byDefault.events.some(e => e.kind === 'tool-start' && e.tool === 'fetch_url'));
  assert.equal((await lastTool()).content, RAN);

  await callWorker(worker, 'save-global-settings', { patch: { search_ask: true } });
  const refused = await send(worker, 'refuse');
  await until(() => refused.events.some(e => e.kind === 'permission-request'), 'the network prompt');
  const request = refused.events.find(e => e.kind === 'permission-request');
  assert.equal(request.tool, 'fetch_url');
  assert.equal(request.category, 'network');
  assert.equal(refused.events.some(e => e.kind === 'tool-start'), false, 'not run before the decision');
  await callWorker(worker, 'permission-decision', { runId: refused.runId, requestId: request.requestId, allow: false, always: false });
  await until(() => finished(refused.events), 'the refused run');
  refused.stop();
  assert.equal(refused.events.some(e => e.kind === 'tool-start'), false, 'a refused network tool never runs');
  assert.equal((await lastTool()).content, 'Erreur : Exécution refusée par les permissions');

  const approved = await send(worker, 'accepte');
  await until(() => approved.events.some(e => e.kind === 'permission-request'), 'the second network prompt');
  const second = approved.events.find(e => e.kind === 'permission-request');
  assert.equal(approved.events.some(e => e.kind === 'tool-start'), false, 'not run before the decision');
  await callWorker(worker, 'permission-decision', { runId: approved.runId, requestId: second.requestId, allow: true, always: false });
  await until(() => finished(approved.events), 'the approved run');
  approved.stop();
  assert.ok(approved.events.some(e => e.kind === 'tool-start' && e.tool === 'fetch_url'), 'approved: it runs');
  assert.equal((await lastTool()).content, RAN);
});

test('two listings in a row offer the same tools in the same order', async t => {
  const { worker, bodies, send, home, project } = await setup(t);
  // Two global plugins, the first file's tools not in name order: the order must come from the files, every time.
  await mkdir(join(home, 'tools'), { recursive: true });
  await writeFile(join(home, 'tools', 'zeta.mjs'), `export function getTools() { return [{ name: 'zeta_tool', description: 'z', category: 'read', properties: {}, execute: async () => 'z' }, { name: 'beta_tool', description: 'b', category: 'read', properties: {}, execute: async () => 'b' }]; }`);
  await writeFile(join(home, 'tools', 'alpha.mjs'), `export function getTools() { return [{ name: 'alpha_tool', description: 'a', category: 'read', properties: {}, execute: async () => 'a' }]; }`);
  const first = await callWorker(worker, 'plugin-list', { folder: project });
  const second = await callWorker(worker, 'plugin-list', { folder: project });
  assert.deepEqual(first.tools, ['alpha_tool', 'zeta_tool', 'beta_tool']);
  assert.deepEqual(second.tools, first.tools);
  // What a turn sends: the same names in the same order, turn after turn (the head of the prompt stays the same).
  const r1 = await send(worker);
  await until(() => finished(r1.events), 'the first run');
  r1.stop();
  const r2 = await send(worker);
  await until(() => finished(r2.events), 'the second run');
  r2.stop();
  const names = (body: any) => body.tools.map((tool: any) => tool.function.name);
  assert.ok(names(bodies[0]).includes('alpha_tool'), names(bodies[0]).join(', '));
  assert.deepEqual(names(bodies[1]), names(bodies[0]));
});
