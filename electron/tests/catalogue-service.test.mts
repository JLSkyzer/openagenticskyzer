// The catalogue service against the local fake Hugging Face (or injected readers): no worker, no model, no network.
// Apart from worker-catalogue.test.mts, which loads a model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CatalogueService, type CatalogueDeps } from '../core/catalogue-service.mts';
import { HfError, type CatalogueModel } from '../core/hf-catalogue.mts';
import type { HardwareInfo } from '../core/hardware.mts';
import { startFakeHf } from './support/fake-hf.mts';

const RATE_LIMITED = 'Hugging Face limite les requêtes pour le moment. Réessaie dans un instant.';

const HARDWARE: HardwareInfo = {
  backend: 'cpu', gpuNames: [], vram: null, ram: { total: 32e9, free: 16e9 },
  cpu: { model: 'test', mathCores: 4, logicalCores: 8 }, nvidia: false, notice: null,
};

const model = (id: string): CatalogueModel => ({ id, downloads: 1, likes: 0, gated: false, lastModified: '', architecture: 'llama', contextLength: 4096, chatTemplate: null, tags: [] });

function service(extra: Partial<CatalogueDeps> = {}) {
  return new CatalogueService({
    baseUrl: 'http://127.0.0.1:1', token: async () => undefined, hardware: async () => HARDWARE, contextSize: async () => 4096,
    toolSupport: async () => 'yes', ...extra,
  });
}

async function server(t: { after(fn: () => unknown): void }) {
  const hf = await startFakeHf();
  t.after(() => hf.close());
  return hf;
}

test('429 on the listing, the versions and the install: said as a request limit, never as offline', async t => {
  const hf = await server(t);
  hf.failApi(429);
  const catalogue = service({ baseUrl: hf.baseUrl });
  const view = await catalogue.list({});
  assert.deepEqual(view, { recommendation: { kind: 'none', reason: 'rate-limited' }, items: [], error: 'rate-limited', toolChecksCut: false });
  await assert.rejects(catalogue.variants('owner/name'), { message: RATE_LIMITED });
  await assert.rejects(catalogue.variant('owner/name', 'a'), { message: RATE_LIMITED });
  hf.failApi(null);
  assert.equal((await catalogue.list({})).error, null, 'a limited answer is not kept');
});

test('a revoked token: the listing and the versions are read without it and say the token is refused, never offline', async t => {
  const hf = await server(t);
  hf.setModels([{
    id: 'owner/name', gated: false, lastModified: '', likes: 1, downloads: 1, tags: ['gguf'],
    gguf: { architecture: 'llama', context_length: 4096, chat_template: null },
  }]);
  hf.setFile('owner/name/a.gguf', new Uint8Array(1000));
  hf.refuseToken('hf_revoked');
  const catalogue = service({ baseUrl: hf.baseUrl, token: async () => 'hf_revoked' });
  const view = await catalogue.list({});
  assert.equal(view.error, null);
  assert.equal(view.tokenRefused, true);
  assert.deepEqual(view.items.map(item => item.model.id), ['owner/name']);
  const detail = await catalogue.variants('owner/name');
  assert.equal(detail.tokenRefused, true);
  assert.deepEqual(detail.variants.map(v => v.name), ['a']);
  assert.equal((await catalogue.variant('owner/name', 'a')).name, 'a');
  // Once refused in a listing, the token is not sent again for that listing's other requests.
  const sentAfterRefusal = hf.hits.slice(2, 3).map(h => h.authorization);
  assert.deepEqual(sentAfterRefusal, [undefined]);

  hf.refuseToken(null);
  const accepted = service({ baseUrl: hf.baseUrl, token: async () => 'hf_good' });
  assert.equal('tokenRefused' in await accepted.list({}), false, 'an accepted token says nothing');
  assert.equal('tokenRefused' in await accepted.variants('owner/name'), false);
});

test('a model removed between the listing and its tree, with a valid token: no « jeton refusé », the token still sent', async t => {
  const hf = await server(t);
  const entry = (id: string) => ({
    id, gated: false, lastModified: '', likes: 1, downloads: 1, tags: ['gguf'],
    gguf: { architecture: 'llama', context_length: 4096, chat_template: null },
  });
  hf.setModels([entry('owner/gone'), entry('owner/kept')]);
  hf.setFile('owner/gone/a.gguf', new Uint8Array(1000));
  hf.setFile('owner/kept/a.gguf', new Uint8Array(1000));
  hf.removeRepo('owner/gone');
  const catalogue = service({ baseUrl: hf.baseUrl, token: async () => 'hf_good' });
  const view = await catalogue.list({});
  assert.equal('tokenRefused' in view, false);
  assert.ok(view.items.some(item => item.model.id === 'owner/kept'));
  assert.ok(hf.hits.every(h => h.authorization === 'Bearer hf_good'), JSON.stringify(hf.hits.map(h => [h.path, h.authorization])));
  await assert.rejects(catalogue.variants('owner/gone'));
  assert.ok(hf.hits.every(h => h.authorization === 'Bearer hf_good'));
});

test('the versions of a repository past 20 pages are said incomplete; a repository read whole says nothing', async t => {
  const hf = await server(t);
  hf.pageTrees(1);
  for (let i = 0; i < 21; i++) hf.setFile(`owner/long/m${i}.gguf`, new Uint8Array(i + 1));
  hf.setFile('owner/short/a.gguf', new Uint8Array(1));
  const catalogue = service({ baseUrl: hf.baseUrl });
  const long = await catalogue.variants('owner/long');
  assert.equal(long.truncated, true);
  assert.equal(long.variants.length, 20);
  assert.equal('truncated' in await catalogue.variants('owner/short'), false);
});

test('a version without a sha256 is flagged not installable and is never the one chosen', async t => {
  const hf = await server(t);
  hf.setFile('owner/mix/signed.gguf', new Uint8Array(1000));
  hf.setFile('owner/mix/plain.gguf', new Uint8Array(2000), { lfs: false });
  const detail = await service({ baseUrl: hf.baseUrl }).variants('owner/mix');
  const byName = Object.fromEntries(detail.variants.map(v => [v.name, v.hashed]));
  assert.deepEqual(byName, { signed: true, plain: false });
  assert.equal(detail.chosen, 'signed', 'the larger variant has no hash: it must not be chosen');

  const onlyPlain = await server(t);
  onlyPlain.setFile('owner/none/plain.gguf', new Uint8Array(1000), { lfs: false });
  const none = await service({ baseUrl: onlyPlain.baseUrl }).variants('owner/none');
  assert.equal(none.variants[0].hashed, false);
  assert.equal(none.chosen, null, 'nothing installable: nothing chosen');
});

test('429 on every file tree: the listing says the request limit', async () => {
  const catalogue = service({
    search: async () => [model('owner/a'), model('owner/b')],
    variants: async () => { throw new HfError('rate-limited', RATE_LIMITED); },
  });
  const view = await catalogue.list({});
  assert.equal(view.error, 'rate-limited');
  assert.deepEqual(view.recommendation, { kind: 'none', reason: 'rate-limited' });
});

test('429 on some file trees: those models are left out and the partial listing is not kept', async () => {
  let searches = 0;
  const catalogue = service({
    search: async () => { searches++; return [model('owner/a'), model('owner/b')]; },
    variants: async (id: string) => {
      if (id === 'owner/b') throw new HfError('rate-limited', RATE_LIMITED);
      return [{ name: 'a', files: [{ path: 'a.gguf', size: 1000, sha256: 'a'.repeat(64) }], totalBytes: 1000 }];
    },
  });
  const view = await catalogue.list({});
  assert.deepEqual(view.items.map(item => item.model.id), ['owner/a']);
  await catalogue.list({});
  assert.equal(searches, 2);
});
