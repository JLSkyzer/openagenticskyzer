// The microphone, recorded in the page as a 16 kHz mono 16-bit WAV (the format the worker's op transcribe-mic reads, see
// core/audio-chunks.mts::pcmFromWav). Sound is taken by an AudioWorklet, never by MediaRecorder: no codec, no file, and
// the page makes the WAV itself, so the microphone needs no FFmpeg. Everything the browser provides is injected, so the
// recorder is tested with a fake stream and a fake audio context.

export const SAMPLE_RATE = 16000;
export const MAX_SECONDS = 300;

export const MIC_DENIED = 'Le micro est refusé : autorise-le dans les réglages de Windows (Confidentialité › Microphone), puis réessaie.';
export const MIC_ABSENT = 'Aucun micro n’a été trouvé : branche-en un, puis réessaie.';
export const MIC_DEVICE_GONE = 'Le micro choisi dans les réglages est introuvable : rebranche-le, ou choisis un autre micro (Réglages › Perception).';
export const MIC_FAILED = 'Le micro n’a pas pu démarrer';
export const MIC_EMPTY = 'Rien n’a été enregistré.';

/** The worklet's module, a file of the app (renderer-src/public/mic-tap.worklet.js), relative to the page: the policy refuses
 * a worklet made from a blob: URL. It registers the processor 'mic-tap'. */
export const WORKLET_URL = './mic-tap.worklet.js';

export interface AudioNodeLike { connect(next: unknown): unknown; disconnect(): void }
export interface WorkletNodeLike extends AudioNodeLike { port: { onmessage: ((event: { data: Float32Array }) => void) | null } }
export interface AudioContextLike {
  sampleRate: number;
  audioWorklet: { addModule(url: string): Promise<void> };
  destination: unknown;
  createMediaStreamSource(stream: unknown): AudioNodeLike;
  close(): Promise<void>;
}
export interface MicDeps {
  getUserMedia(constraints: { audio: Record<string, unknown> }): Promise<{ getTracks(): Array<{ stop(): void }> }>;
  createContext(): AudioContextLike;
  createWorkletNode(context: AudioContextLike): WorkletNodeLike;
  setTimer(callback: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
}

export interface Recorder {
  /** Ends the recording and gives its WAV. Rejects when nothing was recorded. Releases the microphone either way. */
  stop(): Promise<Uint8Array>;
  /** Ends it, gives nothing, releases the microphone. */
  cancel(): void;
  /** Resolves with the WAV when the maximum length is reached on its own; null if stop() or cancel() came first. */
  readonly limit: Promise<Uint8Array | null>;
}

/** The message shown for a failed getUserMedia: permission, no device, or the rest as it is. */
export function micErrorMessage(error: unknown): string {
  const name = typeof error === 'object' && error !== null && 'name' in error ? String((error as { name: unknown }).name) : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return MIC_DENIED;
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return MIC_ABSENT;
  const detail = error instanceof Error && error.message ? ` : ${error.message}` : '';
  return `${MIC_FAILED}${detail}`;
}

/** Linear resampling of mono samples from `from` Hz to SAMPLE_RATE. The context normally runs at the device's rate. */
export function resample(samples: Float32Array, from: number): Float32Array {
  if (from === SAMPLE_RATE || samples.length === 0) return samples;
  const length = Math.max(1, Math.floor(samples.length * SAMPLE_RATE / from));
  const out = new Float32Array(length);
  const ratio = from / SAMPLE_RATE;
  for (let i = 0; i < length; i++) {
    const at = i * ratio;
    const low = Math.floor(at);
    const high = Math.min(low + 1, samples.length - 1);
    out[i] = samples[low] + (samples[high] - samples[low]) * (at - low);
  }
  return out;
}

/** 16-bit little-endian PCM of float samples in [-1, 1]. */
export function toPcm16(samples: Float32Array): Uint8Array {
  const out = new Uint8Array(samples.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < samples.length; i++) {
    const clipped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, clipped < 0 ? Math.round(clipped * 0x8000) : Math.round(clipped * 0x7fff), true);
  }
  return out;
}

/** A complete WAV (44-byte header, 16 kHz, mono, 16 bits) around the PCM: the same bytes as audio-chunks.mts::wavFromPcm. */
export function wavFrom(pcm: Uint8Array): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const view = new DataView(out.buffer);
  const text = (at: number, value: string) => { for (let i = 0; i < value.length; i++) out[at + i] = value.charCodeAt(i); };
  text(0, 'RIFF'); view.setUint32(4, 36 + pcm.length, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true); view.setUint32(28, SAMPLE_RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

/** The level of a block of samples, 0 to 1 (its peak), for the meter. */
export function levelOf(block: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < block.length; i++) { const v = Math.abs(block[i]); if (v > peak) peak = v; }
  return Math.min(1, peak);
}

/**
 * Starts recording. Rejects with a readable message (micErrorMessage) when the microphone cannot be opened; nothing stays
 * open then. The recording ends by stop(), by cancel(), or by itself at `maxSeconds`. The tracks are released in all three.
 */
export async function recordMic(deps: MicDeps, options: { maxSeconds?: number; onLevel?: (level: number) => void; deviceId?: string | null } = {}): Promise<Recorder> {
  const maxSeconds = Math.min(options.maxSeconds ?? MAX_SECONDS, MAX_SECONDS);
  let stream: Awaited<ReturnType<MicDeps['getUserMedia']>>;
  // A chosen device is demanded as is (exact): if it is gone, the error says so instead of silently using another one.
  const audio: Record<string, unknown> = { channelCount: 1, echoCancellation: true, noiseSuppression: true };
  if (options.deviceId) audio.deviceId = { exact: options.deviceId };
  try { stream = await deps.getUserMedia({ audio }); }
  catch (error) {
    const name = typeof error === 'object' && error !== null && 'name' in error ? String((error as { name: unknown }).name) : '';
    if (options.deviceId && (name === 'OverconstrainedError' || name === 'NotFoundError')) throw new Error(MIC_DEVICE_GONE);
    throw new Error(micErrorMessage(error));
  }

  const blocks: Float32Array[] = [];
  let length = 0;
  let context: AudioContextLike | null = null;
  let node: WorkletNodeLike | null = null;
  let source: AudioNodeLike | null = null;
  let timer: unknown = null;
  let ended = false;
  let finish: (wav: Uint8Array | null) => void = () => {};
  const limit = new Promise<Uint8Array | null>(resolve => { finish = resolve; });

  const release = async () => {
    if (timer !== null) { deps.clearTimer(timer); timer = null; }
    if (node) { node.port.onmessage = null; try { node.disconnect(); } catch { /* already disconnected */ } }
    try { source?.disconnect(); } catch { /* already disconnected */ }
    for (const track of stream.getTracks()) track.stop();
    const closing = context; context = null;
    try { await closing?.close(); } catch { /* closed already */ }
  };

  const wavOfBlocks = (rate: number): Uint8Array | null => {
    if (length === 0) return null;
    const all = new Float32Array(length);
    let at = 0;
    for (const block of blocks) { all.set(block, at); at += block.length; }
    const pcm = toPcm16(resample(all, rate));
    return pcm.length === 0 ? null : wavFrom(pcm);
  };

  // The maximum length reached by itself: the WAV goes to `limit`; an empty one (nothing heard) gives null.
  const autoStop = () => { stop('limit').catch(() => finish(null)); };
  let rate = SAMPLE_RATE;
  try {
    context = deps.createContext();
    rate = context.sampleRate;
    await context.audioWorklet.addModule(WORKLET_URL);
    source = context.createMediaStreamSource(stream);
    node = deps.createWorkletNode(context);
    const maxSamples = maxSeconds * rate;
    node.port.onmessage = event => {
      if (ended) return;
      const block = event.data;
      blocks.push(block);
      length += block.length;
      options.onLevel?.(levelOf(block));
      if (length >= maxSamples) autoStop();
    };
    source.connect(node);
    node.connect(context.destination);
    timer = deps.setTimer(autoStop, maxSeconds * 1000 + 500);
  } catch (error) {
    ended = true;
    await release();
    throw new Error(micErrorMessage(error));
  }

  async function stop(why: 'stop' | 'limit'): Promise<Uint8Array> {
    if (ended) throw new Error(MIC_EMPTY);
    ended = true;
    // The samples are trimmed to the maximum: the last block can run a few milliseconds past it.
    const cap = maxSeconds * rate;
    if (length > cap) { const all = new Float32Array(length); let at = 0; for (const b of blocks) { all.set(b, at); at += b.length; } blocks.length = 0; blocks.push(all.subarray(0, cap)); length = cap; }
    const wav = wavOfBlocks(rate);
    await release();
    if (why === 'limit') finish(wav);
    if (!wav) throw new Error(MIC_EMPTY);
    return wav;
  }

  return {
    stop: () => stop('stop').then(wav => { finish(null); return wav; }, error => { finish(null); throw error; }),
    cancel: () => { if (ended) return; ended = true; finish(null); void release(); },
    limit,
  };
}
