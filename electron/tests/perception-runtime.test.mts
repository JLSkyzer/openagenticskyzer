// The pinned llama.cpp program's installer (perception, Task 4). Every test builds a small archive with buildZip,
// passes a test asset describing it, and serves it from the local fake release host on 127.0.0.1: no test reaches
// GitHub or the network, and nothing extracted is ever executed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, mkdtemp, open, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FFMPEG_LICENSE_NOTICE, FFMPEG_RUNTIME, LLAMA_CPP_LICENSE, PERCEPTION_RUNTIME, type RuntimeAsset } from '../core/perception-catalogue.mts';
import {
  FFMPEG_PROGRAM, PerceptionRuntime, type ProgramSpec, RUNTIME_BUSY, RUNTIME_CORRUPT, RUNTIME_DISK, RUNTIME_MARGIN_BYTES, RUNTIME_URL_REFUSED, allowedRuntimeUrl,
} from '../core/perception-runtime.mts';
import { startFakePackServer } from './support/fake-pack-server.mts';
import { buildZip } from './support/zip-fixture.mts';
import { removeAtEnd } from './teardown.mts';

type T = { after(fn: () => unknown): void; diagnostic?(m: string): void };

const FILE_NAME = 'llama-test-bin-win-vulkan-x64.zip';
const SERVER_BYTES = randomBytes(200_000);
const ENTRIES = [
  { name: 'llama-server.exe', data: SERVER_BYTES },
  { name: 'ggml-vulkan.dll', data: randomBytes(50_000), method: 8 as const },
  { name: 'LICENSE-LLVM-OpenMP', data: Buffer.from('LLVM OpenMP licence (synthetic).\n'), method: 8 as const },
];

interface Fixture { root: string; home: string; serveDir: string; zip: Buffer; asset: RuntimeAsset }

/** A synthetic release archive in <root>/release, its asset, and an empty data home. */
async function fixture(t: T, entries = ENTRIES, override: Partial<RuntimeAsset> = {}): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), 'oa-perception-runtime-'));
  removeAtEnd(t, root);
  const zip = buildZip(entries);
  const serveDir = join(root, 'release');
  await mkdir(serveDir);
  await writeFile(join(serveDir, FILE_NAME), zip);
  const home = join(root, 'home');
  await mkdir(home);
  const asset: RuntimeAsset = {
    build: 'b-test', commit: '0'.repeat(40), url: PERCEPTION_RUNTIME.url, fileName: FILE_NAME,
    size: zip.length, sha256: createHash('sha256').update(zip).digest('hex'),
    files: entries.length, extractedBytes: entries.reduce((sum, e) => sum + e.data.length, 0),
    ...override,
  };
  return { root, home, serveDir, zip, asset };
}

async function serve(t: T, dir: string, options?: Parameters<typeof startFakePackServer>[1]) {
  const server = await startFakePackServer(dir, options);
  t.after(() => server.close());
  return server;
}

const runtimeDir = (home: string) => join(home, 'perception', 'runtime');
const partPath = (f: Fixture) => join(runtimeDir(f.home), 'download', `${FILE_NAME}.part`);

/** What is left in <home>/perception/runtime, sorted (`download` only when a .part is kept). */
async function runtimeEntries(home: string): Promise<string[]> {
  try { return (await readdir(runtimeDir(home))).sort(); } catch { return []; }
}

async function size(path: string): Promise<number | null> {
  try { return (await stat(path)).size; } catch { return null; }
}

test('installs from the fake release: files, LICENSE-llama.cpp.txt equal to LLAMA_CPP_LICENSE, runtime.json, status installed, launch names llama-server.exe', async t => {
  const f = await fixture(t);
  const server = await serve(t, f.serveDir, { range: true });
  const runtime = new PerceptionRuntime({ dataHome: f.home, asset: f.asset, baseUrl: server.url });
  assert.deepEqual(await runtime.status(), { state: 'absent', installedBuild: null, expectedBuild: 'b-test', downloadBytes: f.zip.length, licence: LLAMA_CPP_LICENSE });
  assert.equal(await runtime.launch(), null, 'nothing to launch before the install');

  const progress: Array<[number, number]> = [];
  const status = await runtime.install({ onProgress: (received, total) => progress.push([received, total]) });
  assert.deepEqual(status, { state: 'installed', installedBuild: 'b-test', expectedBuild: 'b-test', downloadBytes: f.zip.length, licence: LLAMA_CPP_LICENSE });
  assert.deepEqual(progress.at(-1), [f.zip.length, f.zip.length]);
  assert.equal(runtime.installing, false);

  // Exactly one request, for the archive, with no identity or token header.
  assert.deepEqual(server.requests, [FILE_NAME]);
  assert.equal(server.headers[0].authorization, undefined);
  assert.equal(server.headers[0].cookie, undefined);
  assert.equal(server.headers[0].range, undefined, 'a fresh download asks for the whole file');

  const current = join(runtimeDir(f.home), 'current');
  for (const entry of ENTRIES) assert.deepEqual(await readFile(join(current, entry.name)), entry.data);
  assert.equal(await readFile(join(current, 'LICENSE-llama.cpp.txt'), 'utf8'), LLAMA_CPP_LICENSE);
  const marker = JSON.parse(await readFile(join(current, 'runtime.json'), 'utf8'));
  assert.equal(marker.build, 'b-test');
  assert.equal(marker.sha256, f.asset.sha256);
  assert.ok(!Number.isNaN(Date.parse(marker.installedAt)));
  assert.deepEqual((await readdir(current)).sort(), ['LICENSE-LLVM-OpenMP', 'LICENSE-llama.cpp.txt', 'ggml-vulkan.dll', 'llama-server.exe', 'runtime.json']);
  // The .part and every working folder are gone.
  assert.deepEqual(await runtimeEntries(f.home), ['current']);

  assert.deepEqual(await runtime.launch(), { command: join(current, 'llama-server.exe'), args: [], cwd: current });
});

test('a cut mid-download resumes with Range from the .part and ends byte-exact', async t => {
  const f = await fixture(t);
  const cut = await serve(t, f.serveDir, { stallAfter: 70_000 });
  const first = new PerceptionRuntime({ dataHome: f.home, asset: f.asset, baseUrl: cut.url, idleTimeoutMs: 300 });
  await assert.rejects(first.install(), /aucune donnée reçue/);
  assert.equal(await size(partPath(f)), 70_000, 'the bytes received are kept in the .part');
  assert.equal((await first.status()).state, 'absent');
  assert.deepEqual(await runtimeEntries(f.home), ['download'], 'no staging folder');

  const resume = await serve(t, f.serveDir, { range: true });
  const progress: number[] = [];
  const second = new PerceptionRuntime({ dataHome: f.home, asset: f.asset, baseUrl: resume.url });
  assert.equal((await second.install({ onProgress: received => progress.push(received) })).state, 'installed');
  assert.equal(resume.headers[0].range, 'bytes=70000-');
  assert.ok(progress[0] > 70_000, 'progress counts the bytes already held');
  assert.deepEqual(await readFile(join(runtimeDir(f.home), 'current', 'llama-server.exe')), SERVER_BYTES);
  assert.deepEqual(await runtimeEntries(f.home), ['current']);
});

test('a 200 answer to a Range restarts at zero', async t => {
  const f = await fixture(t);
  // A .part of wrong bytes: appending to it would give a wrong archive; only a restart from zero gives the right one.
  await mkdir(join(runtimeDir(f.home), 'download'), { recursive: true });
  await writeFile(partPath(f), randomBytes(1000));
  const server = await serve(t, f.serveDir);          // no range support: always 200
  const runtime = new PerceptionRuntime({ dataHome: f.home, asset: f.asset, baseUrl: server.url });
  assert.equal((await runtime.install()).state, 'installed');
  assert.equal(server.headers[0].range, 'bytes=1000-');
  assert.deepEqual(await readFile(join(runtimeDir(f.home), 'current', 'llama-server.exe')), SERVER_BYTES);
  assert.deepEqual(await runtimeEntries(f.home), ['current']);
});

test('a wrong SHA-256 removes the .part and installs nothing', async t => {
  const f = await fixture(t, ENTRIES, { sha256: 'f'.repeat(64) });
  const server = await serve(t, f.serveDir, { range: true });
  const runtime = new PerceptionRuntime({ dataHome: f.home, asset: f.asset, baseUrl: server.url });
  await assert.rejects(runtime.install(), { message: RUNTIME_CORRUPT });
  assert.equal(await size(partPath(f)), null, 'the .part is removed');
  assert.equal((await runtime.status()).state, 'absent');
  assert.equal(await runtime.launch(), null);
  assert.deepEqual((await runtimeEntries(f.home)).filter(name => name !== 'download'), []);

  // A server sending more bytes than the pinned size is refused too.
  const longer = await fixture(t, ENTRIES, { size: 1000 });
  const longServer = await serve(t, longer.serveDir);
  const strict = new PerceptionRuntime({ dataHome: longer.home, asset: { ...longer.asset }, baseUrl: longServer.url });
  await assert.rejects(strict.install(), { message: RUNTIME_CORRUPT });
  assert.equal(await size(partPath(longer)), null);
  assert.deepEqual((await runtimeEntries(longer.home)).filter(name => name !== 'download'), []);
});

test('an archive whose extracted totals differ from the pinned ones installs nothing and leaves no staging folder', async t => {
  for (const override of [{ files: ENTRIES.length + 1 }, { extractedBytes: 1 + ENTRIES.reduce((s, e) => s + e.data.length, 0) }]) {
    const f = await fixture(t, ENTRIES, override);
    const server = await serve(t, f.serveDir, { range: true });
    const runtime = new PerceptionRuntime({ dataHome: f.home, asset: f.asset, baseUrl: server.url });
    await assert.rejects(runtime.install(), { message: RUNTIME_CORRUPT });
    assert.equal((await runtime.status()).state, 'absent');
    assert.deepEqual(await runtimeEntries(f.home), ['download'], 'no staging folder, no current');
  }
  // Totals right but no llama-server.exe: not the program.
  const renamed = [{ name: 'llama-cli.exe', data: SERVER_BYTES }, ...ENTRIES.slice(1)];
  const f = await fixture(t, renamed);
  const server = await serve(t, f.serveDir, { range: true });
  const runtime = new PerceptionRuntime({ dataHome: f.home, asset: f.asset, baseUrl: server.url });
  await assert.rejects(runtime.install(), { message: RUNTIME_CORRUPT });
  assert.deepEqual(await runtimeEntries(f.home), ['download']);
  // An archive that brings its own runtime.json cannot forge the marker.
  const forged = await fixture(t, [...ENTRIES, { name: 'runtime.json', data: Buffer.from('{"build":"b-test"}') }]);
  const forgedServer = await serve(t, forged.serveDir, { range: true });
  const forgedRuntime = new PerceptionRuntime({ dataHome: forged.home, asset: forged.asset, baseUrl: forgedServer.url });
  await assert.rejects(forgedRuntime.install(), { message: RUNTIME_CORRUPT });
  assert.deepEqual(await runtimeEntries(forged.home), ['download']);
});

test('a redirect to http, or to a host other than github.com / *.githubusercontent.com, is refused before any request to it', async t => {
  for (const url of [PERCEPTION_RUNTIME.url, 'https://github.com/x', 'https://objects.githubusercontent.com/x', 'https://release-assets.githubusercontent.com/a/b?sig=1']) {
    assert.equal(allowedRuntimeUrl(url), true, url);
  }
  for (const url of [
    'http://github.com/x', 'http://example.com/x', 'https://example.com/x', 'https://githubusercontent.com/x', 'https://github.com.evil.example/x',
    'https://evilgithub.com/x', 'https://user:pw@github.com/x', 'https://github.com:8443/x', 'ftp://github.com/x', 'not a url', 'http://127.0.0.1:1/x',
  ]) {
    assert.equal(allowedRuntimeUrl(url), false, url);
  }

  const f = await fixture(t);
  for (const target of ['http://example.com/x', 'https://example.com/x']) {
    const server = await serve(t, f.serveDir, { redirectTo: target });
    const runtime = new PerceptionRuntime({ dataHome: f.home, asset: f.asset, baseUrl: server.url });
    await assert.rejects(runtime.install(), { message: RUNTIME_URL_REFUSED });
    assert.deepEqual(server.requests, [FILE_NAME]);
    assert.equal((await runtime.status()).state, 'absent');
  }
  assert.deepEqual((await runtimeEntries(f.home)).filter(name => name !== 'download'), []);
  // A seam that is not loopback http is refused at once.
  assert.throws(() => new PerceptionRuntime({ dataHome: f.home, asset: f.asset, baseUrl: 'https://example.com' }), { message: RUNTIME_URL_REFUSED });
});

test('too little disk space is refused before any request', async t => {
  const f = await fixture(t);
  const server = await serve(t, f.serveDir, { range: true });
  const runtime = new PerceptionRuntime({ dataHome: f.home, asset: f.asset, baseUrl: server.url, freeBytes: async () => 1000 });
  const required = f.asset.size + f.asset.extractedBytes + RUNTIME_MARGIN_BYTES;
  await assert.rejects(runtime.install(), { message: RUNTIME_DISK(required, 1000) });
  assert.equal(server.requests.length, 0);
  assert.equal(RUNTIME_MARGIN_BYTES, 268_435_456);
  assert.equal(RUNTIME_DISK(2 ** 30, 300 * 2 ** 20), 'Espace disque insuffisant pour le programme de perception : il faut 1,0 Gio libres, il en reste 300 Mio.');
  assert.equal((await runtime.status()).state, 'absent');
});

test('a marker of another build is outdated, and install replaces it', async t => {
  const f = await fixture(t);
  const current = join(runtimeDir(f.home), 'current');
  await mkdir(current, { recursive: true });
  await writeFile(join(current, 'llama-server.exe'), 'old program');
  await writeFile(join(current, 'old-only.dll'), 'old');
  await writeFile(join(current, 'runtime.json'), JSON.stringify({ build: 'b1', sha256: '0'.repeat(64), installedAt: new Date().toISOString() }));
  const server = await serve(t, f.serveDir, { range: true });
  const runtime = new PerceptionRuntime({ dataHome: f.home, asset: f.asset, baseUrl: server.url });
  assert.deepEqual(await runtime.status(), { state: 'outdated', installedBuild: 'b1', expectedBuild: 'b-test', downloadBytes: f.zip.length, licence: LLAMA_CPP_LICENSE });
  assert.equal(await runtime.launch(), null, 'an outdated program is never launched');

  assert.equal((await runtime.install()).state, 'installed');
  assert.deepEqual(await readFile(join(current, 'llama-server.exe')), SERVER_BYTES);
  assert.equal(await size(join(current, 'old-only.dll')), null, 'nothing of the old build is kept');
  assert.deepEqual(await runtimeEntries(f.home), ['current']);

  // The right marker without the program is not installed.
  const bare = await fixture(t);
  const bareCurrent = join(runtimeDir(bare.home), 'current');
  await mkdir(bareCurrent, { recursive: true });
  await writeFile(join(bareCurrent, 'runtime.json'), JSON.stringify({ build: 'b-test' }));
  assert.equal((await new PerceptionRuntime({ dataHome: bare.home, asset: bare.asset }).status()).state, 'absent');
});

test('uninstall removes current; a held file is renamed aside and finishPendingRemoval ends it', async t => {
  const f = await fixture(t);
  const server = await serve(t, f.serveDir, { range: true });
  const runtime = new PerceptionRuntime({ dataHome: f.home, asset: f.asset, baseUrl: server.url });
  await runtime.install();
  const after = await runtime.uninstall();
  assert.equal(after.state, 'absent');
  assert.equal(await runtime.launch(), null);
  assert.deepEqual(await runtimeEntries(f.home), []);

  // What a held file leaves behind: a folder renamed aside, and a `current` whose marker was already deleted.
  const base = runtimeDir(f.home);
  await mkdir(join(base, '.remove-pending-x'), { recursive: true });
  await writeFile(join(base, '.remove-pending-x', 'ggml-vulkan.dll'), 'held');
  await mkdir(join(base, 'current'), { recursive: true });
  await writeFile(join(base, 'current', 'llama-server.exe'), 'held');
  await mkdir(join(base, '.staging-y'), { recursive: true });
  assert.equal((await runtime.status()).state, 'absent', 'no marker: never treated as installed');
  await runtime.finishPendingRemoval();
  assert.deepEqual(await runtimeEntries(f.home), []);

  // A complete install is left alone by the start-up cleanup.
  await runtime.install();
  await runtime.finishPendingRemoval();
  assert.equal((await runtime.status()).state, 'installed');

  if (process.platform === 'win32') {
    // A file Windows really holds (opened without any sharing, as a running program is): the marker goes at once,
    // the folder is renamed aside or left without its marker, and the start-up cleanup ends it once released.
    const EXCLUSIVE = 0x10000000;                      // libuv's UV_FS_O_EXLOCK on Windows: share mode 0
    const held = await open(join(base, 'current', 'ggml-vulkan.dll'), constants.O_RDONLY | EXCLUSIVE);
    try {
      assert.equal((await runtime.uninstall()).state, 'absent');
      assert.equal(await runtime.launch(), null);
      const left = await runtimeEntries(f.home);
      assert.ok(left.every(name => name === 'current' || name.startsWith('.remove-pending-')), left.join(','));
      assert.equal(await size(join(base, 'current', 'runtime.json')), null, 'the marker is gone');
      t.diagnostic?.(`held file left: ${left.join(', ')}`);
    } finally {
      await held.close();
    }
    await runtime.finishPendingRemoval();
    assert.deepEqual(await runtimeEntries(f.home), []);
  }
});

test('an install asked while the start-up cleanup runs is refused, and the cleanup never touches an install', async t => {
  const f = await fixture(t);
  const server = await serve(t, f.serveDir, { range: true });
  const runtime = new PerceptionRuntime({ dataHome: f.home, asset: f.asset, baseUrl: server.url });
  const base = runtimeDir(f.home);
  await mkdir(join(base, '.staging-y'), { recursive: true });
  await writeFile(join(base, '.staging-y', 'leftover.dll'), 'x');

  const cleanup = runtime.finishPendingRemoval();
  const during = await runtime.install().then(() => 'resolved', (error: Error) => error.message);
  await cleanup;
  assert.equal(during, RUNTIME_BUSY, 'no install while a removal runs');
  assert.equal(runtime.installing, false, 'a cleanup is not an install');
  assert.equal(server.requests.length, 0);
  assert.deepEqual(await runtimeEntries(f.home), []);

  // Once the cleanup is over, the install goes through and a later cleanup leaves it whole.
  assert.equal((await runtime.install()).state, 'installed');
  await runtime.finishPendingRemoval();
  assert.equal((await runtime.status()).state, 'installed');
});

test('an install asked while an uninstall runs is refused, and the uninstall cannot remove a new install or its .part', async t => {
  const f = await fixture(t);
  const server = await serve(t, f.serveDir, { range: true });
  const runtime = new PerceptionRuntime({ dataHome: f.home, asset: f.asset, baseUrl: server.url });
  await runtime.install();
  const requestsBefore = server.requests.length;

  const removing = runtime.uninstall();
  const during = await runtime.install().then(() => 'resolved', (error: Error) => error.message);
  const twice = await runtime.uninstall().then(() => 'resolved', (error: Error) => error.message);
  assert.equal((await removing).state, 'absent');
  assert.equal(during, RUNTIME_BUSY, 'no install while a removal runs');
  assert.equal(twice, RUNTIME_BUSY, 'one removal at a time');
  assert.equal(runtime.installing, false, 'an uninstall is not an install');
  assert.equal(server.requests.length, requestsBefore, 'the refused install sent nothing');
  assert.deepEqual(await runtimeEntries(f.home), []);

  // And the other way: no uninstall or cleanup while an install runs.
  const installing = runtime.install();
  assert.equal(await runtime.uninstall().then(() => 'resolved', (error: Error) => error.message), RUNTIME_BUSY);
  await runtime.finishPendingRemoval();               // skipped, never concurrent
  assert.equal((await installing).state, 'installed');
  assert.deepEqual(await runtimeEntries(f.home), ['current']);
});

test('cancel (abort) leaves the .part for a later resume and no staging folder', async t => {
  const f = await fixture(t);
  const slow = await serve(t, f.serveDir, { bytesPerTick: 8192 });
  const runtime = new PerceptionRuntime({ dataHome: f.home, asset: f.asset, baseUrl: slow.url });
  const controller = new AbortController();
  let busy: Promise<string> | undefined;
  let installingSeen = false;
  const installing = runtime.install({
    signal: controller.signal,
    onProgress: () => {
      if (controller.signal.aborted) return;
      installingSeen = runtime.installing;
      // A second install while one runs is refused (handled at once: no unhandled rejection).
      busy = runtime.install().then(() => 'resolved', (error: Error) => error.message);
      controller.abort();
    },
  });
  await assert.rejects(installing, { name: 'AbortError' });
  assert.ok(busy, 'onProgress was called');
  assert.equal(installingSeen, true);
  assert.equal(await busy, RUNTIME_BUSY);
  assert.equal(runtime.installing, false);
  const kept = await size(partPath(f));
  assert.ok(kept !== null && kept > 0 && kept < f.zip.length, `a partial .part is kept (${kept})`);
  assert.deepEqual(await runtimeEntries(f.home), ['download'], 'no staging folder');
  assert.equal((await runtime.status()).state, 'absent');

  const resume = await serve(t, f.serveDir, { range: true });
  const later = new PerceptionRuntime({ dataHome: f.home, asset: f.asset, baseUrl: resume.url });
  assert.equal((await later.install()).state, 'installed');
  assert.equal(resume.headers[0].range, `bytes=${kept}-`);
  assert.deepEqual(await runtimeEntries(f.home), ['current']);
});

test('the ffmpeg program installs in perception/media from a nested archive: launch and probe point at its bin folder, the licence notice sits beside it', async t => {
  const folder = 'ffmpeg-test-win64-lgpl-shared';
  const entries = [
    { name: `${folder}/bin/ffmpeg.exe`, data: randomBytes(60_000) },
    { name: `${folder}/bin/ffprobe.exe`, data: randomBytes(20_000) },
    { name: `${folder}/LICENSE.txt`, data: Buffer.from('LGPL (synthetic).\n'), method: 8 as const },
  ];
  const f = await fixture(t, entries);
  const program: ProgramSpec = { ...FFMPEG_PROGRAM, exe: `${folder}/bin/ffmpeg.exe`, asset: f.asset };
  const server = await serve(t, f.serveDir);
  const runtime = new PerceptionRuntime({ dataHome: f.home, program, baseUrl: server.url });
  assert.equal((await runtime.status()).state, 'absent');
  assert.equal(await runtime.launch(), null);
  assert.equal(await runtime.probePath(), null);
  assert.equal((await runtime.install()).state, 'installed');
  const current = join(f.home, 'perception', 'media', 'current');
  assert.deepEqual(await runtime.launch(), { command: join(current, folder, 'bin', 'ffmpeg.exe'), args: [], cwd: join(current, folder, 'bin') });
  assert.equal(await runtime.probePath(), join(current, folder, 'bin', 'ffprobe.exe'));
  assert.equal(await readFile(join(current, 'LICENSE-ffmpeg.txt'), 'utf8'), FFMPEG_LICENSE_NOTICE);
  // The llama.cpp runtime folder was never touched.
  assert.deepEqual(await runtimeEntries(f.home), []);
  await runtime.uninstall();
  assert.equal((await runtime.status()).state, 'absent');
});

test('the pinned FFmpeg asset is a github.com LGPL archive with a full SHA-256', () => {
  assert.equal(allowedRuntimeUrl(FFMPEG_RUNTIME.url), true);
  assert.match(FFMPEG_RUNTIME.sha256, /^[0-9a-f]{64}$/);
  assert.match(FFMPEG_RUNTIME.fileName, /lgpl-shared/);
  assert.ok(!/gpl-shared/.test(FFMPEG_RUNTIME.fileName.replace('lgpl', '')));
});
