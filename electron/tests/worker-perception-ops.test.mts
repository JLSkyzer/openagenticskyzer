// Perception through the worker (perception, Task 11): the program installed through the test seam from a local fake
// release host, a model download sent to a local stand-in for Hugging Face, the project's choice and the readiness, the
// refusals (a second install, a removal during a turn, a data-home move during an install), and the start-up clean-up of
// a server record a crash left. Every home is a mkdtemp folder (OPENAGENT_HOME), every server listens on 127.0.0.1: no
// test reaches the network, no real model, program or llama-server is ever started, and nothing extracted is executed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { DOWNLOAD_SUSPENDED } from '../core/catalogue-service.mts';
import { FFMPEG_FOLDER, FFMPEG_RUNTIME, PERCEPTION_MODELS, PERCEPTION_RUNTIME, perceptionMemory, type RuntimeAsset } from '../core/perception-catalogue.mts';
import { RUNTIME_BUSY, RUNTIME_URL_REFUSED } from '../core/perception-runtime.mts';
import { LISTENING_NOT_READY_TEXT, NOT_READY_TEXT } from '../core/perception-store.mts';
import { startFakePackServer } from './support/fake-pack-server.mts';
import { TEST_PROVIDER_MODULE } from './support/test-model-provider.mts';
import { callWorker, recordAgentEvents } from './support/worker-events.mts';
import { buildZip } from './support/zip-fixture.mts';
import { removeAtEnd, terminateAtEnd } from './teardown.mts';

const WORKER = fileURLToPath(new URL('../worker.mjs', import.meta.url));
const FAKE_SERVER_SCRIPT = fileURLToPath(new URL('./support/fake-llama-server.mjs', import.meta.url));
const PERCEPTION_TURN_BUSY = 'Un message est en cours : attends sa fin avant de désinstaller le programme ou de supprimer un modèle de perception.';
const MIGRATION_PERCEPTION_BUSY = 'L’installation du programme de perception est en cours : attends sa fin (ou annule-la) avant de déplacer le dossier de données.';
const FITS = ['full', 'partial', 'slow', 'none'];

/** Polls `check` every 20 ms until it is true. */
async function until(what: string, check: () => boolean, ms = 30_000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for: ${what}`);
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

type T = { after(fn: () => unknown): void; diagnostic?(message: string): void };

/** A temp root with a data home and a project folder. */
async function roots(t: T) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-worker-perception-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const folder = join(root, 'projet');
  await Promise.all([mkdir(home), mkdir(folder)]);
  return { root, home, folder };
}

function startWorker(t: T, home: string, workerData: Record<string, unknown> = {}, options: { stdout?: boolean } = {}): Worker {
  const worker = new Worker(WORKER, { env: { ...process.env, OPENAGENT_HOME: home }, workerData, stdout: options.stdout === true });
  return terminateAtEnd(t, worker);
}

/** A synthetic llama.cpp release: a small zip holding a llama-server.exe (never run), served from <root>/release. */
async function fakeRelease(t: T, root: string, options: Parameters<typeof startFakePackServer>[1] = {}) {
  const entries = [
    { name: 'llama-server.exe', data: randomBytes(120_000) },
    { name: 'ggml-vulkan.dll', data: randomBytes(60_000), method: 8 as const },
  ];
  const zip = buildZip(entries);
  const dir = join(root, 'release');
  await mkdir(dir);
  const fileName = 'llama-test-bin-win-vulkan-x64.zip';
  await writeFile(join(dir, fileName), zip);
  const asset: RuntimeAsset = {
    build: 'b-test', commit: '0'.repeat(40), url: PERCEPTION_RUNTIME.url, fileName, size: zip.length,
    sha256: createHash('sha256').update(zip).digest('hex'), files: entries.length,
    extractedBytes: entries.reduce((sum, entry) => sum + entry.data.length, 0),
  };
  const server = await startFakePackServer(dir, options);
  t.after(() => server.close());
  return { asset, server, testPerception: { runtimeBaseUrl: server.url, runtimeAsset: asset } };
}

/** Every 'perception-runtime', 'perception-download' and 'catalogue-download' event, from the moment it is called. */
function events(worker: Worker) {
  const seen: any[] = [];
  const waiters = new Set<() => void>();
  worker.on('message', (message: any) => {
    if (message?.type !== 'event' || !['perception-runtime', 'perception-download', 'catalogue-download'].includes(message.event)) return;
    seen.push(message);
    for (const wake of [...waiters]) wake();
  });
  return {
    seen,
    until(predicate: (event: any) => boolean, ms = 60_000): Promise<any> {
      return new Promise((resolve, reject) => {
        const check = () => {
          const found = seen.find(predicate);
          if (!found) return;
          clearTimeout(timer); waiters.delete(check); resolve(found);
        };
        const timer = setTimeout(() => { waiters.delete(check); reject(new Error(`no such event; seen: ${JSON.stringify(seen.map(e => [e.event, e.state ?? e.job?.state]))}`)); }, ms);
        waiters.add(check);
        check();
      });
    },
  };
}

test('perception-status on a fresh home: runtime absent, disabled, five models, readiness off', { timeout: 60_000 }, async t => {
  const { home } = await roots(t);
  const worker = startWorker(t, home);
  const status = await callWorker(worker, 'perception-status', {});
  assert.equal(status.runtime.state, 'absent');
  assert.equal(status.runtime.installedBuild, null);
  assert.equal(status.runtime.expectedBuild, PERCEPTION_RUNTIME.build);
  assert.equal(status.runtime.downloadBytes, PERCEPTION_RUNTIME.size);
  assert.equal(status.runtime.install, null);
  assert.equal(status.enabled, false);
  assert.equal(status.globalModel, '');
  assert.equal(status.project, null, 'no folder asked');
  assert.deepEqual(status.models.map((m: any) => m.id), PERCEPTION_MODELS.map(m => m.id));
  for (const [index, model] of status.models.entries()) {
    assert.equal(model.repo, PERCEPTION_MODELS[index].repo);
    assert.equal(model.revision, PERCEPTION_MODELS[index].revision);
    assert.deepEqual(model.memory, perceptionMemory(PERCEPTION_MODELS[index]));
    assert.equal(model.installed, false);
    assert.equal(model.download, null);
    assert.ok(model.fit === null || FITS.includes(model.fit), `fit ${model.fit}`);
  }
  // Once the engine has started, a recommendation (or none) follows the fits; while it starts, both are null.
  if (status.models[0].fit === null) assert.equal(status.recommended, null);
  else assert.ok(status.recommended === null || PERCEPTION_MODELS.some(m => m.id === status.recommended));
  assert.deepEqual(status.readiness, { ready: false, reason: 'off', text: NOT_READY_TEXT.off });
  assert.equal(existsSync(join(home, 'perception')), false, 'reading the status creates nothing');
});

test('runtime install through the seam emits progress then done, and status says installed', { timeout: 60_000 }, async t => {
  const { root, home } = await roots(t);
  const release = await fakeRelease(t, root, { bytesPerTick: 16_384 });
  const worker = startWorker(t, home, { testPerception: release.testPerception });
  const seen = events(worker);
  const started = Date.now();
  const { installId } = await callWorker(worker, 'perception-runtime-install');
  assert.equal(typeof installId, 'string');
  const end = await seen.until(e => e.event === 'perception-runtime' && e.state !== 'progress');
  const elapsed = Date.now() - started;
  assert.equal(end.state, 'done', JSON.stringify(end));
  assert.equal(end.installId, installId);
  const progress = seen.seen.filter(e => e.event === 'perception-runtime' && e.state === 'progress');
  assert.ok(progress.length >= 1, 'at least one progress event');
  assert.ok(progress.length <= Math.floor(elapsed / 250) + 1, `at most 4 progress events a second (${progress.length} in ${elapsed} ms)`);
  for (const e of progress) {
    assert.equal(e.installId, installId);
    assert.equal(e.totalBytes, release.asset.size);
    assert.ok(e.receivedBytes > 0 && e.receivedBytes <= e.totalBytes);
  }
  assert.deepEqual(release.server.requests, [release.asset.fileName]);
  const status = await callWorker(worker, 'perception-status', {});
  assert.equal(status.runtime.state, 'installed');
  assert.equal(status.runtime.installedBuild, 'b-test');
  assert.equal(status.runtime.install, null, 'no install once it has ended');
  assert.deepEqual(status.readiness, { ready: false, reason: 'off', text: NOT_READY_TEXT.off });
  assert.ok(existsSync(join(home, 'perception', 'runtime', 'current', 'llama-server.exe')));
  assert.deepEqual(await callWorker(worker, 'perception-runtime-cancel', { installId }), { cancelled: false }, 'nothing left to cancel');
  // Uninstalled outside a turn: absent again.
  const removed = await callWorker(worker, 'perception-runtime-uninstall');
  assert.equal(removed.state, 'absent');
  assert.equal(removed.install, null);
  assert.equal(existsSync(join(home, 'perception', 'runtime', 'current')), false);
});

test('a second install while one runs is refused', { timeout: 60_000 }, async t => {
  const { root, home } = await roots(t);
  // 100 bytes of the archive, then the connection is held open: the install keeps running.
  const release = await fakeRelease(t, root, { stallAfter: 100 });
  const worker = startWorker(t, home, { testPerception: release.testPerception });
  const seen = events(worker);
  const { installId } = await callWorker(worker, 'perception-runtime-install');
  await assert.rejects(callWorker(worker, 'perception-runtime-install'), { message: RUNTIME_BUSY });
  // An uninstall now would remove what the install writes: refused too, and the message (an install runs) is true.
  await assert.rejects(callWorker(worker, 'perception-runtime-uninstall'), { message: RUNTIME_BUSY });
  await seen.until(e => e.event === 'perception-runtime' && e.state === 'progress');
  const status = await callWorker(worker, 'perception-status', {});
  assert.equal(status.runtime.install.installId, installId, 'a view opened mid-install finds it, and can cancel it');
  assert.equal(status.runtime.install.totalBytes, release.asset.size);
  assert.deepEqual(await callWorker(worker, 'perception-runtime-cancel', { installId: 'autre' }), { cancelled: false });
  assert.deepEqual(await callWorker(worker, 'perception-runtime-cancel', { installId }), { cancelled: true });
  const end = await seen.until(e => e.event === 'perception-runtime' && e.state !== 'progress');
  assert.equal(end.state, 'cancelled', JSON.stringify(end));
  assert.equal((await callWorker(worker, 'perception-status', {})).runtime.install, null);
  assert.equal(release.server.requests.length, 1, 'one download only');
});

/** A stand-in for Hugging Face's /resolve/: announces the pinned size, sends 1000 bytes and holds the connection. */
async function holdingHf(t: T) {
  const hits: string[] = [];
  const held = new Set<ServerResponse>();
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    hits.push(request.url ?? '');
    const match = /^\/([^/]+\/[^/]+)\/resolve\/([^/]+)\/(.+)$/.exec(request.url ?? '');
    const model = match && PERCEPTION_MODELS.find(m => m.repo === match[1]);
    const file = model && [model.model, model.mmproj].find(f => f.path === decodeURIComponent(match![3]));
    if (!file) { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': file.size });
    response.write(randomBytes(1000));
    held.add(response);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>(resolve => { for (const response of held) response.destroy(); server.closeAllConnections(); server.close(() => resolve()); }));
  return { baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, hits };
}

test('perception-model-download asks Hugging Face for the pinned revision into <models>/perception/<owner>/<name>; the job never appears in catalogue-downloads nor in gguf-list', { timeout: 60_000 }, async t => {
  const { home } = await roots(t);
  const hf = await holdingHf(t);
  const worker = startWorker(t, home, { hfBaseUrl: hf.baseUrl });
  const seen = events(worker);
  const model = PERCEPTION_MODELS[0];
  await assert.rejects(callWorker(worker, 'perception-model-download', { modelId: 'inconnu' }), { message: 'Modèle de perception inconnu' });
  const job = await callWorker(worker, 'perception-model-download', { modelId: model.id });
  const folder = join(home, 'models', 'perception', ...model.repo.split('/'));
  assert.deepEqual([job.kind, job.revision, job.repo, job.variantName, job.dir, job.activate], ['perception', model.revision, model.repo, model.id, folder, false]);
  assert.deepEqual(job.files.map((f: any) => [f.path, f.size, f.sha256]), [model.model, model.mmproj].map(f => [f.path, f.size, f.sha256]), 'both pinned files');
  // The first file is being fetched, at the pinned revision, into the model's own folder.
  const part = join(folder, `${model.model.path}.part`);
  await seen.until(e => e.event === 'perception-download' && e.job.id === job.id && e.job.state === 'downloading');
  await until('the first bytes of the model file', () => existsSync(part));
  assert.deepEqual(hf.hits, [`/${model.repo}/resolve/${model.revision}/${model.model.path}`]);
  // Never a chat model: not in the catalogue's list, not in the library, and its events are perception ones only.
  assert.deepEqual(await callWorker(worker, 'catalogue-downloads'), []);
  assert.deepEqual(await callWorker(worker, 'gguf-list'), []);
  // The chat catalogue's cancel leaves a perception job alone; the perception cancel ends it and removes its .part.
  assert.deepEqual(await callWorker(worker, 'catalogue-cancel', { id: job.id }), []);
  const status = await callWorker(worker, 'perception-status', {});
  assert.equal(status.models[0].download.id, job.id);
  assert.ok(['queued', 'downloading'].includes(status.models[0].download.state), status.models[0].download.state);
  const listed = await callWorker(worker, 'perception-model-cancel', { id: job.id });
  assert.deepEqual(listed.map((j: any) => [j.id, j.state]), [[job.id, 'cancelled']]);
  await seen.until(e => e.event === 'perception-download' && e.job.id === job.id && e.job.state === 'cancelled');
  assert.equal(existsSync(part), false);
  assert.deepEqual(seen.seen.filter(e => e.event === 'catalogue-download'), [], 'no catalogue-download event for a perception job');
  assert.equal((await callWorker(worker, 'perception-status', {})).models[0].installed, false);
});

/** Records a perception model as installed: its two files (3 bytes each) and its perception-models.json entry. */
async function seedInstalledModel(home: string, modelId: string) {
  const model = PERCEPTION_MODELS.find(m => m.id === modelId)!;
  const dir = join(home, 'models', 'perception', ...model.repo.split('/'));
  await mkdir(dir, { recursive: true });
  const files = [model.model.path, model.mmproj.path];
  for (const name of files) await writeFile(join(dir, name), 'abc');
  await writeFile(join(home, 'perception-models.json'), JSON.stringify([{ id: modelId, dir, files: files.map(name => ({ name, size: 3 })), installedAt: '2026-12-04T00:00:00.000Z' }]));
  return { dir, files };
}

test('perception-project-set then perception-status { folder } shows the choice and readiness', { timeout: 60_000 }, async t => {
  const { root, home, folder } = await roots(t);
  const release = await fakeRelease(t, root);
  const worker = startWorker(t, home, { testPerception: release.testPerception });
  await assert.rejects(callWorker(worker, 'perception-project-set', { folder, mode: 'parfois', modelId: null }), { message: 'Choix de perception invalide' });
  await assert.rejects(callWorker(worker, 'perception-project-set', { folder, mode: 'on', modelId: 'inconnu' }), { message: 'Modèle de perception inconnu' });
  assert.deepEqual(await callWorker(worker, 'perception-project-set', { folder, mode: 'on', modelId: 'gemma-4-e4b' }), { mode: 'on', modelId: 'gemma-4-e4b', audioModelId: null });
  let status = await callWorker(worker, 'perception-status', { folder });
  assert.deepEqual(status.project, { mode: 'on', modelId: 'gemma-4-e4b', audioModelId: null });
  assert.equal(status.enabled, false, 'the global switch is untouched: the project turns perception on for itself');
  assert.deepEqual(status.readiness, { ready: false, reason: 'no-runtime', text: NOT_READY_TEXT['no-runtime'] });
  assert.equal((await callWorker(worker, 'perception-status', {})).project, null, 'no folder: no project');
  // Hearing: FFmpeg's own view, the global listening model, and why listening is not ready yet (the program comes first).
  assert.equal(status.media.state, 'absent');
  assert.equal(status.globalAudioModel, '');
  assert.deepEqual(status.listening, { ready: false, text: LISTENING_NOT_READY_TEXT['no-runtime'] });
  // A project's listening model is kept apart from its image model, and « Modèle global » (null) puts it back.
  assert.deepEqual(await callWorker(worker, 'perception-project-set', { folder, mode: 'on', modelId: 'gemma-4-e4b', audioModelId: 'gemma-4-e4b' }), { mode: 'on', modelId: 'gemma-4-e4b', audioModelId: 'gemma-4-e4b' });
  assert.equal((await callWorker(worker, 'perception-status', { folder })).project.audioModelId, 'gemma-4-e4b');
  assert.deepEqual(await callWorker(worker, 'perception-project-set', { folder, mode: 'on', modelId: 'gemma-4-e4b', audioModelId: null }), { mode: 'on', modelId: 'gemma-4-e4b', audioModelId: null });

  const seen = events(worker);
  await callWorker(worker, 'perception-runtime-install');
  assert.equal((await seen.until(e => e.event === 'perception-runtime' && e.state !== 'progress')).state, 'done');
  status = await callWorker(worker, 'perception-status', { folder });
  assert.deepEqual(status.readiness, { ready: false, reason: 'model-missing', text: NOT_READY_TEXT['model-missing'] });

  const { dir, files } = await seedInstalledModel(home, 'gemma-4-e4b');
  status = await callWorker(worker, 'perception-status', { folder });
  assert.deepEqual(status.models.map((m: any) => m.installed), PERCEPTION_MODELS.map(m => m.id === 'gemma-4-e4b'));
  assert.deepEqual(status.readiness, { ready: true });

  // Removed outside a turn: its files are deleted and the project's choice is no longer ready.
  status = await callWorker(worker, 'perception-model-remove', { modelId: 'gemma-4-e4b', folder });
  for (const name of files) assert.equal(existsSync(join(dir, name)), false, name);
  assert.equal(status.models[1].installed, false);
  assert.deepEqual(status.readiness, { ready: false, reason: 'model-missing', text: NOT_READY_TEXT['model-missing'] });
  assert.deepEqual(JSON.parse(await readFile(join(home, 'perception-models.json'), 'utf8')), []);

  // Back to « Hériter » without a model: the stored choice goes, and the global switch (off) decides again.
  assert.deepEqual(await callWorker(worker, 'perception-project-set', { folder, mode: 'inherit', modelId: null }), { mode: 'inherit', modelId: null, audioModelId: null });
  assert.deepEqual((await callWorker(worker, 'perception-status', { folder })).readiness, { ready: false, reason: 'off', text: NOT_READY_TEXT.off });
});

test('remove and uninstall are refused during a turn', { timeout: 60_000 }, async t => {
  const { root, home, folder } = await roots(t);
  // The test seam's model client against a server that never answers: the turn runs until it is stopped.
  const held = new Set<ServerResponse>();
  const slow = createServer((request, response) => { request.resume(); held.add(response); });
  slow.listen(0, '127.0.0.1');
  await once(slow, 'listening');
  t.after(() => new Promise<void>(resolve => { for (const response of held) response.destroy(); slow.closeAllConnections(); slow.close(() => resolve()); }));
  const testModel = { base_url: `http://127.0.0.1:${(slow.address() as AddressInfo).port}/v1` };
  const release = await fakeRelease(t, root);
  const worker = startWorker(t, home, { testProviderModule: TEST_PROVIDER_MODULE, testPerception: release.testPerception });
  const seen = events(worker);
  await callWorker(worker, 'perception-runtime-install');
  assert.equal((await seen.until(e => e.event === 'perception-runtime' && e.state !== 'progress')).state, 'done');
  const { dir, files } = await seedInstalledModel(home, 'qwen3.5-4b');

  const runs = recordAgentEvents(worker);
  const { runId } = await callWorker(worker, 'send', { folder, branchId: 'main', text: 'Bonjour', testModel });
  await runs.first(runId, event => event.kind === 'phase');
  await assert.rejects(callWorker(worker, 'perception-runtime-uninstall'), { message: PERCEPTION_TURN_BUSY });
  await assert.rejects(callWorker(worker, 'perception-model-remove', { modelId: 'qwen3.5-4b' }), { message: PERCEPTION_TURN_BUSY });
  await assert.rejects(callWorker(worker, 'perception-runtime-install'), { message: /réinstaller le programme de perception/ });
  assert.ok(existsSync(join(home, 'perception', 'runtime', 'current', 'llama-server.exe')), 'the program is still there');
  for (const name of files) assert.ok(existsSync(join(dir, name)), `${name} is still there`);

  await callWorker(worker, 'stop', { runId });
  await runs.until(runId);
  runs.stop();
  // Once the turn has ended, both are accepted.
  assert.equal((await callWorker(worker, 'perception-model-remove', { modelId: 'qwen3.5-4b' })).models[0].installed, false);
  assert.equal((await callWorker(worker, 'perception-runtime-uninstall')).state, 'absent');
});

test('migrate-data-dir is refused while the program installs', { timeout: 60_000 }, async t => {
  const { root, home, folder } = await roots(t);
  const release = await fakeRelease(t, root, { stallAfter: 100 });
  const worker = startWorker(t, home, { testPerception: release.testPerception });
  const seen = events(worker);
  const { installId } = await callWorker(worker, 'perception-runtime-install');
  const newDir = join(root, 'deplace');
  await assert.rejects(callWorker(worker, 'migrate-data-dir', { newDir }), { message: MIGRATION_PERCEPTION_BUSY });
  assert.equal(existsSync(join(newDir, 'redirect.json')), false, 'nothing moved');
  assert.deepEqual(await callWorker(worker, 'perception-runtime-cancel', { installId }), { cancelled: true });
  assert.equal((await seen.until(e => e.event === 'perception-runtime' && e.state !== 'progress')).state, 'cancelled');
  assert.deepEqual((await callWorker(worker, 'migrate-data-dir', { newDir })).errors, []);
  // After the move, until the restart: the perception writes are refused (they would land in the old home), reads stay.
  await assert.rejects(callWorker(worker, 'perception-project-set', { folder, mode: 'on', modelId: null }), /redémarre openagent/);
  await assert.rejects(callWorker(worker, 'perception-runtime-install'), /redémarre openagent/);
  await assert.rejects(callWorker(worker, 'perception-model-download', { modelId: PERCEPTION_MODELS[0].id }), /redémarre openagent/);
  assert.match((await callWorker(worker, 'perception-status', {})).readiness.text, /redémarre openagent pour retrouver la perception/);
  assert.equal((await callWorker(worker, 'perception-status', {})).runtime.state, 'absent');
});

test('after a data-home move, a perception download it stopped is said suspended, as a perception-download event and in perception-status', { timeout: 60_000 }, async t => {
  const { root, home } = await roots(t);
  const hf = await holdingHf(t);
  const worker = startWorker(t, home, { hfBaseUrl: hf.baseUrl });
  const seen = events(worker);
  const job = await callWorker(worker, 'perception-model-download', { modelId: PERCEPTION_MODELS[0].id });
  await seen.until(e => e.event === 'perception-download' && e.job.id === job.id && e.job.state === 'downloading');
  assert.deepEqual((await callWorker(worker, 'migrate-data-dir', { newDir: join(root, 'deplace') })).errors, []);
  const suspended = await seen.until(e => e.event === 'perception-download' && e.job.id === job.id && e.job.error === DOWNLOAD_SUSPENDED);
  assert.equal(suspended.job.kind, 'perception');
  assert.equal((await callWorker(worker, 'perception-status', {})).models[0].download.error, DOWNLOAD_SUSPENDED);
  assert.deepEqual(seen.seen.filter(e => e.event === 'catalogue-download'), []);
});

test('stale server records naming dead pids are cleared at start: every file of perception/servers/ and an old server.json', { timeout: 60_000 }, async t => {
  const { home } = await roots(t);
  // Processes that have ended: their pids name nothing now.
  const dead: number[] = [];
  for (let i = 0; i < 2; i += 1) {
    const child = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
    const [code] = await once(child, 'exit');
    assert.equal(code, 0);
    dead.push(child.pid!);
  }
  const servers = join(home, 'perception', 'servers');
  await mkdir(servers, { recursive: true });
  const record = join(servers, '0b6c3a52-7f0e-4a59-9d1c-2f3e4a5b6c7d.json');
  const legacy = join(home, 'perception', 'server.json');
  const other = join(servers, 'notes.txt');
  await writeFile(record, JSON.stringify({ pid: dead[0], exe: process.execPath, startedAt: Date.now() - 1000 }));
  await writeFile(legacy, JSON.stringify({ pid: dead[1], exe: process.execPath, startedAt: Date.now() - 1000 }));
  await writeFile(other, 'pas un enregistrement');
  const worker = startWorker(t, home, {}, { stdout: true });
  let out = '';
  worker.stdout.on('data', chunk => { out += chunk; });
  // The worker answers only once its start-up is done.
  await callWorker(worker, 'global-settings');
  assert.equal(existsSync(record), false, 'the record is removed');
  assert.equal(existsSync(legacy), false, 'the old single record too');
  assert.equal(existsSync(other), true, 'a file that is no record is left');
  assert.equal(out.match(/\[perception\] serveur de perception laissé par un arrêt précédent : gone/g)?.length, 2, out);
});

test('the perception seam is refused at start unless its URL is loopback and its script is fake-llama-server.mjs', { timeout: 60_000 }, async t => {
  const { home } = await roots(t);
  const refusals: Array<[Record<string, unknown>, string | RegExp]> = [
    [{ runtimeBaseUrl: 'https://example.invalid/' }, RUNTIME_URL_REFUSED],
    [{ serverScript: 'fake-llama-server.mjs' }, /serverScript doit être le chemin absolu de fake-llama-server\.mjs/],
    [{ serverScript: join(home, 'autre.mjs') }, /serverScript doit être le chemin absolu de fake-llama-server\.mjs/],
    ['oui' as unknown as Record<string, unknown>, /un objet est attendu/],
  ];
  for (const [testPerception, message] of refusals) {
    const worker = startWorker(t, home, { testPerception });
    const [error] = await once(worker, 'error');
    if (typeof message === 'string') assert.equal((error as Error).message, message);
    else assert.match((error as Error).message, message);
  }
  // The real fake script is accepted: the worker answers.
  const accepted = startWorker(t, home, { testPerception: { serverScript: FAKE_SERVER_SCRIPT } });
  assert.equal((await callWorker(accepted, 'perception-status', {})).runtime.state, 'absent');
});

test('FFmpeg installs, reports and uninstalls through the media-runtime ops, apart from the llama.cpp program', { timeout: 60_000 }, async t => {
  const { root, home } = await roots(t);
  const entries = [
    { name: `${FFMPEG_FOLDER}/bin/ffmpeg.exe`, data: randomBytes(90_000) },
    { name: `${FFMPEG_FOLDER}/bin/ffprobe.exe`, data: randomBytes(30_000) },
  ];
  const zip = buildZip(entries);
  const dir = join(root, 'media-release');
  await mkdir(dir);
  const fileName = 'ffmpeg-test-win64-lgpl-shared.zip';
  await writeFile(join(dir, fileName), zip);
  const mediaAsset: RuntimeAsset = {
    build: 'm-test', commit: '0'.repeat(10), url: FFMPEG_RUNTIME.url, fileName, size: zip.length,
    sha256: createHash('sha256').update(zip).digest('hex'), files: entries.length,
    extractedBytes: entries.reduce((sum, entry) => sum + entry.data.length, 0),
  };
  const server = await startFakePackServer(dir, { bytesPerTick: 16_384 });
  t.after(() => server.close());
  const worker = startWorker(t, home, { testPerception: { mediaBaseUrl: server.url, mediaAsset } });
  const seen = (() => {
    const list: any[] = [];
    worker.on('message', (m: any) => { if (m?.type === 'event' && m.event === 'media-runtime') list.push(m); });
    return list;
  })();
  const before = await callWorker(worker, 'perception-status', {});
  assert.equal(before.media.state, 'absent');
  const { installId } = await callWorker(worker, 'media-runtime-install');
  await until('media install ends', () => seen.some(e => e.state === 'done' || e.state === 'error'));
  assert.equal(seen.at(-1).state, 'done', JSON.stringify(seen.at(-1)));
  assert.equal(seen.at(-1).installId, installId);
  const status = await callWorker(worker, 'perception-status', {});
  assert.equal(status.media.state, 'installed');
  assert.equal(status.runtime.state, 'absent', 'the llama.cpp program is not touched');
  assert.ok(existsSync(join(home, 'perception', 'media', 'current', FFMPEG_FOLDER, 'bin', 'ffmpeg.exe')));
  const removed = await callWorker(worker, 'media-runtime-uninstall');
  assert.equal(removed.state, 'absent');
  assert.equal(existsSync(join(home, 'perception', 'media', 'current')), false);
});

test('cloud-test pings each model of the order: without keys every online one is skipped with a clear message, then the test ends', { timeout: 60_000 }, async t => {
  const { home } = await roots(t);
  const worker = startWorker(t, home);
  const seen: any[] = [];
  worker.on('message', (m: any) => { if (m?.type === 'event' && m.event === 'cloud-test') seen.push(m); });
  const { testId } = await callWorker(worker, 'cloud-test', {});
  await until('the test ends', () => seen.some(e => e.state === 'done' || e.state === 'error'));
  assert.ok(seen.every(e => e.testId === testId));
  assert.equal(seen.at(-1).state, 'done', JSON.stringify(seen.at(-1)));
  const results = seen.filter(e => e.state === 'result');
  assert.deepEqual(results.map(e => e.id), ['anthropic', 'google', 'openrouter']);
  assert.ok(results.every(e => e.skipped === true && e.ok === false && /Aucune clé/.test(e.message)));
});
