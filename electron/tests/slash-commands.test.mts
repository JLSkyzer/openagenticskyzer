import test from 'node:test';
import assert from 'node:assert/strict';
import { matchedCommand, parseSlash, slashSuggestions } from '../renderer-src/src/state/slash-commands.ts';

const commands = [
  { name: 'vercel:deploy', plugin: 'vercel@x', description: 'Deploy', argumentHint: '' },
  { name: 'vercel:env', plugin: 'vercel@x', description: 'Env', argumentHint: '' },
  { name: 'ecc:review', plugin: 'ecc@x', description: 'Review', argumentHint: '[file]' },
];

test('parseSlash splits the command word from its arguments', () => {
  assert.deepEqual(parseSlash('/vercel:deploy prod now'), { name: 'vercel:deploy', args: 'prod now' });
  assert.deepEqual(parseSlash('/Ecc:Review'), { name: 'ecc:review', args: '' });
  assert.equal(parseSlash('bonjour'), null);
  assert.equal(parseSlash('/ '), null);
});

test('suggestions: prefix first, then substring, none once a space is typed', () => {
  assert.deepEqual(slashSuggestions('/ver', commands).map(c => c.name), ['vercel:deploy', 'vercel:env']);
  assert.deepEqual(slashSuggestions('/review', commands).map(c => c.name), ['ecc:review']);
  assert.deepEqual(slashSuggestions('/vercel:deploy prod', commands), []);
  assert.deepEqual(slashSuggestions('/zzz', commands), []);
});

test('matchedCommand only matches a known command', () => {
  assert.equal(matchedCommand('/vercel:env KEY', commands)?.args, 'KEY');
  assert.equal(matchedCommand('/inconnue', commands), null);
  assert.equal(matchedCommand('texte', commands), null);
});
