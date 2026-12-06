// Reading sound through FFmpeg (perception audio, task 2): the fake script stands in for ffmpeg, nothing real runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EXTRACT_FAILED, EXTRACT_TIMED_OUT, EXTRACT_TOO_LONG, FILE_REFUSED, NO_AUDIO_TRACK, checkMediaPath, extractPcm, ffmpegArgs,
} from '../core/audio-extract.mts';
import { removeAtEnd } from './teardown.mts';

const FAKE = fileURLToPath(new URL('./support/fake-ffmpeg.mjs', import.meta.url));
const deps = (extra: Record<string, unknown> = {}) => ({ command: process.execPath, prefixArgs: [FAKE], ...extra });
const FILE = resolve(tmpdir(), 'clip.mp4');

function withMode(mode: string, argsFile?: string) {
  process.env.FAKE_FFMPEG_MODE = mode;
  if (argsFile) process.env.FAKE_FFMPEG_ARGS_FILE = argsFile; else delete process.env.FAKE_FFMPEG_ARGS_FILE;
}

test('the arguments are exactly the fixed ones, with the path after -i', () => {
  assert.deepEqual(ffmpegArgs({ file: FILE, start: 5, duration: 20 }), [
    '-nostdin', '-hide_banner', '-v', 'error', '-protocol_whitelist', 'file', '-ss', '5', '-t', '20',
    '-i', resolve(FILE), '-vn', '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-f', 's16le', 'pipe:1',
  ]);
  assert.equal(ffmpegArgs({ file: FILE, start: 0, duration: 99_999 })[9], '600', 'the range is capped at ten minutes');
});

test('a path that is not a plain absolute file path is refused before anything runs', () => {
  for (const bad of ['-i', 'clip.mp4', 'http://example.invalid/a.mp4', 'concat:a|b', 'file:C:/a.mp4', '\\\\host\\share\\a.mp4', '//host/a.mp4', 'C:\\a\0b.mp4', '']) {
    assert.throws(() => checkMediaPath(bad), { message: FILE_REFUSED }, JSON.stringify(bad));
  }
  assert.equal(checkMediaPath(FILE), resolve(FILE));
});

test('the PCM comes back, and the arguments the program received are the built ones', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'oa-extract-'));
  removeAtEnd(t, dir);
  const argsFile = join(dir, 'args.json');
  withMode('ok', argsFile);
  const pcm = await extractPcm(FILE, { start: 1, duration: 2 }, deps());
  assert.equal(pcm.length, 2 * 16000 * 2);
  assert.deepEqual(JSON.parse(await readFile(argsFile, 'utf8')), ffmpegArgs({ file: FILE, start: 1, duration: 2 }));
});

test('no sound at all is said clearly; a failure never repeats the program\'s own text', async () => {
  withMode('empty');
  await assert.rejects(extractPcm(FILE, { start: 0, duration: 5 }, deps()), { message: NO_AUDIO_TRACK });
  withMode('fail');
  await assert.rejects(extractPcm(FILE, { start: 0, duration: 5 }, deps()), (error: Error) => error.message === EXTRACT_FAILED(1) && !error.message.includes('secret'));
});

test('too much output kills the program and says so', async () => {
  withMode('huge');
  await assert.rejects(extractPcm(FILE, { start: 0, duration: 5 }, deps()), { message: EXTRACT_TOO_LONG });
});

test('a program that hangs is stopped at the time limit, and an abort stops it at once', async () => {
  withMode('hang');
  await assert.rejects(extractPcm(FILE, { start: 0, duration: 5 }, deps({ timeoutMs: 300 })), { message: EXTRACT_TIMED_OUT });
  const controller = new AbortController();
  const pending = extractPcm(FILE, { start: 0, duration: 5 }, deps({ timeoutMs: 30_000 }), controller.signal);
  setTimeout(() => controller.abort(), 150);
  await assert.rejects(pending, { name: 'AbortError' });
});
