import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSentFile, sentFileTools, sentType, SENT_FILE_MAX_BYTES } from '../core/sent-files.mts';
import { runAgent } from '../core/agent.mts';
import { sentFilesFor } from '../renderer-src/src/state/sent-files.ts';

const project = await mkdtemp(join(tmpdir(), 'openagent-sent-'));
const home = await mkdtemp(join(tmpdir(), 'openagent-sent-home-'));
after(async () => { await rm(project, { recursive: true, force: true }); await rm(home, { recursive: true, force: true }); });

// A real 1×1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
await writeFile(join(project, 'logo.png'), PNG);
await writeFile(join(project, 'dessin.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>');
await writeFile(join(project, 'film.mp4'), Buffer.from([0, 0, 0, 24, 102, 116, 121, 112]));
await writeFile(join(project, 'notes.txt'), 'bonjour');
await writeFile(join(project, 'secrets.json'), '{"k":1}');
await writeFile(join(project, '.env'), 'TOKEN=abc');
await mkdir(join(project, 'dossier'));
await mkdir(join(project, 'prive'));
await writeFile(join(project, 'prive', 'a.png'), PNG);

const tool = sentFileTools(project, home, 'prive')[0];
const send = async (path: string) => { const args: Record<string, unknown> = { path }; tool.validate(args); return tool.execute(args, new AbortController().signal); };
const read = (path: unknown) => readSentFile(project, home, 'prive', path);

test('the kind of a file comes from its extension, anything unknown is a plain file', () => {
  assert.deepEqual(sentType('A.PNG'), { kind: 'image', mime: 'image/png' });
  assert.equal(sentType('x.svg').kind, 'image');
  assert.equal(sentType('x.webm').kind, 'video');
  assert.equal(sentType('x.mp3').kind, 'audio');
  assert.equal(sentType('x.exe').kind, 'file');
  assert.equal(sentType('sans-extension').kind, 'file');
});

test('send_file is a read tool, saves what the page needs, and says nothing of the bytes', async () => {
  assert.equal(tool.category, 'read');
  const out = await send('logo.png') as { content: string; saved: { sent: any } };
  assert.match(out.content, /logo\.png/);
  assert.deepEqual({ ...out.saved.sent }, { path: 'logo.png', name: 'logo.png', size: PNG.length, kind: 'image', mime: 'image/png' });
  assert.ok(!out.content.includes('base64'));
});

test('readSentFile returns the real bytes as a data URI of the right type', async () => {
  const png = await read('logo.png');
  assert.equal(png.dataUrl, `data:image/png;base64,${PNG.toString('base64')}`);
  assert.equal((await read('dessin.svg')).mime, 'image/svg+xml');
  const film = await read('film.mp4');
  assert.equal(film.kind, 'video');
  assert.equal(film.dataUrl, null, 'a video is streamed from the disk, never read into a data URI');
  assert.match(film.diskPath, /film\.mp4$/);
  const text = await read('notes.txt');
  assert.equal(text.kind, 'file');
  assert.equal(Buffer.from(text.dataUrl!.split(',')[1], 'base64').toString(), 'bonjour');
});

test('what read_file refuses, send_file and the page refuse too', async () => {
  for (const bad of ['secrets.json', '.env', 'prive/a.png', '../logo.png', 'absent.png', 'dossier', 'C:\\Windows\\win.ini', 'logo.png\0']) {
    await assert.rejects(send(bad), undefined, `send_file ${bad}`);
    await assert.rejects(read(bad), undefined, `readSentFile ${bad}`);
  }
  for (const bad of [undefined, null, 42, '', 'x'.repeat(5000)]) await assert.rejects(read(bad));
});

test('no file is refused for its size: a big one is left on the disk, not read into the page', async () => {
  await writeFile(join(project, 'gros.bin'), Buffer.alloc(SENT_FILE_MAX_BYTES + 1));
  const out = await send('gros.bin') as { saved: { sent: { size: number } } };
  assert.equal(out.saved.sent.size, SENT_FILE_MAX_BYTES + 1);
  const big = await read('gros.bin');
  assert.equal(big.dataUrl, null);
  assert.match(big.diskPath, /gros\.bin$/);
});

test('the agent keeps `sent` on the tool message, and the page finds it under the final reply only', async () => {
  const replies = [
    { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'send_file', arguments: '{"path":"logo.png"}' } }] },
    { role: 'assistant', content: 'Voici le logo.' },
  ];
  let call = 0;
  const messages = await runAgent({
    provider: { complete: async () => replies[call++] as any, contextWindow: async () => 8192, outputCap: () => undefined },
    messages: [{ role: 'user', content: 'envoie le logo' }], instructions: 'x', tools: [tool],
    settings: { mode: 'ask', permission_mode: 'demander' }, confirm: async () => true,
  });
  const result = messages.find(m => m.role === 'tool')!;
  assert.equal((result.sent as any).name, 'logo.png');
  // [user, assistant(tool call), tool, assistant(final)] → only the final reply carries the file.
  const all = messages as any[]; // runAgent already returns the user message first
  assert.deepEqual(sentFilesFor(all, 1), [], 'a reply that calls a tool is not the final one');
  assert.deepEqual(sentFilesFor(all, 3), [{ path: 'logo.png', name: 'logo.png', kind: 'image' }]);
  assert.deepEqual(sentFilesFor(all, 2), [], 'a tool message is not a reply');
});

test('the page reads a saved `sent` defensively', () => {
  const messages: any[] = [
    { role: 'user', content: 'q' },
    { role: 'tool', content: 'ok', sent: { path: 'a.png', name: 'a.png', kind: 'image' } },
    { role: 'tool', content: 'ok', sent: { path: 'b.png', name: 'b.png', kind: 'exe' } },
    { role: 'tool', content: 'ok', sent: 'n’importe quoi' },
    { role: 'tool', content: 'ok', sent: { path: 'a.png', name: 'a.png', kind: 'image' } },
    { role: 'assistant', content: 'fin' },
  ];
  assert.deepEqual(sentFilesFor(messages, 5), [{ path: 'a.png', name: 'a.png', kind: 'image' }], 'unknown kind and junk left out, a duplicate shown once');
  assert.deepEqual(sentFilesFor([{ role: 'tool', content: 'x', sent: { path: 'a.png', name: 'a.png', kind: 'image' } }, { role: 'user', content: 'suite' }, { role: 'assistant', content: 'r' }] as any[], 2), [], 'an earlier turn’s file is not shown under a later reply');
});
