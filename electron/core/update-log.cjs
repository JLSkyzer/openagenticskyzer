'use strict';
// The update journal (P-010, idea 38): `<dataHome>/logs/updates.jsonl`, one JSON line per update event — a version
// downloaded and ready (`ready`), a failed check or download (`error`), and, at the next start, the version really
// running (`installed`). A diagnostic written by the main process, which is the one that sees the updater; no secret
// ever goes in (versions, an outcome, and the updater's own error text). Capped to the last MAX_LINES lines. Like the
// turn log, it never follows a link: `logs` must be a real folder and the file a real file with a single link.
// CommonJS like core/log-dir.cjs: main.cjs loads it with a plain require(); packaged by the `core/**/*` build entry.
const { lstat, mkdir, readFile, rename, rm, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const UPDATE_LOG_FILE = 'updates.jsonl';
const MAX_LINES = 200;
const OUTCOMES = ['ready', 'error', 'installed'];

function logFile(dataHome) { return path.join(dataHome, 'logs', UPDATE_LOG_FILE); }

/** `<dataHome>/logs` as a real folder (created when missing); throws for a link or a file. */
async function realLogsFolder(dataHome) {
  const dir = path.join(dataHome, 'logs');
  let stats;
  try { stats = await lstat(dir); }
  catch (error) {
    if (error?.code !== 'ENOENT') throw error;
    await mkdir(dir, { recursive: true });
    stats = await lstat(dir);
  }
  if (stats.isSymbolicLink() || !stats.isDirectory()) throw new Error(`${dir} n'est pas un vrai dossier : journal des mises à jour non écrit`);
  return dir;
}

/** The entries of the journal, oldest first. A missing file reads as empty; a line that is not one of ours is skipped. */
async function readUpdateLog(dataHome) {
  let raw;
  try {
    const stats = await lstat(logFile(dataHome));
    if (stats.isSymbolicLink() || !stats.isFile()) return [];
    raw = await readFile(logFile(dataHome), 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
  const entries = [];
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line);
      if (entry && typeof entry === 'object' && OUTCOMES.includes(entry.outcome) && typeof entry.at === 'string') entries.push(entry);
    } catch { /* not ours */ }
  }
  return entries;
}

/**
 * Adds one entry: `{ at, from, to, outcome, message? }` (`from` the running version, `to` the version concerned or null,
 * `outcome` one of OUTCOMES). The file is rewritten whole through a temporary file when it must be cut to MAX_LINES,
 * and appended otherwise. Returns the entry written, or null when it repeats the previous one exactly (a check that
 * fails every four hours would otherwise fill the journal with the same line).
 */
async function appendUpdateLog(dataHome, { from, to = null, outcome, message }, now = new Date()) {
  if (!OUTCOMES.includes(outcome)) throw new Error(`Issue de mise à jour inconnue : ${outcome}`);
  await realLogsFolder(dataHome);
  const entries = await readUpdateLog(dataHome);
  const entry = { at: now.toISOString(), from: String(from ?? ''), to: to === null || to === undefined ? null : String(to), outcome };
  if (typeof message === 'string' && message) entry.message = message.slice(0, 500);
  const last = entries[entries.length - 1];
  if (last && last.from === entry.from && last.to === entry.to && last.outcome === entry.outcome && last.message === entry.message) return null;
  const kept = [...entries, entry].slice(-MAX_LINES);
  const file = logFile(dataHome);
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, kept.map(item => JSON.stringify(item)).join('\n') + '\n', { encoding: 'utf8', flag: 'wx' });
    await rename(temp, file);
  } finally { await rm(temp, { force: true }); }
  return entry;
}

/**
 * At start: when the last `ready` entry names the version that is now running and no `installed` entry says so yet,
 * the update went through — recorded once. Returns the entry written, or null.
 */
async function noteInstalledVersion(dataHome, currentVersion, now = new Date()) {
  const entries = await readUpdateLog(dataHome);
  const ready = [...entries].reverse().find(entry => entry.outcome === 'ready');
  if (!ready || ready.to !== String(currentVersion)) return null;
  if (entries.some(entry => entry.outcome === 'installed' && entry.to === ready.to && entry.at >= ready.at)) return null;
  return appendUpdateLog(dataHome, { from: ready.from, to: ready.to, outcome: 'installed' }, now);
}

module.exports = { UPDATE_LOG_FILE, MAX_LINES, readUpdateLog, appendUpdateLog, noteInstalledVersion };
