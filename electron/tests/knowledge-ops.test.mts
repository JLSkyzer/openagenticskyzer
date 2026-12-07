import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KnowledgeOps, KNOWLEDGE_OPS } from '../core/knowledge-ops.mts';

async function fixture(t: any) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-knowledge-ops-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  await mkdir(home);
  return { root, home };
}

test('the module handles exactly the three knowledge operations the renderer calls', async t => {
  const { home } = await fixture(t);
  const ops = new KnowledgeOps(home);
  assert.deepEqual([...KNOWLEDGE_OPS], ['knowledge-list', 'knowledge-add', 'knowledge-remove']);
  for (const op of KNOWLEDGE_OPS) assert.equal(ops.handles(op), true);
  assert.equal(ops.handles('send'), false);
  await assert.rejects(ops.run('send', {}), /inconnue/);
});

test('an empty base lists nothing, and busy is 0 when no add runs', async t => {
  const { home } = await fixture(t);
  const ops = new KnowledgeOps(home);
  assert.deepEqual(await ops.run('knowledge-list', {}), []);
  assert.equal(ops.busy, 0);
});

test('busy counts an add from its first instant and returns to 0 after it, also when it fails', { timeout: 60000 }, async t => {
  const { root, home } = await fixture(t);
  const ops = new KnowledgeOps(home);
  const pending = ops.run('knowledge-add', { filePath: join(root, 'absent.txt') });
  assert.equal(ops.busy, 1, 'counted synchronously, before any await');
  await assert.rejects(pending);
  assert.equal(ops.busy, 0, 'released by finally after the failure');
});

test('a real add then remove goes through the module', { timeout: 120000 }, async t => {
  const { root, home } = await fixture(t);
  const file = join(root, 'notes.txt');
  await writeFile(file, 'Un petit document de connaissance pour le test.', 'utf8');
  const ops = new KnowledgeOps(home);
  await ops.run('knowledge-add', { filePath: file });
  assert.equal(ops.busy, 0);
  assert.deepEqual(await ops.run('knowledge-list', {}), ['notes.txt']);
  await ops.run('knowledge-remove', { source: 'notes.txt' });
  assert.deepEqual(await ops.run('knowledge-list', {}), []);
});
