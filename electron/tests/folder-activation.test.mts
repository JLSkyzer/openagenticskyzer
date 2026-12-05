import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFolderActivation } from '../renderer-src/src/state/folder-activation.ts';

// A controllable activate_folder: each call waits until the test settles it.
function deferredActivate() {
  const pending = new Map<string, { resolve(value: string): void; reject(error: Error): void }>();
  return {
    pending,
    activate: (folder: string) =>
      new Promise<string>((resolve, reject) => {
        pending.set(folder, { resolve, reject });
      }),
  };
}
const tick = () => new Promise(resolve => setImmediate(resolve));

test('two openings close together: only the last asked applies, whatever order the answers come in', async () => {
  const worker = deferredActivate();
  const applied: string[] = [];
  const opener = createFolderActivation({ activate: worker.activate, apply: value => applied.push(value) });
  const first = opener.open('A');
  const second = opener.open('B');
  worker.pending.get('B')!.resolve('B');
  worker.pending.get('A')!.resolve('A'); // the slower answer, arriving last
  assert.equal(await second, true);
  assert.equal(await first, false, 'the older opening reports it was superseded');
  assert.deepEqual(applied, ['B'], 'the next message goes to B, the folder asked last');
});

test('an opening that fails is reported only if it is still the last one asked', async () => {
  const worker = deferredActivate();
  const opener = createFolderActivation({ activate: worker.activate, apply: () => {} });
  const old = opener.open('gone');
  const fresh = opener.open('B');
  worker.pending.get('gone')!.reject(new Error('dossier introuvable'));
  worker.pending.get('B')!.resolve('B');
  assert.equal(await old, false, 'a superseded failure is not shown');
  assert.equal(await fresh, true);

  const lone = opener.open('gone');
  worker.pending.get('gone')!.reject(new Error('dossier introuvable'));
  await assert.rejects(lone, /dossier introuvable/, 'the last opening failing is shown to the user');
});

test('the start-up restore never overrides a folder the user asked for', async () => {
  const worker = deferredActivate();
  const applied: string[] = [];
  const opener = createFolderActivation({ activate: worker.activate, apply: value => applied.push(value) });

  // The user clicks while the restore is still reading the settings: the restore does not even start.
  opener.open('clicked');
  assert.equal(await opener.restore('last'), false);
  assert.equal(worker.pending.has('last'), false);
  worker.pending.get('clicked')!.resolve('clicked');
  await tick();
  assert.deepEqual(applied, ['clicked']);

  // The restore already started, then the user clicks: the restore's late answer is dropped.
  const later = createFolderActivation({ activate: worker.activate, apply: value => applied.push(value) });
  const restoring = later.restore('last');
  const clicked = later.open('mine');
  worker.pending.get('mine')!.resolve('mine');
  worker.pending.get('last')!.resolve('last');
  assert.equal(await clicked, true);
  assert.equal(await restoring, false);
  assert.deepEqual(applied, ['clicked', 'mine']);
});

test('a restore alone applies, and its failure is reported like any other', async () => {
  const worker = deferredActivate();
  const applied: string[] = [];
  const opener = createFolderActivation({ activate: worker.activate, apply: value => applied.push(value) });
  const ok = opener.restore('last');
  worker.pending.get('last')!.resolve('last');
  assert.equal(await ok, true);
  assert.deepEqual(applied, ['last']);

  const other = createFolderActivation({ activate: worker.activate, apply: () => {} });
  const failing = other.restore('deleted');
  worker.pending.get('deleted')!.reject(new Error('introuvable'));
  await assert.rejects(failing, /introuvable/);
});
