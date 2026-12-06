// Still pictures of a video (perception video): the fake ffmpeg stands in, the tool runs on real project files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_FRAMES, FRAME_PAST_END, MAX_FRAMES, extractFrame, frameArgs, frameTimes, videoTool, FRAME_FAILED,
} from '../core/video-frames.mts';
import { probeDuration, FILE_REFUSED } from '../core/audio-extract.mts';
import type { PerceptionSession } from '../core/perception.mts';
import { isVideoName } from '../core/media-types.mts';
import { removeAtEnd } from './teardown.mts';

const FAKE = fileURLToPath(new URL('./support/fake-ffmpeg.mjs', import.meta.url));
const deps = { command: process.execPath, prefixArgs: [FAKE] };
const FILE = resolve(tmpdir(), 'clip.mp4');
const env = (mode: string, duration = '12.5') => { process.env.FAKE_FFMPEG_MODE = mode; process.env.FAKE_FFPROBE_OUT = duration; delete process.env.FAKE_FFMPEG_ARGS_FILE; };

test('the frame arguments are the fixed ones, with the path after -i; a hostile path is refused', () => {
  const args = frameArgs({ file: FILE, at: 7 });
  assert.equal(args[args.indexOf('-i') + 1], resolve(FILE));
  assert.deepEqual(args.slice(0, 12), ['-nostdin', '-hide_banner', '-v', 'error', '-protocol_whitelist', 'file', '-ss', '7', '-i', resolve(FILE), '-an', '-map']);
  assert.ok(args.includes('-frames:v') && args.includes('pipe:1'));
  for (const bad of ['-i', 'a.mp4', 'http://x.invalid/a.mp4', 'concat:a|b']) assert.throws(() => frameArgs({ file: bad, at: 0 }), { message: FILE_REFUSED }, bad);
});

test('the instants are spread over the video, in the middle of their shares, and bounded', () => {
  assert.deepEqual(frameTimes(100, 4), [12.5, 37.5, 62.5, 87.5]);
  assert.equal(frameTimes(100).length, DEFAULT_FRAMES);
  assert.equal(frameTimes(1000, 99).length, MAX_FRAMES);
  assert.equal(frameTimes(1000, 0).length, 1);
  assert.deepEqual(frameTimes(2, 6).length, 2, 'a 2 s video gets at most one frame per second');
  assert.deepEqual(frameTimes(Number.NaN), [0]);
});

test('video names are told from sound-only names', () => {
  assert.ok(isVideoName('a.MP4') && isVideoName('a.mkv') && !isVideoName('a.mp3') && !isVideoName('a.wav'));
});

test('a frame comes back as a JPEG; past the end, and failures, are said plainly', async () => {
  env('ok');
  const frame = await extractFrame(FILE, 3, deps);
  assert.equal(frame[0], 0xff);
  assert.equal(frame[1], 0xd8);
  await assert.rejects(extractFrame(FILE, 99, deps), { message: FRAME_PAST_END });
  env('fail');
  await assert.rejects(extractFrame(FILE, 1, deps), (error: Error) => error.message === FRAME_FAILED(1) && !error.message.includes('secret'));
  env('ok');
});

interface Ask { name: string; question: string }
function stubSession(asks: Ask[], status: 'ok' | 'failed' = 'ok', swapped = false): PerceptionSession {
  return {
    swapped,
    ask: async (image: { name: string }, question: string) => {
      asks.push({ name: image.name, question });
      return { source: { kind: 'file', path: image.name }, model: { id: 'm', name: 'Modèle' }, question, status, text: status === 'ok' ? `vu ${asks.length}` : 'panne', durationMs: 5 };
    },
  } as unknown as PerceptionSession;
}

async function project(t: Parameters<typeof removeAtEnd>[0]) {
  const dir = await mkdtemp(join(tmpdir(), 'oa-video-'));
  removeAtEnd(t, dir);
  await writeFile(join(dir, 'film.mp4'), 'x');
  await writeFile(join(dir, 'musique.mp3'), 'x');
  await writeFile(join(dir, '.env'), 'x');
  return dir;
}

const toolFor = (folder: string, session: PerceptionSession, media: (name: string) => string | null = () => null) => videoTool({
  session: () => session, folder, ignoredPatterns: '', attachedMedia: media, context: () => '',
  duration: (file, signal) => probeDuration(file, deps, signal),
  frame: (file, at, signal) => extractFrame(file, at, deps, signal),
});
const run = (tool: ReturnType<typeof toolFor>, args: Record<string, unknown>) => { tool.validate(args); return tool.execute(args, new AbortController().signal); };

test('look_at_video looks at spread instants and reports them with their times', async t => {
  env('ok', '100');
  const dir = await project(t);
  const asks: Ask[] = [];
  const out = await run(toolFor(dir, stubSession(asks)), { file: 'film.mp4', question: 'Que voit-on ?' }) as { content: string };
  assert.equal(asks.length, DEFAULT_FRAMES);
  assert.match(asks[0].question, /Que voit-on \?.*00:12/);
  assert.match(out.content, /\[00:12\] vu 1\n\[00:37\] vu 2/);
  assert.match(out.content, /film\.mp4/);
});

test('with `at`, only that instant; after the end, an error', async t => {
  env('ok', '30');
  const dir = await project(t);
  const asks: Ask[] = [];
  const tool = toolFor(dir, stubSession(asks));
  const out = await run(tool, { file: 'film.mp4', at: 20 }) as { content: string };
  assert.equal(asks.length, 1);
  assert.match(out.content, /\[00:20\] vu 1/);
  await assert.rejects(run(tool, { file: 'film.mp4', at: 31 }), /après la fin/);
});

test('a sound, a secret file and a missing path are refused; a failing model gives "not seen"', async t => {
  env('ok', '30');
  const dir = await project(t);
  const tool = toolFor(dir, stubSession([]));
  await assert.rejects(run(tool, { file: 'musique.mp3' }), /Format non pris en charge/);
  await assert.rejects(run(tool, { file: '.env' }));
  await assert.rejects(run(tool, { file: 'absent.mp4' }));
  const failing = toolFor(dir, stubSession([], 'failed'));
  const out = await run(failing, { file: 'film.mp4', frames: 2 }) as string;
  assert.match(out, /tu ne l’as PAS vue/);
});

test('a video attached to the conversation is found by its name', async t => {
  env('ok', '30');
  const dir = await project(t);
  const asks: Ask[] = [];
  const out = await run(toolFor(dir, stubSession(asks), name => (name === 'vacances.mp4' ? FILE : null)), { file: 'vacances.mp4', frames: 1 }) as { content: string };
  assert.equal(asks.length, 1);
  assert.match(out.content, /vacances\.mp4/);
});

test('when the perception had to replace the chat model, the looks are limited', async t => {
  env('ok', '600');
  const dir = await project(t);
  const asks: Ask[] = [];
  const tool = toolFor(dir, stubSession(asks, 'ok', true));
  await run(tool, { file: 'film.mp4', frames: 6 });
  assert.equal(asks.length, 4, 'at most 4 looks in the turn');
  assert.match(await run(tool, { file: 'film.mp4', frames: 1 }) as string, /Limite atteinte/);
});
