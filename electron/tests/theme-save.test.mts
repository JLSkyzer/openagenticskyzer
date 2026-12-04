// Catalogue leftovers review m-1: a theme or accent change the worker refuses (after a data-folder move) was applied on
// screen, never said, and left an unhandled rejection. renderer-src/src/theme/theme-save.ts applies, saves, and on a
// refusal goes back to the last saved value and returns the reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAndSave } from '../renderer-src/src/theme/theme-save.ts';

function screen(saved: string) {
  const shown: string[] = [];
  let confirmed = saved;
  return {
    shown,
    options: (save: (value: string) => Promise<unknown>) => ({
      apply: (value: string) => { shown.push(value); },
      save,
      saved: () => confirmed,
      onSaved: (value: string) => { confirmed = value; },
    }),
    confirmed: () => confirmed,
  };
}

test('a saved change stays on screen and becomes the value to go back to', async () => {
  const s = screen('dark');
  assert.equal(await applyAndSave('light', s.options(async () => ({}))), null);
  assert.deepEqual(s.shown, ['light']);
  assert.equal(s.confirmed(), 'light');
});

test('a refused change goes back to the last saved value and says why, without throwing', async () => {
  const s = screen('dark');
  const refused = async () => { throw new Error("Error invoking remote method 'backend-request': Error: Le dossier de données a été déplacé : redémarre openagent."); };
  assert.equal(await applyAndSave('light', s.options(refused)), 'Le dossier de données a été déplacé : redémarre openagent.');
  assert.deepEqual(s.shown, ['light', 'dark']);
  assert.equal(s.confirmed(), 'dark');
});

test('several refused accent steps in a row all end on the saved value, not on an intermediate one', async () => {
  const s = screen('#3b82f6');
  const refused = async () => { throw new Error('refusé'); };
  await Promise.all(['#111111', '#222222', '#333333'].map(value => applyAndSave(value, s.options(refused))));
  assert.equal(s.shown.at(-1), '#3b82f6');
});
