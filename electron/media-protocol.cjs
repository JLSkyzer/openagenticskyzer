'use strict';
// The `oa-media:` protocol: plays a video or a sound the user attached (kept by its PATH, up to 500 Mo — never copied
// into the conversation) in the chat bubble. The page cannot read the disk, so the main process serves the file, with
// Range requests (seeking) handled by Chromium's own file loader.
//
// Only a path registered through `register` is served, under an unguessable id, and only a sound/video extension:
// the page never names a path in a URL, and a registered path cannot be turned into a way to read any other file.
const { randomUUID } = require('node:crypto');
const { statSync, createReadStream } = require('node:fs');
const { extname, isAbsolute } = require('node:path');
const { Readable } = require('node:stream');

const SCHEME = 'oa-media';
const HOST = 'm';
const ID = /^\/([0-9a-f-]{36})$/;
const MIME = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.ogv': 'video/ogg', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.mov': 'video/quicktime', '.avi': 'video/x-msvideo',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg',
  '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.wma': 'audio/x-ms-wma',
};

function createMediaStore({ max = 200 } = {}) {
  const files = new Map();
  const byPath = new Map();

  /** Answers `{ url, mime }` for an absolute path to an existing sound/video file; throws otherwise. */
  function register(path) {
    if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('Chemin de média invalide');
    const mime = MIME[extname(path).toLowerCase()];
    if (!mime) throw new Error('Ce n’est pas un son ni une vidéo');
    if (!statSync(path).isFile()) throw new Error('Fichier introuvable');
    let id = byPath.get(path);
    if (!id) {
      id = randomUUID();
      files.set(id, { path, mime });
      byPath.set(path, id);
      while (files.size > max) {
        const [oldest, entry] = files.entries().next().value;
        files.delete(oldest);
        byPath.delete(entry.path);
      }
    }
    return { url: `${SCHEME}://${HOST}/${id}`, mime };
  }

  // Never says why a request was refused. Answers the file to stream, or null.
  function resolve(url, method) {
    if (method !== 'GET' && method !== 'HEAD') return null;
    let parsed;
    try { parsed = new URL(url); } catch { return null; }
    const match = parsed.protocol === `${SCHEME}:` && parsed.host === HOST ? ID.exec(parsed.pathname) : null;
    return match ? files.get(match[1]) ?? null : null;
  }

  return { register, resolve };
}

// Must run before the app is ready. `stream` lets the media element seek.
function registerScheme(protocol) {
  protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }]);
}

/**
 * The byte window a `Range` header asks for, in a file of `size` bytes: `{ start, end }` (inclusive), `null` when there
 * is no (or an unusable) header — the whole file —, or `'unsatisfiable'`. Only a single `bytes=a-b` / `a-` / `-n` range.
 */
function parseRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === '' && match[2] === '')) return null;
  let start;
  let end;
  if (match[1] === '') {
    const last = Number(match[2]);
    if (last === 0) return 'unsatisfiable';
    start = Math.max(0, size - last);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  return start >= size || start > end ? 'unsatisfiable' : { start, end };
}

// Must run once the app is ready.
function installHandler(protocol, store) {
  protocol.handle(SCHEME, request => {
    const found = store.resolve(request.url, request.method);
    if (!found) return new Response(null, { status: 404 });
    let size;
    try { size = statSync(found.path).size; } catch { return new Response(null, { status: 404 }); }
    const base = { 'content-type': found.mime, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' };
    const range = parseRange(request.headers.get('range'), size);
    if (range === 'unsatisfiable') return new Response(null, { status: 416, headers: { ...base, 'content-range': `bytes */${size}` } });
    const window = range ?? { start: 0, end: size - 1 };
    const length = size === 0 ? 0 : window.end - window.start + 1;
    const headers = { ...base, 'content-length': String(length), ...(range ? { 'content-range': `bytes ${window.start}-${window.end}/${size}` } : {}) };
    const status = range ? 206 : 200;
    if (request.method === 'HEAD' || length === 0) return new Response(null, { status, headers });
    const stream = Readable.toWeb(createReadStream(found.path, { start: window.start, end: window.end }));
    return new Response(stream, { status, headers });
  });
}

module.exports = { SCHEME, MIME, createMediaStore, registerScheme, installHandler, parseRange };
