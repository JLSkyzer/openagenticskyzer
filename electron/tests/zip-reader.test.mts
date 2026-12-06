// The hardened zip reader (perception, Task 2). The archive is hostile input: nothing may be written outside the
// destination, and a refused archive leaves the destination empty. Every archive is built in memory by
// tests/support/zip-fixture.mts and written to a mkdtemp folder: no download.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, readdir, stat, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { extractZip, ZIP_CORRUPT, type ZipLimits } from '../core/zip-reader.mts';
import { buildZip, type FixtureEntry } from './support/zip-fixture.mts';
import { removeAtEnd } from './teardown.mts';

const LIMITS: ZipLimits = { maxFiles: 100, maxBytes: 1 << 20, maxEntryBytes: 1 << 20 };
const CORRUPT = { message: ZIP_CORRUPT };
const OLD = new Date('2001-02-03T04:05:06Z');

type Context = { after(fn: () => unknown): void; diagnostic?(message: string): void };

/** root/archive.zip next to root/parent/dest (empty): anything escaping `dest` would show in `parent` or `root`. */
async function setUp(t: Context, archive: Buffer): Promise<{ root: string; zip: string; parent: string; dest: string }> {
  const root = await mkdtemp(join(tmpdir(), 'oa-zip-'));
  removeAtEnd(t, root);
  const parent = join(root, 'parent');
  const dest = join(parent, 'dest');
  await mkdir(dest, { recursive: true });
  const zip = join(root, 'archive.zip');
  await writeFile(zip, archive);
  return { root, zip, parent, dest };
}

const tree = async (dir: string) => (await readdir(dir, { recursive: true })).map(name => name.replaceAll('\\', '/')).sort();

/** The archive is refused; nothing is left in the destination and nothing appeared around it. */
async function refused(t: Context, archive: Buffer, label: string, limits: ZipLimits = LIMITS): Promise<void> {
  const { root, zip, dest } = await setUp(t, archive);
  await assert.rejects(extractZip(zip, dest, limits), CORRUPT, label);
  assert.deepEqual(await tree(root), ['archive.zip', 'parent', 'parent/dest'], label);
}

/** Refused before anything was ever created: an entry made then removed would have moved the folder's mtime. */
async function refusedUntouched(t: Context, archive: Buffer, label: string, limits: ZipLimits = LIMITS): Promise<void> {
  const { zip, dest } = await setUp(t, archive);
  await utimes(dest, OLD, OLD);
  await assert.rejects(extractZip(zip, dest, limits), CORRUPT, label);
  assert.deepEqual(await readdir(dest), [], label);
  assert.equal((await stat(dest)).mtimeMs, OLD.getTime(), `${label}: something was written before the refusal`);
}

const good: FixtureEntry = { name: 'good.txt', data: Buffer.from('bon fichier') };

test('extracts stored and deflated entries byte for byte, folders included', async t => {
  const stored = randomBytes(200_000);
  const deflated = Buffer.concat([randomBytes(70_000), Buffer.alloc(300_000, 7), randomBytes(10)]);
  const { zip, dest } = await setUp(t, buildZip([
    { name: 'llama-server.exe', data: stored, method: 0 },
    { name: 'ggml.dll', data: deflated, method: 8 },
    { name: 'docs/' },
    { name: 'docs/deep/er/LICENSE', data: Buffer.from('MIT'), method: 8 },
    { name: 'empty.bin', method: 0 },
    { name: 'empty-deflated.bin', method: 8 },
    { name: 'vide/', method: 8 },
    { name: 'modèle été.txt', data: Buffer.from('accents') },
  ]));
  const result = await extractZip(zip, dest, LIMITS);
  const names = ['llama-server.exe', 'ggml.dll', 'docs/deep/er/LICENSE', 'empty.bin', 'empty-deflated.bin', 'modèle été.txt'];
  assert.deepEqual(result, { files: names.length, bytes: stored.length + deflated.length + 3 + 7, names });
  assert.deepEqual(await readFile(join(dest, 'llama-server.exe')), stored);
  assert.deepEqual(await readFile(join(dest, 'ggml.dll')), deflated);
  assert.equal(await readFile(join(dest, 'docs', 'deep', 'er', 'LICENSE'), 'utf8'), 'MIT');
  assert.equal((await readFile(join(dest, 'empty.bin'))).length, 0);
  assert.equal((await readFile(join(dest, 'empty-deflated.bin'))).length, 0);
  assert.equal(await readFile(join(dest, 'modèle été.txt'), 'utf8'), 'accents');
  assert.deepEqual(await tree(dest), [...names, 'docs', 'docs/deep', 'docs/deep/er', 'vide'].sort());
});

test('accepts an archive comment, up to the longest one', async t => {
  for (const length of [5, 0xffff]) {
    const archive = buildZip([good]);
    archive.writeUInt16LE(length, archive.length - 2);
    const { zip, dest } = await setUp(t, Buffer.concat([archive, Buffer.alloc(length, 0x20)]));
    assert.deepEqual((await extractZip(zip, dest, LIMITS)).names, ['good.txt']);
  }
});

test('refuses ../evil.dll, C:/x, /abs, a\\b, a:b, CON.txt, dir/aux.dll, "x. ", and nothing is written outside', async t => {
  const names = [
    '../evil.dll', 'C:/x', '/abs', 'a\\b', 'a:b', 'CON.txt', 'dir/aux.dll', 'x. ',
    // the rest of each rule
    '', '/', '..', '.', 'dir/../../evil.dll', 'dir/./x', 'a//b', 'dir//', '..\\evil.dll', '\\\\server\\share\\x', '//server/share/x',
    'x.', 'x ', 'dir./x', 'dir /x', 'con', 'PRN', 'nul.tar.gz', 'COM1', 'com9.log', 'LPT1.x', 'lpt9', 'CON .txt', 'COM¹', 'conin$',
    'NUL/x', 'x/Aux/', 'a*b', 'a?b', 'a<b', 'a>b', 'a|b', 'a"b', 'a\0b', 'a\nb', 'a\x7fb', 'a'.repeat(256), 'dir/'.repeat(100) + 'x',
  ];
  for (const name of names) {
    const archive = buildZip([good, { name, data: Buffer.from('mal') }]);
    const { root, zip, dest } = await setUp(t, archive);
    await utimes(dest, OLD, OLD);
    await assert.rejects(extractZip(zip, dest, LIMITS), CORRUPT, JSON.stringify(name));
    assert.deepEqual(await tree(root), ['archive.zip', 'parent', 'parent/dest'], JSON.stringify(name));
    assert.equal((await stat(dest)).mtimeMs, OLD.getTime(), JSON.stringify(name));
  }
});

test('refuses a name that is neither flagged UTF-8 nor printable ASCII, and invalid UTF-8', async t => {
  const unflagged = buildZip([{ name: 'é.txt' }]);
  const central = unflagged.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  unflagged.writeUInt16LE(0, 6);
  unflagged.writeUInt16LE(0, central + 8);
  await refusedUntouched(t, unflagged, 'non-ASCII without bit 11');
  const invalid = buildZip([{ name: 'é.txt' }]);
  const directory = invalid.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  invalid[30] = 0xff;
  invalid[directory + 46] = 0xff;
  await refusedUntouched(t, invalid, 'invalid UTF-8');
});

test('refuses an encrypted entry, method 12 and a zip64 marker', async t => {
  const data = Buffer.from('secret');
  await refusedUntouched(t, buildZip([good, { name: 'a', data, encrypted: true }]), 'encrypted');
  await refusedUntouched(t, buildZip([good, { name: 'a', data, method: 12 }]), 'method 12');
  await refusedUntouched(t, buildZip([good, { name: 'a', data, zip64: true }]), 'zip64 entry');
  // end record fields: disk, directory disk, entries on disk, entries, directory size, directory offset
  for (const [at, width] of [[4, 2], [6, 2], [8, 2], [10, 2], [12, 4], [16, 4]]) {
    const archive = buildZip([good]);
    archive.fill(0xff, archive.length - 22 + at, archive.length - 22 + at + width);
    await refusedUntouched(t, archive, `end record field at ${at}`);
  }
  // central entry fields: compressed size, size, disk, local header offset
  for (const [at, width] of [[20, 4], [24, 4], [34, 2], [42, 4]]) {
    const archive = buildZip([good]);
    const central = archive.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    archive.fill(0xff, central + at, central + at + width);
    await refusedUntouched(t, archive, `central field at ${at}`);
  }
});

test('refuses a second disk, and a local header that disagrees with the directory', async t => {
  const disk = buildZip([good]);
  disk.writeUInt16LE(1, disk.length - 18);
  await refusedUntouched(t, disk, 'disk 1');
  const second: FixtureEntry = { name: 'b.txt', data: Buffer.from('b') };
  const at = buildZip([good]).indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));   // where the second local header starts
  const mutate = async (label: string, change: (archive: Buffer) => void) => {
    const archive = buildZip([good, second]);
    change(archive);
    await refusedUntouched(t, archive, label);
  };
  await mutate('signature', a => { a[at] = 0; });
  await mutate('name', a => { a.write('c', at + 30); });
  await mutate('name length', a => { a.writeUInt16LE(4, at + 26); });
  await mutate('method', a => { a.writeUInt16LE(8, at + 8); });
  await mutate('encryption bit', a => { a.writeUInt16LE(1, at + 6); });
  await mutate('data past the directory', a => { a.writeUInt16LE(1000, at + 28); });
});

test('refuses a CRC mismatch, and an entry that inflates beyond its declared size', async t => {
  const data = Buffer.alloc(500_000, 3);
  for (const method of [0, 8] as const) {
    await refused(t, buildZip([good, { name: 'dir/bad.bin', data, method, crc: 1234 }]), `crc, method ${method}`);
  }
  await refused(t, buildZip([good, { name: 'bomb.bin', data, method: 8, declaredSize: 100 }]), 'inflates beyond');
  await refused(t, buildZip([good, { name: 'short.bin', data, method: 8, declaredSize: data.length + 1 }]), 'inflates short');
  await refusedUntouched(t, buildZip([good, { name: 'stored.bin', data, method: 0, declaredSize: 100 }]), 'stored sizes differ');
  await refused(t, buildZip([good, { name: 'dir/', data: Buffer.from('x') }]), 'a folder with data');
  const garbage = buildZip([{ name: 'g.bin', data: Buffer.alloc(64, 0xff), method: 0 }]);
  garbage.writeUInt16LE(8, 8);
  garbage.writeUInt16LE(8, garbage.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 10);
  await refused(t, garbage, 'not a deflate stream');
});

test('refuses more files than maxFiles and more bytes than maxBytes before writing anything', async t => {
  const entries: FixtureEntry[] = [{ name: 'a', data: Buffer.alloc(60) }, { name: 'b', data: Buffer.alloc(60), method: 8 }];
  const archive = buildZip(entries);
  await refusedUntouched(t, archive, 'maxFiles', { maxFiles: 1, maxBytes: 1000, maxEntryBytes: 1000 });
  await refusedUntouched(t, archive, 'maxBytes', { maxFiles: 2, maxBytes: 119, maxEntryBytes: 1000 });
  await refusedUntouched(t, archive, 'maxEntryBytes', { maxFiles: 2, maxBytes: 1000, maxEntryBytes: 59 });
  await refusedUntouched(t, archive, 'NaN limit', { maxFiles: 2, maxBytes: Number.NaN, maxEntryBytes: 1000 });
  const { zip, dest } = await setUp(t, archive);
  assert.equal((await extractZip(zip, dest, { maxFiles: 2, maxBytes: 120, maxEntryBytes: 60 })).bytes, 120);
});

test('maxFiles counts files, not folder entries (the FFmpeg archive has 225 files and 239 entries)', async t => {
  const archive = buildZip([{ name: 'd/' }, { name: 'd/e/' }, { name: 'd/a', data: Buffer.alloc(10) }, { name: 'd/e/b', data: Buffer.alloc(10) }]);
  const { zip, dest } = await setUp(t, archive);
  const result = await extractZip(zip, dest, { maxFiles: 2, maxBytes: 100, maxEntryBytes: 100 });
  assert.equal(result.files, 2);
  await refusedUntouched(t, archive, 'one file too many', { maxFiles: 1, maxBytes: 100, maxEntryBytes: 100 });
});

test('refuses two names equal but for case', async t => {
  const cases: string[][] = [
    ['a.dll', 'A.DLL'], ['a.dll', 'a.dll'], ['dir/x', 'DIR/X'], ['dir/a', 'Dir/b'], ['dir/', 'dir/'], ['dir/a', 'DIR/'],
    // a file where a folder is, either way round
    ['a', 'a/b'], ['a/b', 'A'], ['a/', 'a'],
  ];
  for (const names of cases) await refusedUntouched(t, buildZip(names.map(name => ({ name }))), names.join(' + '));
});

test('a truncated archive is ZIP_CORRUPT', async t => {
  const archive = buildZip([good, { name: 'big.bin', data: randomBytes(5000), method: 8 }]);
  for (const length of [0, 10, 21, 40, archive.length - 100, archive.length - 1]) {
    await refusedUntouched(t, archive.subarray(0, length), `first ${length} bytes`);
  }
  await refusedUntouched(t, archive.subarray(100), 'start cut off');
  await refusedUntouched(t, Buffer.concat([archive, Buffer.from('x')]), 'bytes after the end record');
  const { root, dest } = await setUp(t, archive);
  await assert.rejects(extractZip(join(root, 'absent.zip'), dest, LIMITS), CORRUPT);
});

test('refuses a destination that is not an empty real folder, and leaves it as it was', async t => {
  const { root, zip, dest } = await setUp(t, buildZip([good]));
  await writeFile(join(dest, 'good.txt'), 'déjà là');
  await assert.rejects(extractZip(zip, dest, LIMITS), CORRUPT);
  assert.equal(await readFile(join(dest, 'good.txt'), 'utf8'), 'déjà là');
  await assert.rejects(extractZip(zip, join(root, 'absent'), LIMITS), CORRUPT);
  const target = join(root, 'target');
  const link = join(root, 'link');
  await mkdir(target);
  await symlink(target, link, 'junction');
  await assert.rejects(extractZip(zip, link, LIMITS), CORRUPT);
  assert.deepEqual(await readdir(target), []);
});

test('an abort rejects with an AbortError', async t => {
  const early = await setUp(t, buildZip([good]));
  await assert.rejects(extractZip(early.zip, early.dest, LIMITS, AbortSignal.abort(new Error('raison'))), { name: 'AbortError' });
  assert.deepEqual(await readdir(early.dest), []);

  // Mid-entry: the abort comes once the large file exists, while it is still being written.
  const size = 64 << 20;
  const { zip, dest } = await setUp(t, buildZip([good, { name: 'dir/big.bin', data: Buffer.alloc(size), method: 8 }]));
  const controller = new AbortController();
  let settled = false;
  const running = extractZip(zip, dest, { maxFiles: 10, maxBytes: 2 * size, maxEntryBytes: size }, controller.signal);
  const outcome = assert.rejects(running, { name: 'AbortError' }).finally(() => { settled = true; });
  while (!settled && !existsSync(join(dest, 'dir', 'big.bin'))) await nextTurn();
  controller.abort();
  await outcome;
  assert.deepEqual(await readdir(dest), []);
});
