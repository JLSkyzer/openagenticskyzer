import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EngineGate, holdEngineFreed } from '../core/engine-gate.mts';

// Lets every pending promise callback run, so a grant that should NOT have happened would have.
const settle = () => new Promise<void>(resolve => setImmediate(resolve));

function track<T>(promise: Promise<T>): { done: () => boolean; promise: Promise<T> } {
  let done = false;
  promise.then(() => { done = true; }, () => { done = true; });
  return { done: () => done, promise };
}

test('two shared holders run together; an exclusive waits until both are released', async () => {
  const gate = new EngineGate();
  const a = await gate.acquireShared();
  const b = await gate.acquireShared();
  assert.deepEqual(gate.state(), { shared: 2, exclusive: 'none' });
  const ex = track(gate.acquireExclusive());
  await settle();
  assert.equal(ex.done(), false);
  assert.deepEqual(gate.state(), { shared: 2, exclusive: 'waiting' });
  a();
  await settle();
  assert.equal(ex.done(), false, 'one shared holder is still there');
  b();
  const release = await ex.promise;
  assert.deepEqual(gate.state(), { shared: 0, exclusive: 'held' });
  release();
  assert.deepEqual(gate.state(), { shared: 0, exclusive: 'none' });
});

test('a shared request made while an exclusive waits runs only after that exclusive is released', async () => {
  const gate = new EngineGate();
  const first = await gate.acquireShared();
  const ex = track(gate.acquireExclusive());
  const late = track(gate.acquireShared());
  await settle();
  assert.equal(ex.done(), false);
  assert.equal(late.done(), false, 'no new shared while an exclusive waits');
  first();
  const exRelease = await ex.promise;
  await settle();
  assert.equal(late.done(), false, 'no shared while the exclusive is held');
  exRelease();
  const lateRelease = await late.promise;
  assert.deepEqual(gate.state(), { shared: 1, exclusive: 'none' });
  lateRelease();
});

test('two exclusives run one after the other, in call order', async () => {
  const gate = new EngineGate();
  const order: string[] = [];
  const holder = await gate.acquireShared();
  const one = gate.acquireExclusive().then(release => { order.push('one'); return release; });
  const two = gate.acquireExclusive().then(release => { order.push('two'); return release; });
  holder();
  const releaseOne = await one;
  await settle();
  assert.deepEqual(order, ['one'], 'the second exclusive waits for the first');
  releaseOne();
  const releaseTwo = await two;
  assert.deepEqual(order, ['one', 'two']);
  releaseTwo();
  assert.deepEqual(gate.state(), { shared: 0, exclusive: 'none' });
});

test('a stopped shared waiter rejects with the signal reason, never gets the gate, and the gate stays usable', async () => {
  const gate = new EngineGate();
  const exRelease = await gate.acquireExclusive();
  const controller = new AbortController();
  const waiter = gate.acquireShared(controller.signal);
  const reason = new Error('stopped');
  controller.abort(reason);
  await assert.rejects(waiter, error => error === reason);
  exRelease();
  await settle();
  assert.deepEqual(gate.state(), { shared: 0, exclusive: 'none' }, 'the stopped waiter left no trace');
  await assert.rejects(gate.acquireShared(AbortSignal.abort(reason)), error => error === reason, 'an already stopped signal rejects at once');
  assert.deepEqual(gate.state(), { shared: 0, exclusive: 'none' });
  const again = await gate.acquireExclusive();
  assert.deepEqual(gate.state(), { shared: 0, exclusive: 'held' });
  again();
  assert.deepEqual(gate.state(), { shared: 0, exclusive: 'none' });
});

test('a stopped exclusive waiter lets the waiting shared requests through', async () => {
  const gate = new EngineGate();
  const holder = await gate.acquireShared();
  const controller = new AbortController();
  const ex = gate.acquireExclusive(controller.signal);
  const late = track(gate.acquireShared());
  await settle();
  assert.equal(late.done(), false);
  controller.abort(new Error('stopped'));
  await assert.rejects(ex, /stopped/);
  const lateRelease = await late.promise;
  assert.deepEqual(gate.state(), { shared: 2, exclusive: 'none' });
  holder();
  lateRelease();
  assert.deepEqual(gate.state(), { shared: 0, exclusive: 'none' });
});

test('shared(run) releases when run throws', async () => {
  const gate = new EngineGate();
  await assert.rejects(gate.shared(async () => {
    assert.deepEqual(gate.state(), { shared: 1, exclusive: 'none' });
    throw new Error('boom');
  }), /boom/);
  assert.deepEqual(gate.state(), { shared: 0, exclusive: 'none' });
  assert.equal(await gate.shared(async () => 42), 42);
  assert.deepEqual(gate.state(), { shared: 0, exclusive: 'none' });
});

test('holdEngineFreed calls idle then dispose, in that order, while holding the exclusive; a dispose that throws leaves the gate free', async () => {
  const gate = new EngineGate();
  const calls: string[] = [];
  const release = await holdEngineFreed({
    gate,
    idle: async () => { calls.push(`idle:${gate.state().exclusive}`); },
    dispose: async () => { calls.push(`dispose:${gate.state().exclusive}`); },
  });
  assert.deepEqual(calls, ['idle:held', 'dispose:held']);
  assert.deepEqual(gate.state(), { shared: 0, exclusive: 'held' }, 'still held until the caller releases');
  release();
  assert.deepEqual(gate.state(), { shared: 0, exclusive: 'none' });

  await assert.rejects(holdEngineFreed({ gate, idle: async () => undefined, dispose: async () => { throw new Error('dispose failed'); } }), /dispose failed/);
  assert.deepEqual(gate.state(), { shared: 0, exclusive: 'none' });

  const controller = new AbortController();
  const reason = new Error('stopped');
  const stopped = holdEngineFreed({ gate, idle: () => new Promise(() => undefined), dispose: async () => { calls.push('never'); } }, controller.signal);
  await settle();
  assert.deepEqual(gate.state(), { shared: 0, exclusive: 'held' });
  controller.abort(reason);
  await assert.rejects(stopped, error => error === reason);
  assert.deepEqual(gate.state(), { shared: 0, exclusive: 'none' }, 'a stop during idle gives the exclusive back');
  assert.equal(calls.includes('never'), false);
});

test('releasing twice changes nothing', async () => {
  const gate = new EngineGate();
  const a = await gate.acquireShared();
  const b = await gate.acquireShared();
  a();
  a();
  assert.deepEqual(gate.state(), { shared: 1, exclusive: 'none' }, 'the second release of a did not release b');
  const ex = track(gate.acquireExclusive());
  await settle();
  assert.equal(ex.done(), false);
  b();
  const exRelease = await ex.promise;
  exRelease();
  exRelease();
  assert.deepEqual(gate.state(), { shared: 0, exclusive: 'none' });
});
