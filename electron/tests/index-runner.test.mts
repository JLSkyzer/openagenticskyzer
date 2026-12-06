import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runIndexThread, indexThreads } from '../core/index-runner.mts';
import { DEFAULT_MODELS_DIR } from '../core/embeddings.mts';

async function project() {
  const root = await mkdtemp(join(tmpdir(), 'oa-index-thread-'));
  const folder = join(root, 'p');
  await mkdir(folder);
  for (let i = 0; i < 6; i++) await writeFile(join(folder, `f${i}.ts`), `export function f${i}() { return ${i}; }\n`.repeat(30));
  return { root, folder, home: join(root, 'home') };
}

test('indexThreads uses half of the cores, and at least two threads', () => {
  assert.equal(indexThreads(16), 8);
  assert.equal(indexThreads(4), 2);
  assert.equal(indexThreads(12), 6);
  assert.equal(indexThreads(2), 2);
});

test('the indexing runs in its own thread, reports its progress and writes the store', async () => {
  const { root, folder, home } = await project();
  try {
    await mkdir(home);
    const seen: number[] = [];
    await runIndexThread({ folder, home, ignoredPatterns: '', modelsDir: DEFAULT_MODELS_DIR }, current => seen.push(current));
    assert.ok(seen.length > 0);
    assert.ok((await stat(join(folder, '.openagent', 'index', 'codebase.json'))).size > 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('an abort stops the thread, which rejects without writing a store', async () => {
  const { root, folder, home } = await project();
  try {
    await mkdir(home);
    const abort = new AbortController();
    abort.abort();
    await assert.rejects(runIndexThread({ folder, home, ignoredPatterns: '', modelsDir: DEFAULT_MODELS_DIR }, () => {}, abort.signal));
    await assert.rejects(stat(join(folder, '.openagent', 'index', 'codebase.json')));
  } finally { await rm(root, { recursive: true, force: true }); }
});
