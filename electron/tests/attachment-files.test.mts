import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { saveAttachments } from '../core/attachment-files.mts';
import { buildMessageContent, type Attachment } from '../core/attachments.mts';
import { protectedPathMatcher, searchExclusion } from '../core/file-filter.mts';
import { readSentFile, sentFileTools } from '../core/sent-files.mts';

const project = await mkdtemp(join(tmpdir(), 'openagent-attfiles-'));
const home = await mkdtemp(join(tmpdir(), 'openagent-attfiles-home-'));
after(async () => { await rm(project, { recursive: true, force: true }); await rm(home, { recursive: true, force: true }); });

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const image: Attachment = { name: 'capture', content_type: 'image', content: `data:image/png;base64,${PNG.toString('base64')}`, size_kb: 1 };
const notes: Attachment = { name: 'notes.txt', content_type: 'text', content: 'bonjour', size_kb: 1 };

test('each attachment is saved in .openagent/attachments and gets its project-relative path', async () => {
  const [a, b] = await saveAttachments(project, [image, notes]);
  assert.match(a.path!, /^\.openagent\/attachments\/[0-9a-f]{8}-capture\.png$/);
  assert.match(b.path!, /^\.openagent\/attachments\/[0-9a-f]{8}-notes\.txt$/);
  assert.deepEqual(await readFile(join(project, a.path!)), PNG, 'an image is saved as its real bytes');
  assert.equal(await readFile(join(project, b.path!), 'utf8'), 'bonjour');
  assert.equal(await readFile(join(project, '.openagent', 'attachments', '.gitignore'), 'utf8'), '*\n');
  assert.equal(a.content, image.content, 'the message keeps its content untouched');
});

test('saving the same file again rewrites the same file (a regenerate adds nothing)', async () => {
  const before = await readdir(join(project, '.openagent', 'attachments'));
  await saveAttachments(project, [image, notes]);
  assert.deepEqual(await readdir(join(project, '.openagent', 'attachments')), before);
});

test('a hostile name cannot leave the folder, and an empty list writes nothing', async () => {
  const [hostile] = await saveAttachments(project, [{ ...notes, name: '..\\..\\evil.txt. ' }]);
  assert.match(hostile.path!, /^\.openagent\/attachments\/[0-9a-f]{8}-evil\.txt$/);
  assert.deepEqual(await saveAttachments(project, []), []);
});

test('a project that cannot take the files keeps its attachments, without a path', async () => {
  const list = await saveAttachments(join(project, 'inexistant'), [notes]);
  assert.deepEqual(list, [notes]);
});

test('the model is told where the file is, for a text file and for an image', () => {
  const text = buildMessageContent('lis', [{ ...notes, path: '.openagent/attachments/ab12cd34-notes.txt' }]) as string;
  assert.match(text, /--- notes\.txt \(enregistré dans le projet : \.openagent\/attachments\/ab12cd34-notes\.txt\) ---/);
  const parts = buildMessageContent('décris', [{ ...image, path: '.openagent/attachments/ab12cd34-capture.png' }]) as any[];
  assert.match(parts[1].text, /enregistrée dans le projet : \.openagent\/attachments\/ab12cd34-capture\.png/);
});

test('the file tools open the attachments folder, and nothing else of .openagent', () => {
  const blocked = protectedPathMatcher('');
  assert.equal(blocked('.openagent/attachments/ab12cd34-capture.png'), false);
  assert.equal(blocked('.openagent\\attachments\\ab12cd34-capture.png'), false);
  for (const rel of ['.openagent/config.json', '.openagent/conversations.json', '.openagent/memory.md', '.openagent/attachments/sub/x.png',
    '.openagent/attachments/.env', '.openagent/attachments', 'a/.openagent/attachments/x.png', '.openagent/attachments/.git']) {
    assert.equal(blocked(rel), true, rel);
  }
  assert.equal(protectedPathMatcher('*.png')('.openagent/attachments/ab12cd34-capture.png'), true, 'the project\'s ignored patterns still apply');
  assert.equal(searchExclusion('')('.openagent/attachments/ab12cd34-capture.png'), true, 'searches and the index still never show it');
});

test('send_file can send back what the user attached, and still refuses the rest of .openagent', async () => {
  const [saved] = await saveAttachments(project, [image]);
  const file = await readSentFile(project, home, '', saved.path);
  assert.equal(file.kind, 'image');
  assert.equal(file.dataUrl, image.content);
  const tool = sentFileTools(project, home, '')[0];
  const args = { path: saved.path };
  tool.validate(args);
  const out = await tool.execute(args, new AbortController().signal) as { saved: { sent: { kind: string } } };
  assert.equal(out.saved.sent.kind, 'image');
  await assert.rejects(readSentFile(project, home, '', '.openagent/conversations.json'), /ignoré ou protégé/);
});
