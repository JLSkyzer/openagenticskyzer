import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, writeFile, rm, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gpuModelReady, installGpuModel, gpuAvailable, GPU_MODEL_FILES } from '../core/embeddings-gpu.mts';
import { runIndexThread } from '../core/index-runner.mts';
import { DEFAULT_MODELS_DIR } from '../core/embeddings.mts';

test('the graphics card option exists on Windows only', () => {
  assert.equal(gpuAvailable('win32'), true);
  assert.equal(gpuAvailable('linux'), false);
  assert.equal(gpuAvailable('darwin'), false);
});

test('nothing is ready before the download, and a model file of the wrong size is refused and not kept', { skip: process.platform !== 'win32' }, async () => {
  const home = await mkdtemp(join(tmpdir(), 'oa-gpu-'));
  const server = createServer((request, response) => { response.end(request.url?.endsWith('model.onnx') ? 'too small' : '{}'); });
  await new Promise<void>(resume => server.listen(0, '127.0.0.1', resume));
  const base = `http://127.0.0.1:${(server.address() as any).port}/`;
  try {
    assert.equal(await gpuModelReady(home), false);
    const seen: number[] = [];
    await assert.rejects(installGpuModel(home, done => seen.push(done), undefined, base), /taille inattendue/);
    assert.equal(await gpuModelReady(home), false);
    assert.ok(seen.length > 0);
    const onnx = join(home, 'embeddings-gpu', 'Xenova', 'all-MiniLM-L6-v2', 'onnx');
    assert.deepEqual((await readdir(onnx)).filter(name => name.includes('model')), []);
    assert.ok(GPU_MODEL_FILES.some(item => item.size === 90387606));
  } finally { server.close(); await rm(home, { recursive: true, force: true }); }
});

test('an unusable graphics model folder falls back to the processor: the indexing still completes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'oa-gpu-fallback-'));
  try {
    const folder = join(root, 'p'); const home = join(root, 'home'); const empty = join(root, 'empty');
    await mkdir(folder); await mkdir(home); await mkdir(empty);
    await writeFile(join(folder, 'a.ts'), 'export const a = 1;\n'.repeat(40));
    await runIndexThread({ folder, home, ignoredPatterns: '', modelsDir: DEFAULT_MODELS_DIR, gpuDir: empty }, () => {});
    assert.ok((await stat(join(folder, '.openagent', 'index', 'codebase.json'))).size > 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});
