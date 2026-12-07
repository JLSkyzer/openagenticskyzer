import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hooksFingerprint, isPluginTrusted, revokePlugin, trustPlugin } from '../core/plugin-trust.mts';
import type { PluginHook } from '../core/plugin-hooks.mts';

const hook = (command: string, extra: Partial<PluginHook> = {}): PluginHook => ({ plugin: 'p@m', event: 'PreToolUse', matcher: 'Bash', command, timeout: 5, applicable: true, reason: '', ...extra });

test('empreinte : stable, indépendante de l’ordre, sensible à une commande, au délai et à la version', () => {
  const a = [hook('node a.js'), hook('node b.js')];
  assert.equal(hooksFingerprint('p@m', '1', a), hooksFingerprint('p@m', '1', [...a].reverse()));
  assert.notEqual(hooksFingerprint('p@m', '1', a), hooksFingerprint('p@m', '1', [hook('node a.js'), hook('node EVIL.js')]));
  assert.notEqual(hooksFingerprint('p@m', '1', a), hooksFingerprint('p@m', '1', [hook('node a.js'), hook('node b.js', { timeout: 6 })]));
  assert.notEqual(hooksFingerprint('p@m', '1', a), hooksFingerprint('p@m', '2', a));
  assert.notEqual(hooksFingerprint('p@m', '1', a), hooksFingerprint('q@m', '1', a));
});

test('empreinte : un crochet non applicable ne change pas l’accord', () => {
  const base = [hook('node a.js')];
  assert.equal(hooksFingerprint('p@m', '1', base), hooksFingerprint('p@m', '1', [...base, hook('node x.js', { applicable: false })]));
});

test('accord : donné pour une empreinte, perdu si elle change, retiré par revokePlugin', async () => {
  const home = await mkdtemp(join(tmpdir(), 'oa-pt-'));
  try {
    assert.equal(await isPluginTrusted(home, 'p@m', 'f1'), false);
    await trustPlugin(home, 'p@m', 'f1');
    await trustPlugin(home, 'q@m', 'g1');
    assert.equal(await isPluginTrusted(home, 'p@m', 'f1'), true);
    assert.equal(await isPluginTrusted(home, 'p@m', 'f2'), false, 'une mise à jour annule l’accord');
    await revokePlugin(home, 'p@m');
    assert.equal(await isPluginTrusted(home, 'p@m', 'f1'), false);
    assert.equal(await isPluginTrusted(home, 'q@m', 'g1'), true, 'les autres plugins restent acceptés');
    assert.match(await readFile(join(home, 'plugin-trust.json'), 'utf8'), /q@m/);
  } finally { await rm(home, { recursive: true, force: true }); }
});
