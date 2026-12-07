import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { MIRROR_DIRECTORY, projectKey, readMirror, writeMirror } from '../core/project-memory-mirror.mts';
import { appendCompactionSummary, memoryTools } from '../core/memory-tools.mts';
import { buildInstructions } from '../core/context.mts';

async function temp(t: TestContext, name: string) {
  const dir = await mkdtemp(join(tmpdir(), `openagent-${name}-`));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
const run = async (folder: string, home: string, name: string, args: Record<string, unknown>) => {
  const tool = (await memoryTools(folder, home)).find(item => item.name === name)!;
  return tool.execute(args, new AbortController().signal);
};

test('1. writeMirror and readMirror round-trip, an empty memory removes the mirror, nothing is read for a stranger', async t => {
  const home = await temp(t, 'mirror-home');
  const folder = await temp(t, 'mirror-project');
  assert.equal(await readMirror(home, folder), '');
  await writeMirror(home, folder, 'un fait');
  assert.equal(await readMirror(home, folder), 'un fait');
  assert.equal(await readMirror(home, await temp(t, 'mirror-other')), '', 'another project has its own mirror');
  await writeMirror(home, folder, '');
  assert.equal(await readMirror(home, folder), '');
  assert.deepEqual(await readdir(join(home, MIRROR_DIRECTORY)), [], 'no temporary file left');
});

test('2. the key follows the path, not the case of it on Windows, and never contains the path', async t => {
  const folder = await temp(t, 'mirror-key');
  const key = await projectKey(folder);
  assert.match(key, /^[0-9a-f]{24}$/);
  if (process.platform === 'win32') assert.equal(await projectKey(folder.toUpperCase()), key);
  assert.ok(!key.includes('openagent'));
});

test('3. save_memory, forget_memory and a compaction summary keep the mirror equal to memory.md', async t => {
  const home = await temp(t, 'mirror-home');
  const folder = await temp(t, 'mirror-project');
  await run(folder, home, 'save_memory', { facts: 'prefere les tests reels' });
  await run(folder, home, 'save_memory', { facts: 'branche master' });
  const memory = join(folder, '.openagent', 'memory.md');
  assert.equal((await readMirror(home, folder)) + '\n', await readFile(memory, 'utf8'));
  await appendCompactionSummary(folder, home, 'resume de compaction');
  assert.equal((await readMirror(home, folder)) + '\n', await readFile(memory, 'utf8'));
  await run(folder, home, 'forget_memory', { keyword: 'master' });
  assert.ok(!(await readMirror(home, folder)).includes('master'), 'forgotten means forgotten in the mirror too');
  assert.equal((await readMirror(home, folder)) + '\n', await readFile(memory, 'utf8'));
  await run(folder, home, 'forget_memory', { keyword: 'prefere' });
  await run(folder, home, 'forget_memory', { keyword: 'resume' });
  assert.equal(await readMirror(home, folder), '', 'an emptied memory leaves no mirror');
});

test('4. a global memory is never mirrored', async t => {
  const home = await temp(t, 'mirror-home');
  const folder = await temp(t, 'mirror-project');
  await run(folder, home, 'save_memory', { facts: 'fait global', scope: 'global' });
  assert.equal(await readMirror(home, folder), '');
  await assert.rejects(readdir(join(home, MIRROR_DIRECTORY)), { code: 'ENOENT' });
});

test('5. a deleted project made again at the same path gets its memory back, told as restored', async t => {
  const home = await temp(t, 'mirror-home');
  const folder = await temp(t, 'mirror-project');
  await run(folder, home, 'save_memory', { facts: 'utilise pnpm' });
  await rm(join(folder, '.openagent'), { recursive: true });
  const back = (await buildInstructions({ folder, home, base: 'BASE' })).instructions;
  assert.ok(back.includes('utilise pnpm'), 'the memory is back');
  assert.ok(back.includes('restaurée depuis la copie'), 'and the model is told where it comes from');
  await run(folder, home, 'save_memory', { facts: 'nouveau fait' });
  const again = (await buildInstructions({ folder, home, base: 'BASE' })).instructions;
  assert.ok(!again.includes('restaurée depuis la copie'), 'with a memory.md again, the file is the source');
  assert.ok(again.includes('nouveau fait'));
});

test('6. a mirror folder that is a file never stops a memory write', async t => {
  const home = await temp(t, 'mirror-home');
  const folder = await temp(t, 'mirror-project');
  await writeFile(join(home, MIRROR_DIRECTORY), 'un fichier à la place du dossier');
  const errors: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => { errors.push(args.join(' ')); };
  try { await run(folder, home, 'save_memory', { facts: 'fait important' }); } finally { console.error = original; }
  assert.ok((await readFile(join(folder, '.openagent', 'memory.md'), 'utf8')).includes('fait important'), 'the memory itself is saved');
  assert.ok(errors.some(line => line.includes('copie de la mémoire du projet non écrite')), 'and the failure is logged');
});
