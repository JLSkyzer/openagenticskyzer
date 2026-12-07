import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canEnable, licenseLabel, pluginMcpConfirmation, pluginMcpNote, pluginsSummary, togglePlugin } from '../renderer-src/src/components/settings/plugins-view.ts';

const server = (extra: object = {}) => ({ name: 'web', label: 'alpha › web', plugin: 'alpha@m', kind: 'remote' as const, summary: 'http https://exemple.test', secretKeys: [], needsPluginVariables: false, mayNeedOAuth: false, ...extra });

test('MCP de plugin : la confirmation montre l’adresse, les secrets à ressaisir et l’avertissement OAuth', () => {
  const text = pluginMcpConfirmation(server({ secretKeys: ['Authorization'], mayNeedOAuth: true }));
  assert.match(text, /alpha › web/);
  assert.match(text, /https:\/\/exemple\.test/);
  assert.match(text, /Authorization/);
  assert.match(text, /OAuth/);
  assert.doesNotMatch(pluginMcpConfirmation(server()), /OAuth|secrètes/);
});

test('MCP de plugin : la note explique pourquoi un serveur ne marchera pas', () => {
  assert.match(pluginMcpNote(server({ needsPluginVariables: true })), /ne peut pas être ajouté/);
  assert.match(pluginMcpNote(server({ mayNeedOAuth: true })), /OAuth/);
  assert.equal(pluginMcpNote(server()), '');
});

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
