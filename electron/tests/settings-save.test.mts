import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOTH_SAVED,
  FOLDER_SAVED,
  GLOBAL_SAVED,
  closeNeedsConfirm,
  saveSettingsParts,
  type SavePart,
} from '../renderer-src/src/components/settings/settings-save.ts';

function part(dirty: boolean, error: string | null = null): SavePart & { calls: number } {
  const self = {
    dirty,
    calls: 0,
    save: async () => {
      self.calls += 1;
      return error;
    },
  };
  return self;
}

test('the footer saves the folder draft too when it holds edits, and says so', async () => {
  const global = part(false);
  const folder = part(true);
  const outcome = await saveSettingsParts(global, folder);
  assert.equal(global.calls, 1);
  assert.equal(folder.calls, 1, 'the folder edits are written, not lost');
  assert.deepEqual(outcome, { status: BOTH_SAVED, error: null });
  assert.match(outcome.status!, /Paramètres sauvegardés/, 'the wording the window tests wait for is kept');
});

test('an untouched folder draft is not written; the global save still confirms as before', async () => {
  const global = part(false);
  const folder = part(false);
  assert.deepEqual(await saveSettingsParts(global, folder), { status: GLOBAL_SAVED, error: null });
  assert.equal(folder.calls, 0);
  assert.deepEqual(await saveSettingsParts(part(true), null), { status: GLOBAL_SAVED, error: null }, 'no active folder');
});

test('a failure on one side does not hide the other: both are tried and the outcome names each', async () => {
  const folderFails = await saveSettingsParts(part(true), part(true, 'disque plein'));
  assert.deepEqual(folderFails, { status: GLOBAL_SAVED, error: 'Dossier : disque plein' });

  const folder = part(true);
  const globalFails = await saveSettingsParts(part(true, 'refusé'), folder);
  assert.equal(folder.calls, 1, 'the folder is still saved after the global save failed');
  assert.deepEqual(globalFails, { status: FOLDER_SAVED, error: 'refusé' });

  assert.deepEqual(await saveSettingsParts(part(true, 'a'), part(true, 'b')), { status: null, error: 'a — Dossier : b' });
  assert.deepEqual(await saveSettingsParts(part(false, 'a'), null), { status: null, error: 'a' });
});

test('closing asks first only when one of the drafts holds unsaved edits', () => {
  assert.equal(closeNeedsConfirm([{ dirty: false }, null]), false);
  assert.equal(closeNeedsConfirm([{ dirty: false }, { dirty: false }]), false);
  assert.equal(closeNeedsConfirm([{ dirty: true }, null]), true);
  assert.equal(closeNeedsConfirm([{ dirty: false }, { dirty: true }]), true, 'folder edits count');
});
