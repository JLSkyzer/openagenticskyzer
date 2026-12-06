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
// The longest side an SVG is drawn at, in pixels.
const SVG_SIDE = 1536;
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
const UNDECODABLE_SVG = 'image SVG illisible : son contenu ne se dessine pas (XML invalide ?)';
const TOO_HEAVY = 'image WebP trop volumineuse (10 Mio au plus)';
const TOO_LARGE = `image trop grande (${IMAGE_CONVERT_MAX_SIDE} pixels par côté au plus)`;
const OUTPUT_TOO_HEAVY = 'image convertie trop volumineuse (10 Mio au plus)';
// The tool's fault (its window, its script, an answer it could not give): not the image's. Impersonal: it can reach the
// perception report the chat model reads.
const FAILED = 'conversion de l’image WebP impossible : l’outil de conversion a échoué (l’image n’est pas forcément en cause)';
const TIMED_OUT = 'conversion de l’image WebP impossible : délai dépassé';
const BUSY = 'conversion de l’image WebP impossible : trop de conversions en cours';
const CLOSING = 'conversion de l’image WebP impossible : l’app se ferme';

// The zones `look_at_image` may ask for (core/perception.mts::VOIR_ZONES), as [x, y, width, height] fractions of the image.
// Quarters and halves take 55 % of the side they cut, so that something on the middle line stays whole in one of them.
const IMAGE_ZONES = {
  'haut-gauche': [0, 0, 0.55, 0.55], 'haut-droite': [0.45, 0, 0.55, 0.55],
  'bas-gauche': [0, 0.45, 0.55, 0.55], 'bas-droite': [0.45, 0.45, 0.55, 0.55],
  centre: [0.25, 0.25, 0.5, 0.5],
  haut: [0, 0, 1, 0.55], bas: [0, 0.45, 1, 0.55], gauche: [0, 0, 0.55, 1], droite: [0.45, 0, 0.55, 1],
};
const UNKNOWN_ZONE = 'zone inconnue';
const NOT_CROPPABLE = 'découpage impossible : image PNG, JPEG ou WebP attendue';

/** A refusal written here, in French: its message may be shown. Any other error is answered with FAILED. */
class ConvertError extends Error {}

function isWebp(bytes) {
  return Buffer.isBuffer(bytes) && bytes.length >= 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP';
}

/** Text with an <svg> tag in its first 64 Kio (an XML prolog, a comment or a doctype may come first), and no NUL byte.
 * core/perception.mts::sniff reads it the same way. */
function isSvg(bytes) {
  return Buffer.isBuffer(bytes) && bytes.length >= 10 && !bytes.includes(0) && /<svg[\s>/]/i.test(bytes.subarray(0, 65536).toString('utf8'));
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

/** The sides a PNG's header or a JPEG's frame headers announce; empty when none can be read. */
function announcedSides(bytes) {
  if (bytes.length >= 24 && bytes.subarray(0, 8).equals(PNG_SIGNATURE) && bytes.toString('latin1', 12, 16) === 'IHDR') {
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  }
  const sides = [];
  if (!bytes.subarray(0, 3).equals(JPEG_SIGNATURE)) return sides;
  for (let at = 2; at + 4 <= bytes.length && bytes[at] === 0xff;) {
    const marker = bytes[at + 1];
    if (marker === 0xff) { at += 1; continue; } // fill byte
    if (marker === 0xda) return sides; // the scan begins: every frame header comes before it
    const size = bytes.readUInt16BE(at + 2);
    if (size < 2 || at + 2 + size > bytes.length) return [];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (size < 7) return [];
      sides.push(bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5));
    }
    at += 2 + size;
  }
  return [];
}

/** Throws unless `bytes` is an image this window may decode: a WebP to convert, or, to cut a zone out of it, a PNG,
 * a JPEG or a WebP — small enough in bytes and in announced pixels. */
function checkImage(bytes, zone) {
  if (isSvg(bytes)) {
    // Vector: no pixel size is announced to check; the page draws it at a fixed size (SVG_SIDE) whatever it declares.
    if (bytes.length > IMAGE_CONVERT_MAX_BYTES) throw new ConvertError(TOO_HEAVY.replace(' WebP', ''));
  } else if (zone === undefined || isWebp(bytes)) { checkWebp(bytes); }
  else {
    if (!Buffer.isBuffer(bytes)) throw new ConvertError(NOT_CROPPABLE);
    if (bytes.length > IMAGE_CONVERT_MAX_BYTES) throw new ConvertError(TOO_HEAVY.replace(' WebP', ''));
    const sides = announcedSides(bytes);
    if (sides.length === 0 || sides.includes(0)) throw new ConvertError(NOT_CROPPABLE);
    if (sides.some(side => side > IMAGE_CONVERT_MAX_SIDE)) throw new ConvertError(TOO_LARGE);
  }
  if (zone !== undefined && !Object.hasOwn(IMAGE_ZONES, zone)) throw new ConvertError(UNKNOWN_ZONE);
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
async function decodeInPage(base64, maxSide, maxBytes, jpegQuality, choose, zone, svgSide) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  let bitmap;
  try {
    if (svgSide) {
      // An SVG is drawn through an <img> (no script runs, nothing external loads), longest side svgSide, on white:
      // transparency would turn black for the perception model. createImageBitmap cannot decode an SVG blob.
      const image = new Image();
      image.src = `data:image/svg+xml;base64,${base64}`;
      await image.decode();
      const natural = Math.max(image.naturalWidth, image.naturalHeight);
      const factor = natural > 0 ? svgSide / natural : 1;
      const width = natural > 0 ? Math.max(1, Math.round(image.naturalWidth * factor)) : svgSide;
      const height = natural > 0 ? Math.max(1, Math.round(image.naturalHeight * factor)) : svgSide;
      const paper = new OffscreenCanvas(width, height);
      const paperContext = paper.getContext('2d');
      paperContext.fillStyle = '#ffffff';
      paperContext.fillRect(0, 0, width, height);
      paperContext.drawImage(image, 0, 0, width, height);
      bitmap = await createImageBitmap(paper);
    } else {
      bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }));
    }
  } catch { return { refused: svgSide ? 'decode-svg' : 'decode' }; } // the decoder refused the content: the image's fault, not the tool's
  try {
    if (bitmap.width > maxSide || bitmap.height > maxSide) return { refused: 'side' };
    // With a zone, only its rectangle of the picture is drawn, at the picture's own scale.
    const x = zone ? Math.floor(zone[0] * bitmap.width) : 0;
    const y = zone ? Math.floor(zone[1] * bitmap.height) : 0;
    const width = zone ? Math.max(1, Math.min(bitmap.width - x, Math.round(zone[2] * bitmap.width))) : bitmap.width;
    const height = zone ? Math.max(1, Math.min(bitmap.height - y, Math.round(zone[3] * bitmap.height))) : bitmap.height;
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (zone) context.drawImage(bitmap, x, y, width, height, 0, 0, width, height);
    else context.drawImage(bitmap, 0, 0);
    const encoded = await choose((type, quality) => {
      if (type !== 'image/jpeg') return canvas.convertToBlob({ type });
      // JPEG has no transparency: white is painted under the pixels, or what was transparent would turn black.
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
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
function pageScript(bytes, zone) {
  // The rectangle is this file's own table's: the zone's name never reaches the script.
  const rectangle = zone === undefined ? 'null' : JSON.stringify(IMAGE_ZONES[zone]);
  const svgSide = isSvg(bytes) ? SVG_SIDE : 0;
  return `(${decodeInPage})(${JSON.stringify(bytes.toString('base64'))}, ${IMAGE_CONVERT_MAX_SIDE}, ${IMAGE_CONVERT_MAX_BYTES}, ${IMAGE_CONVERT_JPEG_QUALITY}, ${chooseEncoding}, ${rectangle}, ${svgSide})`;
}

/** The PNG or JPEG the page answered, checked: the renderer that decoded hostile bytes is not trusted. */
function readResult(result) {
  if (result?.refused === 'decode') throw new ConvertError(UNDECODABLE);
  if (result?.refused === 'decode-svg') throw new ConvertError(UNDECODABLE_SVG);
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
      settle(job, null, readResult(await window.webContents.executeJavaScript(pageScript(job.bytes, job.zone))));
    } catch (error) {
      // A refusal written here keeps its words; anything else is the tool failing: logged, and said as FAILED.
      if (!(error instanceof ConvertError)) console.error(`[perception] ${FAILED} : ${String(error instanceof Error ? error.message : error).slice(0, 300)}`);
      settle(job, error instanceof ConvertError ? error : new ConvertError(FAILED));
    }
  }

  /** WebP bytes → PNG or JPEG bytes; with `zone` (IMAGE_ZONES), that part of a PNG, JPEG or WebP. */
  async function convert(bytes, zone) {
    checkImage(bytes, zone);
    return new Promise((resolve, reject) => {
      const job = { bytes, zone, resolve, reject, window: null, done: false, timer: null, deadline: Date.now() + timeoutMs };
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
const convertWebpToPng = (bytes, zone) => converter.convert(bytes, zone);
const closeImageConversions = () => converter.closeAll();

/** The bytes of a request, refused from the length of their base64 before anything is decoded. */
function requestBytes(base64, zone) {
  const refused = zone === undefined ? NOT_WEBP : NOT_CROPPABLE;
  if (typeof base64 !== 'string') throw new ConvertError(refused);
  if (base64.length > MAX_BASE64) throw new ConvertError(TOO_HEAVY);
  if (!BASE64.test(base64)) throw new ConvertError(refused);
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length > IMAGE_CONVERT_MAX_BYTES) throw new ConvertError(TOO_HEAVY);
  if (zone === undefined && !isWebp(bytes) && !isSvg(bytes)) throw new ConvertError(NOT_WEBP);
  return bytes;
}

/** Answers one worker request { type: 'image-convert', id, base64, zone? } with { type: 'image-converted', id, ok,
 * base64 | error }. Never rejects. */
async function handleImageConvert(message, convert, reply) {
  const id = message?.id;
  const zone = message?.zone;
  let answer;
  let webp = zone === undefined;
  try {
    const bytes = requestBytes(message?.base64, zone);
    webp = zone === undefined && isWebp(bytes);
    const image = await convert(bytes, zone);
    answer = { type: 'image-converted', id, ok: true, base64: image.toString('base64') };
  } catch (error) {
    if (!(error instanceof ConvertError)) console.error(`[perception] ${FAILED} : ${String(error instanceof Error ? error.message : error).slice(0, 300)}`);
    const said = error instanceof ConvertError ? error.message : FAILED;
    // Cutting a zone out of a PNG or a JPEG, or drawing an SVG, converts no WebP: the reason does not claim one.
    answer = { type: 'image-converted', id, ok: false, error: webp ? said : said.replaceAll(' WebP', '') };
  }
  try { reply(answer); } catch (error) { console.error(`[perception] réponse de conversion non transmise : ${error instanceof Error ? error.message : error}`); }
}

module.exports = {
  handleImageConvert, convertWebpToPng, closeImageConversions, createWebpConverter, openConversionWindow, chooseEncoding, ConvertError,
  IMAGE_CONVERT_MAX_SIDE, IMAGE_CONVERT_MAX_BYTES, IMAGE_CONVERT_MS, IMAGE_ZONES,
};
