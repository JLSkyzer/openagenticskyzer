import { test } from 'node:test';
import assert from 'node:assert/strict';
test('a folder can set its own local model context; inherit (the default) keeps the global one', async () => {
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { SettingsService } = await import('../core/settings.mts');
  const { contextRequestOf } = await import('../core/active-model.mts');
  const root = await mkdtemp(join(tmpdir(), 'oa-ctx-folder-'));
  try {
    const home = join(root, 'home'); const folder = join(root, 'p');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(home); await mkdir(folder);
    const settings = new SettingsService(home);
    await settings.saveGlobal({ local_context: 131072 });
    assert.deepEqual(await contextRequestOf(settings, folder), { setting: 131072 });
    await settings.saveProject(folder, { local_context: 32768 });
    assert.deepEqual(await contextRequestOf(settings, folder), { setting: 32768 });
    assert.deepEqual(await contextRequestOf(settings), { setting: 131072 });
    await settings.saveProject(folder, { local_context: 'inherit' });
    assert.deepEqual(await contextRequestOf(settings, folder), { setting: 131072 });
  } finally { await rm(root, { recursive: true, force: true }); }
});
