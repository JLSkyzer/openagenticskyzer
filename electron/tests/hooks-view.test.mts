import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hooksEmptyText, hooksFileView } from '../renderer-src/src/components/settings/hooks-view.ts';
import { permissionView } from '../renderer-src/src/state/permission-view.ts';

const hooks = [{ tool: 'run_command', command: 'node check.js', timeout: 10 }];

test('hooksFileView: global active, project pending until approved, invalid file refused with its reason', () => {
  const global = hooksFileView({ scope: 'global', file: 'g', error: null, approved: true, hooks });
  assert.deepEqual([global.title, global.state, global.stateLabel, global.hooks.length], ['Crochets globaux', 'ok', 'Actif', 1]);

  const pending = hooksFileView({ scope: 'projet', file: 'p', error: null, approved: false, hooks });
  assert.equal(pending.state, 'pending');
  assert.match(pending.stateLabel, /ne les lance qu’après ton accord/);
  assert.equal(pending.hooks.length, 1, 'the commands are shown even before approval');

  const approved = hooksFileView({ scope: 'projet', file: 'p', error: null, approved: true, hooks });
  assert.equal(approved.state, 'ok');

  const invalid = hooksFileView({ scope: 'projet', file: 'p', error: 'JSON illisible', approved: false, hooks: [] });
  assert.equal(invalid.state, 'invalid');
  assert.match(invalid.stateLabel, /JSON illisible.*Aucune de ses commandes ne tourne/);
  assert.deepEqual(invalid.hooks, []);

  assert.equal(hooksFileView({ scope: 'global', file: 'g', error: null, approved: true, hooks: [] }).stateLabel, 'Aucun crochet');
});

test('hooksEmptyText only speaks when there is no hooks file', () => {
  assert.match(hooksEmptyText([])!, /hooks\.json/);
  assert.equal(hooksEmptyText([{ scope: 'global', file: 'g', error: null, approved: true, hooks: [] }]), null);
});

test('the permission banner shows every command of a project’s hooks in full', () => {
  const view = permissionView({ tool: 'crochets-du-projet', arguments: { fichier: 'f', commandes: ['run_command → a', '* → b'] } });
  assert.match(view.command!, /Ce projet veut lancer ces commandes/);
  assert.match(view.command!, /run_command → a\n\* → b/);
  assert.equal(permissionView({ tool: 'run_command', category: 'shell', arguments: { command: 'ls' } }).command, 'ls');
  // A model cannot make an ordinary call look like a hooks approval: only the exact tool name does.
  assert.equal(permissionView({ tool: 'autre', arguments: { commandes: ['x'] } }).command, null);
});
