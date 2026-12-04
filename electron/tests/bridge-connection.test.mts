import { test } from 'node:test';
import assert from 'node:assert/strict';

// The renderer-side bridge is a thin typed layer over window.openagent.request — these
// tests pin the exact op names/payload shapes main.cjs and worker.mjs expect, without a
// real Electron window.
const calls: Array<{ op: string; payload?: Record<string, unknown> }> = [];
(globalThis as any).window = {
  openagent: {
    request: async (request: { op: string; payload?: Record<string, unknown> }) => {
      calls.push(request);
      return { echoed: request.op };
    },
  },
};
const bridge = await import('../renderer-src/src/ipc/bridge.ts');

test('getModelStatus asks model-status for a folder (its project model), null for the default model', async () => {
  calls.length = 0;
  await bridge.getModelStatus();
  await bridge.getModelStatus('D:\\proj');
  assert.deepEqual(calls, [
    { op: 'model-status', payload: { folder: null } },
    { op: 'model-status', payload: { folder: 'D:\\proj' } },
  ]);
});

test('hardware and estimate bridges send their exact ops', async () => {
  calls.length = 0;
  await bridge.getHardwareInfo();
  await bridge.getHardwareInfo(true);
  await bridge.estimateModel('id1');
  await bridge.estimateModel(undefined, 'D:\\proj');
  await bridge.cancelEstimate('e1');
  assert.deepEqual(calls, [
    { op: 'hardware-info', payload: { refresh: false } },
    { op: 'hardware-info', payload: { refresh: true } },
    { op: 'estimate-model', payload: { modelId: 'id1', folder: null } },
    { op: 'estimate-model', payload: { modelId: undefined, folder: 'D:\\proj' } },
    { op: 'estimate-cancel', payload: { estimateId: 'e1' } },
  ]);
});

test('estimateModel turns a busy answer (an expected refusal, not an IPC error) into an Error with its message', async () => {
  const saved = (globalThis as any).window.openagent.request;
  (globalThis as any).window.openagent.request = async () => ({ busy: true, message: 'Occupé.', estimateId: null, estimate: null });
  try {
    await assert.rejects(bridge.estimateModel('id1'), { message: 'Occupé.' });
  } finally {
    (globalThis as any).window.openagent.request = saved;
  }
});

test('CUDA pack bridges send their exact ops and payloads', async () => {
  calls.length = 0;
  await bridge.getCudaPackStatus();
  await bridge.installCudaPack();
  await bridge.cancelCudaPackInstall('i1');
  await bridge.uninstallCudaPack();
  assert.deepEqual(calls, [
    { op: 'cuda-pack-status', payload: undefined },
    { op: 'cuda-pack-install', payload: undefined },
    { op: 'cuda-pack-cancel', payload: { installId: 'i1' } },
    { op: 'cuda-pack-uninstall', payload: undefined },
  ]);
});

test('danger zone bridges call their dedicated ops with the folder', async () => {
  calls.length = 0;
  await bridge.clearHistory('D:\\proj');
  assert.deepEqual(calls[0], { op: 'clear-history', payload: { folder: 'D:\\proj' } });
  await bridge.removeFolder('D:\\proj');
  assert.deepEqual(calls[1], { op: 'remove-folder', payload: { folder: 'D:\\proj' } });
  await bridge.resetGlobalSettings();
  assert.equal(calls[2].op, 'reset-global-settings');
});

test('branch bridges call list-branches and fork with the exact payloads the worker expects', async () => {
  calls.length = 0;
  await bridge.listBranches('D:\\proj');
  assert.deepEqual(calls[0], { op: 'list-branches', payload: { folder: 'D:\\proj' } });
  await bridge.forkBranch('D:\\proj', 'main', 3, 'Branche 1');
  assert.deepEqual(calls[1], { op: 'fork', payload: { folder: 'D:\\proj', source: 'main', count: 3, label: 'Branche 1' } });
});

test('compactConversation asks the worker to compact the given branch of the given folder', async () => {
  calls.length = 0;
  await bridge.compactConversation('D:\\proj', 'abc');
  assert.deepEqual(calls[0], { op: 'compact', payload: { folder: 'D:\\proj', branchId: 'abc' } });
});

test('onSettingsChanged fires after a successful save of settings, never after a failure', async () => {
  let fired = 0;
  const stop = bridge.onSettingsChanged(() => { fired++; });
  await bridge.saveGlobalSettings({ show_context_bar: false });
  await bridge.saveProjectSettings('D:\\proj', { agent_mode: 'plan' });
  await bridge.resetGlobalSettings();
  assert.equal(fired, 3, 'each successful save announces itself once');

  const original = (globalThis as any).window.openagent.request;
  (globalThis as any).window.openagent.request = async () => { throw new Error('refusé'); };
  await assert.rejects(bridge.saveGlobalSettings({ show_context_bar: true }), /refusé/);
  (globalThis as any).window.openagent.request = original;
  assert.equal(fired, 3, 'a refused save changed nothing, so nothing is announced');

  stop();
  await bridge.saveGlobalSettings({ show_context_bar: true });
  assert.equal(fired, 3, 'unsubscribing stops the notifications');
});

test('listPrompts asks the worker for the prompt library, with no payload', async () => {
  calls.length = 0;
  await bridge.listPrompts();
  assert.deepEqual(calls[0], { op: 'list-prompts', payload: undefined });
});

test('readProjectMemory asks the worker for the memory of the given folder', async () => {
  calls.length = 0;
  await bridge.readProjectMemory('D:\\proj');
  assert.deepEqual(calls[0], { op: 'read-project-memory', payload: { folder: 'D:\\proj' } });
});

test('exportConversation asks the worker to write the file: folder, branch and format only (the worker names the model)', async () => {
  calls.length = 0;
  // Extra arguments, as an old caller would pass, are never forwarded.
  await (bridge.exportConversation as any)('D:\\proj', 'abc', 'md', 'openrouter', 'gpt-4o');
  assert.deepEqual(calls[0], { op: 'export-conversation', payload: { folder: 'D:\\proj', branchId: 'abc', format: 'md' } });
});

test('openExportedFile asks main.cjs to open exactly the folder + filename it was given', async () => {
  calls.length = 0;
  await bridge.openExportedFile('D:\\proj', 'conversation_20260923_090503.md');
  assert.deepEqual(calls[0], { op: 'open-export', payload: { folder: 'D:\\proj', filename: 'conversation_20260923_090503.md' } });
});

test('project settings go through project-settings / save-project-settings', async () => {
  calls.length = 0;
  await bridge.getProjectSettings('D:\\proj');
  assert.deepEqual(calls[0], { op: 'project-settings', payload: { folder: 'D:\\proj' } });
  await bridge.saveProjectSettings('D:\\proj', { agent_mode: 'plan' });
  assert.deepEqual(calls[1], { op: 'save-project-settings', payload: { folder: 'D:\\proj', patch: { agent_mode: 'plan' } } });
});
