import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GgufLibrary } from '../core/gguf-library.mts';

async function project(t: { after(fn: () => unknown): void }) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-gguf-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  await mkdir(home);
  const model = join(root, 'model.gguf');
  await writeFile(model, Buffer.alloc(2048)); // 2 KB stand-in; content does not matter to the library itself
  return { home, model, library: new GgufLibrary(home) };
}

test('a fresh library is empty', async t => {
  const { library } = await project(t);
  assert.deepEqual(await library.list(), []);
});

test('add records the real file: name from the path, exact size in bytes, an id, a timestamp — never copies the file', async t => {
  const { library, model } = await project(t);
  const before = Date.now();
  const entry = await library.add(model);
  assert.equal(entry.name, 'model.gguf');
  assert.equal(entry.path, model);
  assert.equal(entry.size_bytes, 2048);
  assert.match(entry.id, /^[a-f0-9-]{36}$/);
  assert.ok(Date.parse(entry.added_at) >= before);
  const listed = await library.list();
  assert.deepEqual(listed, [entry]);
});

test('list is sorted by most recently added first', async t => {
  const { home, model } = await project(t);
  const second = model.replace('model.gguf', 'second.gguf');
  await writeFile(second, Buffer.alloc(10));
  const library = new GgufLibrary(home);
  const first = await library.add(model);
  await new Promise(resolve => setTimeout(resolve, 5));
  const other = await library.add(second);
  assert.deepEqual((await library.list()).map(e => e.id), [other.id, first.id]);
});

test('add refuses a path that does not exist, one that is not a file, and one that is not .gguf', async t => {
  const { home, model } = await project(t);
  const library = new GgufLibrary(home);
  await assert.rejects(library.add(join(home, 'absent.gguf')), /introuvable/i);
  const dirWithGgufName = join(home, 'dir.gguf');
  await mkdir(dirWithGgufName);
  await assert.rejects(library.add(dirWithGgufName), /introuvable|fichier/i, 'a directory is not a file, even named .gguf');
  const wrongExt = model.replace('.gguf', '.bin');
  await import('node:fs/promises').then(fs => fs.rename(model, wrongExt));
  await assert.rejects(library.add(wrongExt), /\.gguf/i);
});

test('add refuses a relative path (only an absolute, already-chosen path is trusted)', async t => {
  const { library } = await project(t);
  await assert.rejects(library.add('model.gguf'), /absolu/i);
});

// C7 (audit 2026-12-05): re-adding gave a fresh id, which broke the active model and each project's choice (both name
// a library id). The entry is refreshed (size, date) under the SAME id.
test('C7: adding the same file again keeps one entry and its id, refreshed — whatever the spelling of its path under Windows', async t => {
  const { library, model } = await project(t);
  const first = await library.add(model);
  await writeFile(model, Buffer.alloc(4096));
  const second = await library.add(process.platform === 'win32' ? model.toUpperCase() : model);
  const listed = await library.list();
  assert.equal(listed.length, 1);
  assert.equal(second.id, first.id, 'the same id: the active model and the projects\' choices still point at it');
  assert.equal(listed[0].id, first.id);
  assert.equal(listed[0].size_bytes, 4096, 'refreshed');
});

// C7: a library file of the wrong shape (valid JSON, not a list) was replaced by a one-entry list on the next add.
test('C7: a library file of the wrong shape is never overwritten; an entry the app does not know is kept', async t => {
  const { home, library, model } = await project(t);
  const file = join(home, 'gguf-library.json');
  await writeFile(file, '{"models":[{"id":"x"}]}');
  await assert.rejects(library.add(model), /gguf-library\.json/);
  await assert.rejects(library.remove('x'), /gguf-library\.json/);
  assert.equal(await readFile(file, 'utf8'), '{"models":[{"id":"x"}]}', 'byte for byte');
  await writeFile(file, JSON.stringify([{ id: 'futur', path: 'ailleurs', note: 'forme d’une autre version' }]));
  const entry = await library.add(model);
  const saved = JSON.parse(await readFile(file, 'utf8'));
  assert.deepEqual(saved[0], { id: 'futur', path: 'ailleurs', note: 'forme d’une autre version' }, 'kept as it was');
  assert.equal(saved[1].id, entry.id);
});

test('remove forgets an entry by id; the file on disk is never touched', async t => {
  const { library, model } = await project(t);
  const entry = await library.add(model);
  const after = await library.remove(entry.id);
  assert.deepEqual(after, []);
  assert.deepEqual(await library.list(), []);
  const { stat } = await import('node:fs/promises');
  assert.ok((await stat(model)).isFile(), 'the real .gguf file still exists');
});

test('remove of an unknown id is a harmless no-op', async t => {
  const { library, model } = await project(t);
  await library.add(model);
  const after = await library.remove('00000000-0000-0000-0000-000000000000');
  assert.equal(after.length, 1);
});

test('resolve returns the path for a known id, and null for an unknown one', async t => {
  const { library, model } = await project(t);
  const entry = await library.add(model);
  assert.equal(await library.resolve(entry.id), model);
  assert.equal(await library.resolve('00000000-0000-0000-0000-000000000000'), null);
});

test('list quietly drops an entry whose file has since been deleted or moved (never a crash, never a stale phantom)', async t => {
  const { library, model } = await project(t);
  const entry = await library.add(model);
  await rm(model);
  assert.deepEqual(await library.list(), [], 'gone from the list');
  assert.equal(await library.resolve(entry.id), null, 'and resolve says so too');
});

test('a corrupted library file is refused, never silently discarded (JsonStore.read\'s own contract, same as folders.mts and every other service)', async t => {
  const { home } = await project(t);
  await writeFile(join(home, 'gguf-library.json'), '{ not json');
  const library = new GgufLibrary(home);
  await assert.rejects(library.list(), /JSON illisible/);
});

test('add with sizeBytes: a split model, referenced by its first part, weighs all its parts', async t => {
  const { library, model } = await project(t);
  assert.equal((await library.add(model, { sizeBytes: 3 * 2048 })).size_bytes, 3 * 2048);
  assert.equal((await library.list())[0].size_bytes, 3 * 2048);
  assert.equal((await library.add(model)).size_bytes, 2048, 'without it, the file\'s own size');
  for (const sizeBytes of [-1, 1.5, Number.NaN]) await assert.rejects(library.add(model, { sizeBytes }), /Taille invalide/);
});
