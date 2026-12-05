// Quitting while the catalogue waits for Hugging Face (or for the hardware): its requests are cancelled, so the quit
// does not wait for them. Local fake Hugging Face, temp home, no model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CatalogueService, type CatalogueDeps } from '../core/catalogue-service.mts';
import type { HardwareInfo } from '../core/hardware.mts';
import { startFakeHf } from './support/fake-hf.mts';
import { callWorker } from './support/worker-events.mts';
import { removeAtEnd, terminateAtEnd } from './teardown.mts';

const HARDWARE: HardwareInfo = {
  backend: 'cpu', gpuNames: [], vram: null, ram: { total: 32e9, free: 16e9 },
  cpu: { model: 'test', mathCores: 4, logicalCores: 8 }, nvidia: false, notice: null,
};
const PROMPT_MS = 5000;

async function until(what: string, check: () => boolean, ms = 15_000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for: ${what}`);
    await new Promise(resolve => setTimeout(resolve, 5));
  }
}

/** How `promise` ended, or 'still waiting' after PROMPT_MS. */
function promptly(promise: Promise<unknown>): Promise<string> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    promise.then(() => 'ended', () => 'ended'),
    new Promise<string>(resolve => { timer = setTimeout(() => resolve('still waiting'), PROMPT_MS); }),
  ]).finally(() => clearTimeout(timer));
}

async function server(t: { after(fn: () => unknown): void }) {
  const hf = await startFakeHf();
  t.after(() => hf.close());
  return hf;
}

function service(baseUrl: string, extra: Partial<CatalogueDeps> = {}) {
  return new CatalogueService({
    baseUrl, token: async () => undefined, hardware: async () => HARDWARE, contextSize: async () => 4096,
    toolSupport: async () => 'yes', ...extra,
  });
}

test('close() cancels the listing, the versions and the install lookups in flight, and refuses new ones', { timeout: 60_000 }, async t => {
  const hf = await server(t);
  hf.holdApi();
  const catalogue = service(hf.baseUrl);
  const calls = [catalogue.list({}), catalogue.variants('owner/name'), catalogue.variant('owner/name', 'a')];
  const ends = calls.map(promptly);
  await until('the three requests', () => hf.hits.length === 3);
  catalogue.close();
  assert.deepEqual(await Promise.all(ends), ['ended', 'ended', 'ended']);
  await assert.rejects(catalogue.list({}));
  await assert.rejects(catalogue.variants('owner/name'));
  await assert.rejects(catalogue.variant('owner/name', 'a'));
  assert.equal(hf.hits.length, 3, 'nothing asked after the close');
});

test('close() also releases a listing and versions still waiting for the hardware', { timeout: 60_000 }, async t => {
  const hf = await server(t);
  hf.setModels([]);
  let asked = 0;
  const catalogue = service(hf.baseUrl, { hardware: () => { asked++; return new Promise<HardwareInfo>(() => {}); } });
  const ends = [catalogue.list({}), catalogue.variants('owner/name')].map(promptly);
  await until('both waiting', () => asked === 2 && hf.hits.length === 2);
  await new Promise(resolve => setTimeout(resolve, 100));
  catalogue.close();
  assert.deepEqual(await Promise.all(ends), ['ended', 'ended']);
});

test('worker: the shutdown does not wait for a catalogue request in flight', { timeout: 60_000 }, async t => {
  const hf = await server(t);
  hf.holdApi();
  const home = await mkdtemp(join(tmpdir(), 'openagent-catalogue-quit-'));
  removeAtEnd(t, home);
  const worker = terminateAtEnd(t, new Worker(fileURLToPath(new URL('../worker.mjs', import.meta.url)), {
    env: { ...process.env, OPENAGENT_HOME: home }, workerData: { hfBaseUrl: hf.baseUrl },
  }));
  // The install's lookup: the one catalogue request that needs no hardware, so no engine starts here.
  const install = callWorker(worker, 'catalogue-install', { repo: 'owner/name', variantName: 'a' }).catch(() => {});
  await until('the request to Hugging Face', () => hf.hits.length === 1);
  const started = Date.now();
  const result = await callWorker(worker, 'shutdown', {});
  assert.equal(result.stopped, true);
  assert.ok(Date.now() - started < PROMPT_MS, `shutdown took ${Date.now() - started} ms`);
  await install;
});
