// The OpenRouter / Google AI Studio keys and the cloud order (cloud providers): a fake safeStorage stands in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validChoice, validOrder } from '../core/chat-choices.mts';

const keys = createRequire(import.meta.url)('../core/cloud-keys.cjs');
const safe = { isEncryptionAvailable: () => true, encryptString: (s: string) => Buffer.from(`enc:${s}`), decryptString: (b: Buffer) => b.toString().replace(/^enc:/, '') };

test('a key is saved per provider, never stored in clear, read back, cleared; bad input and unknown providers are refused', async t => {
  const home = await mkdtemp(join(tmpdir(), 'oa-cloud-keys-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  keys.saveKey(home, 'openrouter', '  sk-or-SECRET ', safe);
  assert.equal(keys.readKey(home, 'openrouter', safe), 'sk-or-SECRET');
  assert.equal(keys.readKey(home, 'google', safe), null);
  assert.deepEqual(await readdir(home), ['cloud-key-openrouter.bin']);
  assert.throws(() => keys.saveKey(home, 'google', 'a b', safe), /sans espace/);
  assert.throws(() => keys.saveKey(home, '../x', 'k', safe), /Fournisseur inconnu/);
  assert.throws(() => keys.saveKey(home, 'google', 'k', { ...safe, isEncryptionAvailable: () => false }), /Chiffrement/);
  keys.clearKey(home, 'openrouter');
  assert.equal(keys.readKey(home, 'openrouter', safe), null);
});

test('send and compact get the keys from main, replacing whatever the page put there; other ops are untouched', async t => {
  const home = await mkdtemp(join(tmpdir(), 'oa-cloud-keys-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  keys.saveKey(home, 'google', 'g-key', safe);
  const sent = keys.withCloudKeys({ op: 'send', payload: { cloudKeys: { openrouter: 'forged' }, text: 'x' } }, home, safe);
  assert.deepEqual(sent.payload.cloudKeys, { google: 'g-key' });
  assert.equal(sent.payload.text, 'x');
  const other = { op: 'settings', payload: { cloudKeys: 'x' } };
  assert.equal(keys.withCloudKeys(other, home, safe), other);
});

test('a cloud order is a non-empty list of distinct known providers; a project choice carries it', () => {
  assert.equal(validOrder(['anthropic', 'google', 'openrouter']), true);
  assert.equal(validOrder(['google']), true);
  for (const bad of [[], ['google', 'google'], ['x'], 'google', null]) assert.equal(validOrder(bad), false);
  assert.deepEqual(validChoice({ provider: 'cloud', order: ['openrouter', 'anthropic'] }), { provider: 'cloud', order: ['openrouter', 'anthropic'] });
  assert.throws(() => validChoice({ provider: 'cloud', order: [] }), /invalide/);
});
