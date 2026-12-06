// Cutting 16 kHz mono PCM into slices at silences, and wrapping PCM as WAV (perception audio, task 3).
// Pure functions: no file, no process.

const RATE = 16000;
const BYTES_PER_SAMPLE = 2;
const WINDOW = RATE / 10; // 100 ms energy window
const STEP = WINDOW / 2;
const MIN_LAST_SECONDS = 1;

export interface Slice { start: number; end: number }
export interface SplitOptions { targetSeconds?: number; searchSeconds?: number }

/** Sum of squares of the samples in [from, from + WINDOW). */
function energy(pcm: Buffer, from: number): number {
  let sum = 0;
  for (let i = from; i < from + WINDOW; i++) {
    const s = pcm.readInt16LE(i * BYTES_PER_SAMPLE);
    sum += s * s;
  }
  return sum;
}

/**
 * Where to cut near `target` (in samples): the middle of the quietest 100 ms windows within ±search.
 * Ties (a long silence, or a flat signal) resolve to the median one, so a silence is cut in its middle.
 */
function quietestCut(pcm: Buffer, target: number, search: number, floor: number, ceil: number): number {
  const lo = Math.max(floor, target - search);
  const hi = Math.min(ceil - WINDOW, target + search - WINDOW);
  if (hi < lo) return target;
  let best = Infinity;
  let starts: number[] = [];
  for (let s = lo; s <= hi; s += STEP) {
    const e = energy(pcm, s);
    if (e < best) { best = e; starts = [s]; } else if (e === best) starts.push(s);
  }
  return starts[Math.floor((starts.length - 1) / 2)] + WINDOW / 2;
}

/** Slices (in seconds) of about `targetSeconds`, cut at the quietest point within ±`searchSeconds`. */
export function splitAtSilence(pcm: Buffer, opts: SplitOptions = {}): Slice[] {
  const total = Math.floor(pcm.length / BYTES_PER_SAMPLE);
  if (total === 0) return [];
  const target = Math.round((opts.targetSeconds ?? 20) * RATE);
  const search = Math.round((opts.searchSeconds ?? 3) * RATE);
  const minLast = MIN_LAST_SECONDS * RATE;
  const cuts: number[] = [0];
  // A remainder under one second is not worth a slice of its own: it stays in the last slice.
  while (total - cuts[cuts.length - 1] > target + minLast) {
    const from = cuts[cuts.length - 1];
    const cut = quietestCut(pcm, from + target, search, from + minLast, total - minLast);
    cuts.push(Math.min(Math.max(cut, from + 1), total));
  }
  cuts.push(total);
  const slices: Slice[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) slices.push({ start: cuts[i] / RATE, end: cuts[i + 1] / RATE });
  return slices;
}

/** A complete WAV file (RIFF header, 16 kHz, mono, 16 bits) around the PCM. */
export function wavFromPcm(pcm: Buffer): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * BYTES_PER_SAMPLE, 28);
  header.writeUInt16LE(BYTES_PER_SAMPLE, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** The longest microphone recording kept (the page stops at this length too). */
export const MIC_MAX_SECONDS = 300;
export const BAD_WAV = 'enregistrement illisible : ce n’est pas un WAV 16 kHz mono 16 bits';
export const MIC_TOO_LONG = 'enregistrement trop long : 5 minutes au plus';

/** The PCM inside a WAV made by wavFromPcm (the microphone's). Strict on purpose: the 44-byte header of 16 kHz mono 16-bit
 * PCM, and a data size that is the file's rest exactly. Anything else is refused, never guessed at. */
export function pcmFromWav(wav: Buffer): Buffer {
  if (wav.length < 44) throw new Error(BAD_WAV);
  const ok = wav.toString('ascii', 0, 4) === 'RIFF' && wav.toString('ascii', 8, 12) === 'WAVE'
    && wav.toString('ascii', 12, 16) === 'fmt ' && wav.readUInt32LE(16) === 16
    && wav.readUInt16LE(20) === 1 && wav.readUInt16LE(22) === 1
    && wav.readUInt32LE(24) === RATE && wav.readUInt16LE(34) === 16
    && wav.toString('ascii', 36, 40) === 'data'
    && wav.readUInt32LE(40) === wav.length - 44 && wav.readUInt32LE(4) === wav.length - 8;
  if (!ok) throw new Error(BAD_WAV);
  if (wav.length - 44 > MIC_MAX_SECONDS * RATE * BYTES_PER_SAMPLE) throw new Error(MIC_TOO_LONG);
  return wav.subarray(44);
}

/** `mm:ss`, or `h:mm:ss` from one hour on. */
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
