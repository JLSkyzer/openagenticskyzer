import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parsePluginHooks, readPluginHooks } from '../core/plugin-hooks.mts';

const file = (hooks: unknown) => JSON.stringify({ hooks });

test('événements gérés : applicables ; SubagentStart sans équivalent : listé, non applicable', () => {
  const { hooks } = parsePluginHooks('p@m', file({
    SessionStart: [{ matcher: 'startup', hooks: [{ type: 'command', command: 'node a.js' }] }],
    PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'node b.js', timeout: 5 }] }],
    SubagentStart: [{ matcher: '.+', hooks: [{ type: 'command', command: 'node c.js' }] }],
  }));
  assert.deepEqual(hooks.map(h => [h.event, h.applicable]), [['SessionStart', true], ['PreToolUse', true], ['SubagentStart', false]]);
  assert.match(hooks[2].reason, /SubagentStart/);
  assert.equal(hooks[1].timeout, 5);
  assert.equal(hooks[0].timeout, 30);
});

test('un crochet asynchrone n’est pas applicable ; un type autre que command est ignoré', () => {
  const { hooks } = parsePluginHooks('p@m', file({
    PreToolUse: [{ matcher: '.*', hooks: [{ type: 'command', command: 'x', async: true }, { type: 'prompt', prompt: 'y' }] }],
  }));
  assert.equal(hooks.length, 1);
  assert.equal(hooks[0].applicable, false);
});

test('délai borné entre 1 et 60 s', () => {
  const { hooks } = parsePluginHooks('p@m', file({ PreToolUse: [{ hooks: [{ type: 'command', command: 'a', timeout: 9999 }, { type: 'command', command: 'b', timeout: 0 }] }] }));
  assert.deepEqual(hooks.map(h => h.timeout), [60, 1]);
});

test('JSON invalide ou sans clé hooks : aucun crochet, une erreur lisible', () => {
  assert.match(parsePluginHooks('p@m', '{').error ?? '', /illisible/);
  assert.match(parsePluginHooks('p@m', '{}').error ?? '', /absente/);
});

test('lecture : fichier absent = aucun crochet sans erreur ; fichier présent lu', async () => {
  const root = await mkdtemp(join(tmpdir(), 'oa-ph-'));
  try {
    assert.deepEqual(await readPluginHooks('p@m', root), { hooks: [] });
    await mkdir(join(root, 'hooks'));
    await writeFile(join(root, 'hooks', 'hooks.json'), file({ SessionEnd: [{ hooks: [{ type: 'command', command: 'node z.js' }] }] }));
    const read = await readPluginHooks('p@m', root);
    assert.equal(read.hooks.length, 1);
    assert.equal(read.hooks[0].event, 'SessionEnd');
  } finally { await rm(root, { recursive: true, force: true }); }
});
