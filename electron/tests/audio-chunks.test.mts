// Cutting sound at silences and WAV wrapping (perception audio, task 3): synthetic signals, nothing real runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatTime, splitAtSilence, wavFromPcm, pcmFromWav, MIC_MAX_SECONDS } from '../core/audio-chunks.mts';

const RATE = 16000;

/** PCM s16le: a constant-level signal, with optional silences given as [fromSecond, toSecond]. */
function pcm(seconds: number, silences: [number, number][] = []): Buffer {
  const buf = Buffer.alloc(Math.round(seconds * RATE) * 2);
  for (let i = 0; i < buf.length / 2; i++) {
    const t = i / RATE;
    const quiet = silences.some(([a, b]) => t >= a && t < b);
    buf.writeInt16LE(quiet ? 0 : (i % 2 === 0 ? 8000 : -8000), i * 2);
  }
  return buf;
}

test('a cut falls inside a silence rather than at the target', () => {
  const cuts = splitAtSilence(pcm(45, [[19.2, 19.5]]));
  assert.equal(cuts.length, 3);
  assert.equal(cuts[0].start, 0);
  assert.ok(cuts[0].end >= 19.2 && cuts[0].end <= 19.5, `first cut ${cuts[0].end}`);
  assert.equal(cuts[1].start, cuts[0].end, 'chunks are contiguous');
  assert.equal(cuts[2].end, 45);
});

test('without any silence the cuts fall at the target length', () => {
  const cuts = splitAtSilence(pcm(45));
  assert.deepEqual(cuts, [{ start: 0, end: 20 }, { start: 20, end: 40 }, { start: 40, end: 45 }]);
});

test('a sound shorter than the target is a single chunk', () => {
  assert.deepEqual(splitAtSilence(pcm(12)), [{ start: 0, end: 12 }]);
});

test('a final chunk shorter than one second is merged with the previous one', () => {
  assert.deepEqual(splitAtSilence(pcm(20.4)), [{ start: 0, end: 20.4 }]);
  const cuts = splitAtSilence(pcm(40.4));
  assert.equal(cuts.at(-1)?.end, 40.4);
  assert.ok(cuts.every((c) => c.end - c.start >= 1));
});

test('empty sound gives no chunk', () => {
  assert.deepEqual(splitAtSilence(Buffer.alloc(0)), []);
});

test('the target and search window can be changed', () => {
  assert.deepEqual(splitAtSilence(pcm(25), { targetSeconds: 10, searchSeconds: 1 }), [
    { start: 0, end: 10 }, { start: 10, end: 20 }, { start: 20, end: 25 },
  ]);
});

test('wavFromPcm writes an exact 16 kHz mono 16-bit header', () => {
  const data = pcm(1);
  const wav = wavFromPcm(data);
  assert.equal(wav.length, 44 + data.length);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(4), 36 + data.length);
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.toString('ascii', 12, 16), 'fmt ');
  assert.equal(wav.readUInt32LE(16), 16);
  assert.equal(wav.readUInt16LE(20), 1, 'PCM');
  assert.equal(wav.readUInt16LE(22), 1, 'one channel');
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt32LE(28), 32000, 'byte rate');
  assert.equal(wav.readUInt16LE(32), 2, 'block align');
  assert.equal(wav.readUInt16LE(34), 16, 'bits');
  assert.equal(wav.toString('ascii', 36, 40), 'data');
  assert.equal(wav.readUInt32LE(40), data.length);
  assert.ok(wav.subarray(44).equals(data));
});

test('formatTime writes mm:ss, and h:mm:ss beyond one hour', () => {
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(61), '01:01');
  assert.equal(formatTime(61.9), '01:01');
  assert.equal(formatTime(3599), '59:59');
  assert.equal(formatTime(3725), '1:02:05');
});

test('pcmFromWav gives back the PCM that wavFromPcm wrapped', () => {
  const sound = pcm(2);
  assert.ok(pcmFromWav(wavFromPcm(sound)).equals(sound));
  assert.equal(pcmFromWav(wavFromPcm(Buffer.alloc(0))).length, 0);
});

test('pcmFromWav refuses anything but a 16 kHz mono 16-bit WAV of the size it announces', () => {
  const good = wavFromPcm(pcm(1));
  const changed = (edit: (b: Buffer) => void) => { const b = Buffer.from(good); edit(b); return b; };
  assert.throws(() => pcmFromWav(Buffer.from('not a wav at all, but long enough to hold a header of 44 bytes....')), /WAV/);
  assert.throws(() => pcmFromWav(good.subarray(0, 30)), /WAV/, 'truncated header');
  assert.throws(() => pcmFromWav(good.subarray(0, good.length - 10)), /WAV/, 'data shorter than announced');
  assert.throws(() => pcmFromWav(Buffer.concat([good, Buffer.alloc(4)])), /WAV/, 'data longer than announced');
  assert.throws(() => pcmFromWav(changed(b => b.writeUInt32LE(44100, 24))), /WAV/, 'sample rate');
  assert.throws(() => pcmFromWav(changed(b => b.writeUInt16LE(2, 22))), /WAV/, 'channels');
  assert.throws(() => pcmFromWav(changed(b => b.writeUInt16LE(8, 34))), /WAV/, 'bit depth');
  assert.throws(() => pcmFromWav(changed(b => b.writeUInt16LE(3, 20))), /WAV/, 'format');
});

test('pcmFromWav refuses a recording longer than the microphone limit', () => {
  const longest = Buffer.alloc(MIC_MAX_SECONDS * RATE * 2);
  assert.equal(pcmFromWav(wavFromPcm(longest)).length, longest.length);
  assert.throws(() => pcmFromWav(wavFromPcm(Buffer.alloc(longest.length + 2))), /trop long|minutes/);
});
