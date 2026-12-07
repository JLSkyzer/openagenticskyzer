import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertGgufHeader, NOT_GGUF } from '../core/gguf-header.mts';

const real = fileURLToPath(new URL('./fixtures/stories260K.gguf', import.meta.url));

async function dir(t: { after(fn: () => unknown): void }) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-gguf-head-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('a real GGUF model passes', async () => {
  await assertGgufHeader(real);
});

test('an empty file, an HTML page and zeros are refused', async t => {
  const root = await dir(t);
  for (const [name, bytes] of [['empty.gguf', Buffer.alloc(0)], ['page.gguf', Buffer.from('<html>404 Not Found</html>')], ['zeros.gguf', Buffer.alloc(2048)]] as const) {
    const file = join(root, name);
    await writeFile(file, bytes);
    await assert.rejects(assertGgufHeader(file), { message: new RegExp(NOT_GGUF.slice(0, 20)) }, name);
  }
});

test('an unknown version is refused, a missing file is reported', async t => {
  const root = await dir(t);
  const file = join(root, 'v9.gguf');
  const head = Buffer.alloc(8);
  head.write('GGUF', 0, 'latin1');
  head.writeUInt32LE(9, 4);
  await writeFile(file, head);
  await assert.rejects(assertGgufHeader(file), /Version 9/);
  await assert.rejects(assertGgufHeader(join(root, 'absent.gguf')), /introuvable/i);
});
