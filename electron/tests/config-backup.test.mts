import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import test, { type TestContext } from 'node:test';
import { backupConfig, listConfigBackups, backupName, BACKUP_DIR } from '../core/config-backup.mts';
import { SettingsService } from '../core/settings.mts';

const require = createRequire(import.meta.url);
const { appendUpdateLog, readUpdateLog, noteInstalledVersion, MAX_LINES, UPDATE_LOG_FILE } = require('../core/update-log.cjs');

async function home(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'openagent-backup-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
const T0 = new Date('2026-12-07T10:00:00.000Z');
const later = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);

test('1. backupConfig copies config.json without the token, under a sortable dated name', async t => {
  const dir = await home(t);
  await writeFile(join(dir, 'config.json'), JSON.stringify({ theme: 'dark', hf_token: 'hf_secretsecretsecret1234' }));
  const name = await backupConfig(dir, T0);
  assert.equal(name, backupName(T0));
  assert.match(name as string, /^config\.json\.2026-12-07T10-00-00-000Z$/);
  const copy = await readFile(join(dir, BACKUP_DIR, name as string), 'utf8');
  assert.deepEqual(JSON.parse(copy), { theme: 'dark' });
  assert.ok(!copy.includes('hf_'), 'the token is never in a backup');
});

test('2. nothing to back up: no file, a broken file, a non-object', async t => {
  const dir = await home(t);
  assert.equal(await backupConfig(dir, T0), null);
  await writeFile(join(dir, 'config.json'), '{pas du json');
  assert.equal(await backupConfig(dir, T0), null);
  await writeFile(join(dir, 'config.json'), '[1,2]');
  assert.equal(await backupConfig(dir, T0), null);
  assert.deepEqual(await listConfigBackups(dir), []);
});

test('3. one backup per interval, none when identical, and the newest ten are kept', async t => {
  const dir = await home(t);
  await writeFile(join(dir, 'config.json'), '{"theme":"dark"}');
  assert.ok(await backupConfig(dir, T0));
  await writeFile(join(dir, 'config.json'), '{"theme":"light"}');
  assert.equal(await backupConfig(dir, later(1)), null, 'too soon after the last one');
  assert.ok(await backupConfig(dir, later(6)), 'after the interval');
  assert.equal(await backupConfig(dir, later(20)), null, 'identical to the newest: nothing new');
  for (let i = 0; i < 14; i++) {
    await writeFile(join(dir, 'config.json'), JSON.stringify({ n: i }));
    await backupConfig(dir, later(30 + i * 10));
  }
  const kept = await listConfigBackups(dir);
  assert.equal(kept.length, 10);
  assert.deepEqual(kept, [...kept].sort(), 'oldest first');
  assert.equal(kept[kept.length - 1], backupName(later(30 + 13 * 10)), 'the newest is kept');
});

test('4. a foreign file in backups is neither listed nor removed, and a linked backups folder is refused', async t => {
  const dir = await home(t);
  await mkdir(join(dir, BACKUP_DIR));
  await writeFile(join(dir, BACKUP_DIR, 'notes.txt'), 'à moi');
  await writeFile(join(dir, 'config.json'), '{"a":1}');
  assert.ok(await backupConfig(dir, T0, { keep: 1 }));
  assert.ok(await backupConfig(dir, later(10), { keep: 1 }) === null, 'identical content');
  assert.deepEqual((await readdir(join(dir, BACKUP_DIR))).sort(), [backupName(T0), 'notes.txt']);
  const other = await home(t);
  const target = await home(t);
  await writeFile(join(other, 'config.json'), '{"a":1}');
  try { await symlink(target, join(other, BACKUP_DIR), 'junction'); }
  catch { return; } // no link right on this machine: the rest of the test is skipped
  await assert.rejects(backupConfig(other, T0), /pas un vrai dossier/);
  assert.deepEqual(await readdir(target), [], 'nothing written through the link');
});

test('5. saveGlobal and resetGlobal back up the previous settings, and a failing backup never stops a save', async t => {
  const dir = await home(t);
  const settings = new SettingsService(dir);
  await settings.saveGlobal({ theme: 'light' });
  await settings.saveGlobal({ theme: 'dark' });
  assert.equal((await settings.global()).theme, 'dark');
  assert.equal((await listConfigBackups(dir)).length, 1, 'the first save had no file to back up; the second backed up « light »');
  const [only] = await listConfigBackups(dir);
  assert.equal(JSON.parse(await readFile(join(dir, BACKUP_DIR, only), 'utf8')).theme, 'light');
  await rm(join(dir, BACKUP_DIR), { recursive: true });
  await writeFile(join(dir, BACKUP_DIR), 'un fichier à la place du dossier');
  await settings.saveGlobal({ theme: 'light' });
  assert.equal((await settings.global()).theme, 'light', 'the save went through');
});

test('6. update journal: entries, repeats skipped, unknown outcome refused, cut to the last lines', async t => {
  const dir = await home(t);
  assert.deepEqual(await readUpdateLog(dir), []);
  const first = await appendUpdateLog(dir, { from: '1.0.0', to: '1.1.0', outcome: 'ready' }, T0);
  assert.deepEqual(first, { at: T0.toISOString(), from: '1.0.0', to: '1.1.0', outcome: 'ready' });
  assert.equal(await appendUpdateLog(dir, { from: '1.0.0', to: '1.1.0', outcome: 'ready' }, later(1)), null, 'the same line twice');
  await assert.rejects(appendUpdateLog(dir, { from: '1', outcome: 'peut-etre' }), /inconnue/);
  for (let i = 0; i < MAX_LINES + 20; i++) await appendUpdateLog(dir, { from: '1.0.0', outcome: 'error', message: `échec ${i}` }, later(2 + i));
  const entries = await readUpdateLog(dir);
  assert.equal(entries.length, MAX_LINES);
  assert.equal(entries[entries.length - 1].message, `échec ${MAX_LINES + 19}`);
  assert.deepEqual((await readdir(join(dir, 'logs'))), [UPDATE_LOG_FILE], 'no temporary file left');
});

test('7. update journal: a line that is not ours is skipped, a linked logs folder is refused', async t => {
  const dir = await home(t);
  await mkdir(join(dir, 'logs'));
  await writeFile(join(dir, 'logs', UPDATE_LOG_FILE), `pas du json\n{"at":"x","outcome":"autre"}\n${JSON.stringify({ at: T0.toISOString(), from: '1', to: null, outcome: 'error' })}\n`);
  assert.equal((await readUpdateLog(dir)).length, 1);
  const other = await home(t);
  const target = await home(t);
  try { await symlink(target, join(other, 'logs'), 'junction'); }
  catch { return; }
  await assert.rejects(appendUpdateLog(other, { from: '1', outcome: 'error' }), /pas un vrai dossier/);
  assert.deepEqual(await readdir(target), []);
});

test('8. noteInstalledVersion records the install once, when the running version matches the one that was ready', async t => {
  const dir = await home(t);
  assert.equal(await noteInstalledVersion(dir, '1.1.0', T0), null, 'an empty journal says nothing');
  await appendUpdateLog(dir, { from: '1.0.0', to: '1.1.0', outcome: 'ready' }, T0);
  assert.equal(await noteInstalledVersion(dir, '1.0.0', later(1)), null, 'still the old version: not installed');
  const done = await noteInstalledVersion(dir, '1.1.0', later(2));
  assert.deepEqual(done, { at: later(2).toISOString(), from: '1.0.0', to: '1.1.0', outcome: 'installed' });
  assert.equal(await noteInstalledVersion(dir, '1.1.0', later(3)), null, 'recorded once');
  assert.deepEqual((await readUpdateLog(dir)).map((entry: { outcome: string }) => entry.outcome), ['ready', 'installed']);
});
