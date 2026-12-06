// The download manager against the local fake Hugging Face (tests/support/fake-hf.mts): no test reaches the network,
// every home is a temp folder, and the free space is always injected.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { appendFile, link, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ModelDownloads, sha256File, HASH_MISMATCH, NOT_ENOUGH_DISK, MODEL_DISK_MARGIN_BYTES, DISK_FULL, MODELS_DIR_GONE,
  NO_HASH, FILE_EXISTS, FILE_APPEARED, FILE_BUSY, NETWORK_FAILED, ACCESS_DENIED, ACCESS_DENIED_TOKEN_REFUSED, URL_REFUSED,
  type DownloadJob,
} from '../core/model-download.mts';
import { CatalogueInstalls } from '../core/catalogue-service.mts';
import type { ModelVariant } from '../core/hf-catalogue.mts';
import { startFakeHf } from './support/fake-hf.mts';
import { removeAtEnd, terminateAtEnd } from './teardown.mts';

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const REPO = 'owner/name';
const KB = 1024;
const TERMINAL = ['done', 'error', 'cancelled'];

function variantOf(name: string, ...files: [string, Uint8Array][]): ModelVariant {
  const entries = files.map(([path, bytes]) => ({ path, size: bytes.length, sha256: sha(bytes) }));
  return { name, files: entries, totalBytes: entries.reduce((sum, f) => sum + f.size, 0) };
}

async function until(what: string, check: () => boolean, ms = 15_000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for: ${what}`);
    await new Promise(resolve => setTimeout(resolve, 5));
  }
}

const sizeOf = (path: string) => (existsSync(path) ? statSync(path).size : -1);

async function bench(t: Parameters<typeof removeAtEnd>[0]) {
  const hf = await startFakeHf();
  const home = await mkdtemp(join(tmpdir(), 'oa-model-download-'));
  const dir = join(home, 'models');
  await mkdir(dir);
  const managers: ModelDownloads[] = [];
  removeAtEnd(t, home);
  terminateAtEnd(t, { terminate: async () => { await Promise.allSettled(managers.map(m => m.close())); await hf.close(); } });

  function open(options: Partial<ConstructorParameters<typeof ModelDownloads>[0]> = {}) {
    const done: DownloadJob[] = [];
    const changes: DownloadJob[] = [];
    const manager = new ModelDownloads({
      home,
      baseUrl: hf.baseUrl,
      freeBytes: async () => 1e15,
      retryDelaysMs: [5, 5, 5],
      onChange: job => { changes.push(job); },
      onDone: async job => { done.push(job); },
      ...options,
    });
    managers.push(manager);
    const job = (id: string) => manager.list().find(j => j.id === id)!;
    const settled = async (id: string) => {
      await until(`job ${id} to end`, () => TERMINAL.includes(job(id)?.state));
      return job(id);
    };
    return { manager, done, changes, job, settled };
  }

  const resolveHits = () => hf.hits.filter(h => h.path.includes('/resolve/') || h.path.startsWith('/blob/'));
  return { hf, home, dir, open, resolveHits, store: join(home, 'model-downloads.json') };
}

test('a two-part variant is downloaded, verified, renamed and reported once', async t => {
  const b = await bench(t);
  const one = randomBytes(300 * KB);
  const two = randomBytes(120 * KB);
  b.hf.setFile(`${REPO}/m-00001-of-00002.gguf`, one);
  b.hf.setFile(`${REPO}/m-00002-of-00002.gguf`, two);
  const { manager, done, changes, settled } = b.open({ freeBytes: undefined as never, token: async () => undefined });
  // freeBytes left to its default here: the one test that also exercises the real statfs.
  const added = await manager.add(REPO, variantOf('m', ['m-00001-of-00002.gguf', one], ['m-00002-of-00002.gguf', two]), b.dir);
  assert.equal(added.state, 'queued');
  assert.equal(added.totalBytes, one.length + two.length);
  const job = await settled(added.id);

  assert.equal(job.state, 'done', job.error ?? '');
  assert.equal(job.error, null);
  assert.equal(job.receivedBytes, job.totalBytes);
  assert.equal(job.bytesPerSecond, null);
  assert.equal(job.finalPath, join(b.dir, 'm-00001-of-00002.gguf'));
  assert.deepEqual(await readFile(join(b.dir, 'm-00001-of-00002.gguf')), one);
  assert.deepEqual(await readFile(join(b.dir, 'm-00002-of-00002.gguf')), two);
  assert.equal(existsSync(join(b.dir, 'm-00001-of-00002.gguf.part')), false);
  assert.equal(existsSync(join(b.dir, 'm-00002-of-00002.gguf.part')), false);
  assert.equal(done.length, 1);
  assert.equal(done[0].state, 'done');
  assert.equal(done[0].finalPath, job.finalPath);
  assert.deepEqual([...new Set(changes.map(c => c.state))], ['queued', 'downloading', 'verifying', 'done']);
  await manager.close();
  const saved = JSON.parse(await readFile(b.store, 'utf8'));
  assert.equal(saved.jobs[0].state, 'done');
  assert.deepEqual(saved.parts, {}, 'no record of a .part that no longer exists');
});

test('Review Focus 1: the token goes to huggingface, never across a redirect to another host', async t => {
  const b = await bench(t);
  const bytes = randomBytes(40 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { redirect: 'other-port' });
  const { manager, settled } = b.open({ token: async () => 'hf_secret_value' });
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'done', job.error ?? '');
  const hits = b.resolveHits();
  assert.equal(hits.length, 2);
  assert.match(hits[0].path, /\/resolve\/main\/a\.gguf$/);
  assert.equal(hits[0].authorization, 'Bearer hf_secret_value');
  assert.match(hits[1].path, /^\/blob\//);
  assert.equal(hits[1].authorization, undefined);
  assert.equal(hits[0].userAgent, 'openagent');
  assert.equal((await readFile(b.store, 'utf8')).includes('hf_secret_value'), false, 'the token is never persisted');
});

test('a revoked token (401) does not stop a public file: it is downloaded again without the token', async t => {
  const b = await bench(t);
  const bytes = randomBytes(10 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { redirect: 'none' });
  b.hf.refuseToken('hf_revoked');
  const { manager, settled } = b.open({ token: async () => 'hf_revoked' });
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'done', job.error ?? '');
  assert.deepEqual(await readFile(join(b.dir, 'a.gguf')), bytes);
  assert.deepEqual(b.resolveHits().map(h => h.authorization), ['Bearer hf_revoked', undefined]);
});

test('a revoked token on a restricted file: the refusal says the token, not « restreint » alone', async t => {
  const b = await bench(t);
  const bytes = randomBytes(10 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { status: 401 });
  b.hf.refuseToken('hf_revoked');
  const { manager, settled } = b.open({ token: async () => 'hf_revoked' });
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'error');
  assert.equal(job.error, ACCESS_DENIED_TOKEN_REFUSED);
  assert.match(ACCESS_DENIED_TOKEN_REFUSED, /^Hugging Face refuse ton jeton \(révoqué, expiré ou mal copié\) et ce modèle est restreint : corrige le jeton dans Réglages › Général › HuggingFace\.$/);
});

test('a file of a removed repository (401 RepoNotFound) with a valid token: access denied, not « jeton », and asked once', async t => {
  const b = await bench(t);
  const bytes = randomBytes(10 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { redirect: 'none' });
  b.hf.removeRepo(REPO);
  const { manager, settled } = b.open({ token: async () => 'hf_good' });
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'error');
  assert.equal(job.error, ACCESS_DENIED);
  assert.deepEqual(b.resolveHits().map(h => h.authorization), ['Bearer hf_good']);
});

test('a relative redirect stays on the host, so it keeps the token', async t => {
  const b = await bench(t);
  const bytes = randomBytes(10 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { redirect: 'relative' });
  const { manager, settled } = b.open({ token: async () => 'hf_secret_value' });
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'done', job.error ?? '');
  const hits = b.hf.hits.filter(h => h.path.includes('a.gguf'));
  assert.equal(hits.length, 2);
  assert.deepEqual(hits.map(h => h.authorization), ['Bearer hf_secret_value', 'Bearer hf_secret_value']);
});

test('a connection cut mid-stream is retried with the right Range and the file is byte-exact', async t => {
  const b = await bench(t);
  const bytes = randomBytes(200 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { cutAfter: 70 * KB, redirect: 'none' });
  const { manager, done, settled } = b.open();
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'done', job.error ?? '');
  assert.deepEqual(b.resolveHits().map(h => h.range), [undefined, `bytes=${70 * KB}-`]);
  assert.deepEqual(await readFile(join(b.dir, 'a.gguf')), bytes);
  assert.equal(done.length, 1);
});

// Task 7 review C1: the progress was reported only once 250 ms had passed since the job started AND a chunk arrived; a
// transfer whose first burst lands at once then stalls stayed at « 0 % / Temps restant inconnu » on the page.
test('the first bytes of a transfer are reported at once, even when nothing follows them', async t => {
  const b = await bench(t);
  const bytes = randomBytes(150 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { holdAfter: 60 * KB, redirect: 'none' });
  const { manager, changes } = b.open();
  await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir);
  await until('the first bytes on disk', () => sizeOf(join(b.dir, 'a.gguf.part')) === 60 * KB);
  await until('a progress report with them', () => changes.some(job => job.state === 'downloading' && job.receivedBytes > 0), 2000);
  await manager.close();
});

test('close() during a download, then a new manager and resume() finishes it from where it stopped', async t => {
  const b = await bench(t);
  const bytes = randomBytes(150 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { holdAfter: 60 * KB, redirect: 'none' });
  const first = b.open();
  const added = await first.manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir);
  await until('the first bytes on disk', () => sizeOf(join(b.dir, 'a.gguf.part')) === 60 * KB);
  await first.manager.close();
  assert.equal(sizeOf(join(b.dir, 'a.gguf.part')), 60 * KB, 'close keeps the .part');
  assert.equal(first.done.length, 0);
  assert.equal(JSON.parse(await readFile(b.store, 'utf8')).jobs[0].state, 'downloading');

  const second = b.open();
  await second.manager.resume();
  const job = await second.settled(added.id);
  assert.equal(job.state, 'done', job.error ?? '');
  assert.deepEqual(b.resolveHits().map(h => h.range), [undefined, `bytes=${60 * KB}-`]);
  assert.deepEqual(await readFile(join(b.dir, 'a.gguf')), bytes);
  assert.equal(second.done.length, 1);
});

// The worker closes the queue before the data home moves (migrate-data-dir): once close() has resolved, nothing may
// write the queue file or touch a .part, or the move would race it and a later write would land in the old home.
test('after close(), add and cancel are refused and write nothing: neither the queue file nor a .part', async t => {
  const b = await bench(t);
  const one = randomBytes(40 * KB);
  const two = randomBytes(10 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, one, { holdAfter: 15 * KB, redirect: 'none' });
  b.hf.setFile(`${REPO}/b.gguf`, two, { redirect: 'none' });
  const { manager, job } = b.open();
  await manager.add(REPO, variantOf('a', ['a.gguf', one]), b.dir);
  const queued = await manager.add(REPO, variantOf('b', ['b.gguf', two]), b.dir);
  await until('the first bytes on disk', () => sizeOf(join(b.dir, 'a.gguf.part')) === 15 * KB);
  await manager.close();
  const stored = await readFile(b.store, 'utf8');
  // A .part the queued job would own: cancelling it would remove it.
  await writeFile(join(b.dir, 'b.gguf.part'), 'partial');

  await assert.rejects(manager.cancel(queued.id), /fermé/);
  await assert.rejects(manager.add(REPO, variantOf('c', ['c.gguf', two]), b.dir), /fermé/);
  assert.equal(job(queued.id).state, 'queued');
  assert.equal(await readFile(b.store, 'utf8'), stored, 'the queue file is unchanged');
  assert.equal(await readFile(join(b.dir, 'b.gguf.part'), 'utf8'), 'partial', 'the .part is untouched');
  assert.equal(sizeOf(join(b.dir, 'a.gguf.part')), 15 * KB);
});

test('a wrong hash: error, HASH_MISMATCH, no final file, no .part, onDone not called', async t => {
  const b = await bench(t);
  const bytes = randomBytes(30 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes);
  const { manager, done, settled } = b.open();
  const variant = variantOf('a', ['a.gguf', bytes]);
  variant.files[0].sha256 = 'a'.repeat(64);
  const job = await settled((await manager.add(REPO, variant, b.dir)).id);
  assert.equal(job.state, 'error');
  assert.equal(job.error, HASH_MISMATCH);
  assert.equal(job.finalPath, null);
  assert.equal(existsSync(join(b.dir, 'a.gguf')), false);
  assert.equal(existsSync(join(b.dir, 'a.gguf.part')), false);
  assert.equal(done.length, 0);
});

test('a split model appears under its final names only when every part is verified', async t => {
  const b = await bench(t);
  const one = randomBytes(20 * KB);
  const two = randomBytes(20 * KB);
  b.hf.setFile(`${REPO}/m-00001-of-00002.gguf`, one);
  b.hf.setFile(`${REPO}/m-00002-of-00002.gguf`, two);
  const { manager, done, settled } = b.open();
  const variant = variantOf('m', ['m-00001-of-00002.gguf', one], ['m-00002-of-00002.gguf', two]);
  variant.files[1].sha256 = 'b'.repeat(64);
  const job = await settled((await manager.add(REPO, variant, b.dir)).id);
  assert.equal(job.error, HASH_MISMATCH);
  assert.equal(existsSync(join(b.dir, 'm-00001-of-00002.gguf')), false, 'the good part is not exposed alone');
  assert.equal(existsSync(join(b.dir, 'm-00002-of-00002.gguf')), false);
  assert.equal(done.length, 0);
});

test('free space below the need: NOT_ENOUGH_DISK before any request, exactly the need goes through', async t => {
  const b = await bench(t);
  const bytes = randomBytes(10 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes);
  const need = bytes.length + MODEL_DISK_MARGIN_BYTES;
  const asked: string[] = [];
  const short = b.open({ freeBytes: async dir => { asked.push(dir); return need - 1; } });
  const refused = await short.settled((await short.manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(refused.state, 'error');
  assert.equal(refused.error, NOT_ENOUGH_DISK);
  assert.equal(b.resolveHits().length, 0);
  assert.deepEqual(asked, [b.dir]);
  await short.manager.close();

  const enough = b.open({ freeBytes: async () => need });
  const job = await enough.settled((await enough.manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'done', job.error ?? '');
});

test('on a resume only what is still to come needs disk space: the .part already holds the rest', async t => {
  const b = await bench(t);
  const bytes = randomBytes(100 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { holdAfter: 40 * KB, redirect: 'none' });
  const first = b.open();
  const added = await first.manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir);
  await until('the first bytes on disk', () => sizeOf(join(b.dir, 'a.gguf.part')) === 40 * KB);
  await first.manager.close();

  const second = b.open({ freeBytes: async () => 60 * KB + MODEL_DISK_MARGIN_BYTES });
  await second.manager.resume();
  const job = await second.settled(added.id);
  assert.equal(job.state, 'done', job.error ?? '');
});

test('Review Focus 2: ENOSPC while writing ends the job in French, nothing is final, the next job still starts', async t => {
  const b = await bench(t);
  const one = randomBytes(30 * KB);
  const two = randomBytes(30 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, one);
  b.hf.setFile(`${REPO}/b.gguf`, two);
  let failed = false;
  const { manager, done, settled } = b.open({
    writeChunk: async (handle, chunk) => {
      if (!failed) { failed = true; throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' }); }
      await handle.write(chunk);
    },
  });
  const a = await manager.add(REPO, variantOf('a', ['a.gguf', one]), b.dir);
  const c = await manager.add(REPO, variantOf('b', ['b.gguf', two]), b.dir);
  const refused = await settled(a.id);
  assert.equal(refused.state, 'error');
  assert.equal(refused.error, DISK_FULL);
  assert.match(DISK_FULL, /^Le disque est plein/);
  assert.equal(existsSync(join(b.dir, 'a.gguf')), false);
  assert.equal(b.resolveHits().filter(h => h.path.includes('a.gguf') && h.path.includes('/resolve/')).length, 1, 'a full disk is not retried');
  const next = await settled(c.id);
  assert.equal(next.state, 'done', next.error ?? '');
  assert.deepEqual(done.map(j => j.id), [c.id]);
});

test('Review Focus 4: a pending job whose folder is gone goes to error on resume, and the folder is not recreated', async t => {
  const b = await bench(t);
  const bytes = randomBytes(50 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { holdAfter: 10 * KB, redirect: 'none' });
  const first = b.open();
  const added = await first.manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir);
  await until('the first bytes on disk', () => sizeOf(join(b.dir, 'a.gguf.part')) === 10 * KB);
  await first.manager.close();
  await rm(b.dir, { recursive: true });
  const before = b.resolveHits().length;

  const second = b.open();
  await second.manager.resume();
  const job = second.job(added.id);
  assert.equal(job.state, 'error');
  assert.equal(job.error, MODELS_DIR_GONE);
  assert.equal(existsSync(b.dir), false);
  assert.equal(b.resolveHits().length, before, 'no request for it');
  assert.equal(second.changes.at(-1)?.state, 'error', 'the error is announced');
  assert.equal(second.done.length, 0);
});

test('cancel during a download removes the .part, ends in cancelled and starts the next', async t => {
  const b = await bench(t);
  const one = randomBytes(40 * KB);
  const two = randomBytes(10 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, one, { holdAfter: 15 * KB, redirect: 'none' });
  b.hf.setFile(`${REPO}/b.gguf`, two, { redirect: 'none' });
  const { manager, done, job, settled } = b.open();
  const a = await manager.add(REPO, variantOf('a', ['a.gguf', one]), b.dir);
  const c = await manager.add(REPO, variantOf('b', ['b.gguf', two]), b.dir);
  await until('the first bytes on disk', () => sizeOf(join(b.dir, 'a.gguf.part')) === 15 * KB);
  assert.equal(job(c.id).state, 'queued', 'a second add waits: one download at a time');
  assert.equal(b.resolveHits().some(h => h.path.includes('b.gguf')), false);

  await manager.cancel(a.id);
  assert.equal(job(a.id).state, 'cancelled');
  assert.equal(job(a.id).error, null);
  assert.equal(existsSync(join(b.dir, 'a.gguf.part')), false);
  const next = await settled(c.id);
  assert.equal(next.state, 'done', next.error ?? '');
  assert.deepEqual(done.map(d => d.id), [c.id]);
});

test('cancelling a queued job never requests it, and cancelling a job in error clears its .part', async t => {
  const b = await bench(t);
  const one = randomBytes(30 * KB);
  const two = randomBytes(10 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, one, { cutAfter: 10 * KB, redirect: 'none' });
  b.hf.setFile(`${REPO}/b.gguf`, two, { redirect: 'none' });
  let writes = 0;
  const { manager, job, settled } = b.open({
    writeChunk: async (handle, chunk) => {
      writes++;
      if (writes > 1) throw Object.assign(new Error('denied'), { code: 'EACCES' });
      await handle.write(chunk);
    },
  });
  const a = await manager.add(REPO, variantOf('a', ['a.gguf', one]), b.dir);
  const queued = await manager.add(REPO, variantOf('b', ['b.gguf', two]), b.dir);
  await manager.cancel(queued.id);
  assert.equal(job(queued.id).state, 'cancelled');
  const failed = await settled(a.id);
  assert.equal(failed.state, 'error');
  assert.equal(b.resolveHits().some(h => h.path.includes('b.gguf')), false);
  assert.equal(existsSync(join(b.dir, 'a.gguf.part')), true, 'an error keeps the .part for a later try');
  await manager.cancel(a.id);
  assert.equal(job(a.id).state, 'cancelled');
  assert.equal(existsSync(join(b.dir, 'a.gguf.part')), false);
});

test('a server that answers 200 to a Range restarts at zero, and nothing is appended', async t => {
  const b = await bench(t);
  const bytes = randomBytes(90 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { ranges: false, cutAfter: 30 * KB, redirect: 'none' });
  const { manager, settled } = b.open();
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'done', job.error ?? '');
  assert.deepEqual(b.resolveHits().map(h => h.range), [undefined, `bytes=${30 * KB}-`]);
  assert.deepEqual(await readFile(join(b.dir, 'a.gguf')), bytes);
});

async function closedMidway(b: Awaited<ReturnType<typeof bench>>, bytes: Uint8Array, at: number) {
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { holdAfter: at, redirect: 'none' });
  const first = b.open();
  const added = await first.manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir);
  await until('the first bytes on disk', () => sizeOf(join(b.dir, 'a.gguf.part')) === at);
  await first.manager.close();
  return added;
}

test('a change of the expected hash in the job restarts at zero', async t => {
  const b = await bench(t);
  const old = randomBytes(60 * KB);
  const added = await closedMidway(b, old, 20 * KB);
  const fresh = randomBytes(60 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, fresh, { redirect: 'none' });
  const saved = JSON.parse(await readFile(b.store, 'utf8'));
  saved.jobs[0].files[0].sha256 = sha(fresh);
  await writeFile(b.store, JSON.stringify(saved));

  const second = b.open();
  await second.manager.resume();
  const job = await second.settled(added.id);
  assert.equal(job.state, 'done', job.error ?? '');
  assert.deepEqual(b.resolveHits().map(h => h.range), [undefined, undefined]);
  assert.deepEqual(await readFile(join(b.dir, 'a.gguf')), fresh);
});

test('a change of the expected size in the job restarts at zero', async t => {
  const b = await bench(t);
  const added = await closedMidway(b, randomBytes(60 * KB), 20 * KB);
  const fresh = randomBytes(80 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, fresh, { redirect: 'none' });
  const saved = JSON.parse(await readFile(b.store, 'utf8'));
  saved.jobs[0].files[0] = { path: 'a.gguf', size: fresh.length, sha256: sha(fresh) };
  await writeFile(b.store, JSON.stringify(saved));

  const second = b.open();
  await second.manager.resume();
  const job = await second.settled(added.id);
  assert.equal(job.state, 'done', job.error ?? '');
  assert.equal(job.totalBytes, fresh.length, 'the total follows the files');
  assert.deepEqual(b.resolveHits().map(h => h.range), [undefined, undefined]);
  assert.deepEqual(await readFile(join(b.dir, 'a.gguf')), fresh);
});

test('a .part larger than expected restarts at zero', async t => {
  const b = await bench(t);
  const bytes = randomBytes(40 * KB);
  const added = await closedMidway(b, bytes, 10 * KB);
  await appendFile(join(b.dir, 'a.gguf.part'), randomBytes(50 * KB));
  const second = b.open();
  await second.manager.resume();
  const job = await second.settled(added.id);
  assert.equal(job.state, 'done', job.error ?? '');
  assert.deepEqual(b.resolveHits().map(h => h.range), [undefined, undefined]);
  assert.deepEqual(await readFile(join(b.dir, 'a.gguf')), bytes);
});

test('a .part that is complete is verified without another request', async t => {
  const b = await bench(t);
  const bytes = randomBytes(40 * KB);
  const added = await closedMidway(b, bytes, 10 * KB);
  await writeFile(join(b.dir, 'a.gguf.part'), bytes);
  const before = b.resolveHits().length;
  const second = b.open();
  await second.manager.resume();
  const job = await second.settled(added.id);
  assert.equal(job.state, 'done', job.error ?? '');
  assert.equal(b.resolveHits().length, before);
  assert.deepEqual(await readFile(join(b.dir, 'a.gguf')), bytes);
});

test('a .part from nobody knows where is not trusted: the download starts at zero', async t => {
  const b = await bench(t);
  const bytes = randomBytes(20 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { redirect: 'none' });
  await writeFile(join(b.dir, 'a.gguf.part'), randomBytes(5 * KB));
  const { manager, settled } = b.open();
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'done', job.error ?? '');
  assert.deepEqual(b.resolveHits().map(h => h.range), [undefined]);
  assert.deepEqual(await readFile(join(b.dir, 'a.gguf')), bytes);
});

test('a crash between two renames: the part already final is checked, not fetched again', async t => {
  const b = await bench(t);
  const one = randomBytes(20 * KB);
  const two = randomBytes(30 * KB);
  b.hf.setFile(`${REPO}/m-00001-of-00002.gguf`, one, { redirect: 'none' });
  b.hf.setFile(`${REPO}/m-00002-of-00002.gguf`, two, { holdAfter: 5 * KB, redirect: 'none' });
  const first = b.open();
  const added = await first.manager.add(REPO, variantOf('m', ['m-00001-of-00002.gguf', one], ['m-00002-of-00002.gguf', two]), b.dir);
  await until('the second part on disk', () => sizeOf(join(b.dir, 'm-00002-of-00002.gguf.part')) === 5 * KB);
  await first.manager.close();
  // What a crash just after the first rename leaves behind.
  await writeFile(join(b.dir, 'm-00001-of-00002.gguf'), one);
  await rm(join(b.dir, 'm-00001-of-00002.gguf.part'));

  const before = b.resolveHits().length;
  const second = b.open();
  await second.manager.resume();
  const job = await second.settled(added.id);
  assert.equal(job.state, 'done', job.error ?? '');
  assert.deepEqual(b.resolveHits().slice(before).map(h => h.path.includes('00002')), [true]);
  assert.deepEqual(await readFile(join(b.dir, 'm-00002-of-00002.gguf')), two);
  assert.equal(second.done.length, 1);
});

test('another file already under the final name is never overwritten', async t => {
  const b = await bench(t);
  const bytes = randomBytes(10 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes);
  const mine = randomBytes(10 * KB); // same size, other content: only the hash can tell
  await writeFile(join(b.dir, 'a.gguf'), mine);
  const { manager, done, settled } = b.open();
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'error');
  assert.equal(job.error, FILE_EXISTS);
  assert.deepEqual(await readFile(join(b.dir, 'a.gguf')), mine);
  assert.equal(done.length, 0);
  assert.equal(b.resolveHits().length, 0);
});

test('network failures that make no progress end in a French error, keep the .part, and the next job starts', async t => {
  const b = await bench(t);
  const one = randomBytes(20 * KB);
  const two = randomBytes(5 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, one, { cutAfter: 0, cutTimes: 100, redirect: 'none' });
  b.hf.setFile(`${REPO}/b.gguf`, two, { redirect: 'none' });
  const { manager, settled } = b.open();
  const a = await manager.add(REPO, variantOf('a', ['a.gguf', one]), b.dir);
  const c = await manager.add(REPO, variantOf('b', ['b.gguf', two]), b.dir);
  const failed = await settled(a.id);
  assert.equal(failed.state, 'error');
  assert.equal(failed.error, NETWORK_FAILED);
  assert.equal(b.resolveHits().filter(h => h.path.includes('a.gguf')).length, 4, 'one try and three retries');
  assert.equal((await settled(c.id)).state, 'done');
});

test('a server that stops sending is treated as a cut: the download resumes after the idle limit', async t => {
  const b = await bench(t);
  const bytes = randomBytes(60 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { holdAfter: 25 * KB, redirect: 'none' });
  const { manager, settled } = b.open({ idleTimeoutMs: 150 });
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'done', job.error ?? '');
  assert.deepEqual(b.resolveHits().map(h => h.range), [undefined, `bytes=${25 * KB}-`]);
  assert.deepEqual(await readFile(join(b.dir, 'a.gguf')), bytes);
});

test('a refused access is final at once, with no retry', async t => {
  const b = await bench(t);
  const bytes = randomBytes(5 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { status: 403 });
  const { manager, settled } = b.open();
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'error');
  assert.equal(job.error, ACCESS_DENIED);
  assert.equal(b.resolveHits().length, 1);
});

test('a request limit (429) that lasts ends the download saying so, not « injoignable »', async t => {
  const b = await bench(t);
  const bytes = randomBytes(5 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { status: 429 });
  const { manager, settled } = b.open();
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'error');
  assert.equal(job.error, 'Hugging Face limite les requêtes pour le moment. Réessaie dans un instant.');
  assert.equal(b.resolveHits().length, 4, 'still tried again first');
});

test('at most five redirects are followed', async t => {
  const b = await bench(t);
  const bytes = randomBytes(5 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { location: `/${REPO}/resolve/main/a.gguf` });
  const { manager, settled } = b.open();
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'error');
  assert.equal(job.error, URL_REFUSED);
  assert.equal(b.resolveHits().length, 6, 'the first request and five redirects');
});

test('a redirect to plain http outside the loopback seam is refused without being requested', async t => {
  const b = await bench(t);
  const bytes = randomBytes(5 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { location: 'http://cdn.example.invalid/a.gguf' });
  const { manager, settled } = b.open({ retryDelaysMs: [60_000] });
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'error');
  assert.equal(job.error, URL_REFUSED);
});

test('progress is reported at most four times a second, with a speed', async t => {
  const b = await bench(t);
  const bytes = randomBytes(4096 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { redirect: 'none' });
  const stamps: { at: number; job: DownloadJob }[] = [];
  let chunks = 0;
  const { manager, settled } = b.open({
    onChange: job => { stamps.push({ at: performance.now(), job }); },
    writeChunk: async (handle, chunk) => {
      chunks++;
      await new Promise(resolve => setTimeout(resolve, 15));
      await handle.write(chunk);
    },
  });
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'done', job.error ?? '');
  const progress = stamps.filter(s => s.job.state === 'downloading' && s.job.receivedBytes > 0);
  assert.ok(progress.length >= 2, `only ${progress.length} progress events`);
  assert.ok(chunks > progress.length * 2, `${chunks} chunks for ${progress.length} events: nothing was throttled`);
  for (let i = 1; i < progress.length; i++) {
    const gap = progress[i].at - progress[i - 1].at;
    assert.ok(gap >= 200, `two progress events ${gap} ms apart`);
  }
  assert.ok(progress.every(s => (s.job.bytesPerSecond ?? 0) > 0), 'every progress event carries a speed');
  assert.ok(progress[1].job.receivedBytes > progress[0].job.receivedBytes);
});

test('an install that onDone refuses ends in error, in French, with the file kept', async t => {
  const b = await bench(t);
  const bytes = randomBytes(5 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes);
  const { manager, settled } = b.open({ onDone: async () => { throw new Error('bibliothèque illisible'); } });
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'error');
  assert.equal(job.error, "Le modèle est téléchargé et vérifié, mais son ajout a échoué : bibliothèque illisible");
  assert.equal(existsSync(join(b.dir, 'a.gguf')), true);
});

test('a cancel too late changes nothing, and settled() resolves only once the install has recorded the model', async t => {
  const b = await bench(t);
  const bytes = randomBytes(5 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  let recording = false;
  const { manager, settled } = b.open({ onDone: async () => { recording = true; await held; } });
  const { id } = await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir);
  await until('the install to be recording', () => recording);
  await manager.cancel(id);
  assert.equal(manager.list()[0].state, 'verifying');
  let over = false;
  const waited = manager.settled(id).then(() => { over = true; });
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(over, false);
  release();
  await waited;
  assert.equal((await settled(id)).state, 'done');
  await manager.settled(id);
});

test('add refuses what cannot be installed safely, before creating anything', async t => {
  const b = await bench(t);
  const { manager } = b.open();
  const good = randomBytes(1 * KB);
  const missingHash = variantOf('a', ['a.gguf', good]);
  missingHash.files[0].sha256 = null;
  await assert.rejects(manager.add(REPO, missingHash, b.dir), { message: NO_HASH });
  await assert.rejects(manager.add(REPO, variantOf('a', ['../evil.gguf', good]), b.dir), { message: 'Nom de fichier refusé' });
  await assert.rejects(manager.add(REPO, variantOf('a', ['a.exe', good]), b.dir), { message: 'Nom de fichier refusé' });
  await assert.rejects(manager.add('owner/..', variantOf('a', ['a.gguf', good]), b.dir), /Dépôt refusé/);
  await assert.rejects(manager.add(REPO, variantOf('a', ['x/a.gguf', good], ['y/a.gguf', good]), b.dir), { message: 'Nom de fichier refusé' });
  assert.deepEqual(manager.list(), []);
});

test('adding the same variant twice gives the same job; another model on the same file is refused', async t => {
  const b = await bench(t);
  const bytes = randomBytes(20 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { holdAfter: 5 * KB, redirect: 'none' });
  const { manager } = b.open();
  const variant = variantOf('a', ['a.gguf', bytes]);
  const first = await manager.add(REPO, variant, b.dir);
  const again = await manager.add(REPO, variant, b.dir);
  assert.equal(again.id, first.id);
  assert.equal(manager.list().length, 1);
  await assert.rejects(manager.add('other/repo', variant, b.dir), { message: FILE_BUSY });
});

test('adding again after an error replaces the old line and resumes its .part', async t => {
  const b = await bench(t);
  const bytes = randomBytes(30 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { redirect: 'none', holdAfter: 12 * KB });
  const { manager, job, settled } = b.open({ idleTimeoutMs: 60, retryDelaysMs: [] });
  const variant = variantOf('a', ['a.gguf', bytes]);
  const first = await manager.add(REPO, variant, b.dir);
  const failed = await settled(first.id);
  assert.equal(failed.error, NETWORK_FAILED);
  assert.equal(sizeOf(join(b.dir, 'a.gguf.part')), 12 * KB);

  const second = await manager.add(REPO, variant, b.dir);
  assert.notEqual(second.id, first.id);
  assert.equal(job(first.id), undefined, 'the old line is replaced');
  const done = await settled(second.id);
  assert.equal(done.state, 'done', done.error ?? '');
  assert.equal(b.resolveHits().at(-1)?.range, `bytes=${12 * KB}-`);
});

test('after a restart the finished lines are gone, the failed one stays so its .part can be cleared', async t => {
  const b = await bench(t);
  const good = randomBytes(5 * KB);
  const bad = randomBytes(5 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, good);
  b.hf.setFile(`${REPO}/b.gguf`, bad, { status: 403 });
  const first = b.open();
  const a = await first.manager.add(REPO, variantOf('a', ['a.gguf', good]), b.dir);
  const c = await first.manager.add(REPO, variantOf('b', ['b.gguf', bad]), b.dir);
  await first.settled(a.id);
  await first.settled(c.id);
  await first.manager.close();

  const second = b.open();
  await second.manager.resume();
  assert.deepEqual(second.manager.list().map(j => j.id), [c.id]);
  assert.equal(second.manager.list()[0].error, ACCESS_DENIED);
});

// T7-M9: the page forgot after a restart which job was « Installer et utiliser ».
test('the « use it » wish travels with the job: in its events, and in its failed line after a restart', async t => {
  const b = await bench(t);
  const good = randomBytes(4 * KB);
  const bad = randomBytes(4 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, good);
  b.hf.setFile(`${REPO}/b.gguf`, bad, { status: 403 });
  const first = b.open();
  const a = await first.manager.add(REPO, variantOf('a', ['a.gguf', good]), b.dir, true);
  const c = await first.manager.add(REPO, variantOf('b', ['b.gguf', bad]), b.dir, true);
  assert.equal(a.activate, true);
  assert.equal((await first.settled(a.id)).activate, true);
  assert.equal(first.done[0].activate, true, 'the done job says it');
  assert.equal((await first.settled(c.id)).state, 'error');
  await first.manager.close();

  const second = b.open();
  await second.manager.resume();
  assert.deepEqual(second.manager.list().map(j => [j.id, j.state, j.activate]), [[c.id, 'error', true]]);

  // A plain install says false; asked again with the wish while it runs, the running line takes it.
  const held = randomBytes(4 * KB);
  b.hf.setFile(`${REPO}/h.gguf`, held, { holdAfter: 1 * KB, redirect: 'none' });
  const plain = await second.manager.add(REPO, variantOf('h', ['h.gguf', held]), b.dir);
  assert.equal(plain.activate, false);
  const again = await second.manager.add(REPO, variantOf('h', ['h.gguf', held]), b.dir, true);
  assert.deepEqual([again.id, again.activate], [plain.id, true]);
  assert.equal(second.changes.at(-1)?.activate, true, 'the page is told');
});

test('a stored line without the wish field reads as not asked', async t => {
  const b = await bench(t);
  const old = { id: 'old', repo: REPO, variantName: 'a', dir: b.dir, files: [], state: 'error', receivedBytes: 0, totalBytes: 0, bytesPerSecond: null, error: 'x', finalPath: null };
  await writeFile(b.store, JSON.stringify({ jobs: [old], parts: {} }));
  const { manager } = b.open();
  await manager.resume();
  assert.equal(manager.list()[0].activate, false);
});

const REVISION = '0123456789abcdef0123456789abcdef01234567';

test('a job asked with revision <sha> fetches /resolve/<sha>/ and keeps it across close and resume', async t => {
  const b = await bench(t);
  const bytes = randomBytes(120 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { holdAfter: 40 * KB, redirect: 'none' });
  const first = b.open();
  const added = await first.manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir, false, { revision: REVISION });
  assert.deepEqual([added.kind, added.revision], ['chat', REVISION]);
  await until('the first bytes on disk', () => sizeOf(join(b.dir, 'a.gguf.part')) === 40 * KB);
  await first.manager.close();
  const saved = JSON.parse(await readFile(b.store, 'utf8'));
  assert.equal(saved.jobs[0].revision, REVISION);

  const second = b.open();
  await second.manager.resume();
  const job = await second.settled(added.id);
  assert.equal(job.state, 'done', job.error ?? '');
  assert.equal(job.revision, REVISION);
  assert.deepEqual(b.resolveHits().map(h => [h.revision, h.range]), [[REVISION, undefined], [REVISION, `bytes=${40 * KB}-`]]);
  assert.match(b.resolveHits()[0].path, new RegExp(`^/${REPO}/resolve/${REVISION}/a\\.gguf$`));
});

test('a stored job without kind or revision is read as chat on main', async t => {
  const b = await bench(t);
  const bytes = randomBytes(10 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { redirect: 'none' });
  const old = {
    id: 'old', repo: REPO, variantName: 'a', dir: b.dir, files: variantOf('a', ['a.gguf', bytes]).files, state: 'queued',
    receivedBytes: 0, totalBytes: bytes.length, bytesPerSecond: null, error: null, finalPath: null, activate: false,
  };
  await writeFile(b.store, JSON.stringify({ jobs: [old], parts: {} }));
  const { manager, done, settled } = b.open();
  await manager.resume();
  const job = await settled('old');
  assert.equal(job.state, 'done', job.error ?? '');
  assert.deepEqual([job.kind, job.revision], ['chat', 'main']);
  assert.deepEqual([done[0].kind, done[0].revision], ['chat', 'main']);
  assert.deepEqual(b.resolveHits().map(h => h.revision), ['main']);
});

test('a revision that is not main nor 40 hex is refused', async t => {
  const b = await bench(t);
  const bytes = randomBytes(2 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes);
  const { manager } = b.open();
  const variant = variantOf('a', ['a.gguf', bytes]);
  for (const revision of ['', 'master', 'v1.0', REVISION.slice(1), `${REVISION}0`, `${REVISION.slice(1)}g`, 'main/../x', 42 as unknown as string]) {
    await assert.rejects(manager.add(REPO, variant, join(b.home, 'never'), false, { revision }), { message: 'Révision refusée.' });
  }
  assert.deepEqual(manager.list(), []);
  assert.equal(existsSync(join(b.home, 'never')), false, 'nothing is created for a refused revision');
  await manager.close();

  // The same rule for a line read back from the queue file: refused before any request.
  const edited = {
    id: 'edited', repo: REPO, variantName: 'a', dir: b.dir, files: variant.files, state: 'queued', receivedBytes: 0,
    totalBytes: bytes.length, bytesPerSecond: null, error: null, finalPath: null, activate: false, kind: 'chat', revision: '../../other',
  };
  await writeFile(b.store, JSON.stringify({ jobs: [edited], parts: {} }));
  const second = b.open();
  await second.manager.resume();
  const job = await second.settled('edited');
  assert.equal(job.state, 'error');
  assert.equal(job.error, 'Révision refusée.');
  assert.equal(b.hf.hits.length, 0, 'no request');
});

test('resume is safe on an absent store, and add works without an explicit resume', async t => {
  const b = await bench(t);
  const { manager, settled } = b.open();
  await manager.resume();
  await manager.resume();
  assert.deepEqual(manager.list(), []);
  const bytes = randomBytes(2 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes);
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'done', job.error ?? '');
});

// Final review, Task 4 « resume() keeps a failed load for good »: a read error of the jobs file was cached in `ready`,
// so every later add failed until a restart even once the file could be read again.
test('a failed load is tried again by the next call, and an unreadable store is never rewritten', async t => {
  const b = await bench(t);
  await writeFile(b.store, '{ not json');
  const { manager, settled } = b.open();
  await assert.rejects(manager.resume(), /JSON illisible/);
  const bytes = randomBytes(2 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes);
  await assert.rejects(manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir), /JSON illisible/);
  assert.equal(await readFile(b.store, 'utf8'), '{ not json', 'an unreadable store is kept as it is');
  assert.deepEqual(manager.list(), []);

  await writeFile(b.store, JSON.stringify({ jobs: [], parts: {} }));   // the file can be read again (antivirus gone…)
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'done', job.error ?? '');
  assert.equal(JSON.parse(await readFile(b.store, 'utf8')).jobs[0].id, job.id);
});

test('a manager closed after a failed load does not read or write its store again', async t => {
  const b = await bench(t);
  await writeFile(b.store, '{ not json');
  const { manager } = b.open();
  await assert.rejects(manager.resume(), /JSON illisible/);
  await manager.close();
  // A load would turn this queued job into an error (its folder is gone) and write it back.
  const pending = { id: 'j', repo: REPO, variantName: 'a', dir: join(b.home, 'gone'), files: [], state: 'queued' };
  await writeFile(b.store, JSON.stringify({ jobs: [pending], parts: {} }));
  await assert.rejects(manager.resume(), /fermé/);
  assert.equal(JSON.parse(await readFile(b.store, 'utf8')).jobs[0].state, 'queued', 'nothing written after close');
});

test('a returned job is a copy: changing it does not change the queue', async t => {
  const b = await bench(t);
  const bytes = randomBytes(2 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { holdAfter: 1 * KB, redirect: 'none' });
  const { manager, job } = b.open();
  const added = await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir);
  added.files[0].sha256 = 'tampered';
  manager.list()[0].dir = 'elsewhere';
  assert.equal(job(added.id).files[0].sha256, sha(bytes));
  assert.equal(job(added.id).dir, b.dir);
});

test('sha256File hashes in a worker, says so for a missing file, and stops on abort', async t => {
  const b = await bench(t);
  const path = join(b.home, 'blob.bin');
  const bytes = randomBytes(9 * KB * KB);
  await writeFile(path, bytes);
  assert.equal(await sha256File(path), sha(bytes));
  await assert.rejects(sha256File(join(b.home, 'absent.bin')));

  const already = new AbortController();
  already.abort();
  await assert.rejects(sha256File(path, already.signal), { name: 'AbortError' });

  const late = new AbortController();
  const running = sha256File(path, late.signal);
  late.abort();
  await assert.rejects(running, { name: 'AbortError' });
});

// Cancel then ask again at once: the cleanup of the cancelled job (it removes its .part files, one by one, and forgets
// the « use it » wish) must be over before the new job of the same files starts, or it would hit the new one's.
test('asking again right after cancelling a running download gives a new job, started after the cleanup', async t => {
  const b = await bench(t);
  const bytes = randomBytes(60 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { holdAfter: 20 * KB, redirect: 'none' });
  const { manager, job, settled } = b.open();
  const variant = variantOf('a', ['a.gguf', bytes]);
  const first = await manager.add(REPO, variant, b.dir);
  await until('the first bytes on disk', () => sizeOf(join(b.dir, 'a.gguf.part')) === 20 * KB);

  const cancelled = manager.cancel(first.id);
  const again = await manager.add(REPO, variant, b.dir);
  await cancelled;
  assert.notEqual(again.id, first.id, 'the dying job is not handed back');
  assert.equal(job(first.id), undefined);
  const done = await settled(again.id);
  assert.equal(done.state, 'done', done.error ?? '');
  assert.deepEqual(await readFile(join(b.dir, 'a.gguf')), bytes);
});

test('asking again right after cancelling a failed download: the old cleanup is over before the new job exists', async t => {
  const b = await bench(t);
  const files: [string, Uint8Array][] = Array.from({ length: 40 }, (_, i) =>
    [`m-${String(i + 1).padStart(5, '0')}-of-00040.gguf`, randomBytes(KB)]);
  for (const [name, bytes] of files) b.hf.setFile(`${REPO}/${name}`, bytes, { redirect: 'none' });
  b.hf.setFile(`${REPO}/${files[0][0]}`, files[0][1], { status: 403 });
  const { manager, changes, settled } = b.open();
  const variant = variantOf('m', ...files);
  const first = await manager.add(REPO, variant, b.dir);
  assert.equal((await settled(first.id)).state, 'error');
  for (const [name] of files) await writeFile(join(b.dir, `${name}.part`), 'old');
  b.hf.setFile(`${REPO}/${files[0][0]}`, files[0][1], { redirect: 'none' });

  const cancelled = manager.cancel(first.id);
  const again = await manager.add(REPO, variant, b.dir);
  await cancelled;
  const order = changes.filter(c => (c.id === first.id && c.state === 'cancelled') || (c.id === again.id && c.state === 'queued'));
  assert.deepEqual(order.map(c => c.state), ['cancelled', 'queued']);
  const done = await settled(again.id);
  assert.equal(done.state, 'done', done.error ?? '');
});

test('« Installer et utiliser » asked right after a cancel keeps its wish: the new model becomes active', async t => {
  const b = await bench(t);
  const bytes = randomBytes(60 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { holdAfter: 20 * KB, redirect: 'none' });
  const saved: Record<string, unknown>[] = [];
  const jobs: DownloadJob[] = [];
  const installs = new CatalogueInstalls({
    home: b.home,
    baseUrl: b.hf.baseUrl,
    freeBytes: async () => 1e15,
    library: { list: async () => [], add: async () => ({ id: 'added' }) } as any,
    settings: { saveGlobal: async (patch: Record<string, unknown>) => { saved.push(patch); } } as any,
    onChange: job => { jobs.push(job); },
  });
  terminateAtEnd(t, { terminate: () => installs.close() });
  const variant = variantOf('a', ['a.gguf', bytes]);
  const first = await installs.install(REPO, variant, b.dir, true);
  await until('the first bytes on disk', () => sizeOf(join(b.dir, 'a.gguf.part')) === 20 * KB);

  const cancelled = installs.cancel(first.id);
  const again = await installs.install(REPO, variant, b.dir, true);
  await cancelled;
  await until('the new job to end', () => jobs.some(job => job.id === again.id && TERMINAL.includes(job.state)));
  assert.equal(jobs.findLast(job => job.id === again.id)!.state, 'done');
  assert.deepEqual(saved, [{ active_local_model: 'added' }]);
});

const noHardLinks = async () => { throw Object.assign(new Error('not supported'), { code: 'ENOTSUP' }); };

test('a partial name that cannot be removed once the file has its final name does not fail the install', async t => {
  const b = await bench(t);
  const bytes = randomBytes(10 * KB);
  b.hf.setFile(`${REPO}/a.gguf`, bytes, { redirect: 'none' });
  const { manager, done, settled } = b.open({
    // The final name is given, then the .part cannot be removed (here: a non-empty folder stands in for a lock).
    linkFile: async (existing, path) => {
      await link(existing, path);
      await rm(existing);
      await mkdir(existing);
      await writeFile(join(existing, 'held'), '');
    },
  });
  const job = await settled((await manager.add(REPO, variantOf('a', ['a.gguf', bytes]), b.dir)).id);
  assert.equal(job.state, 'done', job.error ?? '');
  assert.equal(done.length, 1);
  assert.deepEqual(await readFile(join(b.dir, 'a.gguf')), bytes);
});

for (const [volume, link] of [['a volume with hard links', undefined], ['a volume without hard links', noHardLinks]] as const) {
  test(`a file that appears under the final name during the download is not replaced (${volume})`, async t => {
    const b = await bench(t);
    const bytes = randomBytes(10 * KB);
    const mine = randomBytes(7 * KB);
    b.hf.setFile(`${REPO}/a.gguf`, bytes, { redirect: 'none' });
    const { manager, done, settled } = b.open({
      ...(link ? { linkFile: link } : {}),
      writeChunk: async (handle, chunk) => {
        await writeFile(join(b.dir, 'a.gguf'), mine);
        await handle.write(chunk);
      },
    });
    const variant = variantOf('a', ['a.gguf', bytes]);
    const job = await settled((await manager.add(REPO, variant, b.dir)).id);
    assert.equal(job.state, 'error');
    assert.equal(job.error, 'Un fichier du même nom est apparu pendant le téléchargement ; il n’a pas été remplacé.');
    assert.deepEqual(await readFile(join(b.dir, 'a.gguf')), mine);
    assert.deepEqual(await readFile(join(b.dir, 'a.gguf.part')), bytes, 'the partial file is kept');
    assert.equal(done.length, 0);

    // Once the foreign file is out of the way, the kept .part is installed without being fetched again.
    await rm(join(b.dir, 'a.gguf'));
    const requests = b.resolveHits().length;
    const again = await settled((await manager.add(REPO, variant, b.dir)).id);
    assert.equal(again.state, 'done', again.error ?? '');
    assert.equal(b.resolveHits().length, requests);
    assert.deepEqual(await readFile(join(b.dir, 'a.gguf')), bytes);
    assert.equal(existsSync(join(b.dir, 'a.gguf.part')), false);
  });

  test(`a split model whose second name appears during the download installs none of its parts (${volume})`, async t => {
    const b = await bench(t);
    const names = ['m-00001-of-00002.gguf', 'm-00002-of-00002.gguf'];
    const parts = [randomBytes(10 * KB), randomBytes(12 * KB)];
    const mine = randomBytes(3 * KB);
    names.forEach((name, i) => b.hf.setFile(`${REPO}/${name}`, parts[i], { redirect: 'none' }));
    const { manager, done, settled } = b.open({
      ...(link ? { linkFile: link } : {}),
      writeChunk: async (handle, chunk) => {
        await writeFile(join(b.dir, names[1]), mine);
        await handle.write(chunk);
      },
    });
    const job = await settled((await manager.add(REPO, variantOf('m', [names[0], parts[0]], [names[1], parts[1]]), b.dir)).id);
    assert.equal(job.state, 'error');
    assert.equal(job.error, FILE_APPEARED);
    assert.equal(existsSync(join(b.dir, names[0])), false);
    assert.deepEqual(await readFile(join(b.dir, names[1])), mine);
    for (const [i, name] of names.entries()) assert.deepEqual(await readFile(join(b.dir, `${name}.part`)), parts[i]);
    assert.equal(done.length, 0);
  });
}
