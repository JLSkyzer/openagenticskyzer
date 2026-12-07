import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { removeObsoleteSettings, readMaintenance, recordMaintenance, MAINTENANCE_FILE } from '../core/data-maintenance.mts';
import { pruneTurnLogsBySize, turnLogDir } from '../core/turn-log.mts';
import { lastCleanupText } from '../renderer-src/src/components/settings/general-view.ts';

async function home(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'openagent-maintenance-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('1. removeObsoleteSettings drops provider and use_jina_reader and keeps every other key', async t => {
  const dir = await home(t);
  await writeFile(join(dir, 'config.json'), JSON.stringify({ provider: 'openrouter', use_jina_reader: true, theme: 'dark', hf_token: 'secret-value' }));
  assert.deepEqual((await removeObsoleteSettings(dir)).sort(), ['provider', 'use_jina_reader']);
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'config.json'), 'utf8')), { theme: 'dark', hf_token: 'secret-value' });
  assert.deepEqual(await removeObsoleteSettings(dir), [], 'a second run finds nothing');
});

test('2. removeObsoleteSettings writes nothing when no key is obsolete, and tolerates a missing file', async t => {
  const dir = await home(t);
  assert.deepEqual(await removeObsoleteSettings(dir), []);
  assert.deepEqual(await readdir(dir), [], 'a missing config.json is not created');
  await writeFile(join(dir, 'config.json'), '{"theme":"dark"}');
  assert.deepEqual(await removeObsoleteSettings(dir), []);
  assert.equal(await readFile(join(dir, 'config.json'), 'utf8'), '{"theme":"dark"}', 'untouched byte for byte');
});

test('3. removeObsoleteSettings refuses an unreadable config and keeps it', async t => {
  const dir = await home(t);
  await writeFile(join(dir, 'config.json'), '{pas du json');
  await assert.rejects(removeObsoleteSettings(dir), /JSON illisible/);
  assert.equal(await readFile(join(dir, 'config.json'), 'utf8'), '{pas du json');
});

test('4. the maintenance record round-trips, and a missing or broken file reads as never', async t => {
  const dir = await home(t);
  assert.deepEqual(await readMaintenance(dir), { lastCleanup: null, archived: 0, failed: 0, logsRemoved: 0 });
  const at = new Date('2026-12-07T10:00:00Z');
  await recordMaintenance(dir, { archived: 2, failed: 1, logsRemoved: 3 }, at);
  assert.deepEqual(await readMaintenance(dir), { lastCleanup: at.toISOString(), archived: 2, failed: 1, logsRemoved: 3 });
  assert.deepEqual(await readdir(dir), [MAINTENANCE_FILE], 'no pre-electron backup of a diagnostic file');
  await writeFile(join(dir, MAINTENANCE_FILE), '{"lastCleanup":"pas une date","archived":-4,"failed":"x"}');
  assert.deepEqual(await readMaintenance(dir), { lastCleanup: null, archived: 0, failed: 0, logsRemoved: 0 });
  await writeFile(join(dir, MAINTENANCE_FILE), 'cassé');
  assert.deepEqual(await readMaintenance(dir), { lastCleanup: null, archived: 0, failed: 0, logsRemoved: 0 });
});

test('5. pruneTurnLogsBySize removes the oldest day files first and never the newest', async t => {
  const dir = await home(t);
  assert.deepEqual(await pruneTurnLogsBySize(dir, 100), [], 'a missing logs/turns removes nothing');
  const logs = turnLogDir(dir);
  await mkdir(logs, { recursive: true });
  for (const name of ['2026-12-01.jsonl', '2026-12-02.jsonl', '2026-12-03.jsonl']) await writeFile(join(logs, name), 'x'.repeat(100));
  await writeFile(join(logs, 'notes.txt'), 'y'.repeat(500));
  assert.deepEqual(await pruneTurnLogsBySize(dir, 250), ['2026-12-01.jsonl'], '300 bytes over a 250 cap: one file is enough');
  assert.deepEqual(await pruneTurnLogsBySize(dir, 250), [], 'under the cap: nothing more');
  assert.deepEqual(await pruneTurnLogsBySize(dir, 10), ['2026-12-02.jsonl'], 'the newest stays even when it alone is over the cap');
  assert.deepEqual((await readdir(logs)).sort(), ['2026-12-03.jsonl', 'notes.txt'], 'a foreign file is never counted nor removed');
});

test('6. pruneTurnLogsBySize never removes a directory named like a day file', async t => {
  const dir = await home(t);
  const logs = turnLogDir(dir);
  await mkdir(join(logs, '2026-12-01.jsonl'), { recursive: true });
  await writeFile(join(logs, '2026-12-02.jsonl'), 'x'.repeat(100));
  await writeFile(join(logs, '2026-12-03.jsonl'), 'x'.repeat(100));
  assert.deepEqual(await pruneTurnLogsBySize(dir, 100), ['2026-12-02.jsonl']);
  assert.deepEqual((await readdir(logs)).sort(), ['2026-12-01.jsonl', '2026-12-03.jsonl']);
});

test('7. lastCleanupText says never, today, yesterday or the days ago, and counts', () => {
  const now = new Date('2026-12-07T12:00:00Z');
  const base = { archived: 0, failed: 0, logsRemoved: 0 };
  assert.equal(lastCleanupText(null, now), 'Pas encore lancée');
  assert.equal(lastCleanupText({ ...base, lastCleanup: null }, now), 'Pas encore lancée');
  assert.equal(lastCleanupText({ ...base, lastCleanup: 'nope' }, now), 'Pas encore lancée');
  assert.match(lastCleanupText({ ...base, lastCleanup: '2026-12-07T08:00:00Z' }, now), /^aujourd’hui .*0 historique archivé, 0 journal supprimé$/);
  assert.match(lastCleanupText({ lastCleanup: '2026-12-06T08:00:00Z', archived: 2, failed: 1, logsRemoved: 3 }, now), /^hier .*2 historiques archivés, 3 journaux supprimés, 1 échec$/);
  assert.match(lastCleanupText({ ...base, lastCleanup: '2026-12-02T08:00:00Z' }, now), /^il y a 5 jours/);
});
