import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchTools } from '../core/claude-tool-names.mts';

const available = ['read_file', 'create_file', 'edit_file', 'run_command', 'glob_files', 'fetch_url'];

test('matcher : un nom de Claude devient l’outil d’openagent', () => {
  assert.deepEqual(matchTools('Bash', available), ['run_command']);
  assert.deepEqual(matchTools('Read', available), ['read_file']);
});

test('matcher : une alternative, Write|Edit|MultiEdit, donne les deux outils sans doublon', () => {
  assert.deepEqual(matchTools('Write|Edit|MultiEdit', available).sort(), ['create_file', 'edit_file']);
});

test('matcher : vide, * et .* choisissent tous les outils', () => {
  for (const matcher of ['', '*', '.*', undefined]) assert.deepEqual(matchTools(matcher, available), available);
});

test('matcher : un outil de Claude sans équivalent ne correspond à rien', () => {
  assert.deepEqual(matchTools('Agent', available), []);
  assert.deepEqual(matchTools('NotebookEdit', available), []);
});

test('matcher : un outil absent cette fois n’est pas proposé, une regex invalide ne casse rien', () => {
  assert.deepEqual(matchTools('Grep', available), []);
  assert.deepEqual(matchTools('(', available), []);
});

test('matcher : les noms d’openagent eux-mêmes sont reconnus', () => {
  assert.deepEqual(matchTools('run_command', available), ['run_command']);
});
