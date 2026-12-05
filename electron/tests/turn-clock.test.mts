import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TurnClock } from '../core/turn-clock.mts';

const stats = (outputTokens: number, generationMs: number) => ({ inputTokens: 10, outputTokens, generationMs });

test('TurnClock: load, read, first thought then first text, stats over two steps', () => {
  let t = 1000;
  const clock = new TurnClock(1000, () => t);
  clock.loadStart();
  t = 36000; clock.loadEnd();
  t = 36100; clock.readStart();
  t = 40000; clock.chunk('thought');
  t = 41200; clock.chunk('text');
  t = 42000; clock.stats(stats(50, 4000));
  t = 43000; clock.readStart(); clock.chunk('text');
  clock.stats(stats(33, 6000));
  t = 13800 + 35000;
  assert.deepEqual(clock.timing(), { loadMs: 35000, readMs: 3900, firstTextMs: 40200, totalMs: 47800, outputTokens: 83, tokensPerSecond: 8.3 });
});

test('TurnClock: a stop during the load has only totalMs; a warm turn has no loadMs', () => {
  let t = 1000;
  const stopped = new TurnClock(1000, () => t);
  stopped.loadStart();
  t = 3500;
  assert.deepEqual(stopped.timing(), { totalMs: 2500 }, 'a load that never ended reports no loadMs, nothing was read');

  t = 0;
  const warm = new TurnClock(0, () => t);
  t = 20; warm.readStart();
  t = 120; warm.chunk('text');
  t = 300;
  const timing = warm.timing();
  assert.deepEqual(timing, { readMs: 100, firstTextMs: 120, totalMs: 300 });
  assert.equal(Object.hasOwn(timing, 'loadMs'), false);
  assert.equal(Object.hasOwn(timing, 'outputTokens'), false, 'no stats came (the scripted provider): no tokens, no rate');
});

test('TurnClock: a second load in the same turn (the chat model reloaded after the perception) is added to loadMs', () => {
  let t = 0;
  const clock = new TurnClock(0, () => t);
  clock.loadStart();
  t = 1000; clock.loadEnd();
  t = 5000; clock.loadStart();
  t = 7500; clock.loadEnd();
  assert.equal(clock.timing().loadMs, 3500, 'both loads, not the time between them');
  // A reload stopped midway adds nothing; the loads that ended stay counted.
  t = 9000; clock.loadStart();
  t = 9900;
  assert.equal(clock.timing().loadMs, 3500);
  // A warm first step, then a reload: that reload alone.
  const reloaded = new TurnClock(0, () => t);
  t = 10_000; reloaded.loadStart();
  t = 12_000; reloaded.loadEnd();
  assert.equal(reloaded.timing().loadMs, 2000);
});

test('TurnClock: a moved piece clears firstTextMs until the next text (ruling S1); a step that wrote nothing in 0 ms gives no rate', () => {
  let t = 0;
  const clock = new TurnClock(0, () => t);
  clock.readStart();
  t = 100; clock.chunk('text');      // the reasoning, streamed as the answer until </think>
  t = 900; clock.chunk('moved');     // </think>: it was reasoning
  t = 950; clock.chunk('thought');
  t = 1000; clock.chunk('text');     // the first word of the real answer
  t = 1500;
  assert.deepEqual(clock.timing(), { readMs: 100, firstTextMs: 1000, totalMs: 1500 });

  const toolOnly = new TurnClock(0, () => 10);
  toolOnly.stats(stats(0, 0));
  assert.deepEqual(toolOnly.timing(), { totalMs: 10, outputTokens: 0 }, 'never a division by 0 (ruling T2-m3)');
  const instant = new TurnClock(0, () => 10);
  instant.stats(stats(5, 0));
  assert.equal(Object.hasOwn(instant.timing(), 'tokensPerSecond'), false, 'no rate when generationMs is 0');
});

test('TurnClock: a movedBack piece (startInThought with no </think>) sets firstTextMs to the step\'s first chunk', () => {
  let t = 0;
  const clock = new TurnClock(0, () => t);
  clock.readStart();
  t = 200; clock.chunk('thought');   // provisional reasoning: no first word yet
  t = 600; clock.chunk('thought');
  assert.equal(Object.hasOwn(clock.timing(), 'firstTextMs'), false);
  t = 900; clock.chunk('movedBack'); // the end: it was the answer all along
  t = 1000;
  assert.deepEqual(clock.timing(), { readMs: 200, firstTextMs: 200, totalMs: 1000 });

  t = 0;
  const twoSteps = new TurnClock(0, () => t);
  twoSteps.readStart();
  t = 100; twoSteps.chunk('thought');
  t = 300; twoSteps.readStart();     // the next step after a tool
  t = 500; twoSteps.chunk('thought');
  t = 800; twoSteps.chunk('movedBack');
  assert.equal(twoSteps.timing().firstTextMs, 500, 'the first chunk of the step given back, not of the turn');
});

// M-b (final review): a reply stopped while (or after) the model reasoned kept its reasoning but lost its duration —
// the engine's accumulator never returned. The clock measures it from the pieces the worker sees.
test('TurnClock.reasoningMs: from the step\'s first thought to its first text; still open at a stop; a moved reasoning from the step\'s first chunk; none given back', () => {
  let now = 0;
  const clock = new TurnClock(0, () => now);
  assert.equal(clock.reasoningMs(), undefined, 'no reasoning, no duration');
  clock.readStart();
  now = 100; clock.chunk('thought');
  now = 400; clock.chunk('thought');
  now = 900;
  assert.equal(clock.reasoningMs(), 800, 'still reasoning at a stop: up to now');
  clock.chunk('text');
  now = 2000;
  assert.equal(clock.reasoningMs(), 800, 'ended by the first text piece');
  clock.readStart(); // a new step starts its own reasoning
  assert.equal(clock.reasoningMs(), undefined);
  now = 3000; clock.chunk('text');
  now = 3500; clock.chunk('moved');
  now = 3700;
  assert.equal(clock.reasoningMs(), 500, 'a bare </think>: from the step’s first chunk to the </think>');
  clock.readStart();
  now = 4000; clock.chunk('thought');
  now = 4200; clock.chunk('movedBack');
  assert.equal(clock.reasoningMs(), undefined, 'given back: it was the answer');
});
