import assert from 'node:assert/strict';
import test from 'node:test';
import { filesSummary, importPlanSummary, mcpConfirmation, transcriptsSummary } from '../renderer-src/src/components/settings/claude-import-view.ts';

test('les résumés disent ce qui serait fait avant, ce qui l’a été après', () => {
  assert.match(filesSummary({ dryRun: true, items: [{ name: 'a', action: 'copier', reason: '' }], copied: 1, conflicts: 0 }), /seraient copié/);
  assert.match(filesSummary({ dryRun: false, items: [{ name: 'a', action: 'conflit', reason: '' }], copied: 0, conflicts: 1 }), /1 conflit/);
  assert.match(filesSummary({ dryRun: true, items: [], copied: 0, conflicts: 0 }), /Aucun fichier/);
  assert.equal(filesSummary(null), '');
  const text = transcriptsSummary({ dryRun: true, copied: 2, alreadyThere: 1, tooBig: 3, bytes: 4_500_000 });
  assert.match(text, /2 conversation\(s\) seraient copiée\(s\) \(5 Mo\)/);
  assert.match(text, /3 trop volumineuse/);
});

test('la confirmation d’un serveur nomme la commande et les secrets à ressaisir, sans valeur', () => {
  const text = mcpConfirmation({ name: 'blender', kind: 'stdio', summary: 'npx -y blender', commandLine: 'npx -y blender', secretKeys: ['API_KEY'] });
  assert.match(text, /blender/);
  assert.match(text, /npx -y blender/);
  assert.match(text, /API_KEY/);
  assert.match(text, /ressaisir/);
  assert.doesNotMatch(mcpConfirmation({ name: 'x', kind: 'stdio', summary: 's', secretKeys: [] }), /ressaisir/);
});

test('le résumé du plan d’import', () => {
  assert.equal(importPlanSummary(null), '');
  assert.match(importPlanSummary({ mcp: [], hooks: [], hooksSnippet: '', error: 'Aucune configuration de Claude trouvée.' }), /Aucune configuration/);
  assert.match(importPlanSummary({ mcp: [{ name: 'a', kind: 'stdio', summary: '', secretKeys: [] }], hooks: [], hooksSnippet: '' }), /1 serveur\(s\) MCP et 0 crochet/);
});
