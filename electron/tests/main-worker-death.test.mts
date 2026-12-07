// C4 (audit 2026-12-05): the worker's thread dying on its own was neither logged nor announced, and `backend` stayed
// set — every later action ended in « Délai IPC dépassé ». main.cjs is required as a library: its helpers run, the
// Electron app does not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const main = createRequire(import.meta.url)('../main.cjs');

function deps(overrides: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const events: any[] = [];
  const lines: string[] = [];
  const sleeps: number[] = [];
  let release!: () => void;
  const cleanUp = new Promise<void>(resolve => { release = resolve; });
  return {
    calls, events, lines, sleeps, release,
    options: {
      code: 1,
      error: new Error('Cannot read properties of undefined'),
      cleanUp,
      quitting: false,
      state: { restarts: 0 },
      delays: [1000, 5000],
      sleep: async (ms: number) => { sleeps.push(ms); },
      restart: () => { calls.push('restart'); },
      notify: (event: any) => { events.push(event); },
      log: (line: string) => { lines.push(line); },
      ...overrides,
    },
  };
}

test('C4: a worker that dies is logged with its code and cause, the page is told, and it restarts once its servers are cleaned up', async () => {
  const d = deps();
  const done = main.afterWorkerDeath(d.options);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(d.lines.length, 1);
  assert.match(d.lines[0], /code 1/);
  assert.match(d.lines[0], /Cannot read properties of undefined/);
  assert.equal(d.events.length, 1);
  assert.equal(d.events[0].event, 'backend-stopped');
  assert.equal(d.events[0].restarting, true);
  assert.match(d.events[0].message, /redémarre/);
  assert.deepEqual(d.calls, [], 'not before the clean-up of what it left');
  d.release();
  await done;
  assert.deepEqual(d.calls, ['restart']);
  assert.equal(d.options.state.restarts, 1);
  assert.deepEqual(d.sleeps, [1000]);
});

test('C4: restarts back off (1 s, then 5 s) and stop once the attempts are used: the page is told to restart the app', async () => {
  const d = deps();
  d.release();
  await main.afterWorkerDeath(d.options);
  await main.afterWorkerDeath(d.options);
  assert.deepEqual(d.sleeps, [1000, 5000]);
  assert.deepEqual(d.calls, ['restart', 'restart']);
  await main.afterWorkerDeath(d.options);
  assert.deepEqual(d.calls, ['restart', 'restart'], 'no third restart');
  assert.equal(d.events[2].restarting, false);
  assert.match(d.events[2].message, /redémarre openagent/);
  assert.match(d.lines[2], /pas de nouvelle relance/);
});

test('C4: a death while the app quits is logged, never restarted', async () => {
  const d = deps({ quitting: true });
  d.release();
  await main.afterWorkerDeath(d.options);
  assert.deepEqual(d.calls, []);
  assert.equal(d.lines.length, 1);
});

test('C4: once the worker is gone, a request is refused at once with a clear message, never left to time out', async () => {
  await assert.rejects(main.handleBackendRequest({ sender: undefined }, { op: 'list_folders', payload: {} }), /moteur de l’app ne répond plus/);
});

test('C4: main wires the death handling on the worker’s own exit only', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../main.cjs', import.meta.url), 'utf8');
  assert.match(source, /const unexpected = backend === started;/);
  assert.match(source, /if \(unexpected\) backend = undefined;/);
  assert.match(source, /if \(unexpected\) void afterWorkerDeath\(/);
});
