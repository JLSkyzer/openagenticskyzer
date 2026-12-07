// P-003 idea 1: the Hugging Face token is encrypted by the main process (safeStorage) and leaves config.json. Real files;
// a reversible fake stands in for safeStorage, which exists only inside Electron.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const vault = createRequire(import.meta.url)('../core/hf-token-vault.cjs');

const fakeSafeStorage = (available = true) => ({
  isEncryptionAvailable: () => available,
  encryptString: (text: string) => Buffer.from(`ENC:${[...text].reverse().join('')}`),
  decryptString: (buffer: Buffer) => { const raw = buffer.toString(); if (!raw.startsWith('ENC:')) throw new Error('bad'); return [...raw.slice(4)].reverse().join(''); },
});

async function home(t: any) {
  const dir = await mkdtemp(join(tmpdir(), 'openagent-hf-vault-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('save then read round-trips, the file on disk is not the token, and clear removes it', async t => {
  const dir = await home(t);
  const safe = fakeSafeStorage();
  vault.save(dir, 'hf_ABC123', safe);
  assert.equal(vault.read(dir, safe), 'hf_ABC123');
  assert.equal(vault.has(dir), true);
  assert.doesNotMatch(await readFile(join(dir, 'hf-token.bin'), 'utf8'), /hf_ABC123/);
  vault.clear(dir);
  assert.equal(vault.has(dir), false);
  assert.equal(vault.read(dir, safe), null);
});

test('saving an empty token clears it, and an invalid token is refused', async t => {
  const dir = await home(t);
  const safe = fakeSafeStorage();
  vault.save(dir, 'hf_x', safe);
  vault.save(dir, '   ', safe);
  assert.equal(vault.has(dir), false, 'an emptied field removes the token');
  assert.throws(() => vault.save(dir, 'hf with space', safe), /Jeton invalide/);
  assert.throws(() => vault.save(dir, 'x'.repeat(1001), safe), /Jeton invalide/);
});

test('without system encryption nothing is written', async t => {
  const dir = await home(t);
  assert.throws(() => vault.save(dir, 'hf_x', fakeSafeStorage(false)), /Chiffrement du système indisponible/);
  assert.equal(vault.has(dir), false);
});

test('migration moves the token out of config.json, keeps the other settings, and is idempotent', async t => {
  const dir = await home(t);
  const safe = fakeSafeStorage();
  await writeFile(join(dir, 'config.json'), JSON.stringify({ theme: 'dark', hf_token: 'hf_OLD', animations: false }));
  assert.equal(vault.migrateFromConfig(dir, safe), true);
  assert.equal(vault.read(dir, safe), 'hf_OLD');
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'config.json'), 'utf8')), { theme: 'dark', animations: false });
  assert.equal(vault.migrateFromConfig(dir, safe), false, 'nothing left to move');
  assert.deepEqual((await readdir(dir)).sort(), ['config.json', 'hf-token.bin'], 'no temporary file is left');
});

test('migration never removes the plain token when the encrypted copy cannot be written', async t => {
  const dir = await home(t);
  await writeFile(join(dir, 'config.json'), JSON.stringify({ hf_token: 'hf_KEEP' }));
  assert.equal(vault.migrateFromConfig(dir, fakeSafeStorage(false)), false);
  assert.equal(JSON.parse(await readFile(join(dir, 'config.json'), 'utf8')).hf_token, 'hf_KEEP', 'the token is still there');
  assert.equal(existsSync(join(dir, 'hf-token.bin')), false);
});

test('migration with no config, an unreadable one, or no token does nothing', async t => {
  const dir = await home(t);
  const safe = fakeSafeStorage();
  assert.equal(vault.migrateFromConfig(dir, safe), false, 'no config.json');
  await writeFile(join(dir, 'config.json'), '{ not json');
  assert.equal(vault.migrateFromConfig(dir, safe), false, 'unreadable config.json is left untouched');
  assert.equal(await readFile(join(dir, 'config.json'), 'utf8'), '{ not json');
  await writeFile(join(dir, 'config.json'), JSON.stringify({ theme: 'light' }));
  assert.equal(vault.migrateFromConfig(dir, safe), false);
});

test('takeFromPatch stores the token from a settings save and strips it from what the worker gets', async t => {
  const dir = await home(t);
  const safe = fakeSafeStorage();
  const request = { op: 'save-global-settings', payload: { patch: { hf_token: 'hf_NEW', animations: false } } };
  const out = vault.takeFromPatch(request, dir, safe);
  assert.deepEqual(out.payload.patch, { animations: false }, 'the worker never sees the token in the patch');
  assert.equal(vault.read(dir, safe), 'hf_NEW');
  const legacy = vault.takeFromPatch({ op: 'save_settings', payload: { settings: { hf_token: 'hf_NEWER' } } }, dir, safe);
  assert.deepEqual(legacy.payload.settings, {});
  assert.equal(vault.read(dir, safe), 'hf_NEWER');
  const untouched = { op: 'save-global-settings', payload: { patch: { theme: 'dark' } } };
  assert.equal(vault.takeFromPatch(untouched, dir, safe), untouched, 'a patch without a token is passed as is');
  assert.equal(vault.read(dir, safe), 'hf_NEWER', 'and does not touch the stored token');
  vault.takeFromPatch({ op: 'save-global-settings', payload: { patch: { hf_token: '' } } }, dir, safe);
  assert.equal(vault.has(dir), false, 'an emptied field clears the token');
});

test('withToken replaces whatever the page put in hfToken, and adds nothing when there is no token', async t => {
  const dir = await home(t);
  const safe = fakeSafeStorage();
  const forged = vault.withToken({ op: 'send', payload: { hfToken: 'hf_FORGED', x: 1 } }, dir, safe);
  assert.equal('hfToken' in forged.payload, false, 'no vault token: a forged one is removed');
  assert.equal(forged.payload.x, 1);
  vault.save(dir, 'hf_REAL', safe);
  assert.equal(vault.withToken({ op: 'send', payload: { hfToken: 'hf_FORGED' } }, dir, safe).payload.hfToken, 'hf_REAL');
});

test('fixAnswer reports hf_token_configured from the vault, only on settings answers', async t => {
  const dir = await home(t);
  const safe = fakeSafeStorage();
  assert.equal(vault.fixAnswer('global-settings', { theme: 'dark', hf_token_configured: true }, dir).hf_token_configured, false, 'no vault token');
  vault.save(dir, 'hf_x', safe);
  assert.equal(vault.fixAnswer('global-settings', { theme: 'dark' }, dir).hf_token_configured, true);
  assert.equal(vault.fixAnswer('save-global-settings', { hf_token_configured: false }, dir).hf_token_configured, true);
  const other = { a: 1 };
  assert.equal(vault.fixAnswer('model-status', other, dir), other, 'another op is not touched');
  assert.equal(vault.fixAnswer('global-settings', null, dir), null);
});
