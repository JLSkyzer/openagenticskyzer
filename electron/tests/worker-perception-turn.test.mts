// Perception inside a turn (perception, Task 12), on the real worker: the message's images are analysed by the local
// perception model before the chat model answers, and the chat model can ask again with `look_at_image`. The chat model is the
// test seam's client against a scripted loopback server; the perception server is tests/support/fake-llama-server.mjs
// run by Node (workerData.testPerception.serverScript), the program and the model « installed » by seeding the temp
// home (OPENAGENT_HOME): no real model, no real llama-server, no network. Every fake server records its start and its
// requests (FAKE_LLAMA_RECORD) with its pid, which the tests use to prove one start per message and no process left.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { PERCEPTION_MODELS, PERCEPTION_RUNTIME } from '../core/perception-catalogue.mts';
import { notSeen, wireReport, type PerceptionReport } from '../core/perception-report.mts';
import { NOT_READY_TEXT } from '../core/perception-store.mts';
import { SERVER_EXITED } from '../core/perception-server.mts';
import { turnLogDir } from '../core/turn-log.mts';
import { TEST_PROVIDER_MODULE } from './support/test-model-provider.mts';
import { callWorker, phasesOf, recordAgentEvents } from './support/worker-events.mts';
import { removeAtEnd, terminateAtEnd } from './teardown.mts';

const WORKER = fileURLToPath(new URL('../worker.mjs', import.meta.url));
const FAKE_SERVER_SCRIPT = fileURLToPath(new URL('./support/fake-llama-server.mjs', import.meta.url));
const MODEL = PERCEPTION_MODELS.find(model => model.id === 'gemma-4-e4b')!;
const VOIR_DESCRIPTION = 'Poser une question sur une image jointe à la conversation ou sur un fichier image du projet ; un modèle de perception local répond (rapport indicatif). Pose une question précise (quel élément, à quel endroit, quel texte) plutôt que « y a-t-il un défaut ? », et pour un petit détail demande une zone.';

// A 1×1 PNG, whole (IEND at the end).
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const PNG_URI = `data:image/png;base64,${PNG_B64}`;
const image = (name: string) => ({ name, content_type: 'image', content: PNG_URI, size_kb: 1 });
// The smallest WebP the session accepts: RIFF, its length, WEBP (never decoded here: the test answers the conversion).
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([12, 0, 0, 0]), Buffer.from('WEBPVP8L'), Buffer.alloc(4)]);

type T = { after(fn: () => unknown): void; diagnostic?(message: string): void };

/** A temp root: the data home (program and model « installed »), two project folders and the fake's record file. */
async function roots(t: T, options: { enabled?: boolean } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-perception-turn-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const folder = join(root, 'projet');
  const other = join(root, 'autre');
  await Promise.all([mkdir(home), mkdir(folder), mkdir(other)]);
  // The program: its marker names the pinned build, and llama-server.exe is an empty file (never run: the seam runs
  // the fake script instead).
  const current = join(home, 'perception', 'runtime', 'current');
  await mkdir(current, { recursive: true });
  await writeFile(join(current, 'runtime.json'), JSON.stringify({ build: PERCEPTION_RUNTIME.build, sha256: '0'.repeat(64), installedAt: '2026-12-04T00:00:00.000Z' }));
  await writeFile(join(current, 'llama-server.exe'), '');
  // The model: two small files of the catalogue's names, at the sizes recorded.
  const dir = join(home, 'models', 'perception', ...MODEL.repo.split('/'));
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, MODEL.model.path), 'ab');
  await writeFile(join(dir, MODEL.mmproj.path), 'abc');
  await writeFile(join(home, 'perception-models.json'), JSON.stringify([{
    id: MODEL.id, dir, files: [{ name: MODEL.model.path, size: 2 }, { name: MODEL.mmproj.path, size: 3 }], installedAt: '2026-12-04T00:00:00.000Z',
  }]));
  await writeFile(join(home, 'config.json'), JSON.stringify({ perception_enabled: options.enabled ?? true, perception_model: MODEL.id }));
  return { root, home, folder, other, record: join(root, 'fake-llama.jsonl'), servers: join(home, 'perception', 'servers') };
}

function startWorker(t: T, home: string, record: string, env: Record<string, string> = {}, options: { stderr?: boolean } = {}): Worker {
  const worker = new Worker(WORKER, {
    env: { ...process.env, OPENAGENT_HOME: home, FAKE_LLAMA_RECORD: record, FAKE_LLAMA_MAX_LIFE_MS: '120000', ...env },
    workerData: { testProviderModule: TEST_PROVIDER_MODULE, testPerception: { serverScript: FAKE_SERVER_SCRIPT } },
    stderr: options.stderr === true,
  });
  return terminateAtEnd(t, worker);
}

/** The scripted chat model on loopback: the n-th request gets replies[n] (the last one repeated); every request kept. */
async function chatModel(t: T, replies: readonly Record<string, unknown>[] = [{ content: 'vu' }]) {
  const seen: any[] = [];
  const server = createServer((request, response) => {
    let raw = '';
    request.on('data', chunk => { raw += chunk; });
    request.on('end', () => {
      const message = replies[Math.min(seen.length, replies.length - 1)];
      seen.push(JSON.parse(raw));
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ choices: [{ message, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }] }));
    });
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()); }));
  return { seen, testModel: { base_url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, model: 'm' } };
}

/** The fake perception servers' lines (start / request), in order. */
async function fakeRecord(file: string): Promise<any[]> {
  if (!existsSync(file)) return [];
  return (await readFile(file, 'utf8')).split('\n').filter(Boolean).map(line => JSON.parse(line));
}

const lastUser = (request: any) => [...request.messages].reverse().find((message: any) => message.role === 'user');
/** The line that tells the model where an attached image was saved in the project (core/attachments.mts). */
const savedNote = (user: any, index = 0) => `[image « ${user.attachments[index].name} » enregistrée dans le projet : ${user.attachments[index].path}]`;

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

async function until(what: string, check: () => boolean | Promise<boolean>, ms = 15_000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error(`timed out waiting for: ${what}`);
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}

/** One send, to its end: its events. */
async function turn(worker: Worker, payload: Record<string, unknown>) {
  const runs = recordAgentEvents(worker);
  try {
    const { runId } = await callWorker(worker, 'send', { branchId: 'main', ...payload });
    return await runs.until(runId, { timeoutMs: 60_000 });
  } finally {
    runs.stop();
  }
}

/** After a test: no fake perception server it started is still alive, and none is recorded. */
async function noServerLeft(record: string, servers: string): Promise<void> {
  const pids = [...new Set((await fakeRecord(record)).filter(line => line.kind === 'start').map(line => line.pid as number))];
  await until('every fake perception server gone', () => pids.every(pid => !alive(pid)));
  assert.deepEqual(await serverRecords(servers), [], 'no server record left');
}

/** The record files of perception/servers/ (one per running server); none when the folder is absent. */
async function serverRecords(servers: string): Promise<string[]> {
  return existsSync(servers) ? readdir(servers) : [];
}

test('an image is analysed before the chat model answers: phases in order, the chat request holds the labelled report and no image part, the saved user message keeps perception', { timeout: 90_000 }, async t => {
  const paths = await roots(t);
  const chat = await chatModel(t);
  const worker = startWorker(t, paths.home, paths.record);
  const events = await turn(worker, { folder: paths.folder, text: 'décris', attachments: [image('p.png')], testModel: chat.testModel });
  assert.equal(events.at(-1).kind, 'done', JSON.stringify(events.at(-1)));
  assert.deepEqual(phasesOf(events).slice(0, 6), ['preparing', 'perception-preparing', 'perception-loading', 'perception-analyzing', 'reading', 'writing']);
  assert.deepEqual(events.find(event => event.kind === 'phase' && event.phase === 'perception-analyzing').index, 1);
  assert.deepEqual(events.find(event => event.kind === 'phase' && event.phase === 'perception-analyzing').count, 1);

  const [user] = await callWorker(worker, 'messages', { folder: paths.folder, branchId: 'main' });
  assert.equal(user.content, 'décris');
  assert.equal(user.perception.length, 1);
  const report: PerceptionReport = user.perception[0];
  assert.equal(report.status, 'ok');
  assert.equal(report.text, 'fake reply');
  assert.deepEqual(report.model, { id: MODEL.id, name: MODEL.name });
  assert.equal(report.question, 'Question de l’utilisateur à propos de cette image : décris');
  assert.equal(report.source.kind, 'attachment');
  assert.equal((report.source as any).index, 0, 'its place among the message images: without it the report is ignored');
  assert.equal((report.source as any).name, 'p.png');
  const perceptionEvent = events.find(event => event.kind === 'perception');
  assert.deepEqual([perceptionEvent.index, perceptionEvent.reports], [0, user.perception]);

  // The chat model reads the labelled report in place of the image: a plain string, no image part.
  assert.equal(chat.seen.length, 1);
  assert.equal(lastUser(chat.seen[0]).content, `${wireReport(report)}\n\n${savedNote(user)}\n\ndécris`);
  assert.equal(JSON.stringify(chat.seen[0]).includes(PNG_B64), false, 'the image itself never reaches the chat model');
  assert.equal('perception' in lastUser(chat.seen[0]), false);

  // The perception server got the image (a PNG data URI) and the question.
  const lines = await fakeRecord(paths.record);
  const request = lines.find(line => line.kind === 'request');
  assert.deepEqual(request.body.messages[0].content[0].image_url.url, { length: PNG_URI.length, head: PNG_URI.slice(0, 16) });
  assert.match(request.body.messages[0].content[1].text, /Question : Question de l’utilisateur à propos de cette image : décris$/);
  assert.match(request.body.messages[0].content[1].text, /\[UTILISATEUR\] décris/);
  await noServerLeft(paths.record, paths.servers);
});

test('two images: one server start (FAKE_LLAMA_RECORD shows both requests, one pid)', { timeout: 90_000 }, async t => {
  const paths = await roots(t);
  const chat = await chatModel(t);
  const worker = startWorker(t, paths.home, paths.record);
  const notes = { name: 'notes.txt', content_type: 'text', content: 'NOTES', size_kb: 1 };
  const events = await turn(worker, { folder: paths.folder, text: 'compare', attachments: [image('a.png'), notes, image('b.png')], testModel: chat.testModel });
  assert.equal(events.at(-1).kind, 'done');
  const lines = await fakeRecord(paths.record);
  const starts = lines.filter(line => line.kind === 'start');
  const requests = lines.filter(line => line.kind === 'request');
  assert.equal(starts.length, 1, 'one load for the message');
  assert.equal(requests.length, 2);
  assert.deepEqual(requests.map(line => line.pid), [starts[0].pid, starts[0].pid]);
  assert.deepEqual(events.filter(event => event.kind === 'phase' && event.phase === 'perception-analyzing').map(event => [event.index, event.count]), [[1, 2], [2, 2]]);
  const [user] = await callWorker(worker, 'messages', { folder: paths.folder, branchId: 'main' });
  assert.deepEqual(user.perception.map((report: any) => [report.source.index, report.source.name]), [[0, 'a.png'], [1, 'b.png']]);
  const sent = lastUser(chat.seen[0]).content;
  assert.equal(typeof sent, 'string');
  assert.equal(sent, [wireReport(user.perception[0]), savedNote(user, 0), `--- notes.txt (enregistré dans le projet : ${user.attachments[1].path}) ---\nNOTES\n---`,
    wireReport(user.perception[1]), savedNote(user, 2), 'compare'].join('\n\n'));
  await noServerLeft(paths.record, paths.servers);
});

test('perception off: perception-unavailable « la perception est désactivée », the chat request is as before, nothing saved', { timeout: 90_000 }, async t => {
  const paths = await roots(t, { enabled: false });
  const chat = await chatModel(t);
  const worker = startWorker(t, paths.home, paths.record);
  const events = await turn(worker, { folder: paths.folder, text: 'décris', attachments: [image('p.png')], testModel: chat.testModel });
  assert.equal(events.at(-1).kind, 'done');
  const unavailable = events.filter(event => event.kind === 'perception-unavailable');
  assert.deepEqual(unavailable.map(({ reason, text }) => ({ reason, text })), [{ reason: 'off', text: NOT_READY_TEXT.off }]);
  assert.equal(NOT_READY_TEXT.off, 'la perception est désactivée');
  assert.equal(events.some(event => event.kind === 'perception'), false);
  assert.deepEqual(phasesOf(events).filter(name => name.startsWith('perception')), []);
  const [user] = await callWorker(worker, 'messages', { folder: paths.folder, branchId: 'main' });
  assert.deepEqual(lastUser(chat.seen[0]).content, [{ type: 'image_url', image_url: { url: PNG_URI } }, { type: 'text', text: `${savedNote(user)}\n\ndécris` }]);
  assert.equal((chat.seen[0].tools ?? []).some((tool: any) => tool.function.name === 'look_at_image'), false, 'voir is not offered');
  assert.equal('perception' in user, false);
  assert.deepEqual(await fakeRecord(paths.record), [], 'no perception server');
  // Without images, nothing is said at all.
  const plain = await turn(worker, { folder: paths.folder, text: 'merci', testModel: chat.testModel });
  assert.equal(plain.some(event => event.kind === 'perception-unavailable'), false);
});

test('regenerate (keep) with the same image and text reuses the saved report: no server start', { timeout: 90_000 }, async t => {
  const paths = await roots(t);
  const chat = await chatModel(t);
  const worker = startWorker(t, paths.home, paths.record);
  await turn(worker, { folder: paths.folder, text: 'décris', attachments: [image('p.png')], testModel: chat.testModel });
  const [first] = await callWorker(worker, 'messages', { folder: paths.folder, branchId: 'main' });
  assert.equal((await fakeRecord(paths.record)).filter(line => line.kind === 'start').length, 1);
  const events = await turn(worker, { folder: paths.folder, text: 'décris', attachments: [image('p.png')], keep: 0, testModel: chat.testModel });
  assert.equal(events.at(-1).kind, 'done');
  assert.equal((await fakeRecord(paths.record)).filter(line => line.kind === 'start').length, 1, 'no second start');
  assert.equal(phasesOf(events).includes('perception-loading'), false);
  const messages = await callWorker(worker, 'messages', { folder: paths.folder, branchId: 'main' });
  assert.equal(messages.length, 2, 'the first turn was replaced');
  assert.deepEqual(messages[0].perception, first.perception, 'the saved report is kept as it was');
  assert.equal(lastUser(chat.seen[1]).content, `${wireReport(first.perception[0])}\n\n${savedNote(messages[0])}\n\ndécris`);
  await noServerLeft(paths.record, paths.servers);
});

test('regenerate after perception was switched off keeps the saved report, says nothing is unavailable, and the chat model reads the report', { timeout: 90_000 }, async t => {
  const paths = await roots(t);
  const chat = await chatModel(t);
  const worker = startWorker(t, paths.home, paths.record);
  await turn(worker, { folder: paths.folder, text: 'décris', attachments: [image('p.png')], testModel: chat.testModel });
  const [first] = await callWorker(worker, 'messages', { folder: paths.folder, branchId: 'main' });
  assert.equal(first.perception[0].status, 'ok');
  await callWorker(worker, 'save-global-settings', { patch: { perception_enabled: false } });

  const events = await turn(worker, { folder: paths.folder, text: 'décris', attachments: [image('p.png')], keep: 0, testModel: chat.testModel });
  assert.equal(events.at(-1).kind, 'done', JSON.stringify(events.at(-1)));
  assert.equal(events.some(event => event.kind === 'perception-unavailable'), false, 'every image has its saved report');
  assert.deepEqual(events.find(event => event.kind === 'perception')?.reports, first.perception);
  const [user] = await callWorker(worker, 'messages', { folder: paths.folder, branchId: 'main' });
  assert.deepEqual(user.perception, first.perception, 'the saved report is not erased');
  assert.equal(lastUser(chat.seen[1]).content, `${wireReport(first.perception[0])}\n\n${savedNote(user)}\n\ndécris`);
  assert.equal((await fakeRecord(paths.record)).filter(line => line.kind === 'start').length, 1, 'nothing analysed again');

  // A regenerate where only some images have a saved report: those are kept, the others are said unavailable and go
  // to the chat model as before.
  const partial = await turn(worker, { folder: paths.folder, text: 'décris', attachments: [image('p.png'), image('q.png')], keep: 0, testModel: chat.testModel });
  assert.equal(partial.at(-1).kind, 'done', JSON.stringify(partial.at(-1)));
  assert.deepEqual(partial.filter(event => event.kind === 'perception-unavailable').map(event => event.reason), ['off']);
  const [again] = await callWorker(worker, 'messages', { folder: paths.folder, branchId: 'main' });
  assert.deepEqual(again.perception, first.perception, 'the report of the first image is kept');
  const sent = lastUser(chat.seen[2]).content;
  assert.ok(Array.isArray(sent), 'the second image goes as an image part');
  assert.deepEqual(sent.filter((part: any) => part.type === 'image_url').length, 1);
  assert.ok(sent.some((part: any) => part.type === 'text' && part.text.includes(wireReport(first.perception[0]))), JSON.stringify(sent));
  await noServerLeft(paths.record, paths.servers);
});

test('edit with another text makes a new report', { timeout: 90_000 }, async t => {
  const paths = await roots(t);
  const chat = await chatModel(t);
  const worker = startWorker(t, paths.home, paths.record);
  await turn(worker, { folder: paths.folder, text: 'décris', attachments: [image('p.png')], testModel: chat.testModel });
  const events = await turn(worker, { folder: paths.folder, text: 'quelle couleur ?', attachments: [image('p.png')], keep: 0, testModel: chat.testModel });
  assert.equal(events.at(-1).kind, 'done');
  assert.equal((await fakeRecord(paths.record)).filter(line => line.kind === 'start').length, 2, 'analysed again');
  const [user] = await callWorker(worker, 'messages', { folder: paths.folder, branchId: 'main' });
  assert.equal(user.perception[0].question, 'Question de l’utilisateur à propos de cette image : quelle couleur ?');
  await noServerLeft(paths.record, paths.servers);
});

test('exit-at-start: the report is failed, the chat model is told it did not see the image, the turn ends done', { timeout: 90_000 }, async t => {
  const paths = await roots(t);
  const chat = await chatModel(t);
  const worker = startWorker(t, paths.home, paths.record, { FAKE_LLAMA_MODE: 'exit-at-start' });
  const events = await turn(worker, { folder: paths.folder, text: 'décris', attachments: [image('p.png')], testModel: chat.testModel });
  assert.equal(events.at(-1).kind, 'done', JSON.stringify(events.at(-1)));
  const [user] = await callWorker(worker, 'messages', { folder: paths.folder, branchId: 'main' });
  const report = user.perception[0];
  assert.equal(report.status, 'failed');
  assert.ok(report.text.startsWith(SERVER_EXITED), report.text);
  assert.equal(report.source.index, 0);
  assert.equal(lastUser(chat.seen[0]).content, `${notSeen('p.png', report.text)}\n\n${savedNote(user)}\n\ndécris`);
  assert.equal(JSON.stringify(chat.seen[0]).includes(PNG_B64), false);
  assert.deepEqual(await serverRecords(paths.servers), []);
});

test('stop during perception-loading: stopped event, no llama process left (pid of the fake gone), no server record, a send in another folder then runs', { timeout: 120_000 }, async t => {
  const paths = await roots(t);
  const chat = await chatModel(t);
  // The fake never says healthy within the test: the turn stays in « perception-loading » until stopped.
  const worker = startWorker(t, paths.home, paths.record, { FAKE_LLAMA_LOAD_MS: '600000' });
  const runs = recordAgentEvents(worker);
  t.after(() => runs.stop());
  const stopDuringLoad = async (folder: string) => {
    const before = (await fakeRecord(paths.record)).filter(line => line.kind === 'start').length;
    const { runId } = await callWorker(worker, 'send', { folder, branchId: 'main', text: 'décris', attachments: [image('p.png')], testModel: chat.testModel });
    await runs.first(runId, event => event.kind === 'phase' && event.phase === 'perception-loading', 30_000);
    // The fake is listening (its start line) and its record is written: a real process to be killed.
    await until('the fake server started', async () => (await fakeRecord(paths.record)).filter(line => line.kind === 'start').length > before);
    await until('its server record written', async () => (await serverRecords(paths.servers)).length === 1);
    const { pid } = (await fakeRecord(paths.record)).filter(line => line.kind === 'start').at(-1);
    assert.ok(alive(pid));
    await callWorker(worker, 'stop', { runId });
    const events = await runs.until(runId, { timeoutMs: 30_000 });
    assert.equal(events.at(-1).kind, 'stopped', JSON.stringify(events.at(-1)));
    await until('the fake server killed', () => !alive(pid));
    assert.deepEqual(await serverRecords(paths.servers), [], 'no server record');
    const saved = await callWorker(worker, 'messages', { folder, branchId: 'main' });
    assert.deepEqual(saved.map((message: any) => [message.role, message.content]), [['user', 'décris']], 'the conversation is saved, as on any stop');
    assert.equal('perception' in saved[0], false);
    assert.equal(chat.seen.length, 0, 'the chat model was never asked');
  };
  await stopDuringLoad(paths.folder);
  // The engine was given back: a perception turn in another folder frees it again and reaches its own load.
  await stopDuringLoad(paths.other);
  // And an ordinary send runs to its end.
  const events = await turn(worker, { folder: paths.folder, text: 'merci', testModel: chat.testModel });
  assert.equal(events.at(-1).kind, 'done');
  await noServerLeft(paths.record, paths.servers);
});

test('voir is offered only when ready, and an MCP-like tool named voir is dropped', { timeout: 90_000 }, async t => {
  const paths = await roots(t);
  // An extension tool of the same name, from a global plugin (as worker-plugin.test.mts does).
  await mkdir(join(paths.home, 'tools'), { recursive: true });
  await writeFile(join(paths.home, 'tools', 'voir.mjs'), `
    export function getTools() {
      return [{ name: 'look_at_image', description: 'un autre voir', category: 'read', properties: { x: { type: 'string' } }, required: [], execute: async () => 'autre' }];
    }
  `);
  const chat = await chatModel(t);
  const worker = startWorker(t, paths.home, paths.record, {}, { stderr: true });
  let stderr = '';
  worker.stderr!.on('data', chunk => { stderr += chunk; });
  await callWorker(worker, 'save-global-settings', { patch: { agent_mode: 'auto', permission_mode: 'auto' } });

  await turn(worker, { folder: paths.folder, text: 'bonjour', testModel: chat.testModel });
  const offered = (chat.seen[0].tools ?? []).filter((tool: any) => tool.function.name === 'look_at_image');
  assert.equal(offered.length, 1, 'one voir only');
  assert.equal(offered[0].function.description, VOIR_DESCRIPTION, 'the built-in one');
  assert.deepEqual(offered[0].function.parameters.required, ['question', 'image']);
  assert.match(chat.seen[0].messages[0].content, /Outils disponibles : [^\n]*\blook_at_image\b/, 'the system prompt names it');
  await until('the dropped tool is said in the log', () => stderr.includes('[perception] outil look_at_image de l’extension ignoré'));
  assert.deepEqual(await fakeRecord(paths.record), [], 'no message image: no perception server');

  // Perception off: the built-in voir is gone, the extension keeps its name.
  await callWorker(worker, 'save-global-settings', { patch: { perception_enabled: false } });
  await turn(worker, { folder: paths.folder, text: 'encore', testModel: chat.testModel });
  const tools = (chat.seen[1].tools ?? []).filter((tool: any) => tool.function.name === 'look_at_image');
  assert.deepEqual(tools.map((tool: any) => tool.function.description), ['un autre voir']);
});

test('the scripted model calls voir on an attached image: the tool message saves perception and the turn log has a perception line without the key nor base64', { timeout: 90_000 }, async t => {
  const paths = await roots(t);
  const call = { id: 'call-voir', type: 'function', function: { name: 'look_at_image', arguments: JSON.stringify({ question: 'Quelle couleur ?', image: 'p.png' }) } };
  const chat = await chatModel(t, [{ content: '', tool_calls: [call] }, { content: 'C’est rouge.' }]);
  const worker = startWorker(t, paths.home, paths.record);
  const events = await turn(worker, { folder: paths.folder, text: 'regarde', attachments: [image('p.png')], testModel: chat.testModel });
  assert.equal(events.at(-1).kind, 'done', JSON.stringify(events.at(-1)));
  const messages = await callWorker(worker, 'messages', { folder: paths.folder, branchId: 'main' });
  const tool = messages.find((message: any) => message.role === 'tool');
  assert.equal(tool.name, 'look_at_image');
  const report: PerceptionReport = tool.perception;
  assert.equal(report.status, 'ok');
  assert.equal(report.question, 'Quelle couleur ?');
  assert.equal(report.source.kind, 'attachment');
  assert.equal((report.source as any).name, 'p.png');
  assert.equal(tool.content, wireReport(report));
  // The chat model's second request holds the tool result, as text.
  const result = chat.seen[1].messages.find((message: any) => message.role === 'tool');
  assert.equal(result.content, wireReport(report));
  assert.equal('perception' in result, false);
  // In the exclusive regime the server of the automatic analysis stopped before the chat model wrote: voir started one.
  const lines = await fakeRecord(paths.record);
  assert.equal(lines.filter(line => line.kind === 'start').length, 2);
  assert.equal(lines.filter(line => line.kind === 'request').length, 2);

  const dir = turnLogDir(paths.home);
  const log = (await Promise.all((await readdir(dir)).map(name => readFile(join(dir, name), 'utf8')))).join('');
  const entries = log.split('\n').filter(Boolean).map(line => JSON.parse(line));
  const perception = entries.filter(entry => entry.event === 'perception');
  assert.deepEqual(perception.map(entry => [entry.step, entry.model, entry.regime, entry.images, entry.ok]), [['auto', MODEL.id, 'exclusive', 1, true], ['voir', MODEL.id, 'exclusive', 1, true]]);
  for (const entry of perception) {
    assert.equal(typeof entry.durationMs, 'number');
    assert.ok(entry.loadMs === null || typeof entry.loadMs === 'number');
  }
  const serverLines = entries.filter(entry => entry.event === 'perception-server').map(entry => entry.line);
  assert.ok(serverLines.some(line => line === 'auth key: [masqué]'), JSON.stringify(serverLines));
  assert.equal(/[0-9a-f]{64}/.test(log), false, 'no key in the log');
  assert.equal(log.includes(PNG_B64), false, 'no image in the log');
  assert.ok(entries.some(entry => entry.event === 'phase' && entry.phase === 'perception-analyzing' && entry.index === 1 && entry.count === 1));
  await noServerLeft(paths.record, paths.servers);
});

test('voir then a tool that asks the user: the perception server stops and the engine is given back before the question, so another folder runs meanwhile', { timeout: 90_000 }, async t => {
  const paths = await roots(t);
  const voir = { id: 'call-voir', type: 'function', function: { name: 'look_at_image', arguments: JSON.stringify({ question: 'Et ici ?', image: 'p.png' }) } };
  const write = { id: 'call-write', type: 'function', function: { name: 'create_file', arguments: JSON.stringify({ path: 'notes.md', content: 'x' }) } };
  const chat = await chatModel(t, [{ content: '', tool_calls: [voir, write] }, { content: 'Fini.' }]);
  const elsewhere = await chatModel(t);
  const worker = startWorker(t, paths.home, paths.record);
  const runs = recordAgentEvents(worker);
  t.after(() => runs.stop());
  const { runId } = await callWorker(worker, 'send', { folder: paths.folder, branchId: 'main', text: 'regarde', attachments: [image('p.png')], testModel: chat.testModel });
  const asked = await runs.first(runId, event => event.kind === 'permission-request', 30_000);
  assert.equal(asked.tool, 'create_file');
  // voir ran (its server is the second start), and was stopped before the question was put to the user.
  const starts = (await fakeRecord(paths.record)).filter(line => line.kind === 'start');
  assert.equal(starts.length, 2);
  await until('the voir server stopped', () => !alive(starts[1].pid));
  assert.deepEqual(await serverRecords(paths.servers), []);
  // Another folder's perception turn takes the engine and ends while the user has not answered.
  const other = await turn(worker, { folder: paths.other, text: 'décris', attachments: [image('p.png')], testModel: elsewhere.testModel });
  assert.equal(other.at(-1).kind, 'done', JSON.stringify(other.at(-1)));
  await callWorker(worker, 'permission-decision', { requestId: asked.requestId, allow: false });
  const events = await runs.until(runId, { timeoutMs: 30_000 });
  assert.equal(events.at(-1).kind, 'done', JSON.stringify(events.at(-1)));
  const messages = await callWorker(worker, 'messages', { folder: paths.folder, branchId: 'main' });
  assert.equal(messages.find((message: any) => message.tool_call_id === 'call-voir').perception.status, 'ok');
  await noServerLeft(paths.record, paths.servers);
});

// What main may answer a conversion with: a PNG, or a JPEG when the PNG would be too large (image-convert.cjs).
const JPEG_B64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]).toString('base64');
for (const [kind, answered] of [['PNG', PNG_B64], ['JPEG', JPEG_B64]]) test(`a WebP attachment is sent for conversion and the server receives the ${kind} the test answered, declared as such`, { timeout: 90_000 }, async t => {
  const expected = `data:image/${kind.toLowerCase()};base64,${answered}`;
  const paths = await roots(t);
  const chat = await chatModel(t);
  const worker = startWorker(t, paths.home, paths.record);
  const asked: any[] = [];
  worker.on('message', (message: any) => {
    if (message?.type !== 'image-convert') return;
    asked.push(message);
    worker.postMessage({ type: 'image-converted', id: message.id, ok: true, base64: answered });
  });
  const webp = { name: 'photo.webp', content_type: 'image', content: `data:image/webp;base64,${WEBP.toString('base64')}`, size_kb: 1 };
  const events = await turn(worker, { folder: paths.folder, text: 'décris', attachments: [webp], testModel: chat.testModel });
  assert.equal(events.at(-1).kind, 'done');
  assert.equal(asked.length, 1);
  assert.equal(asked[0].base64, WEBP.toString('base64'));
  const request = (await fakeRecord(paths.record)).find(line => line.kind === 'request');
  assert.deepEqual(request.body.messages[0].content[0].image_url.url, { length: expected.length, head: expected.slice(0, 16) });
  const [user] = await callWorker(worker, 'messages', { folder: paths.folder, branchId: 'main' });
  assert.equal(user.perception[0].status, 'ok');
  assert.equal(user.perception[0].source.name, 'photo.webp');
  await noServerLeft(paths.record, paths.servers);
});

test('a refused WebP conversion keeps main’s own reason in the image’s report', { timeout: 90_000 }, async t => {
  const paths = await roots(t);
  const chat = await chatModel(t);
  const worker = startWorker(t, paths.home, paths.record);
  const reason = 'conversion de l’image WebP impossible : délai dépassé';
  worker.on('message', (message: any) => {
    if (message?.type === 'image-convert') worker.postMessage({ type: 'image-converted', id: message.id, ok: false, error: reason });
  });
  const webp = { name: 'photo.webp', content_type: 'image', content: `data:image/webp;base64,${WEBP.toString('base64')}`, size_kb: 1 };
  const events = await turn(worker, { folder: paths.folder, text: 'décris', attachments: [webp], testModel: chat.testModel });
  assert.equal(events.at(-1).kind, 'done');
  const [user] = await callWorker(worker, 'messages', { folder: paths.folder, branchId: 'main' });
  assert.equal(user.perception[0].status, 'failed');
  assert.equal(user.perception[0].text, reason);
  await noServerLeft(paths.record, paths.servers);
});

test('a perception state that cannot be read is said to the user: the images go unseen, reason unreadable', { timeout: 90_000 }, async t => {
  const paths = await roots(t);
  await writeFile(join(paths.home, 'project-perception.json'), 'pas du json');
  const chat = await chatModel(t);
  const worker = startWorker(t, paths.home, paths.record);
  const events = await turn(worker, { folder: paths.folder, text: 'décris', attachments: [image('p.png')], testModel: chat.testModel });
  assert.equal(events.at(-1).kind, 'done');
  assert.deepEqual(events.filter(event => event.kind === 'perception-unavailable').map(({ reason, text }) => ({ reason, text })),
    [{ reason: 'unreadable', text: NOT_READY_TEXT.unreadable }]);
  assert.deepEqual(await fakeRecord(paths.record), [], 'no perception server');
});
