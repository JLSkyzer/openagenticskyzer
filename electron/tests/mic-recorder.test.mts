// The microphone recorder (perception audio, task 7): a fake getUserMedia and a fake audio context, no real device.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SECONDS, MIC_ABSENT, MIC_DENIED, MIC_EMPTY, SAMPLE_RATE, levelOf, micErrorMessage, recordMic, resample, toPcm16, wavFrom, type MicDeps, type WorkletNodeLike } from '../renderer-src/src/audio/mic-recorder.ts';
import { pcmFromWav, wavFromPcm } from '../core/audio-chunks.mts';

/** A fake browser: every track, node and URL it hands out is counted, so a leak shows. */
function fake(options: { rate?: number; denyWith?: { name: string; message?: string }; failModule?: boolean } = {}) {
  const state = { stopped: 0, tracks: 0, closed: 0, revoked: [] as string[], urls: [] as string[], timers: new Map<number, () => void>(), disconnected: 0, node: null as WorkletNodeLike | null };
  let nextTimer = 1;
  const deps: MicDeps = {
    async getUserMedia() {
      if (options.denyWith) throw Object.assign(new Error(options.denyWith.message ?? 'x'), { name: options.denyWith.name });
      state.tracks += 1;
      return { getTracks: () => [{ stop: () => { state.stopped += 1; } }] };
    },
    createContext: () => ({
      sampleRate: options.rate ?? SAMPLE_RATE,
      audioWorklet: { addModule: async () => { if (options.failModule) throw new Error('module refusé'); } },
      destination: {},
      createMediaStreamSource: () => ({ connect: () => ({}), disconnect: () => { state.disconnected += 1; } }),
      close: async () => { state.closed += 1; },
    }),
    createWorkletNode: () => {
      const node: WorkletNodeLike = { connect: () => ({}), disconnect: () => { state.disconnected += 1; }, port: { onmessage: null } };
      state.node = node;
      return node;
    },
    moduleUrl: source => { assert.match(source, /registerProcessor\('mic-tap'/); const url = `blob:fake-${state.urls.length}`; state.urls.push(url); return url; },
    revoke: url => { state.revoked.push(url); },
    setTimer: callback => { const id = nextTimer++; state.timers.set(id, callback); return id; },
    clearTimer: handle => { state.timers.delete(handle as number); },
  };
  // After a stop, a cancel or the limit the worklet's handler is gone: a late block goes nowhere, as in a real page.
  const feed = (samples: Float32Array) => state.node!.port.onmessage?.({ data: samples });
  return { deps, state, feed };
}

const tone = (seconds: number, rate = SAMPLE_RATE, level = 0.5) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => (i % 2 === 0 ? level : -level));
const released = (state: ReturnType<typeof fake>['state']) => state.stopped === state.tracks && state.closed === 1 && state.revoked.length === state.urls.length && state.timers.size === 0;

test('stop gives a WAV the worker reads back: 16 kHz mono 16 bits, the samples as recorded', async () => {
  const { deps, state, feed } = fake();
  const recorder = await recordMic(deps);
  feed(tone(1)); feed(tone(0.5));
  const wav = await recorder.stop();
  const pcm = pcmFromWav(Buffer.from(wav));
  assert.equal(pcm.length, Math.round(1.5 * SAMPLE_RATE) * 2);
  assert.equal(pcm.readInt16LE(0), Math.round(0.5 * 0x7fff));
  assert.equal(pcm.readInt16LE(2), Math.round(-0.5 * 0x8000));
  assert.ok(released(state), JSON.stringify({ ...state, timers: state.timers.size, node: null }));
  assert.equal(await recorder.limit, null, 'a manual stop is not the limit');
});

test('the page\'s WAV is byte for byte the one the engine writes', () => {
  const pcm = Uint8Array.from({ length: 64 }, (_, i) => (i * 7) % 256);
  assert.deepEqual(Buffer.from(wavFrom(pcm)), wavFromPcm(Buffer.from(pcm)));
});

test('a device at 48 kHz is brought down to 16 kHz', async () => {
  const { deps, feed } = fake({ rate: 48000 });
  const recorder = await recordMic(deps);
  feed(tone(2, 48000));
  const pcm = pcmFromWav(Buffer.from(await recorder.stop()));
  assert.equal(pcm.length / 2, 2 * SAMPLE_RATE);
});

test('the sound is trimmed at the maximum length, and the limit promise carries the WAV', async () => {
  const { deps, state, feed } = fake();
  const recorder = await recordMic(deps, { maxSeconds: 2 });
  feed(tone(1.5)); feed(tone(1.5));
  const wav = await recorder.limit;
  assert.ok(wav, 'the limit reached by itself gives the recording');
  assert.equal(pcmFromWav(Buffer.from(wav!)).length / 2, 2 * SAMPLE_RATE, 'cut at 2 s, not 3 s');
  assert.ok(released(state));
  feed(tone(1));
  await assert.rejects(recorder.stop(), new RegExp(MIC_EMPTY), 'stopping after the limit gives nothing more');
});

test('the length can never be asked beyond 5 minutes', async () => {
  const { deps, state } = fake();
  await recordMic(deps, { maxSeconds: 9999 });
  assert.equal(MAX_SECONDS, 300);
  assert.ok([...state.timers.keys()].length === 1);
});

test('the timer is the safety net when the device stops sending sound', async () => {
  const { deps, state } = fake();
  const recorder = await recordMic(deps);
  [...state.timers.values()][0]();
  assert.equal(await recorder.limit, null, 'nothing was heard: no WAV');
  assert.ok(released(state));
});

test('cancel releases the tracks and gives nothing', async () => {
  const { deps, state, feed } = fake();
  const recorder = await recordMic(deps);
  feed(tone(1));
  recorder.cancel();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(released(state), 'tracks stopped, context closed, URL revoked, timer cleared');
  assert.equal(await recorder.limit, null);
  await assert.rejects(recorder.stop(), new RegExp(MIC_EMPTY));
  feed(tone(1)); // a late block after the cancel changes nothing (onmessage is gone): must not throw
});

test('an empty recording is an error, not an empty WAV', async () => {
  const { deps, state } = fake();
  const recorder = await recordMic(deps);
  await assert.rejects(recorder.stop(), new RegExp(MIC_EMPTY));
  assert.ok(released(state));
});

test('the level meter follows the peak of each block', async () => {
  const { deps, feed } = fake();
  const levels: number[] = [];
  await recordMic(deps, { onLevel: level => levels.push(level) });
  feed(tone(0.1, SAMPLE_RATE, 0.25)); feed(tone(0.1, SAMPLE_RATE, 2));
  assert.deepEqual(levels, [0.25, 1]);
  assert.equal(levelOf(new Float32Array(0)), 0);
});

test('a refused permission, no device, or another failure: a readable error, and nothing stays open', async () => {
  const denied = fake({ denyWith: { name: 'NotAllowedError' } });
  await assert.rejects(recordMic(denied.deps), new RegExp(MIC_DENIED.slice(0, 20)));
  const absent = fake({ denyWith: { name: 'NotFoundError' } });
  await assert.rejects(recordMic(absent.deps), new RegExp(MIC_ABSENT.slice(0, 20)));
  const odd = fake({ denyWith: { name: 'AbortError', message: 'périphérique occupé' } });
  await assert.rejects(recordMic(odd.deps), /périphérique occupé/);
  assert.equal(denied.state.tracks + absent.state.tracks + odd.state.tracks, 0);
});

test('a worklet that cannot load releases the microphone already opened', async () => {
  const { deps, state } = fake({ failModule: true });
  await assert.rejects(recordMic(deps), /module refusé/);
  assert.ok(released(state), 'the track opened first is stopped');
});

test('conversions: resample, 16-bit clipping, error messages', () => {
  assert.equal(resample(new Float32Array(48), 48000).length, 16);
  assert.equal(resample(new Float32Array(10), SAMPLE_RATE).length, 10);
  assert.equal(resample(new Float32Array(0), 44100).length, 0);
  const pcm = toPcm16(Float32Array.from([0, 1, -1, 3, -3]));
  const view = new DataView(pcm.buffer);
  assert.deepEqual([0, 1, 2, 3, 4].map(i => view.getInt16(i * 2, true)), [0, 32767, -32768, 32767, -32768]);
  assert.equal(micErrorMessage({ name: 'SecurityError' }), MIC_DENIED);
  assert.match(micErrorMessage(new Error('boom')), /boom/);
});
