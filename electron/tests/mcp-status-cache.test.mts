import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { McpStatusCache, MCP_STATUS_FILE, MCP_STATUS_MAX_ENTRIES, hashKey } from '../core/mcp-status-cache.mts';

async function home(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'openagent-mcp-cache-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
const KEY = JSON.stringify([null, 'stdio:npx:["-y","serveur","--token=hf_abcdefghijklmnopqrstuvwxyz"]']);

test('1. a discovery survives a restart: set, then a new cache loads it', async t => {
  const dir = await home(t);
  const first = new McpStatusCache(dir);
  await first.load();
  assert.equal(first.get(KEY), undefined, 'a never-seen server');
  await first.set(KEY, { names: ['mcp_lire', 'mcp_ecrire'] });
  const second = new McpStatusCache(dir);
  await second.load();
  assert.deepEqual(second.get(KEY), { names: ['mcp_lire', 'mcp_ecrire'] });
  await second.set(KEY, { error: 'délai dépassé' });
  const third = new McpStatusCache(dir);
  await third.load();
  assert.deepEqual(third.get(KEY), { error: 'délai dépassé' }, 'the latest discovery replaces the earlier one');
});

test('2. the key and any token never reach the file: only the hash of the key, a masked error', async t => {
  const dir = await home(t);
  const cache = new McpStatusCache(dir);
  await cache.set(KEY, { error: 'refusé avec Bearer abcdefghijklmnopqrstuvwxyz0123 et hf_abcdefghijklmnopqrstuvwxyz' });
  const text = await readFile(join(dir, MCP_STATUS_FILE), 'utf8');
  assert.ok(!text.includes('npx') && !text.includes('--token'), 'the command line is not written');
  assert.ok(!text.includes('hf_abcdefghijklmnop') && !text.includes('abcdefghijklmnopqrstuvwxyz0123'), 'token shapes are masked');
  assert.ok(text.includes(hashKey(KEY)), 'filed under the hash');
  assert.deepEqual(await readdir(dir), [MCP_STATUS_FILE], 'no backup copy of a cache');
});

test('3. a missing, broken or malformed file is an empty cache, and a bad entry is skipped', async t => {
  const dir = await home(t);
  const missing = new McpStatusCache(dir);
  await missing.load();
  assert.equal(missing.get(KEY), undefined);
  await writeFile(join(dir, MCP_STATUS_FILE), '{pas du json');
  const broken = new McpStatusCache(dir);
  await broken.load();
  assert.equal(broken.get(KEY), undefined);
  const at = new Date().toISOString();
  await writeFile(join(dir, MCP_STATUS_FILE), JSON.stringify({ entries: {
    [hashKey(KEY)]: { names: ['mcp_ok'], at },
    [hashKey('autre')]: { names: [1, 2], at },
    [hashKey('sans date')]: { names: ['x'] },
    'pas-un-hash': { names: ['x'], at },
  } }));
  const mixed = new McpStatusCache(dir);
  await mixed.load();
  assert.deepEqual(mixed.get(KEY), { names: ['mcp_ok'] });
  assert.equal(mixed.get('autre'), undefined);
  assert.equal(mixed.get('sans date'), undefined);
});

test('4. delete forgets a server, on disk too', async t => {
  const dir = await home(t);
  const cache = new McpStatusCache(dir);
  await cache.set(KEY, { names: ['mcp_a'] });
  await cache.delete(KEY);
  const again = new McpStatusCache(dir);
  await again.load();
  assert.equal(again.get(KEY), undefined);
  await cache.delete('jamais vu');
});

test('5. the cache keeps the newest entries only, and cuts a long error', async t => {
  const dir = await home(t);
  const cache = new McpStatusCache(dir);
  for (let i = 0; i < MCP_STATUS_MAX_ENTRIES + 5; i++) await cache.set(`serveur ${i}`, { names: [`mcp_${i}`] });
  const again = new McpStatusCache(dir);
  await again.load();
  assert.equal(again.get('serveur 0'), undefined, 'the oldest went');
  assert.deepEqual(again.get(`serveur ${MCP_STATUS_MAX_ENTRIES + 4}`), { names: [`mcp_${MCP_STATUS_MAX_ENTRIES + 4}`] });
  await cache.set('long', { error: 'x'.repeat(5000) });
  assert.equal((cache.get('long') as { error: string }).error.length, 500);
});
