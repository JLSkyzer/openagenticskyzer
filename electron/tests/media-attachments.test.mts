// Sound and video attachments (perception audio, task 6): validation, what the model gets, nothing copied into the project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildMessageContent, validateAttachments, type Attachment } from '../core/attachments.mts';
import { saveAttachments } from '../core/attachment-files.mts';
import { isMediaName } from '../core/media-types.mts';
import { notHeard, readReport, reportForMedia, wireReport, type PerceptionReport } from '../core/perception-report.mts';
import { requestMessages } from '../core/request-context.mts';
import { removeAtEnd } from './teardown.mts';

const PATH = resolve(tmpdir(), 'réunion.mp4');
const media = (extra: Partial<Attachment> = {}): Attachment => ({ name: 'réunion.mp4', content_type: 'media', content: PATH, size_kb: 2048, ...extra });
const report = (status: 'ok' | 'failed', text: string): PerceptionReport => ({
  source: { kind: 'media', path: PATH, start: 0, end: 20, total: 20 }, model: { id: 'm', name: 'Gemma 4 E4B' }, question: '', status, text, durationMs: 1,
});

test('isMediaName knows the sound and video extensions, in any case', () => {
  for (const name of ['a.wav', 'a.MP3', 'a.flac', 'a.ogg', 'a.opus', 'a.m4a', 'a.aac', 'a.wma', 'a.mp4', 'a.mkv', 'a.webm', 'a.mov', 'a.avi']) assert.ok(isMediaName(name), name);
  for (const name of ['a.txt', 'a.png', 'mp3', 'a.exe', '']) assert.ok(!isMediaName(name), name);
});

test('validateAttachments accepts a media attachment with an absolute path and refuses the rest', () => {
  assert.deepEqual(validateAttachments([media()]), [media()]);
  for (const content of ['clip.mp4', 'http://x/a.mp4', `${PATH}\0`, resolve(tmpdir(), 'a.txt'), '', '-i']) {
    assert.throws(() => validateAttachments([media({ content })]), /son ou vidéo/, JSON.stringify(content));
  }
});

test('the model gets the listening report in place of the file, or says it was not heard', () => {
  assert.equal(buildMessageContent('résume', [media()], [report('ok', '[00:00] bonjour')]), `${wireReport(report('ok', '[00:00] bonjour'))}\n\nrésume`);
  const failed = buildMessageContent('résume', [media()], [report('failed', 'pas de son')]) as string;
  assert.equal(failed, `${notHeard('réunion.mp4', 'pas de son')}\n\nrésume`);
  assert.match(buildMessageContent('', [media()]) as string, /tu ne l’as PAS écouté \(aucun rapport d’écoute\)/);
  assert.ok(!(buildMessageContent('', [media()], [report('ok', 't')]) as string).includes(tmpdir()), 'the path never goes out');
});

test('an earlier turn keeps a shortened report, or just the name', () => {
  const user = { role: 'user', content: 'résume', attachments: [media()], perception: [report('ok', '[00:00] bonjour')] };
  const [first] = requestMessages([user as never, { role: 'assistant', content: 'fait' } as never, { role: 'user', content: 'suite' } as never]);
  assert.match(first.content as string, /^\[pièce jointe : réunion\.mp4 — rapport de perception indicatif/);
  const bare = requestMessages([{ ...user, perception: [report('failed', 'x')] } as never, { role: 'assistant', content: 'fait' } as never, { role: 'user', content: 'suite' } as never]);
  assert.equal(bare[0].content, '[pièce jointe : réunion.mp4]\nrésume');
});

test('reportForMedia finds the report by path; a media report survives a save and a read', () => {
  const saved = JSON.parse(JSON.stringify([report('ok', 'a')]));
  assert.equal(reportForMedia(saved, PATH)?.text, 'a');
  assert.equal(reportForMedia(saved, `${PATH}2`), null);
  assert.equal(reportForMedia(undefined, PATH), null);
  assert.deepEqual(readReport(saved[0]), report('ok', 'a'));
});

test('a media attachment is never copied into the project', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'oa-media-att-'));
  removeAtEnd(t, folder);
  assert.deepEqual(await saveAttachments(folder, [media()]), [media()]);
  await assert.rejects(readdir(join(folder, '.openagent')), 'no .openagent folder was made for it');
  await mkdir(folder, { recursive: true });
  const text: Attachment = { name: 'n.txt', content_type: 'text', content: 'x', size_kb: 1 };
  const [kept, other] = await saveAttachments(folder, [media(), text]);
  assert.equal(kept.path, undefined);
  assert.match(other.path ?? '', /^\.openagent\/attachments\/[0-9a-f]{8}-n\.txt$/);
});
