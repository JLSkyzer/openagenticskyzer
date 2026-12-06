// Op transcribe-mic (perception audio, task 7): the microphone's WAV becomes text through a real worker and the fake
// perception server. FFmpeg is NOT installed in these tests: the microphone must not need it. Nothing is written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { PERCEPTION_MODELS, PERCEPTION_RUNTIME } from '../core/perception-catalogue.mts';
import { wavFromPcm } from '../core/audio-chunks.mts';
import { LISTENING_NOT_READY_TEXT } from '../core/perception-store.mts';
import { callWorker } from './support/worker-events.mts';
import { removeAtEnd, terminateAtEnd } from './teardown.mts';

const WORKER = fileURLToPath(new URL('../worker.mjs', import.meta.url));
const FAKE_SERVER_SCRIPT = fileURLToPath(new URL('./support/fake-llama-server.mjs', import.meta.url));
const MODEL = PERCEPTION_MODELS.find(model => model.audio)!;

type T = { after(fn: () => unknown): void };

async function roots(t: T, config: Record<string, unknown> = {}) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-mic-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const folder = join(root, 'projet');
  await Promise.all([mkdir(home), mkdir(folder)]);
  const current = join(home, 'perception', 'runtime', 'current');
  await mkdir(current, { recursive: true });
  await writeFile(join(current, 'runtime.json'), JSON.stringify({ build: PERCEPTION_RUNTIME.build, sha256: '0'.repeat(64), installedAt: '2026-12-04T00:00:00.000Z' }));
  await writeFile(join(current, 'llama-server.exe'), '');
  const dir = join(home, 'models', 'perception', ...MODEL.repo.split('/'));
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, MODEL.model.path), 'ab');
  await writeFile(join(dir, MODEL.mmproj.path), 'abc');
  await writeFile(join(home, 'perception-models.json'), JSON.stringify([{
    id: MODEL.id, dir, files: [{ name: MODEL.model.path, size: 2 }, { name: MODEL.mmproj.path, size: 3 }], installedAt: '2026-12-04T00:00:00.000Z',
  }]));
  await writeFile(join(home, 'config.json'), JSON.stringify({ perception_enabled: true, perception_model: '', perception_audio_model: MODEL.id, ...config }));
  return { root, home, folder, record: join(root, 'fake-llama.jsonl') };
}

function startWorker(t: T, home: string, record: string): Worker {
  return terminateAtEnd(t, new Worker(WORKER, {
    env: { ...process.env, OPENAGENT_HOME: home, FAKE_LLAMA_RECORD: record, FAKE_LLAMA_MAX_LIFE_MS: '120000' },
    workerData: { testPerception: { serverScript: FAKE_SERVER_SCRIPT } },
  }));
}

/** Every file of a tree, relative, to compare before and after. */
async function listing(dir: string, base = dir): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await listing(full, base)); else out.push(full.slice(base.length));
  }
  return out.sort();
}

const sound = (seconds: number) => {
  const pcm = Buffer.alloc(Math.round(seconds * 16000) * 2);
  for (let i = 0; i < pcm.length / 2; i++) pcm.writeInt16LE(i % 2 === 0 ? 8000 : -8000, i * 2);
  return new Uint8Array(wavFromPcm(pcm));
};

test('the microphone gives its text without FFmpeg, and writes nothing in the data home nor the project', { timeout: 60_000 }, async t => {
  const paths = await roots(t);
  const worker = startWorker(t, paths.home, paths.record);
  // The worker's own start-up files (LISEZMOI.txt, model-downloads.json…) exist once it answers: the listing is taken then.
  await callWorker(worker, 'global-settings', {});
  // Its start-up writes are not all done at its first answer (model-downloads.json comes later): wait until the listing is stable.
  for (let stable = 0, last = ''; stable < 3;) {
    await new Promise(resolve => setTimeout(resolve, 100));
    const now = JSON.stringify(await listing(paths.home));
    stable = now === last ? stable + 1 : 0;
    last = now;
  }
  const before = { home: await listing(paths.home), folder: await listing(paths.folder) };
  const answer = await callWorker(worker, 'transcribe-mic', { folder: paths.folder, wav: sound(3) });
  assert.deepEqual(answer, { text: 'fake reply' });
  const requests = (await readFile(paths.record, 'utf8')).split('\n').filter(Boolean).map(line => JSON.parse(line)).filter(line => line.kind === 'request');
  assert.equal(requests.length, 1, 'one slice of three seconds');
  assert.equal(requests[0].body.messages[0].content[0].type, 'input_audio');
  const after = { home: await listing(paths.home), folder: await listing(paths.folder) };
  assert.deepEqual(after.folder, before.folder, 'nothing in the project');
  assert.deepEqual(after.home.filter(file => !before.home.includes(file) && !/[\\/]servers[\\/]/.test(file)), [], 'nothing new in the data home (a server record lives only while it runs)');
});

test('perception not ready: an error that says why, never a silence', { timeout: 60_000 }, async t => {
  const off = await roots(t, { perception_enabled: false });
  const worker = startWorker(t, off.home, off.record);
  await assert.rejects(callWorker(worker, 'transcribe-mic', { folder: off.folder, wav: sound(1) }), new RegExp(LISTENING_NOT_READY_TEXT.off.slice(0, 20)));
  const none = await roots(t, { perception_audio_model: '' });
  const second = startWorker(t, none.home, none.record);
  await assert.rejects(callWorker(second, 'transcribe-mic', { folder: none.folder, wav: sound(1) }), /modèle d’écoute/);
  assert.equal(existsSync(off.record), false, 'no server was started');
});

test('anything but the microphone\'s WAV is refused before any server starts', { timeout: 60_000 }, async t => {
  const paths = await roots(t);
  const worker = startWorker(t, paths.home, paths.record);
  await assert.rejects(callWorker(worker, 'transcribe-mic', { folder: paths.folder }), /WAV/);
  await assert.rejects(callWorker(worker, 'transcribe-mic', { folder: paths.folder, wav: new Uint8Array([1, 2, 3]) }), /WAV/);
  await assert.rejects(callWorker(worker, 'transcribe-mic', { folder: paths.folder, wav: 'data:audio/wav;base64,AAAA' }), /WAV/);
  assert.equal(existsSync(paths.record), false, 'no server was started');
});
