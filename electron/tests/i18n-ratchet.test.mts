import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// P-013 « cliquet » : le nombre de lignes de code qui contiennent un texte accentué écrit en dur (hors catalogues et hors
// commentaires). Il ne doit jamais augmenter ; chaque lot migré le fait baisser, et on met alors BASELINE à jour.
// Un nouveau texte visible passe par `t()` et les catalogues, pas par un littéral.
const BASELINE = 1366; // mesuré le 2026-12-08, après les bannières, lightbox, médias joints, pastilles, connaissances, bulles du chat

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ACCENT = /[àâäçéèêëîïôöùûüÿœÀÂÇÉÈÊËÎÏÔÙÛÜŒ]/;
const COMMENT = /^\s*(\/\/|\/\*|\*|\{\/\*)/;
const SKIP_DIRS = new Set(['node_modules', 'renderer-dist', 'i18n', 'tests', 'bench', 'scripts', 'dist', '.tmp-fs']);

async function sources(dir: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.')) found.push(...await sources(join(dir, entry.name)));
    } else if (/\.(mts|tsx|ts|mjs|cjs)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) found.push(join(dir, entry.name));
  }
  return found;
}

async function hardcodedAccentedLines(): Promise<number> {
  let count = 0;
  for (const file of await sources(root)) {
    for (const line of (await readFile(file, 'utf8')).split(/\r?\n/)) {
      if (ACCENT.test(line) && !COMMENT.test(line)) count++;
    }
  }
  return count;
}

test('the number of hard-coded accented lines never goes up (P-013 ratchet)', async () => {
  const count = await hardcodedAccentedLines();
  assert.ok(
    count <= BASELINE,
    `${count} lignes accentuées en dur pour un plafond de ${BASELINE} : passe le nouveau texte par t() et les catalogues, ` +
    `ou, si un lot vient d'en migrer, baisse BASELINE à ${count}.`,
  );
});

test('the ratchet sees a hard-coded accented line and ignores comments', () => {
  assert.ok(ACCENT.test('const m = "Échec";'));
  assert.ok(!ACCENT.test('const m = "Failed";'));
  assert.ok(COMMENT.test('  // Échec de la lecture'));
  assert.ok(COMMENT.test('   * Échec de la lecture'));
  assert.ok(!COMMENT.test('  throw new Error("Échec");'));
});
