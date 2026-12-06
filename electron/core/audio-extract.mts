// Reading the sound of an audio or video file through the pinned FFmpeg (perception audio, task 2).
// FFmpeg is started by the app with arguments the app builds, never by the file: the file path is passed after `-i`
// and nothing else comes from it. The output (16 kHz mono signed 16-bit PCM) is read from a pipe with a size cap,
// a time limit and an abort signal; the whole process tree is killed when any of them trips.
import { spawn, spawnSync } from 'node:child_process';
import { isAbsolute, resolve } from 'node:path';
import { tmpdir } from 'node:os';

export const MAX_RANGE_SECONDS = 600;
export const SAMPLE_RATE = 16_000;
export const MAX_PCM_BYTES = MAX_RANGE_SECONDS * SAMPLE_RATE * 2 + 1;
export const EXTRACT_TIMEOUT_MS = 120_000;

export const NO_AUDIO_TRACK = 'Ce fichier ne contient aucun son exploitable.';
export const EXTRACT_FAILED = (code: number | null) => `Lecture du son impossible (code de sortie ${code ?? 'inconnu'}).`;
export const EXTRACT_TOO_LONG = `Le son demandé dépasse ${MAX_RANGE_SECONDS / 60} minutes : demande une plage plus courte.`;
export const EXTRACT_TIMED_OUT = 'La lecture du son a pris trop de temps : elle a été arrêtée.';
export const FILE_REFUSED = 'Fichier refusé : il faut un chemin absolu vers un fichier, sans adresse ni protocole.';

export interface ExtractDeps {
  /** The ffmpeg program to run (an installed one, or under test a fake script run by node). */
  command: string;
  /** Arguments put before the ones built here (the fake's script path under test; empty for the real program). */
  prefixArgs?: string[];
  timeoutMs?: number;
}

/** Only a plain absolute path: no `scheme:` other than a drive letter, no pipe, no `-`-leading name. */
export function checkMediaPath(file: string): string {
  const ok = typeof file === 'string' && file.length > 0 && file.length <= 4096 && !file.includes('\0')
    && isAbsolute(file) && !/^[a-z][a-z0-9+.-]+:/i.test(file) && !file.startsWith('\\\\') && !file.startsWith('//');
  if (!ok) throw new Error(FILE_REFUSED);
  return resolve(file);
}

export function ffmpegArgs(p: { file: string; start: number; duration: number }): string[] {
  const file = checkMediaPath(p.file);
  const start = Number.isFinite(p.start) && p.start >= 0 ? p.start : 0;
  const duration = Math.min(Number.isFinite(p.duration) && p.duration > 0 ? p.duration : MAX_RANGE_SECONDS, MAX_RANGE_SECONDS);
  return ['-nostdin', '-hide_banner', '-v', 'error', '-protocol_whitelist', 'file', '-ss', String(start), '-t', String(duration),
    '-i', file, '-vn', '-map', '0:a:0', '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 's16le', 'pipe:1'];
}

export function killTree(pid: number | undefined): void {
  if (pid === undefined) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  else try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ }
}

export const PROBE_FAILED = 'La durée de ce fichier n’a pas pu être lue : le fichier est peut-être abîmé ou ce n’est pas un son ni une vidéo.';
const PROBE_MAX_BYTES = 1024;

/** The fixed arguments of ffprobe: the path after `-i`, like ffmpeg's. */
export function ffprobeArgs(file: string): string[] {
  return ['-v', 'error', '-protocol_whitelist', 'file', '-show_entries', 'format=duration', '-of', 'csv=p=0', '-i', checkMediaPath(file)];
}

/** The media's length in seconds, by ffprobe (`deps.command`). Bounded like the extraction; never repeats ffprobe's own text. */
export function probeDuration(file: string, deps: ExtractDeps, signal?: AbortSignal): Promise<number> {
  return new Promise((resolveDuration, reject) => {
    let args: string[];
    try { args = ffprobeArgs(file); } catch (error) { reject(error); return; }
    if (signal?.aborted) { reject(signal.reason ?? new DOMException('Lecture annulée.', 'AbortError')); return; }
    const child = spawn(deps.command, [...(deps.prefixArgs ?? []), ...args], { cwd: tmpdir(), windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    let settled = false;
    const finish = (error: Error | null, seconds?: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (error) { killTree(child.pid); reject(error); } else resolveDuration(seconds!);
    };
    const onAbort = () => finish(signal?.reason instanceof Error ? signal.reason : new DOMException('Lecture annulée.', 'AbortError'));
    const timer = setTimeout(() => finish(new Error(EXTRACT_TIMED_OUT)), deps.timeoutMs ?? EXTRACT_TIMEOUT_MS);
    signal?.addEventListener('abort', onAbort, { once: true });
    child.stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString('utf8');
      if (out.length > PROBE_MAX_BYTES) finish(new Error(PROBE_FAILED));
    });
    child.on('error', () => finish(new Error(PROBE_FAILED)));
    child.on('close', code => {
      const seconds = Number.parseFloat(out.trim());
      if (code !== 0 || !Number.isFinite(seconds) || seconds <= 0) { finish(new Error(PROBE_FAILED)); return; }
      finish(null, seconds);
    });
  });
}

/** PCM s16le 16 kHz mono of [start, start + duration). Rejects with a plain message, never with FFmpeg's own text. */
export function extractPcm(file: string, range: { start: number; duration: number }, deps: ExtractDeps, signal?: AbortSignal): Promise<Buffer> {
  return new Promise((resolvePcm, reject) => {
    let args: string[];
    try { args = ffmpegArgs({ file, ...range }); } catch (error) { reject(error); return; }
    if (signal?.aborted) { reject(signal.reason ?? new DOMException('Lecture annulée.', 'AbortError')); return; }
    const child = spawn(deps.command, [...(deps.prefixArgs ?? []), ...args], { cwd: tmpdir(), windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    // FFmpeg's own text is only read to recognise "no audio stream"; it is never passed on.
    let errors = '';
    child.stderr.on('data', (chunk: Buffer) => { if (errors.length < 4096) errors += chunk.toString('utf8'); });
    const chunks: Buffer[] = [];
    let bytes = 0;
    let settled = false;
    const finish = (error: Error | null, pcm?: Buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (error) { killTree(child.pid); reject(error); } else resolvePcm(pcm!);
    };
    const onAbort = () => finish(signal?.reason instanceof Error ? signal.reason : new DOMException('Lecture annulée.', 'AbortError'));
    const timer = setTimeout(() => finish(new Error(EXTRACT_TIMED_OUT)), deps.timeoutMs ?? EXTRACT_TIMEOUT_MS);
    signal?.addEventListener('abort', onAbort, { once: true });
    child.stdout.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > MAX_PCM_BYTES) { finish(new Error(EXTRACT_TOO_LONG)); return; }
      chunks.push(chunk);
    });
    child.on('error', () => finish(new Error(EXTRACT_FAILED(null))));
    child.on('close', code => {
      if (code !== 0) { finish(new Error(/matches no streams/i.test(errors) ? NO_AUDIO_TRACK : EXTRACT_FAILED(code))); return; }
      if (bytes < 2) { finish(new Error(NO_AUDIO_TRACK)); return; }
      finish(null, Buffer.concat(chunks));
    });
  });
}
