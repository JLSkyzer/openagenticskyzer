import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { IdleUnloader } from '../core/idle-unload.mts';
import { engineContextSize, holdFreedEngine, isEngineLoaded, disposeEngine } from '../core/local-engine.mts';

const modelPath = fileURLToPath(new URL('./fixtures/stories260K.gguf', import.meta.url));

function rig(over: { minutes?: number; busy?: boolean; loaded?: boolean; fail?: boolean } = {}) {
  const state = { now: 1_000_000, minutes: over.minutes ?? 5, busy: over.busy ?? false, loaded: over.loaded ?? true, fail: over.fail ?? false, unloads: 0 };
  const unloader = new IdleUnloader({
    minutes: async () => state.minutes,
    busy: () => state.busy,
    loaded: () => state.loaded,
    unload: async () => { if (state.fail) throw new Error('boom'); state.unloads += 1; state.loaded = false; },
    now: () => state.now,
  });
  return { state, unloader };
}
const MIN = 60_000;

test('nothing is unloaded before the delay, the model is after it', async () => {
  const { state, unloader } = rig();
  state.now += 4 * MIN;
  assert.equal(await unloader.tick(), false);
  state.now += 2 * MIN;
  assert.equal(await unloader.tick(), true);
  assert.equal(state.unloads, 1);
  state.now += 60 * MIN;
  assert.equal(await unloader.tick(), false, 'nothing loaded: nothing to free');
});

test('a busy poll restarts the countdown', async () => {
  const { state, unloader } = rig();
  state.now += 4 * MIN;
  state.busy = true;
  await unloader.tick();
  state.busy = false;
  state.now += 4 * MIN;
  assert.equal(await unloader.tick(), false, '4 minutes after the last busy poll');
  state.now += 2 * MIN;
  assert.equal(await unloader.tick(), true);
});

test('0 minutes means never, and a failed unload is retried', async () => {
  const never = rig({ minutes: 0 });
  never.state.now += 600 * MIN;
  assert.equal(await never.unloader.tick(), false);
  const failing = rig({ fail: true });
  failing.state.now += 10 * MIN;
  assert.equal(await failing.unloader.tick(), false);
  failing.state.fail = false;
  assert.equal(await failing.unloader.tick(), true);
});

test('with the real engine: a loaded model is freed, and reloads at the next use', async () => {
  await engineContextSize(modelPath);
  assert.equal(isEngineLoaded(), true);
  const unloader = new IdleUnloader({
    minutes: async () => 1, busy: () => false, loaded: isEngineLoaded,
    unload: async () => { const release = await holdFreedEngine(); release(); },
    now: (() => { let t = 0; return () => (t += 2 * MIN); })(),
  });
  assert.equal(await unloader.tick(), true);
  assert.equal(isEngineLoaded(), false);
  await engineContextSize(modelPath);
  assert.equal(isEngineLoaded(), true, 'the next use reloads it');
  await disposeEngine();
});
