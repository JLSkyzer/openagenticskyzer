import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canEnable, licenseLabel, pluginsSummary, togglePlugin } from '../renderer-src/src/components/settings/plugins-view.ts';

const plugin = (id: string, extra: object = {}) => ({ id, name: id, marketplace: 'm', version: '1', scope: 'user', projectPath: null, description: '', license: 'MIT', blocked: null, ...extra });

test('togglePlugin : ajoute sans doublon, retire, garde l’ordre', () => {
  assert.deepEqual(togglePlugin([], 'a@m', true), ['a@m']);
  assert.deepEqual(togglePlugin(['a@m'], 'a@m', true), ['a@m']);
  assert.deepEqual(togglePlugin(['a@m', 'b@m'], 'a@m', false), ['b@m']);
});

test('un plugin bloqué par Claude ne peut pas être activé', () => {
  assert.equal(canEnable(plugin('x@m', { blocked: 'security' })), false);
  assert.equal(canEnable(plugin('x@m')), true);
});

test('licence : affichée, ou avertissement quand elle est introuvable', () => {
  assert.equal(licenseLabel({ license: 'MIT' }), 'licence : MIT');
  assert.match(licenseLabel({ license: null }), /à vérifier/);
});

test('résumé : compte les plugins et ceux activés', () => {
  assert.match(pluginsSummary([], []), /Aucun plugin/);
  assert.match(pluginsSummary([plugin('a@m'), plugin('b@m')], ['a@m']), /2 plugin.*1 activé/);
});
