// The main process's share of perception (image-convert.cjs and main.cjs): WebP → PNG for the worker, and the clean-up
// of the recorded llama-servers when the worker is gone. No Electron here: the conversion window is a fake whose page
// runs the real page script in a `vm` context with fake image APIs, and no process is ever killed. The real Chromium
// conversion is proven by the window test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { recordServer, serverRecordFile } from '../core/perception-orphans.cjs';
import { MAX_IMAGE_BYTES } from '../core/perception.mts';
import { removeAtEnd } from './teardown.mts';

const require = createRequire(import.meta.url);
const {
  handleImageConvert, convertWebpToPng, createWebpConverter, openConversionWindow, chooseEncoding,
  IMAGE_CONVERT_MAX_SIDE, IMAGE_CONVERT_MAX_BYTES, IMAGE_CONVERT_MS,
} = require('../image-convert.cjs');
const main = require('../main.cjs');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('fake png body')]);

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);

function chunk(tag: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.write(tag, 0, 'latin1');
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body, Buffer.alloc(body.length & 1)]);
}
function riff(...chunks: Buffer[]): Buffer {
  const body = Buffer.concat([Buffer.from('WEBP'), ...chunks]);
  const head = Buffer.alloc(8);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}
function lossless(width: number, height: number): Buffer {
  const body = Buffer.alloc(6);
  body[0] = 0x2f;
  body.writeUInt32LE(((width - 1) | ((height - 1) << 14)) >>> 0, 1);
  return chunk('VP8L', body);
}
function lossy(width: number, height: number): Buffer {
  const body = Buffer.alloc(10);
  body.set([0x9d, 0x01, 0x2a], 3);
  body.writeUInt16LE(width, 6);
  body.writeUInt16LE(height, 8);
  return chunk('VP8 ', body);
}
function extended(width: number, height: number): Buffer {
  const body = Buffer.alloc(10);
  body.writeUIntLE(width - 1, 4, 3);
  body.writeUIntLE(height - 1, 7, 3);
  return chunk('VP8X', body);
}
function frame(width: number, height: number, inner: Buffer): Buffer {
  const head = Buffer.alloc(16);
  head.writeUIntLE(width - 1, 6, 3);
  head.writeUIntLE(height - 1, 9, 3);
  return chunk('ANMF', Buffer.concat([head, inner]));
}
const WEBP = riff(lossless(4, 3));

const request = (bytes: Buffer, id = 'r1') => ({ type: 'image-convert', id, base64: bytes.toString('base64') });
async function answers(message: unknown, convert: (bytes: Buffer) => Promise<Buffer>) {
  const replies: any[] = [];
  await handleImageConvert(message, convert, (reply: unknown) => replies.push(reply));
  return replies;
}

// ── The request ────────────────────────────────────────────────────────────────────────────────────────────────────

test('a request is answered once with the converted bytes', async () => {
  const received: Buffer[] = [];
  const replies = await answers(request(WEBP), async bytes => { received.push(bytes); return PNG; });
  assert.deepEqual(received, [WEBP]);
  assert.deepEqual(replies, [{ type: 'image-converted', id: 'r1', ok: true, base64: PNG.toString('base64') }]);
});

test('a convert that throws answers ok: false with a French error', async () => {
  const replies = await answers(request(WEBP), async () => { throw new Error('The source image could not be decoded.'); });
  assert.equal(replies.length, 1);
  assert.equal(replies[0].ok, false);
  assert.equal(replies[0].id, 'r1');
  assert.equal(replies[0].error, 'conversion de l’image WebP impossible : l’outil de conversion a échoué (l’image n’est pas forcément en cause)');
  assert.equal('base64' in replies[0], false);
});

test('a non-WebP input is refused without calling convert', async () => {
  let calls = 0;
  const convert = async () => { calls += 1; return PNG; };
  for (const message of [
    request(PNG),
    request(Buffer.from('RIFF0000WAVEfmt ')),
    request(Buffer.alloc(0)),
    { type: 'image-convert', id: 'r1', base64: 'pas du base64 !' },
    { type: 'image-convert', id: 'r1', base64: `${WEBP.toString('base64')}"); alert(1); ("` },
    { type: 'image-convert', id: 'r1', base64: 42 },
    { type: 'image-convert', id: 'r1' },
  ]) {
    const replies = await answers(message, convert);
    assert.equal(replies.length, 1);
    assert.equal(replies[0].ok, false);
    assert.match(replies[0].error, /WebP/);
  }
  assert.equal(calls, 0);
});

const SVG = Buffer.from('<?xml version="1.0"?>\n<!-- bonhomme -->\n<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20"/></svg>');

test('an SVG is passed to convert like a WebP, a text that is no SVG is not', async () => {
  const received: Buffer[] = [];
  const replies = await answers(request(SVG), async bytes => { received.push(bytes); return PNG; });
  assert.deepEqual(received, [SVG]);
  assert.equal(replies[0].ok, true);
  for (const bytes of [Buffer.from('<html><body>pas un svg</body></html>'), Buffer.concat([SVG, Buffer.from([0])])]) {
    const refused = await answers(request(bytes), async () => PNG);
    assert.equal(refused[0].ok, false);
  }
});

test('an SVG is checked by size only, then drawn: the page script gets the SVG side, and a refusal says SVG, not WebP', async () => {
  const subject = converter(never);
  await assert.rejects(subject.convert(Buffer.concat([SVG, Buffer.alloc(IMAGE_CONVERT_MAX_BYTES, ' ')])), /trop volumineu/);
  assert.equal(subject.windows.length, 0);
  let script = '';
  const drawing = converter(async code => { script = code; return { refused: 'decode-svg' }; });
  await assert.rejects(drawing.convert(SVG), /SVG illisible/);
  assert.match(script, /, 1536\)$/, 'the last argument of the page script is the SVG side');
  const replies = await answers(request(SVG), async () => { throw new Error('image SVG illisible : son contenu ne se dessine pas (XML invalide ?)'); });
  assert.doesNotMatch(replies[0].error, /WebP/);
});

test('an input over the size limit is refused from its length, before it is decoded', async () => {
  assert.equal(IMAGE_CONVERT_MAX_BYTES, MAX_IMAGE_BYTES, 'the limit core/perception.mts puts on an image');
  let calls = 0;
  const huge = Buffer.alloc(IMAGE_CONVERT_MAX_BYTES + 3);
  WEBP.copy(huge);
  const replies = await answers(request(huge), async () => { calls += 1; return PNG; });
  assert.equal(replies[0].ok, false);
  assert.match(replies[0].error, /trop volumineuse/);
  assert.equal(calls, 0);
});

test('a reply that cannot be sent never makes the request fail', async () => {
  await handleImageConvert(request(WEBP), async () => PNG, () => { throw new Error('port closed'); });
});

// ── The window ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** The page's image APIs, faked: what the real script run in the window calls. `steps` records what is done to the
 * canvas, in order. */
function pageGlobals({ width = 4, height = 3, png = PNG, jpeg = JPEG, seen = [] as Buffer[], closed = [] as string[], steps = [] as string[] } = {}) {
  class FakeBlob { parts: any[]; size: number; constructor(parts: any[]) { this.parts = parts; this.size = parts.reduce((n, p) => n + p.length, 0); } }
  const context = {
    globalCompositeOperation: 'source-over', fillStyle: '#000000',
    drawImage(...args: unknown[]) { steps.push(args.length > 3 ? `draw ${args.slice(1).join(',')}` : 'draw'); },
    fillRect(x: number, y: number, w: number, h: number) { steps.push(`fill ${this.globalCompositeOperation} ${this.fillStyle} ${x},${y},${w},${h}`); },
  };
  return {
    atob, Uint8Array, Promise, Error,
    Blob: FakeBlob,
    createImageBitmap: async (blob: FakeBlob) => { seen.push(Buffer.from(blob.parts[0])); return { width, height, close: () => closed.push('bitmap') }; },
    OffscreenCanvas: class {
      getContext() { return context; }
      async convertToBlob({ type, quality }: { type: string; quality?: number }) {
        steps.push(quality === undefined ? type : `${type} ${quality}`);
        return new FakeBlob([type === 'image/jpeg' ? jpeg : png]);
      }
    },
    FileReader: class {
      result = ''; onload: (() => void) | null = null; onerror: (() => void) | null = null;
      readAsDataURL(blob: FakeBlob) { this.result = `data:image/png;base64,${Buffer.from(blob.parts[0]).toString('base64')}`; setImmediate(() => this.onload!()); }
    },
  };
}

class FakeWindow extends EventEmitter {
  calls: string[] = [];
  destroyed = false;
  scripts: string[] = [];
  webContents: any;
  constructor(run: (code: string) => Promise<unknown>) {
    super();
    this.webContents = Object.assign(new EventEmitter(), {
      executeJavaScript: (code: string) => { this.scripts.push(code); return run(code); },
      forcefullyCrashRenderer: () => { this.calls.push('crash'); },
    });
  }
  async loadURL(url: string) { this.calls.push(`load:${url}`); }
  isDestroyed() { return this.destroyed; }
  destroy() { this.destroyed = true; this.calls.push('destroy'); this.emit('closed'); }
}

function converter(run: (code: string) => Promise<unknown>, options: Record<string, unknown> = {}) {
  const windows: FakeWindow[] = [];
  const made = createWebpConverter({ openWindow: () => { const window = new FakeWindow(run); windows.push(window); return window; }, ...options });
  return { ...made, windows };
}
const never = () => new Promise<never>(() => {});

test('the page script decodes exactly the given bytes in about:blank, and the window is destroyed after', async () => {
  const seen: Buffer[] = [];
  const closed: string[] = [];
  const subject = converter(async code => runInNewContext(code, pageGlobals({ seen, closed })));
  const png = await subject.convert(WEBP);
  assert.deepEqual(png, PNG);
  assert.deepEqual(seen, [WEBP]);
  assert.deepEqual(closed, ['bitmap']);
  assert.equal(subject.windows.length, 1);
  assert.deepEqual(subject.windows[0].calls, ['load:about:blank', 'destroy']);
});

/** A PNG signature and an IHDR announcing these sides: all that is read before the window decodes. */
function sizedPng(width: number, height: number): Buffer {
  const head = Buffer.alloc(24);
  PNG.copy(head, 0, 0, 8);
  head.writeUInt32BE(13, 8);
  head.write('IHDR', 12, 'latin1');
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  return head;
}

test('a zone is cut out of a PNG at its own scale; a JPEG is read too; the request carries the zone', async () => {
  const steps: string[] = [];
  const subject = converter(async code => runInNewContext(code, pageGlobals({ width: 1000, height: 800, steps })));
  assert.deepEqual(await subject.convert(sizedPng(1000, 800), 'bas-droite'), PNG);
  assert.deepEqual(steps, ['draw 450,360,550,440,0,0,550,440', 'image/png']);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 3, 0, 4, 1, 1, 0x11, 0, 0xff, 0xda, 0, 2]);
  assert.deepEqual(await subject.convert(jpeg, 'centre'), PNG);
  const replies: any[] = [];
  const asked: unknown[] = [];
  await handleImageConvert({ ...request(sizedPng(10, 10)), zone: 'haut' }, async (_bytes: Buffer, zone?: string) => { asked.push(zone); return PNG; }, (reply: unknown) => replies.push(reply));
  assert.deepEqual(asked, ['haut']);
  assert.equal(replies[0].ok, true);
});

test('a zone is refused, with no window, for an unknown name, a GIF, an unreadable or an oversized header', async () => {
  const subject = converter(never);
  await assert.rejects(subject.convert(sizedPng(10, 10), 'ailleurs'), { message: 'zone inconnue' });
  await assert.rejects(subject.convert(sizedPng(10, 10), '__proto__'), { message: 'zone inconnue' });
  await assert.rejects(subject.convert(Buffer.from('GIF89a000000'), 'haut'), /découpage impossible/);
  await assert.rejects(subject.convert(PNG, 'haut'), /découpage impossible/);
  await assert.rejects(subject.convert(sizedPng(IMAGE_CONVERT_MAX_SIDE + 1, 10), 'haut'), /image trop grande/);
  assert.equal(subject.windows.length, 0);
  const replies: any[] = [];
  await handleImageConvert({ ...request(sizedPng(10, 10)), zone: 'haut' }, async () => { throw new Error('x'); }, (reply: unknown) => replies.push(reply));
  assert.equal(replies[0].error, 'conversion de l’image impossible : l’outil de conversion a échoué (l’image n’est pas forcément en cause)');
});

test('the zones main cuts are those voir offers', async () => {
  const { IMAGE_ZONES } = require('../image-convert.cjs');
  const { VOIR_ZONES } = await import('../core/perception.mts');
  assert.deepEqual(['entiere', ...Object.keys(IMAGE_ZONES)].sort(), [...VOIR_ZONES].sort());
});

test('a WebP the decoder cannot read blames the image; a window that fails blames the tool', async () => {
  const globals = pageGlobals();
  const undecodable = converter(async code => runInNewContext(code, {
    ...globals, createImageBitmap: async () => { throw new Error('The source image could not be decoded.'); },
  }));
  await assert.rejects(undecodable.convert(WEBP), { message: 'image WebP illisible : son contenu ne se décode pas' });
  assert.deepEqual(undecodable.windows[0].calls, ['load:about:blank', 'destroy']);

  const broken = converter(async () => { throw new Error('Script failed to execute'); });
  await assert.rejects(broken.convert(WEBP), { message: 'conversion de l’image WebP impossible : l’outil de conversion a échoué (l’image n’est pas forcément en cause)' });
  const crashed = converter(async () => new Promise<never>(() => {}));
  const pending = crashed.convert(WEBP);
  await new Promise(resolve => setImmediate(resolve));
  crashed.windows[0].webContents.emit('render-process-gone');
  await assert.rejects(pending, { message: 'conversion de l’image WebP impossible : l’outil de conversion a échoué (l’image n’est pas forcément en cause)' });
});

test('the size is checked from the header, before any window, for every kind of WebP chunk', async () => {
  const over = IMAGE_CONVERT_MAX_SIDE + 1;
  assert.equal(IMAGE_CONVERT_MAX_SIDE, 8192);
  const subject = converter(never);
  for (const bytes of [
    riff(lossless(over, 1)), riff(lossless(1, over)), riff(lossy(over, 10)), riff(extended(over, 10), lossless(4, 3)),
    riff(extended(4, 3), lossless(over, 3)), riff(extended(4, 3), frame(4, 3, lossless(3, over))), riff(extended(4, 3), frame(over, 3, lossless(4, 3))),
  ]) await assert.rejects(subject.convert(bytes), /trop grande/);
  for (const bytes of [riff(), riff(chunk('JUNK', Buffer.alloc(4))), WEBP.subarray(0, WEBP.length - 2), riff(chunk('VP8L', Buffer.alloc(6)))]) {
    await assert.rejects(subject.convert(bytes), /illisible/);
  }
  await assert.rejects(subject.convert(PNG), /WebP/);
  await assert.rejects(convertWebpToPng(PNG), /WebP/, 'the exported function refuses it without Electron');
  assert.equal(subject.windows.length, 0);
});

test('a decoded image larger than the limit, or a PNG over the size limit, is refused even if the header lied', async () => {
  const wide = converter(async code => runInNewContext(code, pageGlobals({ width: IMAGE_CONVERT_MAX_SIDE + 1 })));
  await assert.rejects(wide.convert(WEBP), /trop grande/);
  const tooBig = Buffer.alloc(IMAGE_CONVERT_MAX_BYTES + 1);
  const heavy = converter(async code => runInNewContext(code, pageGlobals({ png: tooBig, jpeg: tooBig })));
  await assert.rejects(heavy.convert(WEBP), /trop volumineu/);
  for (const subject of [wide, heavy]) assert.equal(subject.windows[0].destroyed, true);
});

test('a PNG that fits is the answer: no JPEG is encoded and nothing is painted under the image', async () => {
  const steps: string[] = [];
  const subject = converter(async code => runInNewContext(code, pageGlobals({ steps })));
  assert.deepEqual(await subject.convert(WEBP), PNG);
  assert.deepEqual(steps, ['draw', 'image/png']);
});

test('a PNG over the size limit is replaced by a JPEG of the same canvas, on white where it was transparent', async () => {
  const steps: string[] = [];
  const subject = converter(async code => runInNewContext(code, pageGlobals({ png: Buffer.alloc(IMAGE_CONVERT_MAX_BYTES + 1), steps })));
  assert.deepEqual(await subject.convert(WEBP), JPEG);
  assert.deepEqual(steps, ['draw', 'image/png', 'fill destination-over #ffffff 0,0,4,3', 'image/jpeg 0.92']);
  assert.equal(subject.windows[0].destroyed, true);
});

test('the choice of encoding: PNG while it fits, else JPEG while it fits, else none', async () => {
  const choose = async (png: number, jpeg: number) => {
    const asked: string[] = [];
    const chosen = await chooseEncoding(async (type: string) => { asked.push(type); return { type, size: type === 'image/png' ? png : jpeg }; }, 100);
    return [chosen?.type ?? null, asked.length];
  };
  assert.deepEqual(await choose(100, 1), ['image/png', 1]);
  assert.deepEqual(await choose(101, 100), ['image/jpeg', 2]);
  assert.deepEqual(await choose(101, 101), [null, 2]);
});

test('what the page answers is not trusted: anything but base64 of a PNG or a JPEG is refused', async () => {
  const others = [Buffer.from('not an image'), WEBP, Buffer.from('GIF89a......'), Buffer.from([0xff, 0xd8, 0x00, 0x00]), Buffer.alloc(0)];
  for (const result of [undefined, null, 'x', {}, { data: 12 }, { data: '<script>' }, ...others.map(bytes => ({ data: bytes.toString('base64') }))]) {
    const subject = converter(async () => result);
    await assert.rejects(subject.convert(WEBP), /impossible/);
    assert.equal(subject.windows[0].destroyed, true);
  }
});

test('a decode that never returns is bounded, and its window is crashed and destroyed', async () => {
  assert.equal(IMAGE_CONVERT_MS, 15_000);
  const subject = converter(never, { timeoutMs: 50 });
  await assert.rejects(subject.convert(WEBP), /délai/);
  assert.deepEqual(subject.windows[0].calls, ['load:about:blank', 'crash', 'destroy']);
});

test('a window whose renderer dies, or that cannot be opened, fails at once', async () => {
  const dies = converter(never);
  const pending = dies.convert(WEBP);
  dies.windows[0].webContents.emit('render-process-gone', {}, { reason: 'oom' });
  await assert.rejects(pending, /impossible/);
  assert.equal(dies.windows[0].destroyed, true);
  const none = createWebpConverter({ openWindow: () => { throw new Error('no display'); }, maxActive: 1 });
  await Promise.all([1, 2, 3].map(() => assert.rejects(none.convert(WEBP), /no display|impossible/)));
});

test('concurrent requests are bounded: so many windows, so many waiting, the rest refused; every one ends', async () => {
  const subject = converter(never, { timeoutMs: 60, maxActive: 2, maxWaiting: 2 });
  const results = [1, 2, 3, 4, 5].map(() => subject.convert(WEBP).then(() => 'ok', (error: Error) => error.message));
  assert.equal(subject.windows.length, 2);
  const messages = await Promise.all(results);
  assert.match(messages[4], /trop de conversions/);
  for (const message of messages.slice(0, 4)) assert.match(message, /délai/, 'the waiting time counts in the bound');
  assert.ok(subject.windows.every((window: FakeWindow) => window.destroyed));
  assert.equal(subject.windows.length, 2, 'a request whose delay passed while waiting never opens a window');
});

test('a waiting request gets its window once one is free', async () => {
  const subject = converter(async code => runInNewContext(code, pageGlobals()), { maxActive: 1 });
  assert.deepEqual(await Promise.all([subject.convert(WEBP), subject.convert(WEBP)]), [PNG, PNG]);
  assert.equal(subject.windows.length, 2);
  assert.ok(subject.windows.every((window: FakeWindow) => window.destroyed));
});

test('closing ends every conversion, running or waiting, and leaves no window', async () => {
  const subject = converter(never, { maxActive: 1 });
  const results = [subject.convert(WEBP), subject.convert(WEBP)].map(result => assert.rejects(result, /ferme/));
  subject.closeAll();
  await Promise.all(results);
  assert.equal(subject.windows.length, 1);
  assert.equal(subject.windows[0].destroyed, true);
});

test('the conversion window is hidden, sandboxed, isolated, without node or network, and cannot navigate or open windows', () => {
  let options: any;
  let openHandler: any;
  const blocked: string[] = [];
  let partition = '';
  const verdicts: unknown[] = [];
  const electron = {
    session: { fromPartition: (name: string) => {
      partition = name;
      return {
        webRequest: { onBeforeRequest: (handler: any) => handler({ url: 'https://example.invalid/' }, (verdict: unknown) => verdicts.push(verdict)) },
        setPermissionRequestHandler: (handler: any) => handler(null, 'media', (granted: boolean) => verdicts.push(granted)),
        setPermissionCheckHandler: (handler: any) => verdicts.push(handler()),
      };
    } },
    BrowserWindow: class {
      webContents = { setWindowOpenHandler: (handler: any) => { openHandler = handler; }, on: (name: string, handler: any) => handler({ preventDefault: () => blocked.push(name) }) };
      constructor(given: unknown) { options = given; }
    },
  };
  openConversionWindow(electron);
  assert.equal(options.show, false);
  assert.equal(options.skipTaskbar, true);
  assert.deepEqual(options.webPreferences, { sandbox: true, contextIsolation: true, nodeIntegration: false, partition, backgroundThrottling: false });
  assert.ok(partition && !partition.startsWith('persist:'), 'its own session, kept in memory only');
  assert.deepEqual(verdicts, [{ cancel: true }, false, false]);
  assert.deepEqual(openHandler({ url: 'https://example.invalid/' }), { action: 'deny' });
  assert.deepEqual(blocked, ['will-navigate', 'will-frame-navigate', 'will-redirect', 'will-attach-webview']);
});

// ── main.cjs ───────────────────────────────────────────────────────────────────────────────────────────────────────

test('main takes an image-convert request for itself: answered to the worker that asked, never relayed to the page', async () => {
  const sent: any[] = [];
  const worker = { postMessage: (message: unknown) => sent.push(message) };
  assert.equal(main.interceptImageConvert({ type: 'event', event: 'agent' }, worker), null);
  assert.equal(main.interceptImageConvert(null, worker), null);
  assert.equal(main.interceptImageConvert({ id: 'x', ok: true }, worker), null);
  await main.interceptImageConvert(request(WEBP), worker, { convert: async () => PNG });
  assert.deepEqual(sent, [{ type: 'image-converted', id: 'r1', ok: true, base64: PNG.toString('base64') }]);
  // While the app quits, no window is opened any more.
  let calls = 0;
  await main.interceptImageConvert(request(WEBP, 'r2'), worker, { convert: async () => { calls += 1; return PNG; }, quitting: true });
  assert.equal(calls, 0);
  assert.equal(sent[1].ok, false);
  assert.equal(sent[1].id, 'r2');
  const source = readFileSync(fileURLToPath(new URL('../main.cjs', import.meta.url)), 'utf8');
  assert.match(source, /backend\.on\('message', message => \{\s*(\/\/[^\n]*\s*)*if \(interceptImageConvert\(message, started\)\) return;/, 'first thing in the worker listener');
});

async function recordedHome(t: { after(fn: () => unknown): void }) {
  const dataHome = await mkdtemp(join(tmpdir(), 'oa-main-perception-'));
  removeAtEnd(t, dataHome);
  const file = serverRecordFile(join(dataHome, 'perception', 'servers'));
  const record = { pid: process.pid + 100_000, exe: process.execPath, startedAt: Date.now() };
  await recordServer(file, record);
  const killed: number[] = [];
  // Never the real system query nor a real kill.
  const options = { describe: async () => ({ path: record.exe, createdAt: record.startedAt }), kill: async (pid: number) => { killed.push(pid); } };
  return { dataHome, file, record, killed, options };
}

test('the worker exit handler asks to kill the recorded server', async t => {
  const s = await recordedHome(t);
  await main.handleWorkerExit({ superseded: false, dataHome: Promise.resolve(s.dataHome), options: s.options });
  assert.deepEqual(s.killed, [s.record.pid]);
  assert.equal(existsSync(s.file), false);
});

test('the exit of a worker already replaced leaves the newer worker’s servers alone', async t => {
  const s = await recordedHome(t);
  await main.handleWorkerExit({ superseded: true, dataHome: Promise.resolve(s.dataHome), options: s.options });
  assert.deepEqual(s.killed, []);
  assert.equal(existsSync(s.file), true);
});

test('the server clean-up never rejects: an unknown data folder or a failing kill is only logged', async t => {
  const s = await recordedHome(t);
  const lines: string[] = [];
  t.mock.method(console, 'info', (...args: unknown[]) => { lines.push(args.join(' ')); });
  t.mock.method(console, 'error', (...args: unknown[]) => { lines.push(args.join(' ')); });
  await main.killPerceptionServers(Promise.reject(new Error('redirect illisible')));
  await main.killPerceptionServers(undefined);
  await main.killPerceptionServers(s.dataHome, { ...s.options, kill: async () => { throw new Error('refusé'); } });
  assert.equal(lines.filter(line => line.startsWith('[perception]')).length, 3, lines.join('\n'));
});

test('the forced exit waits for the server clean-up, then ends the process once', async () => {
  const steps: string[] = [];
  let finish!: () => void;
  const lastResort = main.createLastResort({
    cleanUp: () => { steps.push('clean'); return new Promise<void>(resolve => { finish = resolve; }); },
    end: () => steps.push('end'), capMs: 60_000,
  });
  assert.equal(lastResort.started(), false);
  const first = lastResort.run();
  assert.equal(lastResort.started(), true);
  assert.equal(lastResort.run(), first, 'a second quit does not start it again');
  assert.deepEqual(steps, ['clean'], 'the process is not ended yet');
  finish();
  await first;
  assert.deepEqual(steps, ['clean', 'end']);
});

test('a clean-up that hangs or fails never holds the forced exit', async () => {
  assert.ok(main.LAST_RESORT_CLEANUP_CAP_MS > 10_000 && main.LAST_RESORT_CLEANUP_CAP_MS <= 15_000, 'one identity check (10 s at most) and its kill');
  for (const cleanUp of [() => new Promise<void>(() => {}), () => Promise.reject(new Error('x')), () => { throw new Error('y'); }]) {
    let ended = 0;
    const started = Date.now();
    await main.createLastResort({ cleanUp, end: () => { ended += 1; }, capMs: 50 }).run();
    assert.equal(ended, 1);
    assert.ok(Date.now() - started < 3000);
  }
});

test('main wires the exit handler, the forced exit and the quit as tested above', () => {
  const source = readFileSync(fileURLToPath(new URL('../main.cjs', import.meta.url)), 'utf8');
  assert.match(source, /const dataHome = resolveMainDataHome\(\);/, 'the data folder is read when the worker starts, as the worker reads it');
  // C4 (2026-12-05): the exit handler also clears a worker that died on its own and restarts it once (main-worker-death).
  assert.match(source, /backend\.on\('exit', code => \{[\s\S]*?const cleanUp = handleWorkerExit\(\{ superseded: Boolean\(backend && backend !== started\), dataHome,/);
  assert.match(source, /createLastResort\(\{\s*cleanUp: \(\) => killPerceptionServers\(workerDataHome\)/);
  assert.match(source, /if \(lastResort\.started\(\)\) \{ event\.preventDefault\(\); return; \}/, 'no second quit ends the process normally meanwhile');
  assert.match(source, /closeImageConversions\(\)/, 'a quit leaves no conversion window');
});

test('every local file main.cjs requires is packaged', () => {
  const root = new URL('../', import.meta.url);
  const files: string[] = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')).build.files;
  const required = [...readFileSync(new URL('main.cjs', root), 'utf8').matchAll(/require\('\.\/([^']+)'\)/g)].map(match => match[1]);
  assert.ok(required.includes('image-convert.cjs') && required.includes('core/perception-orphans.cjs'), required.join(', '));
  for (const name of required) assert.ok(files.includes(name) || (name.startsWith('core/') && files.includes('core/**/*')), name);
});
