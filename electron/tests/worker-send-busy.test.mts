// Task 7 carry items 9 and 10: a send is refused, in French, while a turn is already running or reserved in the SAME
// folder (the second turn would start from the same saved history and the last to end would overwrite the other), and
// a send or a compaction is refused while the data home is moving, and after a successful move until the restart
// (they would load the engine and write the turn log into the home being moved). Another folder is not concerned.
// The model is the test seam's scripted client against a local server that never answers: no engine is loaded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { TEST_PROVIDER_MODULE } from './support/test-model-provider.mts';
import { callWorker, recordAgentEvents } from './support/worker-events.mts';
import { removeAtEnd, terminateAtEnd } from './teardown.mts';

const WORKER = fileURLToPath(new URL('../worker.mjs', import.meta.url));

type T = { after(fn: () => unknown): void };

/** A worker on a temp home, two project folders, and a model server that never answers (a turn runs until stopped). */
async function setup(t: T, testReplacement: Record<string, unknown> = {}) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-send-busy-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const folder = join(root, 'projet');
  const other = join(root, 'autre');
  await Promise.all([mkdir(home), mkdir(folder), mkdir(other)]);
  const held = new Set<ServerResponse>();
  const server = createServer((request, response) => { request.resume(); held.add(response); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>(resolve => { for (const response of held) response.destroy(); server.closeAllConnections(); server.close(() => resolve()); }));
  const testModel = { base_url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1` };
  const worker = new Worker(WORKER, {
    env: { ...process.env, OPENAGENT_HOME: home },
    workerData: { testProviderModule: TEST_PROVIDER_MODULE, testReplacement },
  });
  terminateAtEnd(t, worker);
  return { root, home, folder, other, testModel, worker };
}

const SAME_FOLDER = /Un message est déjà en cours dans ce dossier/;

test('worker send: a second send in the same folder is refused while the first is reserved and while it runs; another folder is not concerned; accepted once it ended', { timeout: 120_000 }, async t => {
  const { folder, other, testModel, worker } = await setup(t, { sendDelayMs: 1500 });
  const rec = recordAgentEvents(worker);
  const first = callWorker(worker, 'send', { folder, branchId: 'main', text: 'Premier', testModel });
  await new Promise(resolve => setTimeout(resolve, 300));
  await assert.rejects(callWorker(worker, 'send', { folder, branchId: 'main', text: 'Second', testModel }), SAME_FOLDER, 'refused while the first is reserved');
  const { runId } = await first;
  await assert.rejects(callWorker(worker, 'send', { folder, branchId: 'main', text: 'Second', testModel }), SAME_FOLDER, 'refused while the first runs');
  await assert.rejects(callWorker(worker, 'send', { folder, branchId: 'autre', text: 'Second', testModel }), SAME_FOLDER, 'another branch of the same folder writes the same folder too');

  const elsewhere = await callWorker(worker, 'send', { folder: other, branchId: 'main', text: 'Ailleurs', testModel });
  assert.ok(elsewhere.runId, 'a send in another folder is accepted');

  await callWorker(worker, 'stop', { runId });
  await rec.until(runId, { timeoutMs: 60_000 });
  const again = await callWorker(worker, 'send', { folder, branchId: 'main', text: 'Après', testModel });
  assert.ok(again.runId, 'accepted once the first turn ended');
  for (const id of [elsewhere.runId, again.runId]) {
    await callWorker(worker, 'stop', { runId: id });
    await rec.until(id, { timeoutMs: 60_000 });
  }
  rec.stop();
  // Only the accepted turns were saved: the refused ones left nothing in the history.
  const saved = await callWorker(worker, 'messages', { folder, branchId: 'main' });
  assert.deepEqual(saved.filter((m: any) => m.role === 'user').map((m: any) => m.content), ['Premier', 'Après']);
});

test('worker compact: refused while a send is reserved in the same folder', { timeout: 120_000 }, async t => {
  const { folder, testModel, worker } = await setup(t, { sendDelayMs: 1500 });
  const rec = recordAgentEvents(worker);
  const sending = callWorker(worker, 'send', { folder, branchId: 'main', text: 'Premier', testModel });
  await new Promise(resolve => setTimeout(resolve, 300));
  await assert.rejects(callWorker(worker, 'compact', { folder, branchId: 'main', testModel }), /Un message est en cours dans ce dossier/);
  const { runId } = await sending;
  await callWorker(worker, 'stop', { runId });
  await rec.until(runId, { timeoutMs: 60_000 });
  rec.stop();
});

test('worker send and compact: refused while the data home is moving, nothing written in the old home', { timeout: 120_000 }, async t => {
  const { root, home, folder, testModel, worker } = await setup(t, { migrateDelayMs: 2000 });
  const newDir = join(root, 'deplace');
  const moving = callWorker(worker, 'migrate-data-dir', { newDir });
  await new Promise(resolve => setTimeout(resolve, 500));
  await assert.rejects(callWorker(worker, 'send', { folder, branchId: 'main', text: 'Bonjour', testModel }), /dossier de données est en cours de déplacement/);
  await assert.rejects(callWorker(worker, 'compact', { folder, branchId: 'main', testModel }), /dossier de données est en cours de déplacement/);
  assert.deepEqual((await moving).errors, []);
  assert.deepEqual(readdirSync(home), ['redirect.json'], 'the old home keeps the pointer only: no turn log, no history');
});

test('worker send and compact: refused after a successful move until the restart, nothing written in either home', { timeout: 120_000 }, async t => {
  const { root, home, folder, testModel, worker } = await setup(t);
  const newDir = join(root, 'deplace');
  assert.deepEqual((await callWorker(worker, 'migrate-data-dir', { newDir })).errors, []);
  const before = readdirSync(newDir).sort();
  await assert.rejects(callWorker(worker, 'send', { folder, branchId: 'main', text: 'Bonjour', testModel }), /redémarre openagent/);
  await assert.rejects(callWorker(worker, 'compact', { folder, branchId: 'main', testModel }), /redémarre openagent/);
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.deepEqual(readdirSync(home), ['redirect.json'], 'nothing in the old home');
  assert.deepEqual(readdirSync(newDir).sort(), before, 'nothing new in the new home either');
  assert.equal(existsSync(join(folder, '.openagent')), false);
});
