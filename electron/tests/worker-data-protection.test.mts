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

/** A worker on a temp home with one project folder, and a scripted chat model that answers `reply` at once — or,
 * with `hold`, never answers (a turn runs until it is stopped); `requests` counts the calls it received. */
async function setup(t: T, { reply = 'réponse', hold = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-data-protection-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const folder = join(root, 'projet');
  await Promise.all([mkdir(home), mkdir(folder)]);
  const requests = { count: 0 };
  const server = createServer((request, response) => {
    request.resume();
    request.on('end', () => {
      requests.count++;
      if (hold) return;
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
  return { root, home, folder, testModel, start, requests };
}

const until = async (probe: () => boolean, what: string, timeoutMs = 30_000) => {
  const end = Date.now() + timeoutMs;
  while (!probe()) {
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
};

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

// C3: after a Stop or an error, the conversation is saved; a save that fails was swallowed — the user believed the
// message kept. It is logged and said in the turn: a 'notice' event before the end, and in an error's message.
test('C3: a save that fails after a Stop is said to the user in the turn, before its end', { timeout: 120_000 }, async t => {
  const { folder, testModel, start, requests } = await setup(t, { hold: true });
  const worker = start();
  const rec = recordAgentEvents(worker);
  const { runId } = await callWorker(worker, 'send', { folder, branchId: 'main', text: 'Garde-moi', testModel });
  await until(() => requests.count > 0, 'the model was called');
  // The history file cannot be written any more: a folder took its name.
  await mkdir(join(folder, '.openagent', 'conversations.json'), { recursive: true });
  await callWorker(worker, 'stop', { runId });
  const events = await rec.until(runId, { timeoutMs: 60_000 });
  rec.stop();
  assert.equal(events.at(-1).kind, 'stopped');
  const notice = events.find((event: any) => event.kind === 'notice');
  assert.ok(notice, `a notice is posted: ${JSON.stringify(events.map((e: any) => e.kind))}`);
  assert.match(notice.text, /n’a pas pu être enregistrée/);
  assert.ok(events.indexOf(notice) < events.length - 1, 'before the end of the turn');
});

// C5: a history that cannot be read when the folder opens was served as an empty one; an edit (keep) counted on that
// empty view then cut the real history. The opening fails with the reason, and a send, an edit or a save of the
// messages in that folder is refused until a read succeeds.
test('C5: an unreadable history fails the opening, and refuses send, edit and save until it can be read again', { timeout: 120_000 }, async t => {
  const { folder, testModel, start } = await setup(t);
  const file = join(folder, '.openagent', 'conversations.json');
  const real = JSON.stringify({ version: 1, branches: [{ id: 'main', label: 'Principale', created_at: '2026-12-01T00:00:00.000Z', messages: [{ role: 'user', content: 'un' }, { role: 'assistant', content: 'deux' }] }] });
  await mkdir(join(folder, '.openagent'));
  await writeFile(file, '{ coupé');
  const worker = start();
  await assert.rejects(callWorker(worker, 'activate_folder', { folder }), /historique.*illisible/i);
  // The file comes back readable (an antivirus let go, the user fixed it): the page still holds no view of it.
  await writeFile(file, real);
  await assert.rejects(callWorker(worker, 'send', { folder, branchId: 'main', text: 'x', testModel }), /historique/i);
  await assert.rejects(callWorker(worker, 'send', { folder, branchId: 'main', text: 'x', keep: 0, testModel }), /historique/i);
  await assert.rejects(callWorker(worker, 'save-messages', { folder, branchId: 'main', messages: [] }), /historique/i);
  assert.equal(await readFile(file, 'utf8'), real, 'nothing written over it');
  const opened = await callWorker(worker, 'activate_folder', { folder });
  assert.deepEqual(opened.history.map((m: any) => m.content), ['un', 'deux']);
  const events = await sendAndWait(worker, folder, testModel, 'trois');
  assert.equal(events.at(-1).kind, 'done', 'accepted once the history was read');
});

// C9: the persistent context's warnings (a file not loaded, an invalid learnings line, a truncation) were dropped.
test('C9: a warning of the persistent context is posted in the turn as a notice', { timeout: 120_000 }, async t => {
  const { home, folder, testModel, start } = await setup(t);
  await writeFile(join(home, 'learnings.jsonl'), 'pas du json\n');
  const worker = start();
  const events = await sendAndWait(worker, folder, testModel);
  assert.equal(events.at(-1).kind, 'done');
  const notices = events.filter((event: any) => event.kind === 'notice').map((event: any) => event.text);
  assert.ok(notices.some((text: string) => /learnings\.jsonl/.test(text)), JSON.stringify(notices));
});
