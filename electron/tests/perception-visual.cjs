'use strict';
// Run with Electron, not node (tests/run-perception-visual.cjs). Proves perception through the real built UI, the REAL
// worker.mjs and the REAL WebP conversion (image-convert.cjs, relayed by main.cjs's own interceptImageConvert):
//   1. Réglages › Perception: program « installé » (licence folded, MIT text), five cards in four levels, the
//      recommendation once the fit is read, the switch saved at once and kept after closing, an unsaved Général draft
//      kept across it, the project block, and no download asked by opening the tab.
//   2. A message with a PNG and a real WebP: « Analyse de l’image 1 sur 2… » seen live, two folded reports under the
//      message, report text shown literally without widening the bubble, the `look_at_image` card folded, the WebP decoded by
//      Chromium in a hidden window (about:blank, its own partition) and received by the fake server as a PNG, reports
//      kept after a page reload. Then lossless, alpha and a large photo WebP (JPEG fallback, generated in the page).
//   3. Perception off: the notice, its « Ouvrir Perception » button, and the notice gone after the next send.
// The chat model is the test seam's client against a scripted loopback server; the perception server is
// tests/support/fake-llama-server.mjs run by Node (workerData.testPerception.serverScript); the program and the model are
// « installed » by seeding a temporary home (OPENAGENT_HOME), as tests/worker-perception-turn.test.mts does. No real
// model, no real llama-server, no network beyond loopback.
//
// Without Electron (plain node), requiring this file only exports its helpers (home seeding, scripted chat server,
// worker options, PNG reading, the page functions), so they can be checked without a window.
const electron = require('electron');
const { Worker } = require('node:worker_threads');
const path = require('node:path');
const { join } = path;
const { mkdtemp, rm, mkdir, writeFile, readFile, readdir } = require('node:fs/promises');
const { existsSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { createServer } = require('node:http');
const assert = require('node:assert/strict');
const { capturePng, withTimeout } = require('./capture-helper.cjs');

const MODEL_ID = 'gemma-4-e4b';
const FAKE_SERVER_SCRIPT = join(__dirname, 'support', 'fake-llama-server.mjs');
const TEST_PROVIDER_MODULE = join(__dirname, 'support', 'test-model-provider.mts');
const WORKER = join(__dirname, '..', 'worker.mjs');
// Each perception answer takes this long (FAKE_LLAMA_MODE slow-answer): « Analyse de l’image 1 sur 2… » stays on screen.
const SLOW_MS = 1500;
// The fake's answer, i.e. every report's text: markup and Markdown that must show literally, and a word with no break.
const LONG_WORD = 'SANSESPACE'.repeat(40);
const REPORT_TEXT = `Image de test : <b>x</b> puis **y** puis ${LONG_WORD}`;
const MIB = 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// The fixtures, made with Pillow 12.3.0 (libwebp 1.6.0) on 2026-12-05 and decoded back by Pillow to check them: the PNG
// and the lossless WebP gave back their pixels exactly, the alpha WebP its alpha exactly. Chunks: lossy « VP8  »,
// lossless « VP8L », alpha « VP8X » + « ALPH » + « VP8  ». The pixels the lossless and alpha ones hold are recomputed
// below (LOSSLESS_RGB, ALPHA_OF) and compared with what the real conversion gives back.
//   capture.png              96×64 RGB: R = 2x, G = 4y, B = 200 or 40 in 8-pixel squares (PNG, optimised off)
//   photo-avec-perte.webp    the same pixels, lossy, quality 80
//   sans-perte.webp          64×48, lossless: LOSSLESS_RGB
//   transparence.webp        64×48 RGBA (30, 160, 220, ALPHA_OF(x)), lossy colours, quality 80
const FIXTURES = {
  'capture.png': 'iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAAy0lEQVR4nO3YMYrDMBRF0T9BC/XSspwsazpV41xQM4ScQypH1cUC835mXo+Zv37XzfPnV51fs4Y3BAoCBYGCQEGgIFBYs66bv543z7/rvDcoCBQECgIFgYJAQaCwZn3G98j803lvUBAoCBQECgIFgYJAwR602YOOuGJBoCBQECgIFAQK9qDNHnTEFQsCBYGCQEGgIFCwB232oCOuWBAoCBQECgIFgYI9aLMHHXHFgkBBoCBQECgIFOxBmz3oiCsWBAoCBYGCQEGgee8XE8Qy4O/kxywAAAAASUVORK5CYII=',
  'photo-avec-perte.webp': 'UklGRrQBAABXRUJQVlA4IKgBAAAwDwCdASpgAEAAPlkei0W/oaE/uUgD8AsJagUQVYJkBZAP0A0QD+AfgBZf/mA/gGzu/gH4AeQB+AH0qqLfsfgH4Z9CFXXm35Lfq11SOw3hD+Gf1o3gCf/13xH8yA2EnHPffizHA71N0m9sJ7DBUrX/Rr84d1jAfTvZIwwhZG875zIAAP70a7MKSJ5Eub7I5fO6eW46r3oXcCfWaK0YgvmK9a6YM3jQQL+XhjC3PfzdQXQfjx6pdl85JRXrvTXzgGARyG1uQ3mA22Im3ZsWnH4ysb6TicsktdflFFon+4tG3gM56hSssktdLD9ZPPjOvHbmf5OqvJVdPwM5gufJCdR1Fuhl0xUuA/a1NqlhIFOq0XwHI5c5iVJ2DRVKOUTvVbXREhdsWfbRcvTWWsV288rlqdWSJcxGtM4+qxoLVVF2mcqoByibSNbxLtni6Xg/Dmc6rRLO5KwhwEm0VQU3u7vQnJz8/E3MR1He/tU+Z3pe2f6Y1ScgvThrFJZpaR2xooVZaXcqAyw4ZDmeUa3QivznF1N1Qx5pxd1DyRPRajJi/SrtL4RW2SAA',
  'sans-perte.webp': 'UklGRj4AAABXRUJQVlA4TDEAAAAvP8ALAM1lRP9jISQgRP83SxYUY8D7PwFGf6CmbQOmkz/w/hWBpC3e9kdMAMDXy30HAA==',
  'transparence.webp': 'UklGRoAAAABXRUJQVlA4WAoAAAAQAAAAPwAALwAAQUxQSBcAAAABuQpE9D+gpm0DJh38ifevIiYgWWvcdwBWUDggQgAAANADAJ0BKkAAMAA+bTaYSSQjIqEiqACADYlnAHYA/AAAM99fEQfSAADxj//zNExzH7V///qcfmV/Mr/ZdmXzLAgAAA==',
};
const LOSSLESS_RGB = (x, y) => [(x * 4) & 255, (y * 5) & 255, (x * 3 + y * 2) & 255];
const ALPHA_OF = x => (x * 4) & 255;
// The large photo, generated in the page at run time (makePhotoWebp): its PNG is over 10 Mio, its JPEG well under (a
// Pillow model of these settings gave about 17 Mio of PNG and 3 Mio of JPEG; the real figures are printed by the run).
const PHOTO = { name: 'grande-photo.webp', width: 3200, height: 2400, amplitude: 32, quality: 0.9 };

// What the user types, and what the scripted chat model answers to each (the markers the waits look for).
const SAY = { images: 'regarde ces deux images', conversions: 'convertis ces trois images', off: 'et sans perception ?', after: 'merci' };
const ANSWER = { images: 'RÉPONSE-IMAGES', conversions: 'RÉPONSE-CONVERSIONS', off: 'RÉPONSE-SANS-PERCEPTION', after: 'RÉPONSE-MERCI', unexpected: 'RÉPONSE-INATTENDUE' };
const VOIR_CALL = { id: 'call-voir-1', type: 'function', function: { name: 'look_at_image', arguments: JSON.stringify({ question: 'Quelle couleur domine ?', image: 'capture.png' }) } };

// ── Helpers that need no Electron ─────────────────────────────────────────────────────────────────────────────────────

/** The temporary data home: the program and the model « installed », perception on with that model (Task 12's seed). */
async function seedHome(home) {
  const { PERCEPTION_MODELS, PERCEPTION_RUNTIME } = await import('../core/perception-catalogue.mts');
  const model = PERCEPTION_MODELS.find(entry => entry.id === MODEL_ID);
  // The program: its marker names the pinned build; llama-server.exe is an empty file, never run (the seam runs the fake).
  const current = join(home, 'perception', 'runtime', 'current');
  await mkdir(current, { recursive: true });
  await writeFile(join(current, 'runtime.json'), JSON.stringify({ build: PERCEPTION_RUNTIME.build, sha256: '0'.repeat(64), installedAt: '2026-12-05T00:00:00.000Z' }));
  await writeFile(join(current, 'llama-server.exe'), '');
  const dir = join(home, 'models', 'perception', ...model.repo.split('/'));
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, model.model.path), 'ab');
  await writeFile(join(dir, model.mmproj.path), 'abc');
  await writeFile(join(home, 'perception-models.json'), JSON.stringify([{
    id: model.id, dir, files: [{ name: model.model.path, size: 2 }, { name: model.mmproj.path, size: 3 }], installedAt: '2026-12-05T00:00:00.000Z',
  }]));
  // No folder restored at start: the test opens its folder by a click, and again after the reload.
  await writeFile(join(home, 'config.json'), JSON.stringify({ perception_enabled: true, perception_model: MODEL_ID, restore_last_folder: false }));
}

/** The text the user typed in a chat request message (a string, or the text parts of a list). */
function typedText(message) {
  const content = message?.content;
  if (typeof content === 'string') return content;
  return Array.isArray(content) ? content.filter(part => part?.type === 'text').map(part => part.text).join('\n') : '';
}

/** The scripted chat model's answer to a request: `look_at_image` on the first message, then a marker per message. */
function replyFor(body) {
  const last = body.messages.at(-1);
  if (last?.role === 'tool') return { content: ANSWER.images };
  const text = typedText(last);
  if (text.endsWith(SAY.images)) return { content: '', tool_calls: [VOIR_CALL] };
  for (const key of ['conversions', 'off', 'after']) if (text.endsWith(SAY[key])) return { content: ANSWER[key] };
  return { content: ANSWER.unexpected };
}

/** The scripted chat model on loopback; every request kept in `seen`. */
async function startChatServer() {
  const seen = [];
  const server = createServer((request, response) => {
    let raw = '';
    request.on('data', chunk => { raw += chunk; });
    request.on('end', () => {
      const body = JSON.parse(raw);
      seen.push(body);
      const message = replyFor(body);
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ choices: [{ message, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }] }));
    });
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const testModel = { base_url: `http://127.0.0.1:${server.address().port}/v1`, model: 'test-model', contextWindow: 32768 };
  return { server, seen, testModel };
}

/** The worker's options: the temp home, the fake perception server (slow answers, the report text above), the seams. */
function workerOptions(home, record) {
  return {
    env: {
      ...process.env, OPENAGENT_HOME: home, FAKE_LLAMA_RECORD: record, FAKE_LLAMA_MAX_LIFE_MS: '240000',
      FAKE_LLAMA_MODE: 'slow-answer', FAKE_LLAMA_SLOW_MS: String(SLOW_MS), FAKE_LLAMA_REPLY: REPORT_TEXT,
    },
    workerData: { testProviderModule: TEST_PROVIDER_MODULE, testPerception: { serverScript: FAKE_SERVER_SCRIPT } },
  };
}

/** The fake perception servers' lines (start / request), in order. */
async function fakeRecord(file) {
  if (!existsSync(file)) return [];
  return (await readFile(file, 'utf8')).split('\n').filter(Boolean).map(line => JSON.parse(line));
}
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };

/**
 * Whether `pid` is still the fake perception server a record's start line names: alive, and its command line runs
 * fake-llama-server.mjs with that line's port. A pid reused since by another process (a game, Java, another node) is
 * not it. The runner uses the same check before killing anything.
 */
function isRunFake(pid, port) {
  if (!alive(pid)) return false;
  const { spawnSync } = require('node:child_process');
  const query = process.platform === 'win32'
    ? spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter 'ProcessId=${Number(pid)}').CommandLine`], { encoding: 'utf8', timeout: 20000, windowsHide: true })
    : spawnSync('ps', ['-o', 'args=', '-p', String(Number(pid))], { encoding: 'utf8', timeout: 20000 });
  const line = query.stdout || '';
  return line.includes('fake-llama-server.mjs') && new RegExp(`--port\\s+${Number(port)}(\\s|$)`).test(line);
}

/** Resolves once none of the record's fake servers is still itself (dead, or its pid now someone else's); bounded. */
async function fakesGone(record, timeoutMs = 15000) {
  const starts = (await fakeRecord(record)).filter(line => line.kind === 'start');
  const gone = new Set();
  const end = Date.now() + timeoutMs;
  for (;;) {
    for (const line of starts) if (!gone.has(line.pid) && !isRunFake(line.pid, line.port)) gone.add(line.pid);
    const left = starts.filter(line => !gone.has(line.pid));
    if (left.length === 0) return { started: starts.length, left: [] };
    if (Date.now() > end) return { started: starts.length, left: left.map(line => line.pid) };
    await new Promise(resolve => setTimeout(resolve, 500));
  }
}
/** The image a recorded perception request carried: { length, head } of its data URI (fake-llama-server.mjs). */
const requestImage = line => line.body.messages[0].content.find(part => part.type === 'image_url').image_url.url;

/** A PNG's signature and header fields. */
function pngInfo(bytes) {
  return {
    signature: bytes.subarray(0, 8).equals(PNG_SIGNATURE), chunk: bytes.toString('latin1', 12, 16),
    width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), colorType: bytes[25],
  };
}
const isJpeg = bytes => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
/** The data URI the worker builds from converted bytes (core/perception.mts imageFromBytes): its length and head. */
const uriOf = (bytes, type) => ({ length: `data:image/${type};base64,`.length + bytes.toString('base64').length, head: `data:image/${type};base64,`.slice(0, 16) });

/**
 * Compares decoded pixels (`data`, 4 bytes a pixel, `width`×`height`) with `expected(x, y)` → { r, g, b } and/or { a }.
 * The byte order of a raw bitmap depends on the platform (BGRA on Windows): both orders are tried, and the one with
 * no mismatch is named. Returns { order, mismatches } for the best order.
 */
function comparePixels({ data, width, height }, expected) {
  const orders = { BGRA: { r: 2, g: 1, b: 0, a: 3 }, RGBA: { r: 0, g: 1, b: 2, a: 3 } };
  let best = null;
  for (const [order, at] of Object.entries(orders)) {
    let mismatches = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const want = expected(x, y);
        const i = (y * width + x) * 4;
        for (const channel of Object.keys(want)) if (data[i + at[channel]] !== want[channel]) mismatches += 1;
      }
    }
    if (best === null || mismatches < best.mismatches) best = { order, mismatches };
  }
  return best;
}

// ── Page functions (their source is sent to the page) ─────────────────────────────────────────────────────────────────

/** In the page: a photo-like WebP (smooth colours plus seeded noise), encoded by Chromium. */
async function makePhotoWebp(width, height, amplitude, quality) {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  const image = context.createImageData(width, height);
  const data = image.data;
  let seed = 0x2545f491;
  const noise = () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return ((seed >>> 0) / 4294967296 * 2 - 1) * amplitude;
  };
  for (let y = 0, i = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1, i += 4) {
      data[i] = 128 + 90 * Math.sin(x / 97 + y / 151) + noise();
      data[i + 1] = 128 + 90 * Math.sin(x / 131 - y / 83) + noise();
      data[i + 2] = 128 + 90 * Math.cos((x + y) / 173) + noise();
      data[i + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  const began = performance.now();
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality });
  const encodeMs = Math.round(performance.now() - began);
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('lecture du WebP généré impossible'));
    reader.readAsDataURL(blob);
  });
  return { type: blob.type, size: blob.size, encodeMs, base64: url.slice(url.indexOf(',') + 1) };
}

/** In the page: records every text the turn status line shows (a MutationObserver: nothing is missed between polls). */
function watchTurnLabels() {
  window.__oaLabels = [];
  const seen = () => {
    const label = document.querySelector('[data-testid="oa-turn-label"]')?.textContent;
    if (label && window.__oaLabels.at(-1) !== label) window.__oaLabels.push(label);
  };
  window.__oaLabelObserver?.disconnect();
  window.__oaLabelObserver = new MutationObserver(seen);
  window.__oaLabelObserver.observe(document.body, { subtree: true, childList: true, characterData: true });
  seen();
  return true;
}

/** In the page: the report groups on screen, user messages' and `look_at_image` cards' apart, each report as shown. */
function readReportGroups() {
  const report = element => {
    const text = element.querySelector('[data-testid="oa-perception-report-text"]');
    return {
      open: element.open, status: element.dataset.status,
      summary: element.querySelector('[data-testid="oa-perception-report-summary"]')?.textContent ?? null,
      name: element.querySelector('[data-testid="oa-perception-report-name"]')?.textContent ?? null,
      text: text?.textContent ?? null, markup: text ? text.children.length : null,
    };
  };
  const groups = [...document.querySelectorAll('[data-testid="oa-perception-reports"]')];
  return {
    user: groups.filter(group => !group.closest('[data-testid="oa-tool-message"]')).map(group => [...group.querySelectorAll('[data-testid="oa-perception-report"]')].map(report)),
    voir: [...document.querySelectorAll('[data-testid="oa-tool-message"]')]
      .filter(card => card.querySelector('[data-testid="oa-tool-name"]')?.textContent === 'look_at_image')
      .map(card => ({ text: card.textContent, reports: [...card.querySelectorAll('[data-testid="oa-perception-report"]')].map(report) })),
  };
}

/** In the page: opens the first user message's reports and measures them against the bubble's column and the chat. */
function openFirstReportsAndMeasure() {
  const group = [...document.querySelectorAll('[data-testid="oa-perception-reports"]')].find(element => !element.closest('[data-testid="oa-tool-message"]'));
  const reports = [...group.querySelectorAll('[data-testid="oa-perception-report"]')];
  for (const element of reports) element.open = true;
  for (const element of document.querySelectorAll('[data-testid="oa-tool-message"] [data-testid="oa-perception-report"]')) element.open = true;
  reports[0].scrollIntoView({ block: 'start' });
  return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
    const scroll = document.querySelector('[data-testid="oa-chat-scroll"]');
    const column = group.closest('.max-w-xl');
    resolve({
      chatScrollWidth: scroll.scrollWidth, chatClientWidth: scroll.clientWidth,
      columnMax: parseFloat(getComputedStyle(column).maxWidth), columnWidth: column.getBoundingClientRect().width,
      reports: reports.map(element => {
        const text = element.querySelector('[data-testid="oa-perception-report-text"]');
        return { open: element.open, width: element.getBoundingClientRect().width, textScrollWidth: text.scrollWidth, textClientWidth: text.clientWidth };
      }),
    });
  })));
}

module.exports = {
  seedHome, typedText, replyFor, startChatServer, workerOptions, fakeRecord, isRunFake, fakesGone, requestImage, pngInfo, isJpeg, uriOf, comparePixels,
  makePhotoWebp, watchTurnLabels, readReportGroups, openFirstReportsAndMeasure,
  FIXTURES, LOSSLESS_RGB, ALPHA_OF, PHOTO, SAY, ANSWER, VOIR_CALL, REPORT_TEXT, MODEL_ID, SLOW_MS,
};

// ── The window test ───────────────────────────────────────────────────────────────────────────────────────────────────

async function waitFor(fn, { timeout = 15000, interval = 50, what = 'condition' } = {}) {
  const start = Date.now();
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error(`waitFor timed out: ${what}`);
    await new Promise(resolve => setTimeout(resolve, interval));
  }
}
function flush() {
  return Promise.all([
    new Promise(resolve => process.stdout.write('', resolve)),
    new Promise(resolve => process.stderr.write('', resolve)),
  ]);
}
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const info = line => process.stdout.write(`INFO ${line}\n`);

/** Ends the worker the way main.cjs quits (op shutdown: it waits for its native calls, frees the Llama, stops its
 * perception servers, then exits itself), as tests/hardware-visual.cjs does: Worker.terminate() during a native call
 * crashes the process (0xC0000409). 60 s for the worker to end by itself, then terminate() for at most 5 s. Resolves
 * null once the thread is gone, or what it was still waiting for. */
async function endWorker(worker) {
  if (worker.threadId === -1) return null;
  let timer;
  let last = null;
  const onReport = message => { if (message?.type === 'quit-wait') last = { at: Date.now(), ...message }; };
  worker.on('message', onReport);
  const exited = new Promise(resolve => worker.once('exit', () => resolve('exited')));
  worker.postMessage({ op: 'shutdown', id: 'test-shutdown' });
  const outcome = await Promise.race([exited, new Promise(resolve => { timer = setTimeout(() => resolve('timeout'), 60000); })]);
  clearTimeout(timer);
  worker.off('message', onReport);
  if (outcome === 'exited') return null;
  const detail = last
    ? `last report ${Math.round((Date.now() - last.at) / 1000)} s ago, phase « ${last.phase} », waiting for: ${(last.waiting ?? []).join(', ') || 'nothing tracked'}`
    : 'no report at all since the shutdown op: its thread is blocked in a synchronous native call';
  process.stderr.write(`note: the worker did not end within 60 s of shutdown (${detail}): terminate() for at most 5 s\n`);
  await withTimeout(worker.terminate(), 5000, 'Worker.terminate()').catch(error => process.stderr.write(`note: ${error.message}\n`));
  return detail;
}

function main() {
  const { app, BrowserWindow, ipcMain, session, nativeImage } = electron;
  const { buildCsp, interceptImageConvert, killPerceptionServers } = require('../main.cjs');
  const { convertWebpToPng, closeImageConversions } = require('../image-convert.cjs');
  // Chromium's own profile in this run's folder (the runner removes it), never the user's.
  const { mkdtempSync, mkdirSync } = require('node:fs');
  const userData = join(process.env.OPENAGENT_PERCEPTION_RUN_DIR || mkdtempSync(join(tmpdir(), 'openagent-perception-profile-')), 'electron-user-data');
  mkdirSync(userData, { recursive: true });
  app.setPath('userData', userData);
  app.disableHardwareAcceleration();
  app.on('window-all-closed', () => {});

  // Every window opened during the run, but the test's own: what the conversion did with it.
  const opened = [];
  app.on('browser-window-created', (_event, created) => {
    const entry = { id: created.id, partition: created.webContents.session === session.fromPartition('image-convert'), visibleAtStart: created.isVisible(), shown: false, loaded: [], visibleAtLoad: null, closed: false };
    created.on('show', () => { entry.shown = true; });
    created.webContents.on('did-finish-load', () => { entry.loaded.push(created.webContents.getURL()); entry.visibleAtLoad = created.isVisible(); });
    created.on('closed', () => { entry.closed = true; });
    opened.push(entry);
  });

  app.whenReady().then(async () => {
    const parent = process.env.OPENAGENT_PERCEPTION_RUN_DIR || tmpdir();
    const root = await mkdtemp(join(parent, 'openagent-perception-'));
    const home = join(root, 'home');
    const folder = join(root, 'projet');
    const files = join(root, 'files');
    const record = join(root, 'fake-llama.jsonl');
    await Promise.all([mkdir(home), mkdir(folder), mkdir(files)]);
    // Outside the run root (removed by `finally`): the captures outlive the run.
    const screenshotDir = process.env.OPENAGENT_PERCEPTION_SCREENSHOT_DIR || await mkdtemp(join(tmpdir(), 'openagent-perception-captures-'));
    await mkdir(screenshotDir, { recursive: true });
    await seedHome(home);
    const paths = {};
    for (const [name, base64] of Object.entries(FIXTURES)) {
      paths[name] = join(files, name);
      await writeFile(paths[name], Buffer.from(base64, 'base64'));
    }
    const { PERCEPTION_MODELS, PERCEPTION_RUNTIME, LLAMA_CPP_LICENSE } = await import('../core/perception-catalogue.mts');
    const { reportSummary } = await import('../renderer-src/src/state/perception-reports.ts');
    const model = PERCEPTION_MODELS.find(entry => entry.id === MODEL_ID);

    const pageMessages = [];
    const ops = [];
    const offLoopback = [];
    const conversions = [];
    let win;
    let worker;
    let chat;
    try {
      chat = await startChatServer();
      // The real conversion, relayed by main.cjs's own interception; each one measured.
      const convert = async bytes => {
        const entry = { inputBytes: bytes.length, ms: null, output: null, error: null };
        conversions.push(entry);
        const began = Date.now();
        try {
          entry.output = await convertWebpToPng(bytes);
          return entry.output;
        } catch (error) {
          entry.error = error.message;
          throw error;
        } finally {
          entry.ms = Date.now() - began;
        }
      };
      worker = new Worker(WORKER, workerOptions(home, record));
      const pending = new Map();
      worker.on('message', message => {
        if (interceptImageConvert(message, worker, { convert, quitting: false })) return;
        const done = pending.get(message.id);
        if (done) { pending.delete(message.id); message.ok ? done.resolve(message.result) : done.reject(new Error(message.error)); }
        if (win && !win.isDestroyed()) win.webContents.send('backend-message', message);
      });
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [buildCsp(true)] } });
      });
      // The page asks nothing of the network: any http(s)/ws request off loopback is refused and counted.
      session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
        let remote = false;
        if (/^(https?|wss?):/i.test(details.url)) {
          let host = '';
          try { host = new URL(details.url).hostname; } catch { /* counted below */ }
          remote = !['127.0.0.1', 'localhost', '[::1]'].includes(host);
        }
        if (remote) offLoopback.push(details.url.slice(0, 160));
        callback({ cancel: remote });
      });
      ipcMain.handle('backend-request', (_event, request) => {
        ops.push(request.op);
        if (request.op === 'open-folder') return folder;
        const outgoing = request.op === 'send' ? { ...request, payload: { ...request.payload, testModel: chat.testModel } } : request;
        const id = `${Date.now()}-${Math.random()}`;
        return new Promise((resolve, reject) => {
          pending.set(id, { resolve, reject });
          worker.postMessage({ ...outgoing, id });
        });
      });

      win = new BrowserWindow({
        show: true, opacity: 0, focusable: false, width: 1280, height: 800,
        webPreferences: { preload: path.join(__dirname, '..', 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
      });
      win.webContents.on('console-message', event => pageMessages.push(`[${event.level}] ${event.message}`));
      await win.loadFile(path.join(__dirname, '..', 'renderer-dist', 'index.html'));
      await pause(500);

      const js = async (code, ms = 10000) => {
        try { return await withTimeout(win.webContents.executeJavaScript(code), ms, 'executeJavaScript'); }
        catch (error) { throw new Error(`page script failed: ${code.replace(/\s+/g, ' ').slice(0, 160)} — ${error.message.split('\n')[0]}`); }
      };
      const q = value => JSON.stringify(value);
      const click = selector => js(`document.querySelector(${q(selector)}).click()`);
      const exists = selector => js(`!!document.querySelector(${q(selector)})`);
      const countOf = selector => js(`document.querySelectorAll(${q(selector)}).length`);
      const textOf = selector => js(`document.querySelector(${q(selector)})?.textContent ?? null`);
      const isIdle = () => js(`document.getElementById('oa-send-btn')?.textContent === '➤'`);
      const answered = marker => js(`[...document.querySelectorAll('[data-testid="oa-assistant-bubble"]')].filter(e => e.textContent.includes(${q(marker)})).length === 1`);
      const toasts = () => countOf('[data-testid="oa-toast"]');
      const setText = message => js(`(() => {
        const el = document.getElementById('oa-input-ta');
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, ${q(message)});
        el.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      const pressEnter = () => js(`document.getElementById('oa-input-ta').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
      const diskMessages = async () => JSON.parse(await readFile(join(folder, '.openagent', 'conversations.json'), 'utf8')).branches.find(b => b.id === 'main').messages;
      const diskConfig = async () => JSON.parse(await readFile(join(home, 'config.json'), 'utf8'));
      const reportGroups = () => js(`(${readReportGroups})()`);
      const otherWindows = () => opened.filter(entry => entry.id !== win.id);
      // Two frames, then a capture thrown away, then the real one (lesson 2026-10-02: a stale frame otherwise).
      const snap = async name => {
        await js('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
        await capturePng(win);
        await writeFile(join(screenshotDir, name), await capturePng(win));
      };
      const dbg = win.webContents.debugger;
      dbg.attach('1.3');
      const chooseFiles = async list => {
        const { root: doc } = await withTimeout(dbg.sendCommand('DOM.getDocument', { depth: 0 }), 10000, 'DOM.getDocument');
        const { nodeId } = await withTimeout(dbg.sendCommand('DOM.querySelector', { nodeId: doc.nodeId, selector: '#oa-file-input' }), 10000, 'DOM.querySelector');
        await withTimeout(dbg.sendCommand('DOM.setFileInputFiles', { files: list, nodeId }), 10000, 'DOM.setFileInputFiles');
      };
      const openFolder = async () => {
        await click('#oa-open-folder-btn');
        await waitFor(() => exists('[data-testid="oa-folder-entry"][data-active="true"]'), { what: 'the folder active' });
        await pause(300);
      };
      const send = async (say, marker, attachments = []) => {
        if (attachments.length) {
          await chooseFiles(attachments);
          await waitFor(async () => (await countOf('[data-testid="oa-attachment-chip"]')) === attachments.length, { timeout: 20000, what: `${attachments.length} chips` });
        }
        await setText(say);
        await pressEnter();
        await waitFor(async () => await answered(marker) && await isIdle(), { timeout: 120000, what: `the answer ${marker}` });
      };
      const openSettingsTab = async tab => {
        await click('#oa-settings-btn');
        await waitFor(() => exists('[data-testid="oa-settings-dialog"]'), { what: 'settings open' });
        await waitFor(() => exists(`[data-testid="oa-settings-tab"][data-tab="${tab}"]`), { what: `tab ${tab} listed` });
        await click(`[data-testid="oa-settings-tab"][data-tab="${tab}"]`);
        await waitFor(() => js(`document.querySelector('[data-testid="oa-settings-panel"]')?.dataset.tab === ${q(tab)}`), { what: `panel ${tab}` });
      };
      const closeSettings = async () => {
        await click('#oa-settings-close-btn');
        await waitFor(async () => !(await exists('[data-testid="oa-settings-dialog"]')), { what: 'settings closed' });
      };
      const switchOn = () => js(`document.querySelector('[data-testid="oa-perception-switch"]')?.checked ?? null`);
      const READY = 'Perception prête : les images jointes à un message seront analysées avant la réponse.';
      const OFF = 'Perception pas prête : la perception est désactivée.';
      const readiness = () => textOf('[data-testid="oa-perception-readiness"]');
      const DOWNLOAD_OPS = ['perception-model-download', 'perception-runtime-install', 'catalogue-install', 'cuda-pack-install'];

      await openFolder();

      // ── 1. Réglages › Perception ───────────────────────────────────────────────────────────────────────────────────
      await openSettingsTab('general');
      await waitFor(async () => (await countOf('input[data-setting="agent_mode"]')) === 3, { what: 'Général loaded' });
      const savedMode = await js(`document.querySelector('input[data-setting="agent_mode"]:checked')?.value ?? null`);
      const draftMode = savedMode === 'plan' ? 'ask' : 'plan';
      await click(`input[data-setting="agent_mode"][value="${draftMode}"]`);
      await waitFor(() => js(`document.querySelector('input[data-setting="agent_mode"]:checked')?.value === ${q(draftMode)}`), { what: 'a Général draft' });

      const opsAtTab = ops.length;
      await click('[data-testid="oa-settings-tab"][data-tab="perception"]');
      await waitFor(() => exists('[data-testid="oa-perception-runtime"]'), { timeout: 45000, what: 'the perception status read' });

      // The program, installed: no download size (the « 37 Mio » line is the absent state only), only « Supprimer ».
      const runtime = await js(`(() => {
        const el = document.querySelector('[data-testid="oa-perception-runtime"]');
        return { state: el.dataset.state, title: el.querySelector('span').textContent, text: el.querySelector('[data-testid="oa-perception-runtime-text"]').textContent,
          buttons: [...el.querySelectorAll('button')].map(b => [b.dataset.testid, b.textContent]), progress: !!el.querySelector('progress') };
      })()`);
      assert.deepEqual(runtime, {
        state: 'installed', title: `Programme llama.cpp ${PERCEPTION_RUNTIME.build}`, text: `Installé (version ${PERCEPTION_RUNTIME.build}).`,
        buttons: [['oa-perception-runtime-remove-btn', 'Supprimer']], progress: false,
      });
      // The licence: folded at first, the full MIT text once opened.
      assert.equal(await js(`document.querySelector('[data-testid="oa-perception-licence"]').open`), false, 'the licence is folded at first');
      await click('[data-testid="oa-perception-licence"] summary');
      await waitFor(() => js(`document.querySelector('[data-testid="oa-perception-licence"]').open === true`), { what: 'licence opened' });
      assert.equal(await textOf('[data-testid="oa-perception-licence"] pre'), LLAMA_CPP_LICENSE, 'the MIT text, whole');
      assert.match(LLAMA_CPP_LICENSE, /^MIT License\n/);

      // The cards: wait until the fit is read (engine started), or said unknown for good (12 retries of 5 s at most).
      await waitFor(() => js(`(() => {
        const lines = [...document.querySelectorAll('[data-testid="oa-perception-card-line"]')].map(l => l.textContent);
        return lines.length > 0 && !lines.some(l => l.includes('lecture du matériel en cours'));
      })()`), { timeout: 150000, what: 'the fit of the models read' });
      // 150 s: the tab gives up after 12 retries 5 s apart, and each status read may itself wait up to 20 s for the engine.
      assert.deepEqual(await js(`[...document.querySelectorAll('[data-testid="oa-perception-level"]')].map(e => e.dataset.level)`), ['light', 'medium', 'strong', 'very-strong'], 'four levels');
      const cards = await js(`[...document.querySelectorAll('[data-testid="oa-perception-card"]')].map(card => ({
        model: card.dataset.model, level: card.closest('[data-testid="oa-perception-level"]')?.dataset.level,
        recommended: card.dataset.recommended, installed: card.dataset.installed,
        badges: [...card.querySelectorAll('[data-testid="oa-perception-card-badge"]')].map(b => b.textContent),
        lines: [...card.querySelectorAll('[data-testid="oa-perception-card-line"]')].map(l => l.textContent),
        buttons: [...card.querySelectorAll('button')].map(b => b.dataset.testid),
      }))`);
      assert.deepEqual(cards.map(card => [card.model, card.level]), PERCEPTION_MODELS.map(entry => [entry.id, entry.level]), 'five cards, each under its level');
      for (const card of cards) {
        const entry = PERCEPTION_MODELS.find(item => item.id === card.model);
        const memory = card.lines.filter(line => line.startsWith('Mémoire'));
        assert.equal(memory.length, 2, `${card.model}: two memory lines`);
        assert.ok(memory.every(line => line.includes('estimée')), `${card.model}: memory said estimated (${memory.join(' | ')})`);
        assert.ok(card.badges.includes(entry.tried ? 'essayé' : 'non essayé'), `${card.model}: tried badge (${card.badges.join(', ')})`);
        assert.equal(card.badges.includes('Recommandé pour cette machine'), card.recommended === 'true', `${card.model}: the badge goes with data-recommended`);
        if (card.model === MODEL_ID) {
          assert.equal(card.installed, 'true');
          assert.ok(card.badges.includes('Utilisé'), 'the installed global model is « Utilisé »');
          assert.deepEqual(card.buttons, ['oa-perception-remove-btn']);
        } else {
          assert.equal(card.installed, 'false');
          assert.deepEqual(card.buttons, ['oa-perception-download-btn'], `${card.model}: only « Télécharger »`);
        }
      }
      const fitUnknown = await exists('[data-testid="oa-perception-fit-unknown"]');
      const recommended = cards.filter(card => card.recommended === 'true');
      assert.ok(recommended.length <= 1, 'one recommended card at most');
      if (fitUnknown) assert.equal(recommended.length, 0, 'no recommendation when the fit is unknown');
      for (const card of recommended) {
        if (!PERCEPTION_MODELS.find(item => item.id === card.model).tried) {
          assert.ok(card.badges.includes('Recommandé pour cette machine') && card.badges.includes('non essayé'), 'an untried recommended card says both');
        }
      }
      info(`fit: ${fitUnknown ? `unknown (${await textOf('[data-testid="oa-perception-fit-unknown"]')})` : 'read'}; recommended: ${recommended.map(card => `${card.model} [${card.badges.join(', ')}]`).join('') || 'none'}`);

      // The project block: three modes (inherit active) and the model select, « Modèle global (…) » first.
      const project = await js(`(() => {
        const el = document.querySelector('[data-testid="oa-perception-project"]');
        if (!el) return null;
        return { modes: [...el.querySelectorAll('[data-testid="oa-perception-project-mode"]')].map(b => [b.dataset.mode, b.textContent, b.dataset.active]),
          options: [...el.querySelectorAll('[data-testid="oa-perception-project-model"] option')].map(o => o.textContent) };
      })()`);
      assert.deepEqual(project, {
        modes: [['inherit', 'Hériter', 'true'], ['on', 'Activée', 'false'], ['off', 'Désactivée', 'false']],
        options: [`Modèle global (${model.name})`, model.name],
      });
      assert.ok(project.options[0].startsWith('Modèle global'));

      // The switch: on and ready, then off — saved at once (the readiness line comes from the status read after it).
      assert.equal(await switchOn(), true);
      assert.equal(await readiness(), READY);
      await click('[data-testid="oa-perception-switch"]');
      await waitFor(async () => await readiness() === OFF, { what: 'perception off, read back' });
      assert.equal(await switchOn(), false);
      assert.equal((await diskConfig()).perception_enabled, false, 'saved at once');
      // The Général draft is still there, and still unsaved.
      await click('[data-testid="oa-settings-tab"][data-tab="general"]');
      await waitFor(async () => (await countOf('input[data-setting="agent_mode"]')) === 3, { what: 'Général again' });
      assert.equal(await js(`document.querySelector('input[data-setting="agent_mode"]:checked')?.value`), draftMode, 'the Général draft survived the toggle');
      assert.notEqual((await diskConfig()).agent_mode, draftMode, 'and was not saved by it');
      // Closing over that unsaved draft asks first (lot D, D1): here it is thrown away on purpose.
      await click('#oa-settings-close-btn');
      await waitFor(() => exists('[data-testid="oa-settings-unsaved"]'), { what: 'the unsaved-changes question' });
      await click('#oa-settings-unsaved-discard-btn');
      await waitFor(async () => !(await exists('[data-testid="oa-settings-dialog"]')), { what: 'settings closed' });
      assert.notEqual((await diskConfig()).agent_mode, draftMode, 'the discarded draft was not saved');
      // Closed and reopened: still off. Then on again.
      await openSettingsTab('perception');
      await waitFor(async () => await readiness() === OFF, { timeout: 45000, what: 'the status read again, off' });
      assert.equal(await switchOn(), false, 'the switch stayed off after closing');
      assert.equal(await js(`document.querySelector('[data-testid="oa-perception-licence"]').open`), false, 'folded again on a new opening');
      await click('[data-testid="oa-perception-switch"]');
      await waitFor(async () => await readiness() === READY, { what: 'perception on again' });
      assert.equal((await diskConfig()).perception_enabled, true);
      const asked = ops.slice(opsAtTab);
      assert.deepEqual(asked.filter(op => DOWNLOAD_OPS.includes(op)), [], `no download asked by the tab (${asked.join(', ')})`);
      assert.ok(asked.includes('perception-status'));
      await js(`document.querySelector('[data-testid="oa-perception"]').scrollIntoView({ block: 'start' })`);
      await snap('perception-1-reglages.png');
      await closeSettings();

      // ── 2. A message with a PNG and a real WebP ────────────────────────────────────────────────────────────────────
      await js(`(${watchTurnLabels})()`);
      await send(SAY.images, ANSWER.images, [paths['capture.png'], paths['photo-avec-perte.webp']]);
      const labels = await js('window.__oaLabels');
      for (const label of ['Analyse de l’image 1 sur 2…', 'Analyse de l’image 2 sur 2…']) assert.ok(labels.includes(label), `« ${label} » seen while running (${labels.join(' / ')})`);

      const firstMessages = await diskMessages();
      const user = firstMessages[0];
      assert.equal(user.content, SAY.images);
      assert.deepEqual(user.perception.map(report => [report.status, report.source.name, report.source.index]), [['ok', 'capture.png', 0], ['ok', 'photo-avec-perte.webp', 1]]);
      const voirSaved = firstMessages.find(message => message.role === 'tool' && message.tool_call_id === VOIR_CALL.id);
      assert.equal(voirSaved?.name, 'look_at_image');
      assert.equal(voirSaved.perception.status, 'ok');
      const expectedUser = user.perception.map(report => ({ open: false, status: 'ok', summary: reportSummary(report), name: report.source.name, text: REPORT_TEXT, markup: 0 }));
      const expectedVoir = { open: false, status: 'ok', summary: reportSummary(voirSaved.perception), name: 'capture.png', text: REPORT_TEXT, markup: 0 };
      for (const expected of [...expectedUser, expectedVoir]) assert.match(expected.summary, /^Rapport de perception · indicatif · Gemma 4 E4B · \d+(,\d)? s$/);
      const checkGroups = groups => {
        assert.equal(groups.user.length, 1, 'one message with reports');
        assert.deepEqual(groups.user[0], expectedUser, 'two folded reports under the message, text shown literally');
        assert.equal(groups.voir.length, 1, 'one voir card');
        assert.deepEqual(groups.voir[0].reports, [expectedVoir], 'the voir card: its report, folded');
        assert.equal(groups.voir[0].text.includes('RAPPORT'), false, 'no « <<RAPPORT » block shown in the voir card');
      };
      checkGroups(await reportGroups());
      assert.equal(await js(`document.querySelector('[data-testid="oa-chat-scroll"]').textContent.includes('<<RAPPORT')`), false);

      // The fake perception server: the PNG as sent, the WebP as the PNG Chromium made of it, then voir's PNG.
      const firstLines = await fakeRecord(record);
      const firstRequests = firstLines.filter(line => line.kind === 'request');
      assert.equal(firstRequests.length, 3, 'two analyses and one voir');
      assert.equal(conversions.length, 1, 'one conversion: the WebP');
      const lossy = conversions[0];
      assert.equal(lossy.error, null, `conversion: ${lossy.error}`);
      assert.equal(lossy.inputBytes, Buffer.from(FIXTURES['photo-avec-perte.webp'], 'base64').length);
      assert.deepEqual(pngInfo(lossy.output), { signature: true, chunk: 'IHDR', width: 96, height: 64, colorType: pngInfo(lossy.output).colorType });
      const pngUri = `data:image/png;base64,${FIXTURES['capture.png']}`;
      const sentPng = { length: pngUri.length, head: pngUri.slice(0, 16) };
      const imagesSent = firstRequests.map(requestImage);
      assert.deepEqual(imagesSent.slice(0, 2).sort((a, b) => a.length - b.length), [sentPng, uriOf(lossy.output, 'png')].sort((a, b) => a.length - b.length), 'the PNG as is, the WebP as a PNG');
      assert.deepEqual(imagesSent[2], sentPng, 'voir looked at the PNG');
      // The conversion window: its own partition, about:blank, never shown, gone.
      assert.equal(otherWindows().length, 1, 'one conversion window');
      assert.deepEqual(otherWindows().map(entry => [entry.partition, entry.loaded, entry.visibleAtStart, entry.visibleAtLoad, entry.shown, entry.closed]), [[true, ['about:blank'], false, false, false, true]]);
      assert.equal(BrowserWindow.getAllWindows().length, 1, 'only the test window is left');
      info(`lossy WebP ${lossy.inputBytes} B → PNG ${lossy.output.length} B in ${lossy.ms} ms`);

      // The report text: literal (no markup element), and the long word wraps inside the column.
      const layout = await js(`(${openFirstReportsAndMeasure})()`);
      assert.ok(layout.reports.every(report => report.open), 'opened');
      assert.ok(layout.chatScrollWidth <= layout.chatClientWidth, `the chat does not scroll sideways (${layout.chatScrollWidth} > ${layout.chatClientWidth})`);
      assert.ok(layout.columnWidth <= layout.columnMax + 1, `the column keeps its width (${layout.columnWidth} / ${layout.columnMax})`);
      for (const report of layout.reports) {
        assert.ok(report.width <= layout.columnMax + 1, `a report stays in the column (${report.width})`);
        assert.ok(report.textScrollWidth <= report.textClientWidth, `the long word wraps (${report.textScrollWidth} > ${report.textClientWidth})`);
      }
      await waitFor(async () => (await toasts()) === 0, { timeout: 15000, what: 'toasts gone' });
      await snap('perception-2-rapports.png');

      // After a reload of the page, the conversation read from disk shows the same reports, folded.
      const reloaded = new Promise(resolve => win.webContents.once('did-finish-load', resolve));
      win.webContents.reload();
      await withTimeout(reloaded, 30000, 'page reload');
      await pause(500);
      await openFolder();
      await waitFor(async () => {
        const groups = await reportGroups();
        return groups.user.length === 1 && groups.user[0].length === 2 && groups.voir.length === 1 && groups.voir[0].reports.length === 1;
      }, { what: 'the reports after the reload' });
      checkGroups(await reportGroups());

      // ── 2b. Lossless, alpha and a large photo WebP: the real conversion of each ─────────────────────────────────────
      const photo = await js(`(${makePhotoWebp})(${PHOTO.width}, ${PHOTO.height}, ${PHOTO.amplitude}, ${PHOTO.quality})`, 120000);
      assert.equal(photo.type, 'image/webp', 'Chromium encoded the photo as WebP');
      const photoBytes = Buffer.from(photo.base64, 'base64');
      assert.equal(photoBytes.toString('latin1', 0, 4) + photoBytes.toString('latin1', 8, 12), 'RIFFWEBP');
      assert.ok(photoBytes.length < 9.5 * MIB, `the photo fits under the 10 Mo attachment limit (${photoBytes.length})`);
      paths[PHOTO.name] = join(files, PHOTO.name);
      await writeFile(paths[PHOTO.name], photoBytes);
      info(`photo WebP ${PHOTO.width}×${PHOTO.height}: ${(photoBytes.length / MIB).toFixed(2)} Mio, encoded in ${photo.encodeMs} ms`);

      const linesBefore = (await fakeRecord(record)).length;
      const windowsBefore = otherWindows().length;
      await send(SAY.conversions, ANSWER.conversions, [paths['sans-perte.webp'], paths['transparence.webp'], paths[PHOTO.name]]);
      const done = conversions.slice(1);
      assert.equal(done.length, 3, 'three conversions');
      const bySize = size => done.find(entry => entry.inputBytes === size);
      const lossless = bySize(Buffer.from(FIXTURES['sans-perte.webp'], 'base64').length);
      const alpha = bySize(Buffer.from(FIXTURES['transparence.webp'], 'base64').length);
      const large = bySize(photoBytes.length);
      for (const [name, entry] of [['lossless', lossless], ['alpha', alpha], ['photo', large]]) assert.ok(entry && entry.error === null, `${name}: ${entry?.error ?? 'not converted'}`);
      // Lossless: the PNG gives back every pixel; alpha: every alpha value. Decoded by Electron's nativeImage.
      const decoded = png => { const image = nativeImage.createFromBuffer(png); return { ...image.getSize(), data: image.toBitmap() }; };
      assert.deepEqual(pngInfo(lossless.output), { signature: true, chunk: 'IHDR', width: 64, height: 48, colorType: pngInfo(lossless.output).colorType });
      const losslessPixels = comparePixels(decoded(lossless.output), (x, y) => { const [r, g, b] = LOSSLESS_RGB(x, y); return { r, g, b, a: 255 }; });
      assert.equal(losslessPixels.mismatches, 0, `lossless pixels exact (${JSON.stringify(losslessPixels)})`);
      const alphaInfo = pngInfo(alpha.output);
      assert.deepEqual([alphaInfo.signature, alphaInfo.width, alphaInfo.height], [true, 64, 48]);
      assert.ok(alphaInfo.colorType === 6 || alphaInfo.colorType === 4, `the PNG keeps an alpha channel (colour type ${alphaInfo.colorType})`);
      const alphaPixels = comparePixels(decoded(alpha.output), x => ({ a: ALPHA_OF(x) }));
      assert.equal(alphaPixels.mismatches, 0, `alpha exact (${JSON.stringify(alphaPixels)})`);
      // The photo: its PNG was over 10 Mio, so the answer is the JPEG of the same pixels, under the limit.
      assert.ok(isJpeg(large.output), 'the large photo came back as a JPEG');
      assert.ok(large.output.length <= 10 * MIB, `the JPEG fits (${large.output.length})`);
      info(`photo conversion: WebP ${(large.inputBytes / MIB).toFixed(2)} Mio → JPEG ${(large.output.length / MIB).toFixed(2)} Mio in ${large.ms} ms; lossless ${lossless.ms} ms, alpha ${alpha.ms} ms (pixel order ${losslessPixels.order})`);

      const newRequests = (await fakeRecord(record)).slice(linesBefore).filter(line => line.kind === 'request').map(requestImage);
      const expectedSent = [uriOf(lossless.output, 'png'), uriOf(alpha.output, 'png'), uriOf(large.output, 'jpeg')];
      const byLength = (a, b) => a.length - b.length;
      assert.deepEqual([...newRequests].sort(byLength), [...expectedSent].sort(byLength), 'the server received the three converted images, each declared as what it is');
      const windows = otherWindows().slice(windowsBefore);
      assert.equal(windows.length, 3, 'one window per conversion');
      for (const entry of windows) assert.deepEqual([entry.partition, entry.loaded, entry.visibleAtStart, entry.visibleAtLoad, entry.shown, entry.closed], [true, ['about:blank'], false, false, false, true]);
      assert.equal(BrowserWindow.getAllWindows().length, 1, 'only the test window is left');
      const second = (await diskMessages()).find(message => message.role === 'user' && message.content === SAY.conversions);
      assert.deepEqual(second.perception.map(report => [report.status, report.source.name]), [['ok', 'sans-perte.webp'], ['ok', 'transparence.webp'], ['ok', PHOTO.name]]);
      assert.deepEqual((await reportGroups()).user.map(group => group.length), [2, 3], 'three reports under the second message');

      // ── 3. Perception off: the notice, its button, gone after the next send ────────────────────────────────────────
      await openSettingsTab('perception');
      await waitFor(async () => await readiness() === READY, { timeout: 45000, what: 'perception status read' });
      await click('[data-testid="oa-perception-switch"]');
      await waitFor(async () => await readiness() === OFF, { what: 'perception off' });
      await closeSettings();
      const linesOff = (await fakeRecord(record)).length;
      const chatBefore = chat.seen.length;
      await send(SAY.off, ANSWER.off, [paths['capture.png']]);
      assert.equal(await textOf('[data-testid="oa-perception-unseen-text"]'), 'Images non vues : la perception est désactivée.');
      assert.equal(await textOf('[data-testid="oa-perception-open-btn"]'), 'Ouvrir Perception');
      assert.equal((await fakeRecord(record)).length, linesOff, 'no perception server started');
      const unseenRequest = chat.seen.slice(chatBefore).find(body => typedText(body.messages.at(-1)).endsWith(SAY.off));
      assert.deepEqual(unseenRequest.messages.at(-1).content, [{ type: 'image_url', image_url: { url: pngUri } }, { type: 'text', text: SAY.off }], 'the image went to the chat model as before');
      assert.equal(conversions.length, 4, 'no conversion');
      await waitFor(async () => (await toasts()) === 0, { timeout: 15000, what: 'toasts gone' });
      await snap('perception-3-avis.png');
      await click('[data-testid="oa-perception-open-btn"]');
      await waitFor(() => js(`document.querySelector('[data-testid="oa-settings-tab"][data-active="true"]')?.dataset.tab === 'perception' && document.querySelector('[data-testid="oa-settings-panel"]')?.dataset.tab === 'perception'`), { what: 'Réglages open on Perception' });
      await waitFor(async () => await readiness() === OFF, { timeout: 45000, what: 'the Perception tab read' });
      await closeSettings();
      assert.equal(await exists('[data-testid="oa-perception-unseen"]'), true, 'the notice stays until the next send');
      await send(SAY.after, ANSWER.after);
      assert.equal(await exists('[data-testid="oa-perception-unseen"]'), false, 'gone after the next send');

      // ── The end: no fake server of this run left, no record, no other window, nothing off loopback from the page ────
      const fakes = await fakesGone(record);
      assert.ok(fakes.started >= 2, `fake servers started (${fakes.started})`);
      assert.deepEqual(fakes.left, [], 'every fake perception server of this run gone (a pid reused since by another process does not count)');
      const servers = join(home, 'perception', 'servers');
      assert.deepEqual(existsSync(servers) ? await readdir(servers) : [], [], 'no server record left');
      assert.equal(BrowserWindow.getAllWindows().length, 1);
      assert.deepEqual(offLoopback, [], 'no request off loopback from the page (the default session; the worker and the conversion partition are not observed here)');
      assert.deepEqual(ops.filter(op => DOWNLOAD_OPS.includes(op)), [], 'no download asked during the whole run');
      assert.equal(chat.seen.some(body => replyFor(body).content === ANSWER.unexpected), false, 'every chat request was one the script expected');

      process.stdout.write(`PASS perception visual: Réglages › Perception (installed program, licence, five cards in four levels, switch kept, draft kept, project block, no download), a PNG and a real WebP analysed with live phases and folded literal reports kept after reload, the voir card, lossless/alpha/photo WebP really converted (JPEG fallback), the unseen notice and its button, no request off loopback from the page's default session (Electron ${process.versions.electron})\n`);
      process.stdout.write(`Screenshots: ${screenshotDir}\n`);
    } catch (error) {
      try {
        if (win && !win.isDestroyed()) {
          await writeFile(join(screenshotDir, 'perception-failure.png'), await capturePng(win));
          process.stderr.write(`Page text at failure: ${JSON.stringify((await withTimeout(win.webContents.executeJavaScript('document.body.textContent'), 5000, 'page text')).slice(0, 1500))}\n`);
        }
        process.stderr.write(`Console messages: ${JSON.stringify(pageMessages.slice(-15))}\n`);
        process.stderr.write(`Ops: ${ops.join(', ')}\n`);
        process.stderr.write(`Conversions: ${JSON.stringify(conversions.map(({ inputBytes, ms, error: failed, output }) => ({ inputBytes, ms, error: failed, outputBytes: output?.length ?? null })))}\n`);
        process.stderr.write(`Other windows: ${JSON.stringify(opened.filter(entry => entry.id !== win?.id))}\n`);
        process.stderr.write(`Fake record: ${JSON.stringify((await fakeRecord(record)).map(line => ({ kind: line.kind, pid: line.pid })))}\n`);
      } catch (diagnosticError) {
        process.stderr.write(`(diagnostics failed: ${diagnosticError.message})\n`);
      }
      throw error;
    } finally {
      if (win && !win.isDestroyed()) win.destroy();
      closeImageConversions();
      // The worker runs the real engine (perception-status starts the Llama): it ends the way main.cjs quits it, never
      // by a bare terminate() during a native call (lesson 2026-10-24).
      if (worker) await endWorker(worker);
      // What the worker could not stop itself: the recorded servers still ours, identity checked (main.cjs's own path).
      // Any other leftover is the runner's, after its command-line check. Nothing here kills a bare pid.
      await killPerceptionServers(home);
      chat?.server.closeAllConnections?.();
      chat?.server.close();
      await rm(root, { recursive: true, force: true, maxRetries: 5 }).catch(error => process.stderr.write(`(temp folder not removed: ${error.message})\n`));
    }
  }).then(() => flush()).then(() => app.exit(0)).catch(async error => {
    process.stderr.write(`FAIL perception visual: ${error.stack || error}\n`);
    await flush();
    app.exit(1);
  });
}

// Electron loads its entry script through its default app, so `require.main === module` is false there: asking the
// process type is what tells the window run from a plain-node require of the helpers above.
if (process.type === 'browser') main();
