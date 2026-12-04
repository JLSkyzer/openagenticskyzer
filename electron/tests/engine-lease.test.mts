// (contrôleur) Real node-llama-cpp with stories260K, like tests/local-engine.test.mts: the engine's gate around real
// generations and a real unload. Heavy (a real model load): run under the shared machine lock only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { completeLocal, disposeEngine, holdFreedEngine, localProvider, nativeLoadCount, warmModelPath, engineGate } from '../core/local-engine.mts';

const modelPath = fileURLToPath(new URL('./fixtures/stories260K.gguf', import.meta.url));
const settle = () => new Promise<void>(resolve => setImmediate(resolve));

function track<T>(promise: Promise<T>): { done: () => boolean; promise: Promise<T> } {
  let done = false;
  promise.then(() => { done = true; }, () => { done = true; });
  return { done: () => done, promise };
}

/** Resolves on the first streamed chunk: the generation is then really running. */
function firstChunk(): { onDelta: (text: string) => void; started: Promise<void> } {
  let started!: () => void;
  const promise = new Promise<void>(resolve => { started = resolve; });
  return { onDelta: () => started(), started: promise };
}

test('a generation in progress delays holdFreedEngine until it ends; a completeLocal asked while held waits, then reloads the model (nativeLoadCount + 1) and answers', { timeout: 120000 }, async t => {
  t.after(() => disposeEngine());
  const first = firstChunk();
  const generation = track(completeLocal({ modelPath, messages: [{ role: 'user', content: 'Once upon a time' }], maxTokens: 200, onDelta: first.onDelta }));
  await first.started;
  const hold = track(holdFreedEngine());
  await settle();
  assert.equal(generation.done(), false, 'the generation still runs');
  assert.equal(hold.done(), false, 'the hold waits for the generation');
  await generation.promise;
  const release = await hold.promise;
  assert.equal(warmModelPath(), null, 'the model is unloaded while held');
  assert.deepEqual(engineGate.state(), { shared: 0, exclusive: 'held' });

  const loadsBefore = nativeLoadCount();
  const waiting = track(completeLocal({ modelPath, messages: [{ role: 'user', content: 'Hi' }], maxTokens: 4 }));
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(waiting.done(), false, 'a completeLocal waits while the engine is held');
  assert.equal(nativeLoadCount(), loadsBefore, 'nothing loaded while held');
  release();
  const message = await waiting.promise;
  assert.equal(message.role, 'assistant');
  assert.equal(nativeLoadCount(), loadsBefore + 1, 'the model was loaded again after the release');
  assert.deepEqual(engineGate.state(), { shared: 0, exclusive: 'none' });
});

test('two providers on the same model: one generates, holdFreedEngine waits for it, the other\'s next complete waits for the release and succeeds', { timeout: 120000 }, async t => {
  t.after(() => disposeEngine());
  const one = localProvider(modelPath);
  const two = localProvider(modelPath);
  await two.complete({ messages: [{ role: 'user', content: 'Hi' }], maxTokens: 4 });
  const first = firstChunk();
  const generation = track(one.complete({ messages: [{ role: 'user', content: 'Once upon a time' }], maxTokens: 200, onDelta: first.onDelta }));
  await first.started;
  const hold = track(holdFreedEngine());
  await settle();
  assert.equal(hold.done(), false, 'the hold waits for the other folder\'s generation');
  const next = track(two.complete({ messages: [{ role: 'user', content: 'Hi again' }], maxTokens: 4 }));
  await generation.promise;
  const release = await hold.promise;
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(next.done(), false, 'a complete asked after the hold waits for its release');
  assert.equal(warmModelPath(), null);
  release();
  const message = await next.promise;
  assert.equal(message.role, 'assistant');
  assert.equal(warmModelPath(), modelPath);
});
