// R5: after migrate-data-dir (core/data-dir.mts) moved the data home, the saved absolute paths that named a place in
// the old home name the same place in the new one (core/home-paths.mts): the download queue, the « install and use »
// wishes, the .gguf library and the models_dir setting. A path outside the old home, or under an entry that did not
// move, is left as it is. Every home is a mkdtemp folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { finishInterruptedMove, migrateDataDir, placeEntry, resolveDataHome } from '../core/data-dir.mts';
import { removeAtEnd } from './teardown.mts';

const SHA = 'a'.repeat(64);
const key = (repo: string, variant: string, dir: string) =>
  JSON.stringify([repo, variant, process.platform === 'win32' ? dir.toLowerCase() : dir]);

async function fixture(t: any) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-home-paths-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  await mkdir(join(home, 'models'), { recursive: true });
  return { root, home };
}

const readJson = async (path: string) => JSON.parse(await readFile(path, 'utf8'));

/** A data home whose files name paths inside it (under models/ and imported/), outside it, and in `<home>-other`. */
async function savedPaths(root: string, home: string) {
  const outside = join(root, 'ailleurs');
  const other = `${home}-other`;
  await mkdir(join(home, 'imported'));
  await writeFile(join(home, 'model-downloads.json'), JSON.stringify({
    jobs: [
      { id: 'j1', repo: 'o/a', variantName: 'a-Q4', dir: join(home, 'models'), files: [{ path: 'a-Q4.gguf', size: 1, sha256: SHA }], state: 'downloading', receivedBytes: 0, totalBytes: 1, bytesPerSecond: null, error: null, finalPath: null },
      { id: 'j2', repo: 'o/b', variantName: 'b-Q4', dir: join(home, 'models'), files: [{ path: 'b-Q4.gguf', size: 1, sha256: SHA }], state: 'verifying', receivedBytes: 1, totalBytes: 1, bytesPerSecond: null, error: null, finalPath: join(home, 'models', 'b-Q4.gguf') },
      { id: 'j3', repo: 'o/c', variantName: 'c-Q4', dir: outside, files: [{ path: 'c-Q4.gguf', size: 1, sha256: SHA }], state: 'queued', receivedBytes: 0, totalBytes: 1, bytesPerSecond: null, error: null, finalPath: null },
    ],
    parts: { [join(home, 'models', 'a-Q4.gguf.part')]: `1:${SHA}`, [join(outside, 'c-Q4.gguf.part')]: `1:${SHA}` },
  }));
  await writeFile(join(home, 'catalogue-installs.json'), JSON.stringify({
    activate: [key('o/a', 'a-Q4', join(home, 'models')), key('o/c', 'c-Q4', outside), 'pas un triple'],
  }));
  await writeFile(join(home, 'gguf-library.json'), JSON.stringify([
    { id: 'id-models', name: 'b-Q4.gguf', path: join(home, 'models', 'b-Q4.gguf'), size_bytes: 1, added_at: '2026-12-01T00:00:00.000Z' },
    { id: 'id-imported', name: 'x.gguf', path: join(home, 'imported', 'x.gguf'), size_bytes: 1, added_at: '2026-12-01T00:00:00.000Z' },
    { id: 'id-outside', name: 'y.gguf', path: join(outside, 'y.gguf'), size_bytes: 1, added_at: '2026-12-01T00:00:00.000Z' },
    { id: 'id-other', name: 'z.gguf', path: join(other, 'models', 'z.gguf'), size_bytes: 1, added_at: '2026-12-01T00:00:00.000Z' },
  ]));
  await writeFile(join(home, 'config.json'), JSON.stringify({ models_dir: join(home, 'models', 'perso'), theme: 'light', hf_token: 'jeton-de-test' }));
  return { outside, other };
}

test('R5: after a move, every saved path into the old home names the same place in the new home; the others are untouched', async t => {
  const { root, home } = await fixture(t);
  const { outside, other } = await savedPaths(root, home);
  const newDir = join(root, 'nouveau');
  const result = await migrateDataDir(home, home, newDir);
  assert.deepEqual(result.errors, []);

  const queue = await readJson(join(newDir, 'model-downloads.json'));
  assert.deepEqual(queue.jobs.map((j: any) => [j.id, j.dir, j.finalPath, j.state]), [
    ['j1', join(newDir, 'models'), null, 'downloading'],
    ['j2', join(newDir, 'models'), join(newDir, 'models', 'b-Q4.gguf'), 'verifying'],
    ['j3', outside, null, 'queued'],
  ]);
  assert.deepEqual(queue.jobs[0].files, [{ path: 'a-Q4.gguf', size: 1, sha256: SHA }], 'the rest of a line is kept');
  assert.deepEqual(queue.parts, { [join(newDir, 'models', 'a-Q4.gguf.part')]: `1:${SHA}`, [join(outside, 'c-Q4.gguf.part')]: `1:${SHA}` });

  assert.deepEqual((await readJson(join(newDir, 'catalogue-installs.json'))).activate,
    [key('o/a', 'a-Q4', join(newDir, 'models')), key('o/c', 'c-Q4', outside), 'pas un triple']);

  const library = await readJson(join(newDir, 'gguf-library.json'));
  assert.deepEqual(library.map((e: any) => [e.id, e.path]), [
    ['id-models', join(newDir, 'models', 'b-Q4.gguf')],
    ['id-imported', join(newDir, 'imported', 'x.gguf')],
    ['id-outside', join(outside, 'y.gguf')],
    ['id-other', join(other, 'models', 'z.gguf')],
  ], 'ids kept; `<home>-other` is not inside `<home>`');

  assert.deepEqual(await readJson(join(newDir, 'config.json')),
    { models_dir: join(newDir, 'models', 'perso'), theme: 'light', hf_token: 'jeton-de-test' });
});

test('perception-models.json dirs under a moved entry follow the data home', async t => {
  const { root, home } = await fixture(t);
  const outside = join(root, 'ailleurs');
  const files = [{ name: 'm.gguf', size: 1 }];
  const installedAt = '2026-12-04T00:00:00.000Z';
  await writeFile(join(home, 'perception-models.json'), JSON.stringify([
    { id: 'gemma-4-e4b', dir: join(home, 'models', 'perception', 'o', 'a'), files, installedAt },
    { id: 'qwen3.5-4b', dir: outside, files, installedAt },
    { id: 'qwen3.6-27b', dir: join(`${home}-other`, 'models'), files, installedAt },
    'forme inconnue',
  ]));
  const newDir = join(root, 'nouveau');
  assert.deepEqual((await migrateDataDir(home, home, newDir)).errors, []);
  assert.deepEqual(await readJson(join(newDir, 'perception-models.json')), [
    { id: 'gemma-4-e4b', dir: join(newDir, 'models', 'perception', 'o', 'a'), files, installedAt },
    { id: 'qwen3.5-4b', dir: outside, files, installedAt },
    { id: 'qwen3.6-27b', dir: join(`${home}-other`, 'models'), files, installedAt },
    'forme inconnue',
  ]);
});

test('R5: an entry that did not move keeps its paths; a new home nested in the old one gets the rest', async t => {
  const { root, home } = await fixture(t);
  await savedPaths(root, home);
  // The new home inside models/: models/ cannot move into itself and is reported, so its paths stay.
  const newDir = join(home, 'models', 'nouveau');
  const result = await migrateDataDir(home, home, newDir);
  assert.deepEqual(result.errors, ['models : contient le nouveau dossier, non déplacé']);
  const queue = await readJson(join(newDir, 'model-downloads.json'));
  assert.deepEqual(queue.jobs.map((j: any) => j.dir).slice(0, 2), [join(home, 'models'), join(home, 'models')]);
  assert.ok(Object.hasOwn(queue.parts, join(home, 'models', 'a-Q4.gguf.part')));
  const library = await readJson(join(newDir, 'gguf-library.json'));
  assert.deepEqual(library.slice(0, 2).map((e: any) => e.path), [join(home, 'models', 'b-Q4.gguf'), join(newDir, 'imported', 'x.gguf')]);
  assert.equal((await readJson(join(newDir, 'config.json'))).models_dir, join(home, 'models', 'perso'));
});

test('R5: a new home nested in the old one (not inside a moving entry): the paths follow the entries there', async t => {
  const { root, home } = await fixture(t);
  await savedPaths(root, home);
  const newDir = join(home, 'sous');
  assert.deepEqual((await migrateDataDir(home, home, newDir)).errors, []);
  const library = await readJson(join(newDir, 'gguf-library.json'));
  assert.equal(library[0].path, join(newDir, 'models', 'b-Q4.gguf'));
});

// R5 fix round 1 (review Important 1), two-phase move (C1, 2026-12-05): across drives, models/ is copied and checked,
// the redirect written, and only then is the source removed. A removal that stops partway or does not start (a loaded
// model held open) leaves the complete copy live in the new home: the paths follow the copy in both cases, and the
// source left behind is removed at the next start (finishInterruptedMove), never the copy.
async function moveWithStubbedRemoval(root: string, home: string, removal: 'partway' | 'none') {
  await savedPaths(root, home);
  await writeFile(join(home, 'models', 'b-Q4.gguf'), 'b');
  await writeFile(join(home, 'models', 'held.gguf'), 'h');
  const remove = async (path: string) => {
    if (basename(path) !== 'models') return rm(path, { recursive: true });
    if (removal === 'partway') await rm(join(path, 'b-Q4.gguf'));
    throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
  };
  const place = (src: string, dst: string) => placeEntry(src, dst, { crossDrive: basename(src) === 'models' });
  const newDir = join(root, 'nouveau');
  return { newDir, result: await migrateDataDir(home, home, newDir, { place, remove }) };
}

for (const removal of ['partway', 'none'] as const) {
  test(`R5/C1: models/ copied whole but its source ${removal === 'partway' ? 'only partly removed' : 'not removed at all'}: the saved paths follow the copy, the entry is reported, and the next start removes the source`, async t => {
    const { root, home } = await fixture(t);
    const { newDir, result } = await moveWithStubbedRemoval(root, home, removal);
    assert.equal(result.errors.length, 1);
    assert.match(result.errors[0], /^models : copie complète dans .*source non supprimée \(nouvel essai au prochain démarrage\)/);
    const library = await readJson(join(newDir, 'gguf-library.json'));
    assert.equal(library[0].path, join(newDir, 'models', 'b-Q4.gguf'));
    const queue = await readJson(join(newDir, 'model-downloads.json'));
    assert.equal(queue.jobs[0].dir, join(newDir, 'models'));
    assert.equal((await readJson(join(newDir, 'config.json'))).models_dir, join(newDir, 'models', 'perso'));
    assert.deepEqual(await finishInterruptedMove(home), { action: 'finished', errors: [] });
    await assert.rejects(readFile(join(home, 'models', 'held.gguf')), /ENOENT/, 'the source is removed at the next start');
    assert.equal(await readFile(join(newDir, 'models', 'held.gguf'), 'utf8'), 'h', 'the copy is kept');
  });
}

// R5 fix round 1 (review minor 1): once data has moved, the redirect is written whatever the rewrite throws.
test('R5: a rewrite that throws is listed in errors, and the redirect still points at the new home', async t => {
  const { root, home } = await fixture(t);
  await savedPaths(root, home);
  const newDir = join(root, 'nouveau');
  const rebase = async () => { throw new Error('panne simulée'); };
  const result = await migrateDataDir(home, home, newDir, { rebase });
  assert.deepEqual(result.errors, ['chemins enregistrés : panne simulée']);
  assert.equal(await resolveDataHome(home), newDir);
});

test('R5: a JSON file that cannot be read is reported and kept as it is; the other files are still rewritten', async t => {
  const { root, home } = await fixture(t);
  await savedPaths(root, home);
  await writeFile(join(home, 'gguf-library.json'), '{ illisible');
  const newDir = join(root, 'nouveau');
  const result = await migrateDataDir(home, home, newDir);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /^gguf-library\.json : .*illisible/);
  assert.equal(await readFile(join(newDir, 'gguf-library.json'), 'utf8'), '{ illisible');
  assert.equal((await readJson(join(newDir, 'config.json'))).models_dir, join(newDir, 'models', 'perso'));
});

test('R5: a refused move and a move to the same folder change none of the saved paths', async t => {
  const { root, home } = await fixture(t);
  await savedPaths(root, home);
  const names = ['model-downloads.json', 'catalogue-installs.json', 'gguf-library.json', 'config.json'];
  const before = await Promise.all(names.map(name => readFile(join(home, name), 'utf8')));
  const occupied = join(root, 'occupe');
  await mkdir(occupied);
  await writeFile(join(occupied, 'autre.txt'), 'x');
  await assert.rejects(migrateDataDir(home, home, occupied), /contient déjà/);
  assert.deepEqual(await Promise.all(names.map(name => readFile(join(home, name), 'utf8'))), before);
  assert.deepEqual(await migrateDataDir(home, home, home), { moved: 0, errors: [] });
  assert.deepEqual(await Promise.all(names.map(name => readFile(join(home, name), 'utf8'))), before);
});

test('R5: under Windows a saved path is matched whatever its case', { skip: process.platform !== 'win32' && 'Windows paths only' }, async t => {
  const { root, home } = await fixture(t);
  await writeFile(join(home, 'gguf-library.json'), JSON.stringify([
    { id: 'id-upper', name: 'b.gguf', path: join(home.toUpperCase(), 'MODELS', 'b.gguf'), size_bytes: 1, added_at: '2026-12-01T00:00:00.000Z' },
  ]));
  const newDir = join(root, 'nouveau');
  assert.deepEqual((await migrateDataDir(home, home, newDir)).errors, []);
  const [entry] = await readJson(join(newDir, 'gguf-library.json'));
  assert.equal(entry.path.toLowerCase(), join(newDir, 'models', 'b.gguf').toLowerCase());
  assert.ok(entry.path.startsWith(newDir), 'the new home as written, then the rest of the saved path');
});
