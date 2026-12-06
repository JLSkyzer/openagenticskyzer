// Still pictures of a video through the pinned FFmpeg (perception video). Same discipline as core/audio-extract.mts: the
// app builds the arguments, the file path comes after `-i` and nothing else comes from the file; the output is read from
// a pipe with a size cap, a time limit and an abort signal.
import { spawn } from 'node:child_process';
import { lstat, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { relative, sep } from 'node:path';
import type { AgentTool } from './agent.mts';
import { checkMediaPath, EXTRACT_TIMED_OUT, killTree, type ExtractDeps } from './audio-extract.mts';
import { formatTime } from './audio-chunks.mts';
import { isSensitiveFile } from './file-filter.mts';
import { isVideoName } from './media-types.mts';
import { projectPathGuard } from './path-guard.mts';
import { notSeen, wireReport } from './perception-report.mts';
import { imageFromBytes, VOIR_LIMIT_REACHED, VOIR_SWAP_LIMIT, type PerceptionSession } from './perception.mts';
import { defineTool } from './tool-kit.mts';

export const MAX_FRAME_BYTES = 8 * 1024 * 1024;
export const FRAME_SIDE = 1280;
export const MAX_FRAMES = 6;
export const DEFAULT_FRAMES = 4;
export const NO_VIDEO_TRACK = 'Ce fichier ne contient aucune image : c’est un son, pas une vidéo.';
export const FRAME_FAILED = (code: number | null) => `Lecture de l’image impossible (code de sortie ${code ?? 'inconnu'}).`;
export const FRAME_PAST_END = 'Il n’y a pas d’image à cet instant : il est après la fin de la vidéo.';

/** One JPEG of the video at `at` seconds, its longest side at most FRAME_SIDE. The path comes after `-i`. */
export function frameArgs(p: { file: string; at: number }): string[] {
  const file = checkMediaPath(p.file);
  const at = Number.isFinite(p.at) && p.at >= 0 ? p.at : 0;
  return ['-nostdin', '-hide_banner', '-v', 'error', '-protocol_whitelist', 'file', '-ss', String(at), '-i', file,
    '-an', '-map', '0:v:0', '-frames:v', '1', '-vf', `scale='min(${FRAME_SIDE},iw)':'min(${FRAME_SIDE},ih)':force_original_aspect_ratio=decrease`,
    '-q:v', '4', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'];
}

/**
 * The seconds at which to look: `count` points spread over the video, each in the middle of its share (a video's first
 * and last frames are often black). `count` is kept between 1 and MAX_FRAMES; a very short video gets one frame per
 * second at most.
 */
export function frameTimes(duration: number, count: number = DEFAULT_FRAMES): number[] {
  if (!Number.isFinite(duration) || duration <= 0) return [0];
  const wanted = Math.max(1, Math.min(MAX_FRAMES, Math.floor(Number.isFinite(count) ? count : DEFAULT_FRAMES)));
  const n = Math.max(1, Math.min(wanted, Math.ceil(duration)));
  return Array.from({ length: n }, (_, i) => Math.round(((i + 0.5) / n) * duration * 10) / 10);
}

/** A JPEG of the video at `at`. Rejects with a plain message, never with FFmpeg's own text. */
export function extractFrame(file: string, at: number, deps: ExtractDeps, signal?: AbortSignal): Promise<Buffer> {
  return new Promise((resolveFrame, reject) => {
    let args: string[];
    try { args = frameArgs({ file, at }); } catch (error) { reject(error); return; }
    if (signal?.aborted) { reject(signal.reason ?? new DOMException('Lecture annulée.', 'AbortError')); return; }
    const child = spawn(deps.command, [...(deps.prefixArgs ?? []), ...args], { cwd: tmpdir(), windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let errors = '';
    child.stderr.on('data', (chunk: Buffer) => { if (errors.length < 4096) errors += chunk.toString('utf8'); });
    const chunks: Buffer[] = [];
    let bytes = 0;
    let settled = false;
    const finish = (error: Error | null, frame?: Buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (error) { killTree(child.pid); reject(error); } else resolveFrame(frame!);
    };
    const onAbort = () => finish(signal?.reason instanceof Error ? signal.reason : new DOMException('Lecture annulée.', 'AbortError'));
    const timer = setTimeout(() => finish(new Error(EXTRACT_TIMED_OUT)), deps.timeoutMs ?? 60_000);
    signal?.addEventListener('abort', onAbort, { once: true });
    child.stdout.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > MAX_FRAME_BYTES) { finish(new Error(FRAME_FAILED(null))); return; }
      chunks.push(chunk);
    });
    child.on('error', () => finish(new Error(FRAME_FAILED(null))));
    child.on('close', code => {
      // Real ffmpeg (n9.1) exits with -22 (EINVAL, shown unsigned) when `-ss` is past the end: that is "after the end".
      if (code !== 0) { finish(new Error(/matches no streams/i.test(errors) ? NO_VIDEO_TRACK : code === 4294967274 || code === -22 ? FRAME_PAST_END : FRAME_FAILED(code))); return; }
      // Nothing written with a clean exit: the instant is past the end.
      if (bytes < 4) { finish(new Error(FRAME_PAST_END)); return; }
      finish(null, Buffer.concat(chunks));
    });
  });
}

// ── The `look_at_video` tool ───────────────────────────────────────────────────────────────────────────────────────

const SECRET_REFUSED = 'Fichier secret (clé ou identifiants) : lecture et modification refusées';
const NOT_VIDEO = 'Format non pris en charge (mp4, mkv, webm, mov, avi)';
const NOT_A_FILE = 'Ce n’est pas un fichier régulier';
const AT_AFTER_END = 'l’instant demandé est après la fin de la vidéo';
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * `look_at_video`: a few still pictures of a video, each looked at by the perception model (the same one as
 * `look_at_image`), put together as lines `[mm:ss] what is seen`. With `at` it looks at that instant only; without, at
 * `frames` instants spread over the video. The sound is not heard here: `listen_to_audio` does that. The file is a video
 * attached to the conversation (by name) or of the project, read with the guards of the file tools.
 */
export function videoTool(p: {
  session: () => PerceptionSession; folder: string; ignoredPatterns: string;
  attachedMedia: (name: string) => string | null; context: () => string;
  duration(file: string, signal: AbortSignal): Promise<number>;
  frame(file: string, at: number, signal: AbortSignal): Promise<Buffer>;
}): AgentTool {
  let looks = 0;
  let guard: Promise<{ root: string; guard: ReturnType<typeof projectPathGuard> }> | null = null;
  const projectGuard = () => (guard ??= realpath(p.folder).then(root => ({ root, guard: projectPathGuard(root, p.ignoredPatterns) })));

  const projectVideo = async (path: string): Promise<string> => {
    const { root, guard: { blocked, typedPath, safePath } } = await projectGuard();
    const file = await safePath(path);
    if (isSensitiveFile(typedPath(path))) throw new Error(SECRET_REFUSED);
    const onDisk = await realpath(file);
    if (blocked(relative(root, onDisk))) throw new Error('Fichier ignoré ou protégé');
    if (isSensitiveFile(onDisk)) throw new Error(SECRET_REFUSED);
    if (!isVideoName(onDisk)) throw new Error(NOT_VIDEO);
    if (!(await lstat(onDisk)).isFile()) throw new Error(NOT_A_FILE);
    return onDisk;
  };

  return defineTool({
    name: 'look_at_video',
    description: 'Regarder quelques images d’une vidéo jointe à la conversation ou du projet : un modèle de perception local décrit chaque image (rapport indicatif, horodaté). Sans « at », des images réparties sur toute la vidéo ; avec « at », cet instant précis. Le son s’écoute avec listen_to_audio.',
    category: 'read',
    properties: {
      file: { type: 'string', maxLength: 500, description: 'nom d’une vidéo jointe, ou chemin d’une vidéo du projet' },
      question: { type: 'string', maxLength: 1000, description: 'ce que tu cherches dans les images (facultatif)' },
      at: { type: 'integer', minimum: 1, maximum: 86_400, description: 'seconde précise à regarder (facultatif : sinon des images réparties sur la vidéo)' },
      frames: { type: 'integer', minimum: 1, maximum: MAX_FRAMES, description: `nombre d’images réparties sur la vidéo (${DEFAULT_FRAMES} par défaut, ${MAX_FRAMES} au plus)` },
    },
    required: ['file'],
    execute: async (args, signal) => {
      const wanted = args.file as string;
      const attached = p.attachedMedia(wanted);
      const path = attached ?? await projectVideo(wanted);
      if (!isVideoName(path)) throw new Error(NOT_VIDEO);
      const shown = attached ? wanted : relative((await projectGuard()).root, path).split(sep).join('/');
      const session = p.session();
      if (session.swapped && looks >= VOIR_SWAP_LIMIT) return VOIR_LIMIT_REACHED;
      const total = await p.duration(path, signal);
      let times: number[];
      if (typeof args.at === 'number') {
        if (args.at >= total) throw new Error(AT_AFTER_END);
        times = [args.at];
      } else times = frameTimes(total, typeof args.frames === 'number' ? args.frames : DEFAULT_FRAMES);
      // When looking has to take the chat model's place in memory, a turn has a limited number of looks.
      if (session.swapped) times = times.slice(0, Math.max(0, VOIR_SWAP_LIMIT - looks));
      const question = typeof args.question === 'string' && args.question.trim() ? args.question.trim() : 'Décris ce qu’on voit.';
      const lines: string[] = [];
      let model: { id: string; name: string } | null = null;
      let failure: string | null = null;
      let durationMs = 0;
      for (const at of times) {
        signal.throwIfAborted();
        let jpeg: Buffer;
        try { jpeg = await p.frame(path, at, signal); } catch (error) {
          if (signal.aborted) throw error;
          lines.push(`[${formatTime(at)}] (image illisible : ${oneLine(error instanceof Error ? error.message : String(error))})`);
          continue;
        }
        looks += 1;
        const name = `${shown} à ${formatTime(at)}`;
        const image = imageFromBytes(`${name}.jpg`, jpeg);
        const report = await session.ask(image, `${question} (image prise à ${formatTime(at)} d’une vidéo de ${formatTime(total)})`, p.context(), { kind: 'attachment', name, sha256: image.sha256 });
        model = report.model;
        durationMs += report.durationMs;
        if (report.status === 'ok') lines.push(`[${formatTime(at)}] ${oneLine(report.text)}`);
        else { failure ??= report.text; lines.push(`[${formatTime(at)}] (image non vue : ${oneLine(report.text)})`); }
      }
      if (!model || lines.every(line => line.includes('(image '))) return notSeen(shown, failure ?? 'aucune image de la vidéo n’a pu être lue');
      const report = { source: { kind: 'file' as const, path: shown }, model, question, status: 'ok' as const, text: lines.join('\n'), durationMs };
      return { content: wireReport(report), saved: { perception: report } };
    },
  });
}
