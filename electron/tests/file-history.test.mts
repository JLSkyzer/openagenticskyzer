import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { HISTORY_DIRECTORY, HISTORY_MAX_BYTES, listHistory, recordVersion, undoLast } from '../core/file-history.mts';
import { workspaceTools } from '../core/workspace.mts';
import { undoTools } from '../core/file-history-tools.mts';

async function project(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'openagent-history-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
const edit = async (folder: string, path: string, from: string, to: string) => {
  const tool = (await workspaceTools(folder, '')).find(item => item.name === 'edit_file')!;
  return tool.execute({ path, old_string: from, new_string: to }, new AbortController().signal);
};
const target = (folder: string) => async (relative: string) => join(folder, relative);

test('1. edit_file keeps the file as it was, and undoLast puts it back', async t => {
  const folder = await project(t);
  await writeFile(join(folder, 'a.txt'), 'un\ndeux\n');
  await edit(folder, 'a.txt', 'deux', 'DEUX');
  assert.equal(await readFile(join(folder, 'a.txt'), 'utf8'), 'un\nDEUX\n');
  const [entry] = await listHistory(folder);
  assert.equal(entry.path, 'a.txt');
  const result = await undoLast(folder, target(folder));
  assert.ok('restored' in result && result.restored === 'a.txt');
  assert.equal(await readFile(join(folder, 'a.txt'), 'utf8'), 'un\ndeux\n');
  assert.deepEqual(await listHistory(folder), [], 'a used version is removed');
});

test('2. two edits are undone newest first, one at a time', async t => {
  const folder = await project(t);
  await writeFile(join(folder, 'a.txt'), 'x1');
  await edit(folder, 'a.txt', 'x1', 'x2');
  await edit(folder, 'a.txt', 'x2', 'x3');
  await undoLast(folder, target(folder), 'a.txt');
  assert.equal(await readFile(join(folder, 'a.txt'), 'utf8'), 'x2');
  await undoLast(folder, target(folder), 'a.txt');
  assert.equal(await readFile(join(folder, 'a.txt'), 'utf8'), 'x1');
  assert.deepEqual(await undoLast(folder, target(folder), 'a.txt'), { refused: 'no-history' });
});

test('3. undo is refused when the file was changed since, and the changes are kept', async t => {
  const folder = await project(t);
  await writeFile(join(folder, 'a.txt'), 'avant');
  await edit(folder, 'a.txt', 'avant', 'apres');
  await writeFile(join(folder, 'a.txt'), 'travail de quelqu un d autre');
  assert.deepEqual(await undoLast(folder, target(folder)), { refused: 'changed-since' });
  assert.equal(await readFile(join(folder, 'a.txt'), 'utf8'), 'travail de quelqu un d autre');
  assert.equal((await listHistory(folder)).length, 1, 'the version is still there');
});

test('4. the history is capped: the oldest versions go first, the newest stays', async t => {
  const folder = await project(t);
  const chunk = Buffer.alloc(1000, 1);
  const cap = 2500;
  const [a, b, c] = [
    await recordVersion(folder, 'a.bin', chunk, Buffer.from('a'), new Date('2026-12-07T10:00:00Z'), cap),
    await recordVersion(folder, 'b.bin', chunk, Buffer.from('b'), new Date('2026-12-07T10:01:00Z'), cap),
    await recordVersion(folder, 'c.bin', chunk, Buffer.from('c'), new Date('2026-12-07T10:02:00Z'), cap),
  ];
  assert.ok(a && b && c);
  const kept = await listHistory(folder);
  assert.deepEqual(kept.map(item => item.path), ['b.bin', 'c.bin'], '3000 bytes over a 2500 cap: the oldest went');
  assert.equal(HISTORY_MAX_BYTES, 200 * 1024 * 1024, 'the real cap is 200 MB');
  const files = await readdir(join(folder, '.openagent', HISTORY_DIRECTORY));
  assert.deepEqual(files.filter(name => name.endsWith('.bak')).sort(), [`${b.id}.bak`, `${c.id}.bak`].sort());
});

test('5. a file too big is not kept, an unusable history never stops an edit', async t => {
  const folder = await project(t);
  assert.equal(await recordVersion(folder, 'big.bin', Buffer.alloc(21 * 1024 * 1024), Buffer.from('x')), null);
  await writeFile(join(folder, 'a.txt'), 'un');
  await writeFile(join(folder, '.openagent'), 'un fichier a la place du dossier');
  await edit(folder, 'a.txt', 'un', 'deux');
  assert.equal(await readFile(join(folder, 'a.txt'), 'utf8'), 'deux', 'the edit went through');
});

test('7. undo_edit restores through the project guard, and refuses a protected path and a missing history in words', async t => {
  const folder = await project(t);
  const home = await project(t);
  const tool = undoTools(folder, home, '')[0];
  assert.equal(tool.category, 'write', 'it writes: the permission gate asks first');
  const run = (args: Record<string, unknown>) => tool.execute(args, new AbortController().signal);
  assert.match(String(await run({})), /Aucune modification à annuler/);
  await writeFile(join(folder, 'a.txt'), 'avant');
  await edit(folder, 'a.txt', 'avant', 'apres');
  assert.match(String(await run({ path: 'a.txt' })), /revenu à sa version d’avant/);
  assert.equal(await readFile(join(folder, 'a.txt'), 'utf8'), 'avant');
  await writeFile(join(folder, 'b.txt'), 'x');
  await edit(folder, 'b.txt', 'x', 'y');
  await writeFile(join(folder, 'b.txt'), 'z');
  assert.match(String(await run({ path: 'b.txt' })), /modifié depuis/);
  assert.equal(await readFile(join(folder, 'b.txt'), 'utf8'), 'z');
  assert.match(String(await run({ path: '../hors-projet.txt' })), /annulation impossible|Aucune modification/);
});

test('6. undo only restores a path the project guard accepts', async t => {
  const folder = await project(t);
  await writeFile(join(folder, 'a.txt'), 'avant');
  await edit(folder, 'a.txt', 'avant', 'apres');
  const refused = await undoLast(folder, async () => { throw new Error('refusé'); });
  assert.deepEqual(refused, { refused: 'unreadable' });
  assert.equal(await readFile(join(folder, 'a.txt'), 'utf8'), 'apres');
});
