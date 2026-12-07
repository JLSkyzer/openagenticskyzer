// The Hugging Face catalogue through the worker (Task 5): listing, variants, install, activation and the models folder,
// against the local fake Hugging Face (tests/support/fake-hf.mts, reached through workerData.hfBaseUrl): no test reaches
// the network, every home is a mkdtemp folder. The model files served are copies of the stories260K fixture, so the
// one model a turn loads is the toy model, never a real large one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import {
  CatalogueService, CatalogueInstalls, ToolSupportChecker, checkHfTestBaseUrl, hfUrlRefused, REPO_REFUSED, CATALOGUE_TTL_MS, DOWNLOAD_SUSPENDED,
} from '../core/catalogue-service.mts';
import { GgufLibrary } from '../core/gguf-library.mts';
import { SettingsService } from '../core/settings.mts';
import { HfError, type CatalogueModel, type ModelVariant } from '../core/hf-catalogue.mts';
import { HASH_MISMATCH, type DownloadJob } from '../core/model-download.mts';
import type { HardwareInfo } from '../core/hardware.mts';
import { startFakeHf } from './support/fake-hf.mts';
import { withTrainContext } from './support/gguf-fixture.mts';
import { TEST_PROVIDER_MODULE } from './support/test-model-provider.mts';
import { callWorker, recordAgentEvents } from './support/worker-events.mts';
import { removeAtEnd, terminateAtEnd } from './teardown.mts';

const WORKER = fileURLToPath(new URL('../worker.mjs', import.meta.url));
const STORIES = fileURLToPath(new URL('./fixtures/stories260K.gguf', import.meta.url));
const STORIES_BYTES = new Uint8Array(readFileSync(STORIES));
const TEMPLATES = JSON.parse(readFileSync(new URL('./fixtures/chat-templates.json', import.meta.url), 'utf8')) as { id: string; expected: string; template: string }[];
// The shortest template the library gives a native tool syntax (Mistral's wrapper): quick to check.
const TOOLS_YES = TEMPLATES.filter(t => t.expected === 'yes').sort((a, b) => a.template.length - b.template.length)[0].template;
// Its Jinja runs for minutes: only a time limit ends its check (measured: still running after 120 s).
const HANGING = "{% for a in range(3000) %}{% for b in range(3000) %}{% endfor %}{% endfor %}{% for message in messages %}{{ message['content'] }}{% endfor %}";

type T = { after(fn: () => unknown): void; diagnostic?(message: string): void };

function hfEntry(id: string, template: string | null = TOOLS_YES, extra: Record<string, unknown> = {}) {
  return {
    id, downloads: 1000, likes: 10, gated: false, lastModified: '2026-11-01T00:00:00.000Z', tags: ['gguf'],
    gguf: { total: 1, architecture: 'llama', context_length: 4096, ...(template === null ? {} : { chat_template: template }) },
    ...extra,
  };
}

async function setup(t: T, options: { hfBaseUrl?: string; workerData?: Record<string, unknown> } = {}) {
  const hf = await startFakeHf();
  t.after(() => hf.close());
  const root = await mkdtemp(join(tmpdir(), 'openagent-worker-catalogue-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const folder = join(root, 'projet');
  await Promise.all([mkdir(home), mkdir(folder)]);
  const worker = new Worker(WORKER, { env: { ...process.env, OPENAGENT_HOME: home }, workerData: { hfBaseUrl: options.hfBaseUrl ?? hf.baseUrl, ...options.workerData } });
  terminateAtEnd(t, worker);
  return { hf, root, home, folder, worker };
}

/** Resolves with the first 'catalogue-download' job of `id` that satisfies `predicate` (listener set before the op). */
function jobEvents(worker: Worker) {
  const jobs: any[] = [];
  const waiters = new Set<() => void>();
  const listener = (message: any) => {
    if (message?.type !== 'event' || message.event !== 'catalogue-download') return;
    jobs.push(message.job);
    for (const wake of [...waiters]) wake();
  };
  worker.on('message', listener);
  return {
    jobs,
    until(predicate: (job: any) => boolean, ms = 60_000): Promise<any> {
      return new Promise((resolve, reject) => {
        const check = () => {
          const found = jobs.find(predicate);
          if (!found) return;
          clearTimeout(timer); waiters.delete(check); resolve(found);
        };
        const timer = setTimeout(() => { waiters.delete(check); reject(new Error(`no such catalogue-download job; seen: ${JSON.stringify(jobs.map(j => j.state))}`)); }, ms);
        waiters.add(check);
        check();
      });
    },
    stop() { worker.off('message', listener); },
  };
}

const END = new Set(['done', 'error', 'cancelled']);

// ---- The service and the tool check, without the worker --------------------------------------------------------

const HARDWARE: HardwareInfo = {
  backend: 'cpu', gpuNames: [], vram: null, ram: { total: 32e9, free: 16e9 },
  cpu: { model: 'test', mathCores: 4, logicalCores: 8 }, nvidia: false, notice: null,
};

function model(id: string): CatalogueModel {
  return { id, downloads: 1, likes: 0, gated: false, lastModified: '', architecture: 'llama', contextLength: 4096, chatTemplate: null, tags: [] };
}
const variant = (name: string, sha256: string | null = 'a'.repeat(64)): ModelVariant => ({ name, files: [{ path: `${name}.gguf`, size: 1000, sha256 }], totalBytes: 1000 });

test('CatalogueService: variants for the first 20 models only, 4 at a time, and the listing cached 1 hour per query and sort', async () => {
  let now = 1_000_000;
  const searches: unknown[] = [];
  const fetched: string[] = [];
  let running = 0;
  let maxRunning = 0;
  const service = new CatalogueService({
    baseUrl: 'http://127.0.0.1:1', token: async () => undefined, hardware: async () => HARDWARE, contextSize: async () => 4096,
    toolSupport: async () => 'yes', now: () => now,
    search: async (options: any) => { searches.push({ query: options.query, sort: options.sort }); return Array.from({ length: 25 }, (_, i) => model(`owner/m${i}`)); },
    variants: async (id: string) => {
      fetched.push(id);
      running++; maxRunning = Math.max(maxRunning, running);
      await new Promise(resolve => setTimeout(resolve, 20));
      running--;
      return [variant(`${id.split('/')[1]}-Q4`)];
    },
  });
  const view = await service.list({ query: 'qwen', sort: 'downloads' });
  assert.equal(view.error, null);
  assert.deepEqual(fetched.sort(), Array.from({ length: 20 }, (_, i) => `owner/m${i}`).sort(), 'the first 20 only');
  assert.equal(maxRunning, 4, 'four at a time');
  assert.ok(view.items.length <= 20 && view.items.length > 0);
  for (const item of view.items) assert.ok(item.variant && item.score.estimated);
  assert.equal(view.recommendation.kind, 'install');

  await service.list({ query: 'qwen', sort: 'downloads' });
  assert.equal(searches.length, 1, 'same query and sort within the hour: from memory');
  await service.list({ query: 'qwen', sort: 'likes' });
  assert.equal(searches.length, 2, 'another sort: another listing');
  now += CATALOGUE_TTL_MS + 1;
  await service.list({ query: 'qwen', sort: 'downloads' });
  assert.equal(searches.length, 3, 'after an hour: read again');
});

test('CatalogueService: Hugging Face unreachable → error offline, recommendation none/offline, no throw, nothing cached', async () => {
  let searches = 0;
  const service = new CatalogueService({
    baseUrl: 'http://127.0.0.1:1', token: async () => undefined, hardware: async () => HARDWARE, contextSize: async () => 4096,
    toolSupport: async () => 'yes',
    search: async () => { searches++; throw new HfError('offline', 'Hugging Face est injoignable'); },
    variants: async () => [],
  });
  const view = await service.list({});
  assert.deepEqual(view, { recommendation: { kind: 'none', reason: 'offline' }, items: [], error: 'offline', toolChecksCut: false });
  await service.list({});
  assert.equal(searches, 2, 'an offline answer is not kept');
});

test('CatalogueService: a restricted repository stays listed, not installable, with a sentence that says so', async () => {
  const service = new CatalogueService({
    baseUrl: 'http://127.0.0.1:1', token: async () => undefined, hardware: async () => HARDWARE, contextSize: async () => 4096,
    toolSupport: async () => 'yes',
    search: async () => [model('owner/open'), model('owner/closed')],
    variants: async (id: string) => { if (id === 'owner/closed') throw new HfError('gated', 'Accès refusé par Hugging Face (HTTP 401)'); return [variant('open-Q4')]; },
  });
  const view = await service.list({});
  const closed = view.items.find(item => item.model.id === 'owner/closed')!;
  assert.equal(closed.model.gated, true);
  assert.equal(closed.variant, null);
  assert.match(closed.score.sentence, /restreint/i);
  assert.equal(view.recommendation.kind === 'install' && view.recommendation.item.model.id, 'owner/open');
});

test('CatalogueService (final review I3): the tool checks start right after the search, before the hardware has answered', async () => {
  let hardwareAnswered = false;
  const checkedBeforeHardware: boolean[] = [];
  const service = new CatalogueService({
    baseUrl: 'http://127.0.0.1:1', token: async () => undefined,
    hardware: () => new Promise(resolve => setTimeout(() => { hardwareAnswered = true; resolve(HARDWARE); }, 200)),
    contextSize: async () => 4096,
    toolSupport: async () => { checkedBeforeHardware.push(!hardwareAnswered); return 'yes'; },
    search: async () => [model('owner/a'), model('owner/b'), model('owner/c')],
    variants: async (id: string) => [variant(`${id.split('/')[1]}-Q4`)],
  });
  const view = await service.list({});
  assert.deepEqual(checkedBeforeHardware, [true, true, true], 'every check was asked for while the hardware was still awaited');
  assert.equal(view.toolChecksCut, false);
});

test('CatalogueService (final review I3): checks cut by the budget are said to the page, the listing is not kept, and a second look answers', async () => {
  const answers = new Map<string, 'yes'>();
  let searches = 0;
  let release!: () => void;
  const slow = new Promise<void>(resolve => { release = resolve; });
  const service = new CatalogueService({
    baseUrl: 'http://127.0.0.1:1', token: async () => undefined, hardware: async () => HARDWARE, contextSize: async () => 4096,
    // The first check of each template is slow (still running at the budget), as on a first opening; it is kept.
    toolSupport: async (template: string | null) => {
      const known = answers.get(String(template));
      if (known) return known;
      await slow;
      answers.set(String(template), 'yes');
      return 'yes';
    },
    listBudgetMs: 150,
    search: async () => { searches++; return [model('owner/a')]; },
    variants: async () => [variant('a-Q4')],
  });
  const first = await service.list({});
  assert.equal(first.toolChecksCut, true, 'the page is told the checks were cut');
  assert.equal(first.items[0].score.tools, 'unknown');
  release();
  await new Promise(resolve => setTimeout(resolve, 20));
  const second = await service.list({});
  assert.equal(searches, 2, 'a cut listing is not kept: the second look asks again');
  assert.equal(second.toolChecksCut, false);
  assert.equal(second.items[0].score.tools, 'yes');
});

test('ToolSupportChecker: a template whose Jinja never ends is « unknown » at the time limit, off this thread, and cached', { timeout: 120_000 }, async t => {
  const checker = new ToolSupportChecker({ timeoutMs: 1500 });
  t.after(() => checker.close());
  let ticks = 0;
  const ticker = setInterval(() => { ticks++; }, 50);
  const started = Date.now();
  const hung = await checker.check(HANGING);
  clearInterval(ticker);
  assert.equal(hung, 'unknown');
  assert.ok(ticks >= 10, `this thread kept running during the check (${ticks} ticks)`);
  assert.equal(await checker.check(TOOLS_YES), 'yes', 'the next template is still checked after a stuck one');
  const again = Date.now();
  assert.equal(await checker.check(HANGING), 'unknown');
  assert.ok(Date.now() - again < 200, 'the same template text is answered from the cache');
  assert.ok(Date.now() - started < 60_000);
  assert.equal(await checker.check(''), 'unknown');
  assert.equal(await checker.check(null), 'unknown');
});

// onDone runs before the job's line says `done` (Task 4): a crash in between replays it at the next start.
test('CatalogueInstalls: the end step replayed after a crash keeps one library entry, the same id, and the model active', { timeout: 60_000 }, async t => {
  const hf = await startFakeHf();
  t.after(() => hf.close());
  const home = await mkdtemp(join(tmpdir(), 'openagent-catalogue-installs-'));
  removeAtEnd(t, home);
  hf.setFile('owner/tiny-GGUF/tiny-Q4.gguf', STORIES_BYTES);
  const library = new GgufLibrary(home);
  const settings = new SettingsService(home);
  const open = (jobs: DownloadJob[]) => {
    const installs = new CatalogueInstalls({ home, library, settings, baseUrl: hf.baseUrl, freeBytes: async () => 1e15, onChange: job => { jobs.push(job); } });
    t.after(() => installs.close());
    return installs;
  };
  const first: DownloadJob[] = [];
  const installs = open(first);
  const variantOf: ModelVariant = { name: 'tiny-Q4', files: [{ path: 'tiny-Q4.gguf', size: STORIES_BYTES.length, sha256: createHash('sha256').update(STORIES_BYTES).digest('hex') }], totalBytes: STORIES_BYTES.length };
  const dir = join(home, 'models');
  const job = await installs.install('owner/tiny-GGUF', variantOf, dir, true);
  while (!first.some(j => j.id === job.id && END.has(j.state))) await new Promise(resolve => setTimeout(resolve, 10));
  const [entry] = await library.list();
  assert.equal((await settings.global()).active_local_model, entry.id);
  await installs.close();

  // The state a crash between onDone and the `done` line leaves: the line still pending, the wish still recorded.
  const done = first.find(j => j.id === job.id && j.state === 'done')!;
  await writeFile(join(home, 'model-downloads.json'), JSON.stringify({ jobs: [{ ...done, state: 'verifying', finalPath: null }], parts: {} }));
  await writeFile(join(home, 'catalogue-installs.json'), JSON.stringify({ activate: [JSON.stringify(['owner/tiny-GGUF', 'tiny-Q4', process.platform === 'win32' ? dir.toLowerCase() : dir])] }));
  const second: DownloadJob[] = [];
  await open(second).resume();
  while (!second.some(j => j.id === job.id && END.has(j.state))) await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(second.find(j => END.has(j.state))!.state, 'done');
  assert.deepEqual((await library.list()).map(e => e.id), [entry.id], 'the same entry, not a second one');
  assert.equal((await settings.global()).active_local_model, entry.id);
});

test('CatalogueInstalls: after close(), an install is refused before its wish is written', { timeout: 60_000 }, async t => {
  const home = await mkdtemp(join(tmpdir(), 'openagent-catalogue-closed-'));
  removeAtEnd(t, home);
  const installs = new CatalogueInstalls({ home, library: new GgufLibrary(home), settings: new SettingsService(home), baseUrl: 'http://127.0.0.1:9', freeBytes: async () => 1e15, onChange: () => {} });
  await installs.resume();
  await installs.close();
  const tiny: ModelVariant = { name: 'tiny-Q4', files: [{ path: 'tiny-Q4.gguf', size: STORIES_BYTES.length, sha256: 'a'.repeat(64) }], totalBytes: STORIES_BYTES.length };
  await assert.rejects(installs.install('owner/tiny-GGUF', tiny, join(home, 'models'), true), /fermé/);
  assert.equal(existsSync(join(home, 'catalogue-installs.json')), false, 'no wish written');
  assert.equal(existsSync(join(home, 'models')), false, 'no models folder created');
});

test('checkHfTestBaseUrl: only a loopback http URL with a port; anything else is refused', () => {
  assert.equal(checkHfTestBaseUrl('http://127.0.0.1:4567'), 'http://127.0.0.1:4567');
  for (const url of ['https://huggingface.co', 'http://localhost:1', 'http://127.0.0.1', 'http://127.0.0.1.evil.example:1', 42]) {
    assert.throws(() => checkHfTestBaseUrl(url), { message: hfUrlRefused(String(url)) });
  }
});

// ---- Through the real worker ----------------------------------------------------------------------------------

test('worker: a non-loopback hfBaseUrl is refused at worker start', { timeout: 60_000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'openagent-worker-catalogue-'));
  removeAtEnd(t, root);
  const url = 'https://example.invalid';
  const worker = new Worker(WORKER, { env: { ...process.env, OPENAGENT_HOME: root }, workerData: { hfBaseUrl: url } });
  terminateAtEnd(t, worker);
  const [error] = await once(worker, 'error');
  assert.equal((error as Error).message, hfUrlRefused(url));
});

test('worker catalogue-list: the recommendation, the items with their chosen variant and /5 score, no error', { timeout: 180_000 }, async t => {
  const { hf, worker } = await setup(t);
  hf.setModels([hfEntry('owner/Qwen2.5-Coder-mini-GGUF'), { id: 'broken' }]);
  hf.setFile('owner/Qwen2.5-Coder-mini-GGUF/mini-Q4_K_M.gguf', STORIES_BYTES);
  hf.setFile('owner/Qwen2.5-Coder-mini-GGUF/mini-Q8_0.gguf', STORIES_BYTES.slice(0, 1000));
  const view = await callWorker(worker, 'catalogue-list', { query: 'coder', sort: 'downloads' });
  assert.equal(view.error, null);
  assert.equal(view.items.length, 1, 'the entry without gguf is dropped');
  const [item] = view.items;
  assert.equal(item.model.id, 'owner/Qwen2.5-Coder-mini-GGUF');
  assert.equal(item.score.tools, 'yes');
  assert.equal(item.score.code, 'good');
  assert.equal(item.score.estimated, true);
  assert.equal(typeof item.score.stars, 'number');
  assert.ok(item.variant, 'a variant is chosen');
  assert.equal(item.variant.name, 'mini-Q4_K_M', 'the largest one that fits');
  assert.equal(view.recommendation.kind, 'install');
  assert.equal(view.recommendation.item.model.id, 'owner/Qwen2.5-Coder-mini-GGUF');
  const search = hf.hits.find(hit => hit.path.startsWith('/api/models?'))!;
  assert.match(search.path, /search=coder/);

  const detail = await callWorker(worker, 'catalogue-variants', { repo: 'owner/Qwen2.5-Coder-mini-GGUF' });
  assert.deepEqual(detail.variants.map((v: any) => v.name).sort(), ['mini-Q4_K_M', 'mini-Q8_0']);
  assert.equal(detail.chosen, 'mini-Q4_K_M');
  for (const v of detail.variants) assert.ok(['full', 'partial', 'slow', 'none'].includes(v.fit));
});

// Task 5 review I1: an id from Hugging Face's own listing is untrusted too.
test('worker catalogue-list: listed ids `owner/..` and `../x` get no request; the other models still show', { timeout: 180_000 }, async t => {
  const { hf, worker } = await setup(t);
  hf.setModels([hfEntry('owner/..'), hfEntry('../x'), hfEntry('owner/good-GGUF')]);
  hf.setFile('owner/good-GGUF/good-Q4.gguf', STORIES_BYTES);
  await callWorker(worker, 'save-global-settings', { patch: { hf_token: 'hf_secret' } });
  const view = await callWorker(worker, 'catalogue-list', {});
  assert.deepEqual(view.items.map((item: any) => item.model.id), ['owner/good-GGUF']);
  const trees = hf.hits.filter(hit => hit.path.includes('/tree/')).map(hit => hit.path);
  assert.deepEqual(trees, ['/api/models/owner/good-GGUF/tree/main?recursive=true']);
});

test('worker catalogue-list offline: error offline and recommendation none/offline, never a thrown op', { timeout: 120_000 }, async t => {
  const closed = createServer();
  await new Promise<void>(resolve => closed.listen(0, '127.0.0.1', resolve));
  const port = (closed.address() as AddressInfo).port;
  await new Promise(resolve => closed.close(resolve));
  const { worker } = await setup(t, { hfBaseUrl: `http://127.0.0.1:${port}` });
  const view = await callWorker(worker, 'catalogue-list', {});
  assert.deepEqual(view, { recommendation: { kind: 'none', reason: 'offline' }, items: [], error: 'offline', toolChecksCut: false });
});

test('worker: a repository id with a dot segment or a bad shape is refused before any request', { timeout: 60_000 }, async t => {
  const { hf, worker } = await setup(t);
  for (const repo of ['owner/..', '../x', 'a/b/c', '', 42, 'owner/.']) {
    await assert.rejects(callWorker(worker, 'catalogue-variants', { repo }), { message: REPO_REFUSED }, String(repo));
    await assert.rejects(callWorker(worker, 'catalogue-install', { repo, variantName: 'x', activate: true }), { message: REPO_REFUSED }, String(repo));
  }
  assert.equal(hf.hits.length, 0);
});

test('worker catalogue-install with activate: downloaded into <home>/models, in the library, and active', { timeout: 120_000 }, async t => {
  const { hf, home, worker } = await setup(t);
  hf.setFile('owner/tiny-GGUF/tiny-Q4.gguf', STORIES_BYTES);
  const events = jobEvents(worker);
  const job = await callWorker(worker, 'catalogue-install', { repo: 'owner/tiny-GGUF', variantName: 'tiny-Q4', activate: true });
  assert.equal(job.repo, 'owner/tiny-GGUF');
  const done = await events.until(j => j.id === job.id && END.has(j.state));
  assert.equal(done.state, 'done', done.error);
  const path = join(home, 'models', 'tiny-Q4.gguf');
  assert.ok(existsSync(path));
  const library = await callWorker(worker, 'gguf-list');
  const entry = library.find((e: any) => e.path === path);
  assert.ok(entry, 'the file is in the library');
  assert.equal(entry.size_bytes, STORIES_BYTES.length);
  const settings = await callWorker(worker, 'global-settings');
  assert.equal(settings.active_local_model, entry.id);
  assert.equal(settings.models_dir, '');
  const listed = await callWorker(worker, 'catalogue-downloads');
  assert.ok(listed.some((j: any) => j.id === job.id));
  events.stop();
});

test('worker catalogue-install: a file that does not match its SHA-256 is not added and active_local_model is unchanged', { timeout: 120_000 }, async t => {
  const { hf, root, worker } = await setup(t);
  const old = join(root, 'old.gguf');
  await copyFile(STORIES, old);
  const before = await callWorker(worker, 'gguf-add', { path: old });
  await callWorker(worker, 'save-global-settings', { patch: { active_local_model: before.id } });
  hf.setFile('owner/bad-GGUF/bad-Q4.gguf', STORIES_BYTES, { sha256: 'b'.repeat(64) });
  const events = jobEvents(worker);
  const job = await callWorker(worker, 'catalogue-install', { repo: 'owner/bad-GGUF', variantName: 'bad-Q4', activate: true });
  const end = await events.until(j => j.id === job.id && END.has(j.state));
  assert.equal(end.state, 'error');
  assert.equal(end.error, HASH_MISMATCH);
  assert.equal((await callWorker(worker, 'global-settings')).active_local_model, before.id);
  assert.deepEqual((await callWorker(worker, 'gguf-list')).map((e: any) => e.id), [before.id]);
  events.stop();
});

test('worker: models_dir is where the catalogue downloads; changing it keeps the model already in the library', { timeout: 120_000 }, async t => {
  const { hf, root, worker } = await setup(t);
  const chosen = join(root, 'mes modèles');
  await assert.rejects(callWorker(worker, 'save-global-settings', { patch: { models_dir: 'relatif/modeles' } }), /models_dir/);
  await callWorker(worker, 'save-global-settings', { patch: { models_dir: chosen } });
  hf.setFile('owner/tiny-GGUF/tiny-Q4.gguf', STORIES_BYTES);
  const events = jobEvents(worker);
  const job = await callWorker(worker, 'catalogue-install', { repo: 'owner/tiny-GGUF', variantName: 'tiny-Q4', activate: false });
  const done = await events.until(j => j.id === job.id && END.has(j.state));
  assert.equal(done.state, 'done', done.error);
  const path = join(chosen, 'tiny-Q4.gguf');
  assert.ok(existsSync(path), 'downloaded into the chosen folder');
  const [entry] = await callWorker(worker, 'gguf-list');
  assert.equal(entry.path, path);
  assert.equal((await callWorker(worker, 'global-settings')).active_local_model, '', 'not activated when not asked');

  await callWorker(worker, 'save-global-settings', { patch: { models_dir: join(root, 'ailleurs') } });
  assert.deepEqual((await callWorker(worker, 'gguf-list')).map((e: any) => e.path), [path], 'nothing moved, nothing lost');
  events.stop();
});

test('worker catalogue-cancel: a held download is cancelled and its job says so', { timeout: 120_000 }, async t => {
  const { hf, worker } = await setup(t);
  let release!: () => void;
  hf.setFile('owner/slow-GGUF/slow-Q4.gguf', STORIES_BYTES, { gate: new Promise<void>(resolve => { release = resolve; }) });
  t.after(() => release());
  const events = jobEvents(worker);
  const job = await callWorker(worker, 'catalogue-install', { repo: 'owner/slow-GGUF', variantName: 'slow-Q4', activate: true });
  await events.until(j => j.id === job.id && j.state === 'downloading');
  await callWorker(worker, 'catalogue-cancel', { id: job.id });
  const end = await events.until(j => j.id === job.id && END.has(j.state));
  assert.equal(end.state, 'cancelled');
  assert.equal((await callWorker(worker, 'global-settings')).active_local_model, '');
  events.stop();
});

// R4 at the catalogue: the download queue and the .part files live in the data home. Moving it while a download writes
// there raced the move (a .part held open, a queue write renamed under the mover's feet); after the move, a queue write
// or an install would land in the old home. The worker stops the catalogue first, and keeps it stopped until the restart.
test('worker migrate-data-dir: a running download stops before the data home moves, moves with it, and nothing of the catalogue is written in the old home afterwards', { timeout: 120_000 }, async t => {
  const { hf, root, home, worker } = await setup(t);
  // A few bytes, then silence with the connection open: the .part stays open in <home>/models.
  hf.setFile('owner/held-GGUF/held-Q4.gguf', STORIES_BYTES, { holdAfter: 1000, redirect: 'none' });
  const events = jobEvents(worker);
  const job = await callWorker(worker, 'catalogue-install', { repo: 'owner/held-GGUF', variantName: 'held-Q4', activate: true });
  const part = join(home, 'models', 'held-Q4.gguf.part');
  const end = Date.now() + 60_000;
  while (!(existsSync(part) && statSync(part).size === 1000)) {
    if (Date.now() > end) throw new Error('the first bytes never reached the .part');
    await new Promise(resolve => setTimeout(resolve, 10));
  }

  const newDir = join(root, 'deplace');
  const result = await callWorker(worker, 'migrate-data-dir', { newDir });
  assert.deepEqual(result.errors, []);
  const stored = JSON.parse(readFileSync(join(newDir, 'model-downloads.json'), 'utf8'));
  assert.deepEqual(stored.jobs.map((j: any) => [j.id, j.state]), [[job.id, 'downloading']], 'the line moved, still pending for the next start');
  assert.equal(statSync(join(newDir, 'models', 'held-Q4.gguf.part')).size, 1000, 'the .part moved with the bytes received');

  hf.setFile('owner/tiny-GGUF/tiny-Q4.gguf', STORIES_BYTES, { redirect: 'none' });
  await assert.rejects(callWorker(worker, 'catalogue-install', { repo: 'owner/tiny-GGUF', variantName: 'tiny-Q4', activate: true }), /fermé/);
  await assert.rejects(callWorker(worker, 'catalogue-cancel', { id: job.id }), /fermé/);
  assert.deepEqual(readdirSync(home), ['redirect.json'], 'the old home keeps the pointer only');
  assert.equal(events.jobs.some(j => j.id === job.id && END.has(j.state)), false, 'the job did not end: it waits for the restart');
  events.stop();
});

/** Waits until `path` holds exactly `size` bytes. */
async function untilSize(path: string, size: number, ms = 60_000): Promise<void> {
  const end = Date.now() + ms;
  while (!(existsSync(path) && statSync(path).size === size)) {
    if (Date.now() > end) throw new Error(`${path} never reached ${size} bytes`);
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

test('worker migrate-data-dir refused (target not empty): the held download resumes where it stopped and ends, in the same home', { timeout: 120_000 }, async t => {
  const { hf, root, home, worker } = await setup(t);
  hf.setFile('owner/held-GGUF/held-Q4.gguf', STORIES_BYTES, { holdAfter: 1000, redirect: 'none' });
  const events = jobEvents(worker);
  const job = await callWorker(worker, 'catalogue-install', { repo: 'owner/held-GGUF', variantName: 'held-Q4', activate: false });
  await untilSize(join(home, 'models', 'held-Q4.gguf.part'), 1000);
  const occupied = join(root, 'occupe');
  await mkdir(occupied);
  await writeFile(join(occupied, 'autre.txt'), 'x');
  await assert.rejects(callWorker(worker, 'migrate-data-dir', { newDir: occupied }), /contient déjà/);
  const done = await events.until(j => j.id === job.id && END.has(j.state));
  assert.equal(done.state, 'done', done.error);
  assert.ok(existsSync(join(home, 'models', 'held-Q4.gguf')));
  assert.deepEqual(hf.hits.filter(h => h.path.includes('/resolve/')).map(h => h.range), [undefined, 'bytes=1000-'], 'resumed with a Range, not from zero');
  events.stop();
});

// Ruling (fix round 1): after a successful move, every further migration is refused until the restart — a refused
// second move must not reopen the catalogue on the old home.
test('worker migrate-data-dir twice after a success: the second is refused, the old home keeps the pointer only, installs stay refused', { timeout: 120_000 }, async t => {
  const { hf, root, home, worker } = await setup(t);
  const newDir = join(root, 'deplace');
  assert.deepEqual((await callWorker(worker, 'migrate-data-dir', { newDir })).errors, []);
  await assert.rejects(callWorker(worker, 'migrate-data-dir', { newDir }), /redémarre/);
  await assert.rejects(callWorker(worker, 'migrate-data-dir', { newDir: join(root, 'encore') }), /redémarre/);
  hf.setFile('owner/tiny-GGUF/tiny-Q4.gguf', STORIES_BYTES, { redirect: 'none' });
  await assert.rejects(callWorker(worker, 'catalogue-install', { repo: 'owner/tiny-GGUF', variantName: 'tiny-Q4', activate: true }), /fermé/);
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.deepEqual(readdirSync(home), ['redirect.json'], 'the old home keeps the pointer only');
  assert.equal(existsSync(join(root, 'encore')), false, 'the refused target is not even created');
});

// Task 7 carry 6: a download stopped by a move must not look stuck on the page: it is said suspended until the restart.
test('worker migrate-data-dir with a held download: the page is told it is suspended until the restart, by an event and by catalogue-downloads', { timeout: 120_000 }, async t => {
  const { hf, root, home, worker } = await setup(t);
  hf.setFile('owner/held-GGUF/held-Q4.gguf', STORIES_BYTES, { holdAfter: 1000, redirect: 'none' });
  const events = jobEvents(worker);
  const job = await callWorker(worker, 'catalogue-install', { repo: 'owner/held-GGUF', variantName: 'held-Q4', activate: false });
  await untilSize(join(home, 'models', 'held-Q4.gguf.part'), 1000);
  assert.deepEqual((await callWorker(worker, 'migrate-data-dir', { newDir: join(root, 'deplace') })).errors, []);
  const told = await events.until(j => j.id === job.id && j.error === DOWNLOAD_SUSPENDED);
  assert.equal(told.state, 'downloading');
  const listed = (await callWorker(worker, 'catalogue-downloads')).find((j: any) => j.id === job.id);
  assert.equal(listed.error, DOWNLOAD_SUSPENDED);
  assert.match(DOWNLOAD_SUSPENDED, /redémarrage/);
  events.stop();
});

// Ruling (fix round 1): one migration at a time; the request that closed the catalogue is the only one to reopen it.
test('worker migrate-data-dir: two at once with a held download — the second is refused, the first moves everything', { timeout: 120_000 }, async t => {
  const { hf, root, home, worker } = await setup(t);
  hf.setFile('owner/held-GGUF/held-Q4.gguf', STORIES_BYTES, { holdAfter: 1000, redirect: 'none' });
  const job = await callWorker(worker, 'catalogue-install', { repo: 'owner/held-GGUF', variantName: 'held-Q4', activate: false });
  await untilSize(join(home, 'models', 'held-Q4.gguf.part'), 1000);
  const occupied = join(root, 'occupe');
  await mkdir(occupied);
  await writeFile(join(occupied, 'autre.txt'), 'x');
  const newDir = join(root, 'deplace');
  const [first, second] = await Promise.allSettled([
    callWorker(worker, 'migrate-data-dir', { newDir }),
    callWorker(worker, 'migrate-data-dir', { newDir: occupied }),
  ]);
  assert.equal(first.status, 'fulfilled', String((first as PromiseRejectedResult).reason));
  assert.deepEqual((first as PromiseFulfilledResult<any>).value.errors, []);
  assert.equal(second.status, 'rejected');
  assert.match(String((second as PromiseRejectedResult).reason), /en cours/);
  await assert.rejects(callWorker(worker, 'catalogue-install', { repo: 'owner/held-GGUF', variantName: 'held-Q4', activate: false }), /fermé/);
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.deepEqual(readdirSync(home), ['redirect.json'], 'the old home keeps the pointer only');
  const stored = JSON.parse(readFileSync(join(newDir, 'model-downloads.json'), 'utf8'));
  assert.deepEqual(stored.jobs.map((j: any) => [j.id, j.state]), [[job.id, 'downloading']]);
  assert.equal(statSync(join(newDir, 'models', 'held-Q4.gguf.part')).size, 1000);
});

// R5: the default models folder is <home>/models. After a move, the queue, the wishes, the library and the parts named
// the old home: the moved download ended « dossier introuvable » at the next start and a downloaded model was lost.
test('worker migrate-data-dir then restart: a finished model keeps its id at its new path, a held download resumes and ends active, nothing is written in the old home', { timeout: 180_000 }, async t => {
  const { hf, root, home, worker } = await setup(t);
  hf.setFile('owner/tiny-GGUF/tiny-Q4.gguf', STORIES_BYTES, { redirect: 'none' });
  hf.setFile('owner/held-GGUF/held-Q4.gguf', STORIES_BYTES, { holdAfter: 1000, redirect: 'none' });
  const events = jobEvents(worker);
  const tiny = await callWorker(worker, 'catalogue-install', { repo: 'owner/tiny-GGUF', variantName: 'tiny-Q4', activate: true });
  assert.equal((await events.until(j => j.id === tiny.id && END.has(j.state))).state, 'done');
  const [finished] = await callWorker(worker, 'gguf-list');
  assert.equal(finished.path, join(home, 'models', 'tiny-Q4.gguf'));
  const held = await callWorker(worker, 'catalogue-install', { repo: 'owner/held-GGUF', variantName: 'held-Q4', activate: true });
  await untilSize(join(home, 'models', 'held-Q4.gguf.part'), 1000);
  events.stop();

  const newDir = join(root, 'deplace');
  assert.deepEqual((await callWorker(worker, 'migrate-data-dir', { newDir })).errors, []);
  await worker.terminate();

  const restarted = new Worker(WORKER, { env: { ...process.env, OPENAGENT_HOME: home }, workerData: { hfBaseUrl: hf.baseUrl } });
  terminateAtEnd(t, restarted);
  const after = jobEvents(restarted);
  const done = await after.until(j => j.id === held.id && END.has(j.state));
  assert.equal(done.state, 'done', done.error);
  assert.equal(done.finalPath, join(newDir, 'models', 'held-Q4.gguf'));
  assert.deepEqual(hf.hits.filter(h => h.path.includes('held-Q4')).map(h => h.range), [undefined, 'bytes=1000-'], 'resumed with a Range, not from zero');

  const library = await callWorker(restarted, 'gguf-list');
  const moved = library.find((e: any) => e.id === finished.id);
  assert.ok(moved, 'the finished model keeps its library id');
  assert.equal(moved.path, join(newDir, 'models', 'tiny-Q4.gguf'));
  const resumed = library.find((e: any) => e.path === join(newDir, 'models', 'held-Q4.gguf'));
  assert.ok(resumed, 'the resumed model joined the library');
  assert.equal((await callWorker(restarted, 'global-settings')).active_local_model, resumed.id, 'the « install and use » wish followed the move');
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.deepEqual(readdirSync(home), ['redirect.json'], 'the old home keeps the pointer only');
  after.stop();
});

// R5 fix round 1: a model left loaded after a turn holds its .gguf under <home>/models; across drives (copy, then
// remove the source: the seam makes every move take that path) the removal would stop on it. The move unloads it first.
test('worker migrate-data-dir: the model loaded by the last turn is unloaded first, so models/ moves whole across drives', { timeout: 300_000, skip: process.platform !== 'win32' && 'an open .gguf blocks its removal only under Windows' }, async t => {
  const { root, home, folder, worker } = await setup(t, { workerData: { testCrossDriveMove: true } });
  await mkdir(join(home, 'models'));
  const toy = join(home, 'models', 'toy.gguf');
  await withTrainContext(STORIES, toy, 131072);
  const entry = await callWorker(worker, 'gguf-add', { path: toy });
  await callWorker(worker, 'save-global-settings', { patch: { active_local_model: entry.id, local_context: 65536 } });
  const rec = recordAgentEvents(worker);
  const { runId } = await callWorker(worker, 'send', { folder, branchId: 'main', text: 'Once upon a time' });
  const turn = await rec.until(runId, { timeoutMs: 240_000 });
  rec.stop();
  assert.equal(turn.at(-1).kind, 'done', JSON.stringify(turn.find(e => e.kind === 'error')));
  assert.equal((await callWorker(worker, 'model-status')).loaded, true, 'the engine stays loaded after the turn');

  // Observed through a move refused by migrateDataDir itself (the target holds data): the data stays where model-status
  // reads it, and the engine was already unloaded on the way.
  const occupied = join(root, 'occupe');
  await mkdir(occupied);
  await writeFile(join(occupied, 'autre.txt'), 'x');
  await assert.rejects(callWorker(worker, 'migrate-data-dir', { newDir: occupied }), /contient déjà/);
  assert.equal((await callWorker(worker, 'model-status')).loaded, false, 'the model was unloaded before the move');

  const newDir = join(root, 'deplace');
  assert.deepEqual((await callWorker(worker, 'migrate-data-dir', { newDir })).errors, []);
  assert.ok(existsSync(join(newDir, 'models', 'toy.gguf')));
  assert.equal(existsSync(join(home, 'models')), false);
});

// R5 fix round 1: a turn, a compaction or a send past its checks holds the engine and writes into the data home; the
// move is refused while one runs, before anything moves.
test('worker migrate-data-dir: refused while a send is reserved or a turn runs, nothing moved; accepted once it ended', { timeout: 120_000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'openagent-worker-catalogue-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const folder = join(root, 'projet');
  await Promise.all([mkdir(home), mkdir(folder)]);
  // A model server that never answers: the turn stays running until it is stopped.
  const held = new Set<import('node:http').ServerResponse>();
  const server = createServer((request, response) => { request.resume(); held.add(response); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>(resolve => { for (const response of held) response.destroy(); server.closeAllConnections(); server.close(() => resolve()); }));
  const testModel = { base_url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1` };
  const worker = new Worker(WORKER, {
    env: { ...process.env, OPENAGENT_HOME: home },
    workerData: { testProviderModule: TEST_PROVIDER_MODULE, testReplacement: { sendDelayMs: 1500 } },
  });
  terminateAtEnd(t, worker);
  await callWorker(worker, 'save-global-settings', { patch: { theme: 'light' } });
  const before = readdirSync(home).sort();
  const newDir = join(root, 'deplace');

  const rec = recordAgentEvents(worker);
  const sending = callWorker(worker, 'send', { folder, branchId: 'main', text: 'Bonjour', testModel });
  await new Promise(resolve => setTimeout(resolve, 300));
  await assert.rejects(callWorker(worker, 'migrate-data-dir', { newDir }), /en cours/, 'refused while the send is reserved');
  const { runId } = await sending;
  await assert.rejects(callWorker(worker, 'migrate-data-dir', { newDir }), /en cours/, 'refused while the turn runs');
  assert.deepEqual(readdirSync(home).sort(), before, 'nothing moved');
  assert.equal(existsSync(newDir), false, 'the target is not even created');

  await callWorker(worker, 'stop', { runId });
  await rec.until(runId, { timeoutMs: 60_000 });
  rec.stop();
  assert.deepEqual((await callWorker(worker, 'migrate-data-dir', { newDir })).errors, []);
  assert.deepEqual(readdirSync(home), ['redirect.json']);
});

// Review Focus 3: the turn keeps the model it started with; the new one answers from the next send.
test('worker: an install that completes during a turn — the turn\'s model is the old one, the next send the new one', { timeout: 300_000 }, async t => {
  const { hf, root, folder, worker } = await setup(t);
  const old = join(root, 'ancien.gguf');
  await withTrainContext(STORIES, old, 131072);
  const before = await callWorker(worker, 'gguf-add', { path: old });
  await callWorker(worker, 'save-global-settings', { patch: { active_local_model: before.id, local_context: 65536 } });
  let release!: () => void;
  // The new model gets the same wide train context, so the next send is not capped at 16 384 tokens either.
  const wide = join(root, 'nouveau-large.gguf');
  await withTrainContext(STORIES, wide, 131072);
  hf.setFile('owner/new-GGUF/new-Q4.gguf', new Uint8Array(readFileSync(wide)), { gate: new Promise<void>(resolve => { release = resolve; }) });
  t.after(() => release());

  const models: any[] = [];
  const onModel = (message: any) => { if (message?.type === 'event' && message.event === 'model') models.push(message); };
  worker.on('message', onModel);
  t.after(() => worker.off('message', onModel));
  const events = jobEvents(worker);
  const job = await callWorker(worker, 'catalogue-install', { repo: 'owner/new-GGUF', variantName: 'new-Q4', activate: true });
  await events.until(j => j.id === job.id && j.state === 'downloading');

  const rec = recordAgentEvents(worker);
  const { runId } = await callWorker(worker, 'send', { folder, branchId: 'main', text: 'Once upon a time' });
  await rec.first(runId, event => event.kind === 'delta', 120_000);  // the turn has its model and is generating
  release();
  const done = await events.until(j => j.id === job.id && END.has(j.state));
  assert.equal(done.state, 'done', done.error);
  const newEntry = (await callWorker(worker, 'gguf-list')).find((e: any) => e.path === done.finalPath);
  assert.equal((await callWorker(worker, 'global-settings')).active_local_model, newEntry.id, 'the new model is the active one');
  const turnEndedBeforeInstall = rec.of(runId).some(event => END.has(event.kind) || event.kind === 'stopped');
  const turn = await rec.until(runId, { timeoutMs: 240_000 });
  assert.equal(turn.at(-1).kind, 'done', JSON.stringify(turn.find(e => e.kind === 'error')));
  assert.equal(turnEndedBeforeInstall, false, 'the install completed while the turn was still running');
  assert.ok(models.length > 0, 'the turn posted its model');
  for (const status of models) assert.equal(status.id, before.id, 'every model event of that turn names the model it started with');

  const count = models.length;
  const next = await callWorker(worker, 'send', { folder, branchId: 'main', text: 'And then' });
  await rec.first(next.runId, event => event.kind === 'delta', 120_000);
  await callWorker(worker, 'stop', { runId: next.runId });
  await rec.until(next.runId, { timeoutMs: 120_000 });
  rec.stop();
  const after = models.slice(count);
  assert.ok(after.length > 0, 'the next send posted its model');
  assert.equal(after[0].id, newEntry.id, 'the next send runs on the new model');
  events.stop();
});
