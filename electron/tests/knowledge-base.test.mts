import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, readFile, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

async function fixture(t: any) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-knowledge-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  await mkdir(home);
  return { root, home };
}

test('addToKnowledge chunks and embeds real text, listSources reflects the new source', { timeout: 60000 }, async t => {
  const { home } = await fixture(t);
  const { addToKnowledge, listSources, knowledgeStorePath } = await import('../core/knowledge-base.mts');

  const count = await addToKnowledge('notes.txt', 'Ceci est un petit document de connaissance.', home);
  assert.ok(count >= 1);
  assert.deepEqual(await listSources(home), ['notes.txt']);

  const raw = JSON.parse(await readFile(knowledgeStorePath(home), 'utf8'));
  assert.equal(raw.version, 2);
  assert.equal(raw.entries.length, count);
  assert.ok(raw.entries.every((e: any) => e.source === 'notes.txt' && Array.isArray(e.vector) && e.vector.length === 384));
});

test('re-adding the same source replaces its chunks instead of duplicating them', { timeout: 60000 }, async t => {
  const { home } = await fixture(t);
  const { addToKnowledge, knowledgeStorePath } = await import('../core/knowledge-base.mts');

  await addToKnowledge('notes.txt', 'Un texte assez long pour produire plusieurs morceaux. '.repeat(50), home);
  const shorterCount = await addToKnowledge('notes.txt', 'Un texte bien plus court.', home);

  const raw = JSON.parse(await readFile(knowledgeStorePath(home), 'utf8'));
  assert.equal(raw.entries.length, shorterCount, 'the old, longer version of the source must leave no stale chunks behind');
});

test('two different sources do not interfere; removeSource only deletes its own chunks', { timeout: 60000 }, async t => {
  const { home } = await fixture(t);
  const { addToKnowledge, removeSource, listSources } = await import('../core/knowledge-base.mts');

  await addToKnowledge('a.txt', 'Contenu du document A.', home);
  await addToKnowledge('b.txt', 'Contenu du document B.', home);
  assert.deepEqual(await listSources(home), ['a.txt', 'b.txt']);

  const removed = await removeSource('a.txt', home);
  assert.ok(removed >= 1);
  assert.deepEqual(await listSources(home), ['b.txt']);
});

test('searchKnowledge ranks a real semantically-related document above an unrelated one', { timeout: 60000 }, async t => {
  const { home } = await fixture(t);
  const { addToKnowledge, searchKnowledge } = await import('../core/knowledge-base.mts');

  await addToKnowledge('recette.txt', 'Pour trier une liste de nombres, on peut utiliser un algorithme de tri rapide.', home);
  await addToKnowledge('meteo.txt', 'Les prévisions météo annoncent de la pluie sur toute la région demain.', home);

  const results = await searchKnowledge('comment trier une liste', home, 5);
  assert.ok(results.length >= 2);
  assert.equal(results[0].source, 'recette.txt', `expected the sorting document to rank first, got: ${JSON.stringify(results.map(r => r.source))}`);
  assert.ok(results[0].score > results[1].score);
});

test('listSources and searchKnowledge on a knowledge base that was never populated return empty, not an error', async t => {
  const { home } = await fixture(t);
  const { listSources, searchKnowledge } = await import('../core/knowledge-base.mts');

  assert.deepEqual(await listSources(home), []);
  assert.deepEqual(await searchKnowledge('anything', home, 5), []);
});

test('addToKnowledge on empty text adds nothing and reports 0 chunks', { timeout: 60000 }, async t => {
  const { home } = await fixture(t);
  const { addToKnowledge, listSources } = await import('../core/knowledge-base.mts');

  const count = await addToKnowledge('empty.txt', '   ', home);
  assert.equal(count, 0);
  assert.deepEqual(await listSources(home), []);
});

test('addFileToKnowledge reads a real .txt/.md file from disk and adds it by its basename', { timeout: 60000 }, async t => {
  const { root, home } = await fixture(t);
  const filePath = join(root, 'notes.md');
  await writeFile(filePath, '# Notes\n\nCeci est un vrai fichier sur disque.');
  const { addFileToKnowledge, listSources } = await import('../core/knowledge-base.mts');

  const result = await addFileToKnowledge(filePath, home);
  assert.equal(result.source, 'notes.md');
  assert.ok(result.chunks >= 1);
  assert.deepEqual(await listSources(home), ['notes.md']);
});

// C8 (audit 2026-12-05): the source was the file's base name, so adding another notes.md (from another folder) silently
// replaced the first one's chunks. Both are kept now; re-adding the same file still replaces its own chunks; an entry
// saved before (no path recorded) is never taken over by another file.
test('C8: two files of the same name from two folders are both kept; re-adding one replaces only its own chunks', { timeout: 60000 }, async t => {
  const { root, home } = await fixture(t);
  const { addFileToKnowledge, listSources, knowledgeStorePath } = await import('../core/knowledge-base.mts');
  await mkdir(join(root, 'a'));
  await mkdir(join(root, 'b'));
  await writeFile(join(root, 'a', 'notes.md'), 'Les chats dorment beaucoup.');
  await writeFile(join(root, 'b', 'notes.md'), 'Les trains partent à l’heure.');
  assert.equal((await addFileToKnowledge(join(root, 'a', 'notes.md'), home)).source, 'notes.md');
  assert.equal((await addFileToKnowledge(join(root, 'b', 'notes.md'), home)).source, 'notes.md (2)');
  await writeFile(join(root, 'a', 'notes.md'), 'Les chats dorment toute la journée.');
  assert.equal((await addFileToKnowledge(join(root, 'a', 'notes.md'), home)).source, 'notes.md', 'the same file keeps its name');
  assert.deepEqual(await listSources(home), ['notes.md', 'notes.md (2)']);
  const store = JSON.parse(await readFile(knowledgeStorePath(home), 'utf8'));
  const texts = (source: string) => store.entries.filter((e: any) => e.source === source).map((e: any) => e.text).join(' ');
  assert.match(texts('notes.md'), /toute la journée/);
  assert.doesNotMatch(texts('notes.md'), /beaucoup/, 'its old chunks replaced');
  assert.match(texts('notes.md (2)'), /trains/);
});

test('C8: an entry saved before (no path recorded) is kept when a file of the same name is added', { timeout: 60000 }, async t => {
  const { root, home } = await fixture(t);
  const { addToKnowledge, addFileToKnowledge, listSources } = await import('../core/knowledge-base.mts');
  await addToKnowledge('guide.md', 'Ancien guide enregistré avant.', home);
  await writeFile(join(root, 'guide.md'), 'Nouveau guide.');
  assert.equal((await addFileToKnowledge(join(root, 'guide.md'), home)).source, 'guide.md (2)');
  assert.deepEqual(await listSources(home), ['guide.md', 'guide.md (2)']);
});

test('addFileToKnowledge refuses a file whose extension is not .txt or .md', { timeout: 20000 }, async t => {
  const { root, home } = await fixture(t);
  const filePath = join(root, 'binaire.exe');
  await writeFile(filePath, 'peu importe le contenu');
  const { addFileToKnowledge } = await import('../core/knowledge-base.mts');

  await assert.rejects(addFileToKnowledge(filePath, home), /\.txt|\.md/);
});

test('addFileToKnowledge refuses a path that does not exist', { timeout: 20000 }, async t => {
  const { root, home } = await fixture(t);
  const { addFileToKnowledge } = await import('../core/knowledge-base.mts');

  await assert.rejects(addFileToKnowledge(join(root, 'jamais-créé.txt'), home));
});

test('a version-1 knowledge base is re-embedded once with the bundled model before a search', { timeout: 60000 }, async t => {
  const { home } = await fixture(t);
  const { searchKnowledge, knowledgeStorePath, KNOWLEDGE_VERSION } = await import('../core/knowledge-base.mts');
  assert.equal(KNOWLEDGE_VERSION, 2);
  const path = knowledgeStorePath(home);
  await mkdir(dirname(path), { recursive: true });
  const seeded = [1, ...new Array(383).fill(0)];
  await writeFile(path, JSON.stringify({ version: 1, entries: [{ id: 'n.md:0', source: 'n.md', chunk: 0, text: 'trier une liste', vector: seeded }] }));

  const results = await searchKnowledge('liste', home);
  assert.deepEqual(results.map(r => r.source), ['n.md']);
  const raw = JSON.parse(await readFile(path, 'utf8'));
  assert.equal(raw.version, 2);
  const [entry] = raw.entries;
  assert.equal(entry.text, 'trier une liste');
  assert.equal(entry.vector.length, 384);
  assert.notDeepEqual(entry.vector, seeded, 'the old vector was replaced');
  const norm = Math.sqrt(entry.vector.reduce((sum: number, v: number) => sum + v * v, 0));
  assert.ok(Math.abs(norm - 1) < 1e-3, `expected a unit vector, got norm ${norm}`);

  const before = (await stat(path)).mtimeMs;
  await searchKnowledge('liste', home);
  assert.equal((await stat(path)).mtimeMs, before, 'an up-to-date knowledge base is not rewritten');
});

test('removeSource keeps the version it found', async t => {
  const { home } = await fixture(t);
  const { removeSource, knowledgeStorePath } = await import('../core/knowledge-base.mts');
  const path = knowledgeStorePath(home);
  await mkdir(dirname(path), { recursive: true });
  const vector = new Array(384).fill(0);
  await writeFile(path, JSON.stringify({ version: 1, entries: [
    { id: 'a.md:0', source: 'a.md', chunk: 0, text: 'A', vector },
    { id: 'b.md:0', source: 'b.md', chunk: 0, text: 'B', vector },
  ] }));
  assert.equal(await removeSource('a.md', home), 1);
  const raw = JSON.parse(await readFile(path, 'utf8'));
  assert.equal(raw.version, 1, 'old vectors are never stamped with the new version');
  assert.deepEqual(raw.entries.map((e: any) => e.source), ['b.md']);
});

test('the final write of addToKnowledge refuses a base of another version: old vectors are never relabelled', async () => {
  const { withSource, KNOWLEDGE_VERSION } = await import('../core/knowledge-base.mts');
  const vector = new Array(384).fill(0);
  const old = { id: 'a.md:0', source: 'a.md', chunk: 0, text: 'A', vector };
  const fresh = { id: 'b.md:0', source: 'b.md', chunk: 0, text: 'B', vector };
  assert.throws(() => withSource({ version: 1, entries: [old] }, 'b.md', [fresh]), /version/);
  assert.deepEqual(withSource({ version: KNOWLEDGE_VERSION, entries: [old, { ...fresh, text: 'B ancien' }] }, 'b.md', [fresh]),
    { version: KNOWLEDGE_VERSION, entries: [old, fresh] });
});
