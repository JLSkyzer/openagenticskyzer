import { test } from 'node:test';
import assert from 'node:assert/strict';

// Electron wraps every rejected ipcRenderer.invoke: « Error invoking remote method 'backend-request': Error: <reason> ».
// The bridge hands the worker's own reason to every caller, whatever way it reads it (error.message or cleanIpcError).
const bridge = await import('../renderer-src/src/ipc/bridge.ts');
const { cleanIpcError } = await import('../renderer-src/src/ipc/errors.ts');

async function withWindow<T>(request: (request: unknown) => Promise<unknown>, body: () => Promise<T>): Promise<T> {
  const previous = (globalThis as any).window;
  (globalThis as any).window = { openagent: { request } };
  try {
    return await body();
  } finally {
    (globalThis as any).window = previous;
  }
}

test('a refusal reaches the caller as the worker’s own words, without the IPC wrapper', async () => {
  await withWindow(
    async () => { throw new Error("Error invoking remote method 'backend-request': Error: Dossier introuvable : D:\\x"); },
    async () => {
      const error = await bridge.listFolders().then(() => null, reason => reason);
      assert.ok(error instanceof Error);
      assert.equal(error.message, 'Dossier introuvable : D:\\x', 'error.message is already clean');
      assert.equal(cleanIpcError(error), 'Dossier introuvable : D:\\x', 'cleaning it again changes nothing');
    },
  );
});

test('a message without the wrapper, or a wrapper without « Error: », is handed over as it is / cleaned', async () => {
  await withWindow(async () => { throw new Error('déjà propre'); }, async () => {
    await assert.rejects(bridge.listFolders(), { message: 'déjà propre' });
  });
  await withWindow(async () => { throw new Error("Error invoking remote method 'backend-request': TypeError: x is not a function"); }, async () => {
    await assert.rejects(bridge.listFolders(), { message: 'TypeError: x is not a function' });
  });
});

test('an answer goes through untouched', async () => {
  await withWindow(async () => [{ path: 'D:\\p', name: 'p', last_used: '' }], async () => {
    assert.deepEqual(await bridge.listFolders(), [{ path: 'D:\\p', name: 'p', last_used: '' }]);
  });
});
