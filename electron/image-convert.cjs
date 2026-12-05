'use strict';
// WebP → PNG or JPEG for perception: the pinned llama.cpp program cannot read WebP, and Chromium can. The worker asks
// main (worker.mjs::convertImage), main decodes the bytes in a hidden window of its own and answers with a PNG
// (lossless: screenshots stay exact), or with a JPEG of the same pixels when that PNG is over the size limit (a photo).
//
// The bytes are hostile input (an attached or project image). They reach nothing but Chromium's image decoder in a
// sandboxed renderer: hidden window, context isolation, no node, no preload, about:blank, its own in-memory session
// with every request and permission refused, no navigation, no new window. Their size and the dimensions their header
// announces are checked here, before any window exists; what the page answers is checked too.
//
// Bounded: at most MAX_ACTIVE windows and MAX_WAITING requests waiting for one; each request ends within
// IMAGE_CONVERT_MS of its arrival, waiting included (the worker gives up after 20 s), and its window is destroyed
// whatever the outcome.

const IMAGE_CONVERT_MAX_SIDE = 8192;
// core/perception.mts::MAX_IMAGE_BYTES: the largest image read, and the largest answer worth sending back.
const IMAGE_CONVERT_MAX_BYTES = 10 * 1024 * 1024;
const IMAGE_CONVERT_JPEG_QUALITY = 0.92;
const IMAGE_CONVERT_MS = 15_000;
const MAX_ACTIVE = 2;
const MAX_WAITING = 8;
const PARTITION = 'image-convert';
const MAX_BASE64 = Math.ceil(IMAGE_CONVERT_MAX_BYTES / 3) * 4;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);

const NOT_WEBP = 'ce n’est pas une image WebP';
const UNREADABLE = 'image WebP illisible';
// The image's own fault: Chromium's decoder refused its content.
const UNDECODABLE = 'image WebP illisible : son contenu ne se décode pas';
const TOO_HEAVY = 'image WebP trop volumineuse (10 Mio au plus)';
const TOO_LARGE = `image trop grande (${IMAGE_CONVERT_MAX_SIDE} pixels par côté au plus)`;
const OUTPUT_TOO_HEAVY = 'image convertie trop volumineuse (10 Mio au plus)';
// The tool's fault (its window, its script, an answer it could not give): not the image's. Impersonal: it can reach the
// perception report the chat model reads.
const FAILED = 'conversion de l’image WebP impossible : l’outil de conversion a échoué (l’image n’est pas forcément en cause)';
const TIMED_OUT = 'conversion de l’image WebP impossible : délai dépassé';
const BUSY = 'conversion de l’image WebP impossible : trop de conversions en cours';
const CLOSING = 'conversion de l’image WebP impossible : l’app se ferme';

/** A refusal written here, in French: its message may be shown. Any other error is answered with FAILED. */
class ConvertError extends Error {}

function isWebp(bytes) {
  return Buffer.isBuffer(bytes) && bytes.length >= 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP';
}

/**
 * Every width and height the chunks of `bytes` between `from` and `to` announce (canvas, frames, bitstreams), pushed
 * into `sides`. False when a chunk does not fit or an image header cannot be read.
 */
function readSides(bytes, from, to, sides, inFrame = false) {
  for (let at = from; at + 8 <= to;) {
    const tag = bytes.toString('latin1', at, at + 4);
    const size = bytes.readUInt32LE(at + 4);
    const body = at + 8;
    if (size > to - body) return false;
    if (tag === 'VP8X') {
      if (size < 10) return false;
      sides.push(bytes.readUIntLE(body + 4, 3) + 1, bytes.readUIntLE(body + 7, 3) + 1);
    } else if (tag === 'VP8 ') {
      if (size < 10 || bytes.readUIntBE(body + 3, 3) !== 0x9d012a) return false;
      sides.push(bytes.readUInt16LE(body + 6) & 0x3fff, bytes.readUInt16LE(body + 8) & 0x3fff);
    } else if (tag === 'VP8L') {
      if (size < 5 || bytes[body] !== 0x2f) return false;
      const packed = bytes.readUInt32LE(body + 1);
      sides.push((packed & 0x3fff) + 1, ((packed >>> 14) & 0x3fff) + 1);
    } else if (tag === 'ANMF') {
      if (inFrame || size < 16) return false;
      sides.push(bytes.readUIntLE(body + 6, 3) + 1, bytes.readUIntLE(body + 9, 3) + 1);
      if (!readSides(bytes, body + 16, body + size, sides, true)) return false;
    }
    at = body + size + (size & 1);
  }
  return true;
}

/** Throws unless `bytes` is a WebP small enough, in bytes and in announced pixels, to hand to the decoder. */
function checkWebp(bytes) {
  if (!isWebp(bytes)) throw new ConvertError(NOT_WEBP);
  if (bytes.length > IMAGE_CONVERT_MAX_BYTES) throw new ConvertError(TOO_HEAVY);
  const end = bytes.readUInt32LE(4) + 8;
  const sides = [];
  if (end > bytes.length || !readSides(bytes, 12, end, sides) || sides.length === 0) throw new ConvertError(UNREADABLE);
  if (sides.some(side => side > IMAGE_CONVERT_MAX_SIDE)) throw new ConvertError(TOO_LARGE);
}

/**
 * The encoding to answer with: the PNG while it fits in `maxBytes`, else the JPEG while it fits, else null. `encode(type,
 * quality)` gives an object with a `size`. Runs IN THE CONVERSION WINDOW too: it can use nothing of this file.
 */
async function chooseEncoding(encode, maxBytes, jpegQuality) {
  const png = await encode('image/png');
  if (png.size <= maxBytes) return png;
  const jpeg = await encode('image/jpeg', jpegQuality);
  return jpeg.size <= maxBytes ? jpeg : null;
}

/** Runs IN THE CONVERSION WINDOW (its source is sent there): it can use nothing of this file. */
async function decodeInPage(base64, maxSide, maxBytes, jpegQuality, choose) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  let bitmap;
  try { bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/webp' })); }
  catch { return { refused: 'decode' }; } // the decoder refused the content: the image's fault, not the tool's
  try {
    if (bitmap.width > maxSide || bitmap.height > maxSide) return { refused: 'side' };
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    const encoded = await choose((type, quality) => {
      if (type !== 'image/jpeg') return canvas.convertToBlob({ type });
      // JPEG has no transparency: white is painted under the pixels, or what was transparent would turn black.
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, bitmap.width, bitmap.height);
      return canvas.convertToBlob({ type, quality });
    }, maxBytes, jpegQuality);
    if (!encoded) return { refused: 'bytes' };
    const url = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('read'));
      reader.readAsDataURL(encoded);
    });
    return { data: url.slice(url.indexOf(',') + 1) };
  } finally {
    bitmap.close();
  }
}

/** The script run in the window. The only data in it is the base64 this process encodes itself from the bytes, so
 * its alphabet is A-Z a-z 0-9 + / = by construction, written as a JSON string literal: it cannot be read as code. */
function pageScript(bytes) {
  return `(${decodeInPage})(${JSON.stringify(bytes.toString('base64'))}, ${IMAGE_CONVERT_MAX_SIDE}, ${IMAGE_CONVERT_MAX_BYTES}, ${IMAGE_CONVERT_JPEG_QUALITY}, ${chooseEncoding})`;
}

/** The PNG or JPEG the page answered, checked: the renderer that decoded hostile bytes is not trusted. */
function readResult(result) {
  if (result?.refused === 'decode') throw new ConvertError(UNDECODABLE);
  if (result?.refused === 'side') throw new ConvertError(TOO_LARGE);
  if (result?.refused === 'bytes') throw new ConvertError(OUTPUT_TOO_HEAVY);
  const data = result?.data;
  if (typeof data !== 'string' || data.length > MAX_BASE64 || !BASE64.test(data)) throw new ConvertError(FAILED);
  const image = Buffer.from(data, 'base64');
  const known = [PNG_SIGNATURE, JPEG_SIGNATURE].some(signature => image.subarray(0, signature.length).equals(signature));
  if (image.length > IMAGE_CONVERT_MAX_BYTES || !known) throw new ConvertError(FAILED);
  return image;
}

/** A new conversion window (see the header). `electron` is a parameter for tests only. */
function openConversionWindow(electron = require('electron')) {
  const { BrowserWindow, session } = electron;
  const isolated = session.fromPartition(PARTITION); // no « persist: » prefix: nothing of it reaches the disk
  isolated.webRequest.onBeforeRequest((_details, callback) => callback({ cancel: true }));
  isolated.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  isolated.setPermissionCheckHandler(() => false);
  const window = new BrowserWindow({
    show: false,
    skipTaskbar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: PARTITION, backgroundThrottling: false },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  for (const name of ['will-navigate', 'will-frame-navigate', 'will-redirect', 'will-attach-webview']) {
    window.webContents.on(name, event => event.preventDefault());
  }
  return window;
}

/** The bounded converter. Its options are for tests only; the app uses the one below. */
function createWebpConverter({ openWindow = () => openConversionWindow(), timeoutMs = IMAGE_CONVERT_MS, maxActive = MAX_ACTIVE, maxWaiting = MAX_WAITING } = {}) {
  const active = new Set();
  const waiting = [];

  /** Ends `job` once: its window destroyed (its renderer killed first when it may be stuck), the next one started. */
  function settle(job, error, png, stuck = false) {
    if (job.done) return;
    job.done = true;
    clearTimeout(job.timer);
    active.delete(job);
    const queued = waiting.indexOf(job);
    if (queued !== -1) waiting.splice(queued, 1);
    const window = job.window;
    if (window && !window.isDestroyed()) {
      if (stuck) { try { window.webContents.forcefullyCrashRenderer(); } catch { /* already gone */ } }
      try { window.destroy(); } catch (failure) { console.error(`[perception] fenêtre de conversion non détruite : ${failure instanceof Error ? failure.message : failure}`); }
    }
    if (error) job.reject(error); else job.resolve(png);
    startWaiting();
  }

  /** A request that waited until its delay is all but spent (under a tenth left) ends without opening a window. */
  function startWaiting() {
    while (active.size < maxActive && waiting.length) {
      const job = waiting.shift();
      if (job.deadline - Date.now() < timeoutMs / 10) settle(job, new ConvertError(TIMED_OUT));
      else void run(job);
    }
  }

  async function run(job) {
    active.add(job);
    try {
      const window = openWindow();
      job.window = window;
      window.once('closed', () => settle(job, new ConvertError(FAILED)));
      window.webContents.once('render-process-gone', () => settle(job, new ConvertError(FAILED)));
      await window.loadURL('about:blank');
      if (job.done) return;
      settle(job, null, readResult(await window.webContents.executeJavaScript(pageScript(job.bytes))));
    } catch (error) {
      // A refusal written here keeps its words; anything else is the tool failing: logged, and said as FAILED.
      if (!(error instanceof ConvertError)) console.error(`[perception] ${FAILED} : ${String(error instanceof Error ? error.message : error).slice(0, 300)}`);
      settle(job, error instanceof ConvertError ? error : new ConvertError(FAILED));
    }
  }

  /** WebP bytes → PNG or JPEG bytes. */
  async function convert(bytes) {
    checkWebp(bytes);
    return new Promise((resolve, reject) => {
      const job = { bytes, resolve, reject, window: null, done: false, timer: null, deadline: Date.now() + timeoutMs };
      if (active.size >= maxActive && waiting.length >= maxWaiting) { reject(new ConvertError(BUSY)); return; }
      job.timer = setTimeout(() => settle(job, new ConvertError(TIMED_OUT), undefined, true), timeoutMs);
      if (active.size < maxActive) void run(job); else waiting.push(job);
    });
  }

  /** The app is quitting: every conversion fails now and no window stays. */
  function closeAll() {
    for (const job of [...waiting.splice(0), ...active]) settle(job, new ConvertError(CLOSING), undefined, true);
  }

  return { convert, closeAll };
}

const converter = createWebpConverter();

/** WebP bytes → PNG bytes (JPEG when the PNG is over 10 Mio), in a hidden sandboxed window (createImageBitmap +
 * OffscreenCanvas). 15 s, 8192 px per side at most. Rejects what is not a WebP without any window. */
const convertWebpToPng = bytes => converter.convert(bytes);
const closeImageConversions = () => converter.closeAll();

/** The bytes of a request, refused from the length of their base64 before anything is decoded. */
function requestBytes(base64) {
  if (typeof base64 !== 'string') throw new ConvertError(NOT_WEBP);
  if (base64.length > MAX_BASE64) throw new ConvertError(TOO_HEAVY);
  if (!BASE64.test(base64)) throw new ConvertError(NOT_WEBP);
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length > IMAGE_CONVERT_MAX_BYTES) throw new ConvertError(TOO_HEAVY);
  if (!isWebp(bytes)) throw new ConvertError(NOT_WEBP);
  return bytes;
}

/** Answers one worker request { type: 'image-convert', id, base64 } with { type: 'image-converted', id, ok,
 * base64 | error }. Never rejects. */
async function handleImageConvert(message, convert, reply) {
  const id = message?.id;
  let answer;
  try {
    const image = await convert(requestBytes(message?.base64));
    answer = { type: 'image-converted', id, ok: true, base64: image.toString('base64') };
  } catch (error) {
    if (!(error instanceof ConvertError)) console.error(`[perception] ${FAILED} : ${String(error instanceof Error ? error.message : error).slice(0, 300)}`);
    answer = { type: 'image-converted', id, ok: false, error: error instanceof ConvertError ? error.message : FAILED };
  }
  try { reply(answer); } catch (error) { console.error(`[perception] réponse de conversion non transmise : ${error instanceof Error ? error.message : error}`); }
}

module.exports = {
  handleImageConvert, convertWebpToPng, closeImageConversions, createWebpConverter, openConversionWindow, chooseEncoding, ConvertError,
  IMAGE_CONVERT_MAX_SIDE, IMAGE_CONVERT_MAX_BYTES, IMAGE_CONVERT_MS,
};
