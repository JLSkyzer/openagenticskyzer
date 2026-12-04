// Perception downloads (core/catalogue-service.mts::installPerception) on the catalogue's download manager, against the
// local fake Hugging Face (tests/support/fake-hf.mts): no test reaches the network, every home is a temp folder, and the
// files are a few random bytes, never a real model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CatalogueInstalls, intentKey, perceptionModelsDir, type CatalogueInstallsOptions } from '../core/catalogue-service.mts';
import { GgufLibrary } from '../core/gguf-library.mts';
import { SettingsService } from '../core/settings.mts';
import { HASH_MISMATCH, type DownloadJob } from '../core/model-download.mts';
import { PERCEPTION_MODELS, type PerceptionModelInfo } from '../core/perception-catalogue.mts';
import type { ModelVariant } from '../core/hf-catalogue.mts';
import { startFakeHf } from './support/fake-hf.mts';
import { removeAtEnd, terminateAtEnd } from './teardown.mts';

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const KB = 1024;
const END = new Set(['done', 'error', 'cancelled']);

async function until(what: string, check: () => boolean, ms = 15_000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for: ${what}`);
    await new Promise(resolve => setTimeout(resolve, 5));
  }
}

async function bench(t: Parameters<typeof removeAtEnd>[0]) {
  const hf = await startFakeHf();
  const home = await mkdtemp(join(tmpdir(), 'oa-perception-download-'));
  const modelsDir = join(home, 'models');
  const library = new GgufLibrary(home);
  const settings = new SettingsService(home);
  const opened: CatalogueInstalls[] = [];
  removeAtEnd(t, home);
  terminateAtEnd(t, { terminate: async () => { await Promise.allSettled(opened.map(i => i.close())); await hf.close(); } });

  function open(options: Partial<CatalogueInstallsOptions> = {}) {
    const changes: DownloadJob[] = [];
    const recorded: DownloadJob[] = [];
    const installs = new CatalogueInstalls({
      home, library, settings, baseUrl: hf.baseUrl, freeBytes: async () => 1e15,
      onChange: job => { changes.push(job); },
      onPerceptionDone: async job => { recorded.push(job); },
      ...options,
    });
    opened.push(installs);
    const settled = async (id: string) => {
      await until(`job ${id} to end`, () => changes.some(j => j.id === id && END.has(j.state)));
      return changes.findLast(j => j.id === id)!;
    };
    return { installs, changes, recorded, settled };
  }

  /** A pinned entry as the catalogue shapes it, its two files served by the fake. */
  function published(repo: string, revision: string, id: string, modelName: string, mmprojName: string, options: { holdMmprojAfter?: number } = {}) {
    const weights = randomBytes(60 * KB);
    const projector = randomBytes(30 * KB);
    hf.setFile(`${repo}/${modelName}`, weights, { redirect: 'none' });
    hf.setFile(`${repo}/${mmprojName}`, projector, { redirect: 'none', holdAfter: options.holdMmprojAfter });
    const info: PerceptionModelInfo = {
      ...PERCEPTION_MODELS[0], id, repo, revision,
      model: { path: modelName, size: weights.length, sha256: sha(weights) },
      mmproj: { path: mmprojName, size: projector.length, sha256: sha(projector) },
    };
    return { info, weights, projector };
  }

  return { hf, home, modelsDir, library, settings, open, published };
}

const REVISION = 'a'.repeat(40);

test('installPerception downloads model and mmproj into <modelsDir>/perception/<owner>/<name>, verifies both, calls onPerceptionDone and never adds to the gguf library nor sets active_local_model', async t => {
  const b = await bench(t);
  const { info, weights, projector } = b.published('owner/seer-GGUF', REVISION, 'seer', 'seer-Q4.gguf', 'mmproj-seer.gguf');
  const folder = join(b.modelsDir, 'perception', 'owner', 'seer-GGUF');
  assert.equal(perceptionModelsDir(b.modelsDir, info.repo), folder);
  // Even an « install and use » wish under this very job's key must not make a perception model the chat model.
  const wishes = JSON.stringify({ activate: [intentKey(info.repo, info.id, folder)] });
  await writeFile(join(b.home, 'catalogue-installs.json'), wishes);
  const activeBefore = (await b.settings.global()).active_local_model;

  const { installs, recorded, settled } = b.open();
  const added = await installs.installPerception(info, b.modelsDir);
  assert.deepEqual([added.kind, added.revision, added.dir, added.variantName, added.activate], ['perception', REVISION, folder, 'seer', false]);
  const job = await settled(added.id);
  assert.equal(job.state, 'done', job.error ?? '');
  assert.deepEqual(await readFile(join(folder, 'seer-Q4.gguf')), weights);
  assert.deepEqual(await readFile(join(folder, 'mmproj-seer.gguf')), projector);
  assert.deepEqual(b.hf.hits.map(h => h.revision), [REVISION, REVISION]);
  assert.equal(recorded.length, 1);
  assert.deepEqual([recorded[0].id, recorded[0].kind, recorded[0].dir, recorded[0].state], [added.id, 'perception', folder, 'done']);
  await installs.close();
  assert.deepEqual(await b.library.list(), []);
  assert.equal((await b.settings.global()).active_local_model, activeBefore);
  assert.equal(await readFile(join(b.home, 'catalogue-installs.json'), 'utf8'), wishes, 'the chat wishes are not touched');

  // Both files are verified: a projector that does not match its pinned hash installs nothing.
  const bad = b.published('owner/liar-GGUF', REVISION, 'liar', 'liar-Q4.gguf', 'mmproj-liar.gguf');
  bad.info.mmproj = { ...bad.info.mmproj, sha256: 'b'.repeat(64) };
  const again = b.open();
  const refused = await again.settled((await again.installs.installPerception(bad.info, b.modelsDir)).id);
  assert.equal(refused.state, 'error');
  assert.equal(refused.error, HASH_MISMATCH);
  assert.equal(existsSync(join(perceptionModelsDir(b.modelsDir, bad.info.repo), 'liar-Q4.gguf')), false);
  assert.equal(again.recorded.length, 0);
});

test("list() shows chat jobs only; list('perception') the perception ones", async t => {
  const b = await bench(t);
  const { info } = b.published('owner/seer-GGUF', REVISION, 'seer', 'seer-Q4.gguf', 'mmproj-seer.gguf');
  const chat = randomBytes(20 * KB);
  b.hf.setFile('owner/talk-GGUF/talk-Q4.gguf', chat, { redirect: 'none' });
  const variant: ModelVariant = { name: 'talk-Q4', files: [{ path: 'talk-Q4.gguf', size: chat.length, sha256: sha(chat) }], totalBytes: chat.length };
  const { installs, recorded, settled } = b.open();
  const seeing = await installs.installPerception(info, b.modelsDir);
  const talking = await installs.install('owner/talk-GGUF', variant, b.modelsDir, false);
  assert.deepEqual([talking.kind, talking.revision], ['chat', 'main']);
  assert.deepEqual(installs.list().map(j => j.id), [talking.id]);
  assert.deepEqual(installs.list('chat').map(j => j.id), [talking.id]);
  assert.deepEqual(installs.list('perception').map(j => j.id), [seeing.id]);
  assert.equal((await settled(talking.id)).state, 'done');
  assert.equal((await settled(seeing.id)).state, 'done');
  // One queue for both kinds, in the order asked.
  assert.deepEqual(b.hf.hits.map(h => h.revision), [REVISION, REVISION, 'main']);
  assert.deepEqual((await b.library.list()).map(e => e.path), [join(b.modelsDir, 'talk-Q4.gguf')], 'the chat model alone');
  assert.deepEqual(recorded.map(j => j.id), [seeing.id]);
});

test('two repositories publishing the same file name do not overwrite each other', async t => {
  const b = await bench(t);
  const one = b.published('first/vision-GGUF', REVISION, 'one', 'one-Q4.gguf', 'mmproj-F16.gguf');
  const two = b.published('second/vision-GGUF', 'c'.repeat(40), 'two', 'two-Q4.gguf', 'mmproj-F16.gguf');
  const { installs, recorded, settled } = b.open();
  const a = await installs.installPerception(one.info, b.modelsDir);
  const c = await installs.installPerception(two.info, b.modelsDir);
  for (const added of [a, c]) {
    const job = await settled(added.id);
    assert.equal(job.state, 'done', job.error ?? '');
  }
  assert.deepEqual(await readFile(join(b.modelsDir, 'perception', 'first', 'vision-GGUF', 'mmproj-F16.gguf')), one.projector);
  assert.deepEqual(await readFile(join(b.modelsDir, 'perception', 'second', 'vision-GGUF', 'mmproj-F16.gguf')), two.projector);
  assert.deepEqual(readdirSync(b.modelsDir), ['perception'], 'nothing lands among the chat models');
  assert.equal(recorded.length, 2);
});

test('a perception download interrupted by a restart resumes at its pinned revision and is still a perception model', async t => {
  const b = await bench(t);
  const { info, projector } = b.published('owner/seer-GGUF', REVISION, 'seer', 'seer-Q4.gguf', 'mmproj-seer.gguf', { holdMmprojAfter: 10 * KB });
  const first = b.open();
  const added = await first.installs.installPerception(info, b.modelsDir);
  const part = join(perceptionModelsDir(b.modelsDir, info.repo), 'mmproj-seer.gguf.part');
  await until('the first bytes of the projector', () => existsSync(part) && statSync(part).size === 10 * KB);
  await first.installs.close();
  assert.equal(first.recorded.length, 0);
  await assert.rejects(first.installs.installPerception(info, b.modelsDir), /fermé/);

  const second = b.open();
  await second.installs.resume();
  assert.deepEqual(second.installs.list(), []);
  const job = await second.settled(added.id);
  assert.equal(job.state, 'done', job.error ?? '');
  assert.deepEqual([job.kind, job.revision], ['perception', REVISION]);
  assert.equal(b.hf.hits.at(-1)!.revision, REVISION);
  assert.equal(b.hf.hits.at(-1)!.range, `bytes=${10 * KB}-`);
  assert.deepEqual(await readFile(join(perceptionModelsDir(b.modelsDir, info.repo), 'mmproj-seer.gguf')), projector);
  assert.deepEqual(second.recorded.map(j => j.id), [added.id]);
  assert.deepEqual(await b.library.list(), []);
  assert.equal(existsSync(join(b.home, 'catalogue-installs.json')), false);
});

test('perceptionModelsDir refuses a repository id that would leave the perception folder', () => {
  for (const repo of ['owner/..', '../name', 'owner', 'owner/name/more', 'a\\b/c']) {
    assert.throws(() => perceptionModelsDir(join('m'), repo), { message: 'Dépôt refusé.' });
  }
});
