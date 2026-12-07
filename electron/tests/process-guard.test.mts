import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import test, { type TestContext } from 'node:test';

const require = createRequire(import.meta.url);
const { recordProcessError, installProcessGuards, PROCESS_ERROR_LOG, MAX_LINES } = require('../core/process-guard.cjs');

async function home(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'openagent-guard-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
const lines = async (dir: string) => (await readFile(join(dir, PROCESS_ERROR_LOG), 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l));
const settle = () => new Promise(resolve => setTimeout(resolve, 100));

test('an error is written with its date, kind, message and stack, and nothing else', async t => {
  const dir = await home(t);
  assert.equal(await recordProcessError(dir, 'uncaughtException', new Error('boom'), new Date('2026-12-07T10:00:00Z')), true);
  const [line] = await lines(dir);
  assert.deepEqual(Object.keys(line).sort(), ['at', 'kind', 'message', 'stack']);
  assert.equal(line.at, '2026-12-07T10:00:00.000Z');
  assert.equal(line.kind, 'uncaughtException');
  assert.equal(line.message, 'boom');
  assert.match(line.stack, /boom/);
});

test('a rejection with a plain value is written too, and the file keeps its last lines only', async t => {
  const dir = await home(t);
  await recordProcessError(dir, 'unhandledRejection', 'just a string');
  assert.equal((await lines(dir))[0].message, 'just a string');
  for (let i = 0; i < MAX_LINES + 20; i++) await recordProcessError(dir, 'unhandledRejection', `n${i}`);
  const kept = await lines(dir);
  assert.equal(kept.length, MAX_LINES);
  assert.equal(kept.at(-1).message, `n${MAX_LINES + 19}`);
});

test('an unknown data folder is no reason to throw: the guard returns false', async () => {
  assert.equal(await recordProcessError(undefined, 'uncaughtException', new Error('x')), false);
  assert.equal(await recordProcessError('', 'uncaughtException', new Error('x')), false);
});

test('the listeners log, record, announce once, and come off when asked', async t => {
  const dir = await home(t);
  const proc = new EventEmitter();
  const logged: string[] = [];
  const announced: string[] = [];
  const off = installProcessGuards({ proc, dataHome: () => dir, onFirst: (kind: string, message: string) => announced.push(`${kind}:${message}`), log: (line: string) => logged.push(line) });
  proc.emit('uncaughtException', new Error('first'));
  proc.emit('unhandledRejection', new Error('second'));
  await settle();
  assert.deepEqual(announced, ['uncaughtException:first'], 'announced once, for the first error only');
  assert.equal(logged.length, 2);
  assert.deepEqual((await lines(dir)).map(l => l.message), ['first', 'second']);
  off();
  assert.equal(proc.listenerCount('uncaughtException'), 0);
  assert.equal(proc.listenerCount('unhandledRejection'), 0);
});

test('a failing announcement does not raise a second error', async t => {
  const dir = await home(t);
  const proc = new EventEmitter();
  installProcessGuards({ proc, dataHome: dir, onFirst: () => { throw new Error('page gone'); }, log: () => {} });
  assert.doesNotThrow(() => proc.emit('uncaughtException', new Error('x')));
  await settle();
});

test('the real process: an error nobody catches ends up in the journal, then the process exits as before', async t => {
  const dir = await home(t);
  const { execFile } = await import('node:child_process');
  const script = `const { installProcessGuards } = require(${JSON.stringify(require.resolve('../core/process-guard.cjs'))});
    installProcessGuards({ dataHome: ${JSON.stringify(dir)}, log: () => {} });
    Promise.reject(new Error('real rejection'));
    setTimeout(() => {}, 300);`;
  await new Promise<void>(resolve => execFile(process.execPath, ['-e', script], () => resolve()));
  await settle();
  assert.ok((await lines(dir)).some(l => l.message === 'real rejection' && l.kind === 'unhandledRejection'));
});
