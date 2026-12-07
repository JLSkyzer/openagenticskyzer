// P-005, idea 20: a recent "Bilan" in tasks/todo.md cites the commit(s) of its fixes, and each one exists in git.
// Limited to sections dated from FIRST_CHECKED_DAY on: older bilans were written without this rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const FIRST_CHECKED_DAY = '2026-12-07';

/** The sections whose title starts with "Bilan" and carries a date (last date of the title) from `since` on. */
export function recentBilans(text: string, since: string): { title: string; body: string; day: string }[] {
  const sections = text.split(/^(?=## )/m).filter(s => s.startsWith('## '));
  const out: { title: string; body: string; day: string }[] = [];
  for (const section of sections) {
    const title = section.split(/\r?\n/, 1)[0];
    if (!/^## Bilan/.test(title)) continue;
    const days = title.match(/\d{4}-\d{2}-\d{2}/g);
    if (!days) continue;
    const day = days[days.length - 1];
    if (day >= since) out.push({ title, body: section, day });
  }
  return out;
}

/** The commit identifiers (7 to 40 hex digits, at least one letter and one digit) a text cites. */
export function citedCommits(body: string): string[] {
  const ids = body.match(/\b[0-9a-f]{7,40}\b/g) ?? [];
  return [...new Set(ids.filter(id => /[a-f]/.test(id) && /\d/.test(id)))];
}

function existsInGit(id: string): boolean {
  try {
    execFileSync('git', ['cat-file', '-e', `${id}^{commit}`], { cwd: root, stdio: 'ignore' });
    return true;
  } catch { return false; }
}

test('recentBilans keeps only dated Bilan sections from the first checked day', () => {
  const text = [
    '## Bilan du lot — ancien (2026-12-06)', 'abc1234', '',
    '## Bilan — nouveau (2026-12-07 → 2026-12-09)', 'x', '',
    '## Lot — autre (2026-12-08)', 'y', '',
    '## Bilan sans date', 'z',
  ].join('\n');
  const found = recentBilans(text, '2026-12-07');
  assert.deepEqual(found.map(f => f.day), ['2026-12-09']);
});

test('citedCommits finds hexadecimal identifiers and ignores words and plain numbers', () => {
  assert.deepEqual(citedCommits('commits 63c2784, e5cf1bf ; fait en 20261207 ; "defaced" ; deadbeef'), ['63c2784', 'e5cf1bf']);
});

test('every Bilan from FIRST_CHECKED_DAY on cites at least one commit, and each cited commit exists in git', async () => {
  const text = await readFile(join(root, 'tasks', 'todo.md'), 'utf8');
  for (const bilan of recentBilans(text, FIRST_CHECKED_DAY)) {
    const ids = citedCommits(bilan.body);
    assert.ok(ids.length > 0, `« ${bilan.title} » ne cite aucun commit`);
    for (const id of ids) assert.ok(existsInGit(id), `« ${bilan.title} » cite ${id}, absent de git`);
  }
});
