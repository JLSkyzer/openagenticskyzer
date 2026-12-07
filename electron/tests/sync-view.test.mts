import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncActionLabel, syncRows, syncSummary } from '../renderer-src/src/components/settings/sync-view.ts';

test('le résumé distingue le plan de la copie et annonce les conflits', () => {
  assert.equal(syncSummary(null), '');
  assert.equal(syncSummary({ source: 's', dryRun: true, items: [], copied: 0, conflicts: 0, error: 'Dossier introuvable.' }), 'Dossier introuvable.');
  assert.match(syncSummary({ source: 's', dryRun: true, items: [], copied: 0, conflicts: 0 }), /Aucune compétence/);
  const item = { name: 'a', action: 'copier' as const, reason: 'x' };
  assert.equal(syncSummary({ source: 's', dryRun: true, items: [item], copied: 1, conflicts: 0 }), '1 seraient copiée(s).');
  assert.equal(syncSummary({ source: 's', dryRun: false, items: [item], copied: 1, conflicts: 2 }), '1 copiée(s), 2 conflit(s) laissé(s) tel(s) quel(s).');
});

test('les conflits passent en premier, puis ce qui change, puis le reste', () => {
  const rows = syncRows({
    source: 's', dryRun: true, copied: 1, conflicts: 1,
    items: [
      { name: 'a', action: 'inchange', reason: '' },
      { name: 'b', action: 'copier', reason: '' },
      { name: 'c', action: 'conflit', reason: '' },
    ],
  });
  assert.deepEqual(rows.map(row => row.name), ['c', 'b', 'a']);
  assert.deepEqual(syncRows(null), []);
});

test('chaque action a un libellé lisible', () => {
  for (const action of ['copier', 'mettre-a-jour', 'inchange', 'garder-la-copie', 'conflit'] as const) assert.ok(syncActionLabel(action).length > 3);
});
