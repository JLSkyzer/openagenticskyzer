// Lot C of the 2026-12-05 audit: the worker protects the user's data. A real worker on a temp home (OPENAGENT_HOME),
// the test seam's scripted chat model on a loopback server: no engine is loaded, nothing leaves the machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { TEST_PROVIDER_MODULE } from './support/test-model-provider.mts';
import { callWorker, recordAgentEvents } from './support/worker-events.mts';
import { removeAtEnd, terminateAtEnd } from './teardown.mts';

const WORKER = fileURLToPath(new URL('../worker.mjs', import.meta.url));
type T = { after(fn: () => unknown): void };

/** A worker on a temp home with one project folder, and a scripted chat model that answers `reply` at once. */
async function setup(t: T, reply = 'réponse') {
  const root = await mkdtemp(join(tmpdir(), 'openagent-data-protection-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const folder = join(root, 'projet');
  await Promise.all([mkdir(home), mkdir(folder)]);
  const server = createServer((request, response) => {
    request.resume();
    request.on('end', () => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: reply }, finish_reason: 'stop' }] }));
    });
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()); }));
  const testModel = { base_url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, model: 'm' };
  const start = () => terminateAtEnd(t, new Worker(WORKER, {
    env: { ...process.env, OPENAGENT_HOME: home },
    workerData: { testProviderModule: TEST_PROVIDER_MODULE },
  }));
  return { root, home, folder, testModel, start };
}

/** Sends `text` and waits for the end of the turn: its events. */
async function sendAndWait(worker: Worker, folder: string, testModel: unknown, text = 'Bonjour') {
  const rec = recordAgentEvents(worker);
  const { runId } = await callWorker(worker, 'send', { folder, branchId: 'main', text, testModel });
  const events = await rec.until(runId, { timeoutMs: 60_000 });
  rec.stop();
  return events;
}

test('C2: a send dates its project as used now in the folder history, without a new activation', { timeout: 120_000 }, async t => {
  const { home, folder, testModel, start } = await setup(t);
  const canonical = await realpath(folder);
  await writeFile(join(home, 'folders.json'), JSON.stringify([{ path: canonical, last_used: '2020-01-01T00:00:00.000Z' }]));
  const worker = start();
  const before = Date.now();
  const events = await sendAndWait(worker, folder, testModel);
  assert.equal(events.at(-1).kind, 'done');
  const [entry] = JSON.parse(await readFile(join(home, 'folders.json'), 'utf8'));
  assert.ok(Date.parse(entry.last_used) >= before - 1000, `last_used ${entry.last_used}`);
});
