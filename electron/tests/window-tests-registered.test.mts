// Idée 26 (P-006) : un test de fenêtre ne doit jamais être « absent ». Chaque script *-visual.cjs
// et chaque script d'essai bout en bout doit avoir son entrée `npm run test:*` dans package.json,
// pour que « non lancé » reste visible au lieu de disparaître.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const scripts = Object.values(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts as Record<string, string>).join('\n');
const files = readdirSync(join(root, 'tests'));

test('every *-visual.cjs window test has a run-*.cjs launcher wired in package.json', () => {
  const missing: string[] = [];
  for (const f of files.filter((n) => n.endsWith('-visual.cjs') && !n.startsWith('run-'))) {
    const runner = `run-${f}`;
    if (!files.includes(runner)) missing.push(`${f} (no ${runner})`);
    else if (!scripts.includes(`tests/${runner}`)) missing.push(`${runner} (not in package.json)`);
  }
  assert.deepEqual(missing, []);
});

test('every end-to-end window script is wired in package.json', () => {
  const missing = files
    .filter((n) => /-e2e(-[a-z0-9]+)?\.cjs$/.test(n) || /^(package-smoke|package-data-home|bridge-real)\.cjs$/.test(n))
    .filter((n) => !scripts.includes(`tests/${n}`));
  assert.deepEqual(missing, []);
});
