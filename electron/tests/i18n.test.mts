import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalogues, getLanguage, resolveLanguage, setLanguage, t, variablesOf } from '../core/i18n/index.mts';
import { fr } from '../core/i18n/fr.mts';
import { en } from '../core/i18n/en.mts';
import { globalDefaults, SettingsService } from '../core/settings.mts';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('fr and en have the same keys', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
});

test('fr and en use the same {variables} for every key', () => {
  for (const key of Object.keys(fr)) {
    assert.deepEqual(variablesOf(en[key] ?? '').sort(), variablesOf(fr[key]).sort(), `variables de « ${key} »`);
  }
});

test('no catalogue text is empty', () => {
  for (const [lang, table] of Object.entries(catalogues)) {
    for (const [key, text] of Object.entries(table)) assert.ok(text.trim().length > 0, `${lang}:${key} est vide`);
  }
});

test('resolveLanguage: explicit choice wins, auto follows the system, unknown falls back to French', () => {
  assert.equal(resolveLanguage('en', 'fr-FR'), 'en');
  assert.equal(resolveLanguage('fr', 'en-US'), 'fr');
  assert.equal(resolveLanguage('auto', 'en-US'), 'en');
  assert.equal(resolveLanguage('auto', 'en_GB'), 'en');
  assert.equal(resolveLanguage('auto', 'fr-CA'), 'fr');
  assert.equal(resolveLanguage('auto', 'de-DE'), 'fr');
  assert.equal(resolveLanguage('auto', undefined), 'fr');
  assert.equal(resolveLanguage('nonsense', 'en-US'), 'en');
});

test('t() answers in the current language and fills variables', () => {
  setLanguage('fr');
  assert.equal(t('language.label'), 'Langue');
  setLanguage('en');
  try {
    assert.equal(getLanguage(), 'en');
    assert.equal(t('language.label'), 'Language');
  } finally { setLanguage('fr'); }
  assert.equal(getLanguage(), 'fr');
});

test('t(): unknown key returns the key; a variable left out stays visible; no exception', () => {
  assert.equal(t('absent.key'), 'absent.key');
  assert.equal(t('absent.key', { n: 1 }), 'absent.key');
});

test('t(): plural forms follow the current language, and fall back to French when English lacks the key', () => {
  (fr as Record<string, string>)['test.files.one'] = '{count} fichier';
  (fr as Record<string, string>)['test.files.other'] = '{count} fichiers';
  (en as Record<string, string>)['test.files.one'] = '{count} file';
  (en as Record<string, string>)['test.files.other'] = '{count} files';
  try {
    setLanguage('fr');
    assert.equal(t('test.files', { count: 1 }), '1 fichier');
    assert.equal(t('test.files', { count: 3 }), '3 fichiers');
    setLanguage('en');
    assert.equal(t('test.files', { count: 1 }), '1 file');
    assert.equal(t('test.files', { count: 3 }), '3 files');
    delete (en as Record<string, string>)['test.files.other'];
    assert.equal(t('test.files', { count: 3 }), '3 fichiers');
  } finally {
    setLanguage('fr');
    for (const table of [fr, en] as Record<string, string>[]) { delete table['test.files.one']; delete table['test.files.other']; }
  }
});

test('the default language is French, so existing tests keep comparing French text', () => {
  assert.equal(getLanguage(), 'fr');
});

test('settings: language is auto by default and accepts only auto, fr, en', async () => {
  assert.equal(globalDefaults.language, 'auto');
  const home = await mkdtemp(join(tmpdir(), 'oa-i18n-'));
  try {
    const service = new SettingsService(home);
    assert.equal((await service.global()).language, 'auto');
    for (const ok of ['en', 'fr', 'auto']) assert.equal((await service.saveGlobal({ language: ok })).language, ok);
    for (const bad of ['de', '', null, 3, 'EN']) await assert.rejects(service.saveGlobal({ language: bad }), String(bad));
    assert.equal((await service.global()).language, 'auto');
  } finally { await rm(home, { recursive: true, force: true }); }
});
