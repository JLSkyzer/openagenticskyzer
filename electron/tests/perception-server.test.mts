// The llama-server wrapper (perception, Task 7), driven against tests/support/fake-llama-server.mjs run by
// process.execPath: no real llama-server and no model is ever launched. Every test stops what it started in t.after,
// whatever its assertions did, and a fake that outlives its test is killed there only after its identity is checked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { START_TOLERANCE_MS, describeProcess, killRecordedServers, serverRecordFile } from '../core/perception-orphans.cjs';
import {
  ANSWER_FAILED, ANSWER_TOO_LONG, LOAD_TOO_LONG, PerceptionServer, SERVER_EXITED, serverArgs, serverEnv,
  stopAllPerceptionServers, type StartOptions,
} from '../core/perception-server.mts';
import { removeAtEnd } from './teardown.mts';

type T = { after(fn: () => unknown): void; diagnostic?(m: string): void };

const FAKE = fileURLToPath(new URL('./support/fake-llama-server.mjs', import.meta.url));
const LAUNCH = { command: process.execPath, args: [FAKE], cwd: dirname(FAKE) };
const FAKE_VARS = ['FAKE_LLAMA_MODE', 'FAKE_LLAMA_LOAD_MS', 'FAKE_LLAMA_RECORD', 'FAKE_LLAMA_REPLY', 'FAKE_LLAMA_SLOW_MS', 'FAKE_LLAMA_MAX_LIFE_MS'];

function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}

async function goneWithin(pid: number, ms = 5000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (!alive(pid)) return true;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  return !alive(pid);
}

interface Rec { kind: string; pid: number; createdAt?: number; host?: string; port?: number; argv?: string[]; keyIsHex64?: boolean; body?: unknown }
async function records(file: string): Promise<Rec[]> {
  try { return (await readFile(file, 'utf8')).split('\n').filter(Boolean).map(line => JSON.parse(line)); }
  catch { return []; }
}

interface Setup { dir: string; recordFile: string; fakeRecord: string; logs: string[]; options(extra?: Partial<StartOptions>): StartOptions }

/**
 * A temp dir, the fake's variables set for this test only, and a teardown that stops every server and then kills
 * any fake the record names that is still alive — after checking its path and creation time (never another program).
 */
async function setup(t: T, vars: Record<string, string> = {}): Promise<Setup> {
  const dir = await mkdtemp(join(tmpdir(), 'oa-perception-server-'));
  const fakeRecord = join(dir, 'fake.jsonl');
  const saved = Object.fromEntries(FAKE_VARS.map(name => [name, process.env[name]]));
  for (const name of FAKE_VARS) delete process.env[name];
  Object.assign(process.env, { FAKE_LLAMA_RECORD: fakeRecord, FAKE_LLAMA_MAX_LIFE_MS: '60000' }, vars);
  t.after(async () => {
    await stopAllPerceptionServers();
    // The same identity rule as killRecordedServer: a pid is a fake of this test only when the process now holding
    // it runs process.execPath AND was created when that fake was (its own createdAt in the record). A fake that
    // exited by itself may have had its pid reused by any other node.exe on this machine; that one is left alone.
    const fakes = new Map((await records(fakeRecord)).map(entry => [entry.pid, entry.createdAt]));
    for (const [pid, createdAt] of fakes) {
      if (!alive(pid)) continue;
      const found = await describeProcess(pid);
      const ours = typeof found?.path === 'string' && found.path.toLowerCase() === process.execPath.toLowerCase()
        && typeof found.createdAt === 'number' && typeof createdAt === 'number'
        && Math.abs(found.createdAt - createdAt) <= START_TOLERANCE_MS;
      if (!ours) continue;
      process.kill(pid);
      if (t.diagnostic) t.diagnostic(`a fake server outlived its test and was killed: ${pid}`);
    }
    for (const name of FAKE_VARS) {
      if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name];
    }
  });
  removeAtEnd(t, dir); // registered after: the processes are gone before the dir is removed
  const logs: string[] = [];
  // As the worker names it: one record file per launch in perception/servers/.
  const recordFile = serverRecordFile(join(dir, 'perception', 'servers'));
  return {
    dir, recordFile, fakeRecord, logs,
    options: extra => ({
      launch: LAUNCH, model: join(dir, 'model.gguf'), mmproj: join(dir, 'mmproj.gguf'), imageTokens: 280,
      recordFile, onLog: line => logs.push(line), ...extra,
    }),
  };
}

test('serverArgs is exactly the pinned list', () => {
  assert.deepEqual(serverArgs({ model: 'C:\\m\\model.gguf', mmproj: 'C:\\m\\mmproj.gguf', port: 51234, imageTokens: 560 }), [
    '-m', 'C:\\m\\model.gguf', '--mmproj', 'C:\\m\\mmproj.gguf', '-c', '12288', '-b', '4096', '-ub', '4096',
    '--image-min-tokens', '560', '--image-max-tokens', '560', '--host', '127.0.0.1', '--port', '51234',
    '--no-webui', '-np', '1',
  ]);
});

test('serverEnv drops every LLAMA_ variable and sets LLAMA_API_KEY', () => {
  const base = { PATH: 'p', LLAMA_ARG_HOST: '0.0.0.0', llama_arg_port: '80', Llama_Api_Key: 'old', LLAMA_API_KEY: 'older', FAKE_LLAMA_MODE: 'x', MY_LLAMA: 'kept' };
  const env = serverEnv(base, 'k'.repeat(64));
  assert.deepEqual(env, { PATH: 'p', FAKE_LLAMA_MODE: 'x', MY_LLAMA: 'kept', LLAMA_API_KEY: 'k'.repeat(64) });
  assert.equal(base.LLAMA_ARG_HOST, '0.0.0.0', 'the base is not modified');
});

test('start waits for health, binds 127.0.0.1 only, and ask returns the reply with the bearer key', async t => {
  const s = await setup(t, { FAKE_LLAMA_LOAD_MS: '700', FAKE_LLAMA_REPLY: 'un chat roux' });
  const began = Date.now();
  const server = await PerceptionServer.start(s.options());
  t.after(() => server.stop());
  assert.ok(Date.now() - began >= 600, 'start returned only once /health said 200');

  const [start] = (await records(s.fakeRecord)).filter(entry => entry.kind === 'start');
  assert.equal(start.pid, server.pid);
  assert.equal(start.host, '127.0.0.1');
  assert.ok(s.logs.includes(`listening on 127.0.0.1:${start.port}`), s.logs.join('\n'));
  assert.deepEqual(start.argv!.slice(start.argv!.indexOf('--host'), start.argv!.indexOf('--host') + 2), ['--host', '127.0.0.1']);
  assert.equal(start.keyIsHex64, true, 'LLAMA_API_KEY is 32 random bytes in hex');
  // The teardown's identity rule can recognise a live fake: the system's creation time matches the fake's own.
  if (process.platform === 'win32') {
    const found = await describeProcess(server.pid);
    assert.ok(found?.createdAt != null && Math.abs(found.createdAt - start.createdAt!) <= 2000, `${found?.createdAt} vs ${start.createdAt}`);
  }

  // The key is required: without it the server answers 401.
  const anonymous = await fetch(`http://127.0.0.1:${start.port}/health`);
  assert.equal(anonymous.status, 401);
  await anonymous.arrayBuffer();

  const body = { messages: [{ role: 'user', content: [{ type: 'text', text: 'Que vois-tu ?' }, { type: 'image_url', image_url: { url: `data:image/png;base64,${'A'.repeat(100)}` } }] }], max_tokens: 64 };
  const answer = await server.ask(body);
  assert.deepEqual(answer, { content: 'un chat roux', finish: 'stop' });
  const [request] = (await records(s.fakeRecord)).filter(entry => entry.kind === 'request');
  assert.deepEqual(request.body, { ...body, messages: [{ role: 'user', content: [{ type: 'text', text: 'Que vois-tu ?' }, { type: 'image_url', image_url: { url: { length: 122, head: 'data:image/png;b' } } }] }] });
});

test('the key appears in no argument and no log line', async t => {
  const s = await setup(t);
  const server = await PerceptionServer.start(s.options());
  t.after(() => server.stop());
  const [start] = (await records(s.fakeRecord)).filter(entry => entry.kind === 'start');
  assert.equal(start.keyIsHex64, true);
  assert.ok(!start.argv!.some(value => /[0-9a-f]{64}/.test(value)), `no argument holds the key: ${start.argv!.join(' ')}`);
  // The fake prints the key on stderr: the wrapper must have masked that very line.
  assert.ok(s.logs.includes('auth key: [masqué]'), s.logs.join('\n'));
  assert.ok(!s.logs.some(line => /[0-9a-f]{64}/.test(line)), s.logs.join('\n'));
});

test('exit-at-start → SERVER_EXITED alone: the program’s lines (which may hold the user’s paths) go to the log only', async t => {
  const s = await setup(t, { FAKE_LLAMA_MODE: 'exit-at-start' });
  const error: Error = await PerceptionServer.start(s.options()).then(() => assert.fail('started'), e => e);
  // The message becomes a report's text, saved in the conversation and sent to the chat model.
  assert.equal(error.message, SERVER_EXITED);
  for (const line of ['line 2', 'line 3', 'line 7']) assert.ok(s.logs.includes(line), s.logs.join('\n'));
  assert.ok(!s.logs.some(line => /[0-9a-f]{64}/.test(line)));
  assert.equal(existsSync(s.recordFile), false, 'no record left');
});

test('a spawn that fails says SERVER_EXITED alone, its error in the log', async t => {
  const s = await setup(t);
  const missing = join(s.dir, 'absent', 'llama-server.exe');
  const error: Error = await PerceptionServer.start(s.options({ launch: { command: missing, args: [], cwd: s.dir } })).then(() => assert.fail('started'), e => e);
  assert.equal(error.message, SERVER_EXITED);
  assert.ok(s.logs.some(line => line.includes('ENOENT')), s.logs.join('\n'));
});

test('a stop that does not see the process exit keeps its record, for the next start to handle', { timeout: 60_000 }, async t => {
  const s = await setup(t);
  const server = await PerceptionServer.start(s.options());
  const real = server.pid;
  t.after(async () => {
    // The real fake, left running by this test: killed here (it is ours: this test just started it), its record cleared.
    try { process.kill(real); } catch { /* already gone */ }
    await goneWithin(real);
  });
  // A process the kill cannot end, as seen by the server: an odd pid exists neither on Windows (multiples of 4) nor
  // elsewhere (above pid_max), so taskkill/kill fail and it never exits.
  const unkillable = 2_147_483_645;
  const stand = { pid: unkillable, exitCode: null, signalCode: null, kill: () => true, once: () => stand, on: () => stand };
  (server as any).child = stand;
  await writeFile(s.recordFile, `${JSON.stringify({ pid: unkillable, exe: process.execPath, startedAt: Date.now() })}\n`);
  await server.stop();
  assert.equal(existsSync(s.recordFile), true, 'the record of a process still running stays');
  assert.equal(server.running, false, 'a stopped server answers nothing more');
});

test('never-healthy → LOAD_TOO_LONG and the process is gone', async t => {
  const s = await setup(t, { FAKE_LLAMA_MODE: 'never-healthy' });
  const error: Error = await PerceptionServer.start(s.options({ loadTimeoutMs: 1500 })).then(() => assert.fail('started'), e => e);
  assert.equal(error.message, LOAD_TOO_LONG);
  const [start] = (await records(s.fakeRecord)).filter(entry => entry.kind === 'start');
  assert.ok(start, 'the fake did start');
  assert.equal(await goneWithin(start.pid), true, 'the fake was killed');
  assert.equal(existsSync(s.recordFile), false, 'no record left');
});

test('slow-answer → ANSWER_TOO_LONG', async t => {
  const s = await setup(t, { FAKE_LLAMA_MODE: 'slow-answer' });
  const server = await PerceptionServer.start(s.options({ answerTimeoutMs: 800 }));
  t.after(() => server.stop());
  const error: Error = await server.ask({ messages: [] }).then(() => assert.fail('answered'), e => e);
  assert.equal(error.message, ANSWER_TOO_LONG);
  assert.equal(await goneWithin(server.pid), true, 'a server that answers too slowly is stopped');
  assert.equal(existsSync(s.recordFile), false);
});

test('http-500 → ANSWER_FAILED', async t => {
  const s = await setup(t, { FAKE_LLAMA_MODE: 'http-500' });
  const server = await PerceptionServer.start(s.options());
  t.after(() => server.stop());
  const error: Error = await server.ask({ messages: [] }).then(() => assert.fail('answered'), e => e);
  assert.ok(error.message.startsWith(ANSWER_FAILED), error.message);
});

test('bind-error-once → started on another port', async t => {
  const s = await setup(t, { FAKE_LLAMA_MODE: 'bind-error-once' });
  const server = await PerceptionServer.start(s.options());
  t.after(() => server.stop());
  const entries = await records(s.fakeRecord);
  const failed = entries.find(entry => entry.kind === 'bind-error');
  const start = entries.find(entry => entry.kind === 'start');
  assert.ok(failed && start, JSON.stringify(entries));
  assert.notEqual(start.port, failed.port);
  assert.notEqual(start.pid, failed.pid);
  assert.equal(start.pid, server.pid);
  assert.equal((await server.ask({ messages: [] })).content, 'fake reply');
});

test('an abort during the load kills the process, rejects with an AbortError and leaves no record file', async t => {
  const s = await setup(t, { FAKE_LLAMA_LOAD_MS: '30000' });
  const controller = new AbortController();
  let pid = 0;
  const started = PerceptionServer.start(s.options({
    onLog: line => {
      s.logs.push(line);
      const ready = /^ready (\d+)$/.exec(line);
      if (ready) { pid = Number(ready[1]); setTimeout(() => controller.abort(), 300); }
    },
  }), controller.signal);
  const error: Error = await started.then(() => assert.fail('started'), e => e);
  assert.equal(error.name, 'AbortError');
  assert.ok(pid > 0, 'the fake was running when the abort came');
  assert.equal(await goneWithin(pid), true, 'the fake was killed');
  assert.equal(existsSync(s.recordFile), false, 'no record left');
});

test('stop is idempotent and clears the record', async t => {
  const s = await setup(t);
  const server = await PerceptionServer.start(s.options());
  t.after(() => server.stop());
  const record = JSON.parse(await readFile(s.recordFile, 'utf8'));
  assert.equal(record.pid, server.pid);
  assert.equal(record.exe.toLowerCase(), process.execPath.toLowerCase());
  assert.ok(Math.abs(record.startedAt - Date.now()) < 30_000);

  await Promise.all([server.stop(), server.stop()]);
  await server.stop();
  assert.equal(await goneWithin(server.pid), true);
  assert.equal(existsSync(s.recordFile), false);
  const error: Error = await server.ask({ messages: [] }).then(() => assert.fail('answered'), e => e);
  assert.ok(error.message.startsWith(ANSWER_FAILED), error.message);
});

test('stopAllPerceptionServers ends every live server', async t => {
  const s = await setup(t);
  const first = await PerceptionServer.start(s.options());
  const second = await PerceptionServer.start(s.options({ recordFile: join(s.dir, 'other', 'server.json') }));
  t.after(() => Promise.all([first.stop(), second.stop()]));
  assert.notEqual(first.pid, second.pid);
  await stopAllPerceptionServers();
  assert.equal(await goneWithin(first.pid), true);
  assert.equal(await goneWithin(second.pid), true);
  assert.equal(existsSync(s.recordFile), false);
  assert.equal(existsSync(join(s.dir, 'other', 'server.json')), false);
});

test('two servers alive at once (two folders) leave two records; killRecordedServers ends both after a crash', async t => {
  const s = await setup(t);
  const servers = join(s.dir, 'perception', 'servers');
  const first = await PerceptionServer.start(s.options({ recordFile: serverRecordFile(servers) }));
  const second = await PerceptionServer.start(s.options({ recordFile: serverRecordFile(servers) }));
  t.after(() => Promise.all([first.stop(), second.stop()]));
  const recorded = await Promise.all((await readdir(servers)).map(async name => JSON.parse(await readFile(join(servers, name), 'utf8')).pid));
  assert.deepEqual(recorded.sort(), [first.pid, second.pid].sort(), 'one record each: the second never overwrote the first');
  // As the next start (or main, at the worker's death) would after a crash: both are ours, both are killed.
  const results = await killRecordedServers(servers);
  assert.deepEqual(results.map(entry => entry.result), ['killed', 'killed']);
  assert.equal(await goneWithin(first.pid), true);
  assert.equal(await goneWithin(second.pid), true);
  assert.deepEqual(await readdir(servers), []);
});

test('each server removes only its own record', async t => {
  const s = await setup(t);
  const servers = join(s.dir, 'perception', 'servers');
  const firstFile = serverRecordFile(servers);
  const secondFile = serverRecordFile(servers);
  const first = await PerceptionServer.start(s.options({ recordFile: firstFile }));
  const second = await PerceptionServer.start(s.options({ recordFile: secondFile }));
  t.after(() => Promise.all([first.stop(), second.stop()]));
  await first.stop();
  assert.equal(existsSync(firstFile), false);
  assert.equal(JSON.parse(await readFile(secondFile, 'utf8')).pid, second.pid, 'the other folder’s record stays');
  await second.stop();
  assert.deepEqual(await readdir(servers), []);
});
