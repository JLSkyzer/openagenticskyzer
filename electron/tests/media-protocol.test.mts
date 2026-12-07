import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { createMediaStore, SCHEME } = require('../media-protocol.cjs');

function withDir(run: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'oa-media-'));
  try { run(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('register answers an oa-media: URL for a real video, and resolve gives the file back', () => withDir(dir => {
  const path = join(dir, 'clip.mp4');
  writeFileSync(path, 'x');
  const store = createMediaStore();
  const { url, mime } = store.register(path);
  assert.match(url, new RegExp(`^${SCHEME}://m/[0-9a-f-]{36}$`));
  assert.equal(mime, 'video/mp4');
  assert.deepEqual(store.resolve(url, 'GET'), { path, mime: 'video/mp4' });
  assert.equal(store.register(path).url, url, 'the same file keeps the same URL');
}));

test('register refuses what is not a sound or video, a relative path, and a missing file', () => withDir(dir => {
  const store = createMediaStore();
  const secret = join(dir, '.env');
  writeFileSync(secret, 'KEY=1');
  assert.throws(() => store.register(secret), /ni une vidéo/);
  assert.throws(() => store.register('clip.mp4'), /invalide/);
  assert.throws(() => store.register(join(dir, 'absent.mp4')));
  assert.throws(() => store.register(42), /invalide/);
}));

test('resolve never serves a guessed id, another host, or a write method', () => withDir(dir => {
  const path = join(dir, 'a.wav');
  writeFileSync(path, 'x');
  const store = createMediaStore();
  const { url } = store.register(path);
  const id = url.split('/').pop();
  assert.equal(store.resolve(`${SCHEME}://m/00000000-0000-0000-0000-000000000000`, 'GET'), null);
  assert.equal(store.resolve(`${SCHEME}://autre/${id}`, 'GET'), null);
  assert.equal(store.resolve(`${SCHEME}://m/${id}/../x`, 'GET'), null);
  assert.equal(store.resolve(url, 'POST'), null);
  assert.equal(store.resolve('pas une url', 'GET'), null);
}));

test('the store forgets the oldest file beyond its bound', () => withDir(dir => {
  const store = createMediaStore({ max: 2 });
  const urls = ['a', 'b', 'c'].map(name => {
    const path = join(dir, `${name}.mp3`);
    writeFileSync(path, 'x');
    return store.register(path).url;
  });
  assert.equal(store.resolve(urls[0], 'GET'), null);
  assert.notEqual(store.resolve(urls[2], 'GET'), null);
}));

test('parseRange reads one byte window, the whole file when unusable, and refuses what is out of the file', () => {
  const { parseRange } = require('../media-protocol.cjs');
  assert.deepEqual(parseRange('bytes=100-199', 1000), { start: 100, end: 199 });
  assert.deepEqual(parseRange('bytes=900-', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=0-5000', 1000), { start: 0, end: 999 });
  assert.deepEqual(parseRange('bytes=-100', 1000), { start: 900, end: 999 });
  assert.equal(parseRange(null, 1000), null);
  assert.equal(parseRange('bytes=0-1,5-9', 1000), null);
  assert.equal(parseRange('bytes=1000-', 1000), 'unsatisfiable');
  assert.equal(parseRange('bytes=50-10', 1000), 'unsatisfiable');
});
