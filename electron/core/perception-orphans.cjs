'use strict';
// The records of the running llama-servers (perception), and the clean-up of those a crash left behind. Turns in two
// folders can each run a server at once: every launch has its own record file in <dataHome>/perception/servers/
// (serverRecordFile), removed by that server alone, and killRecordedServers handles them all.
// CommonJS on purpose, like core/data-home.cjs: main.cjs requires it (worker exit, last-resort exit) and the worker
// imports it at start. Packaged by the `core/**/*` entry of build.files.
//
// One rule above all: never kill a process that is not ours. A recorded PID can have been reused by any other
// program since the crash (other people's Java and game processes run on this machine). A process is ours only when
// BOTH its executable path equals the recorded one (case ignored) AND its creation time is within 10 s of the
// recorded start. Anything else, including "could not tell", is 'not-ours' and is left alone.
const { execFile, spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { lstat, mkdir, readdir, readFile, readlink, rename, rm, writeFile } = require('node:fs/promises');
const path = require('node:path');

const START_TOLERANCE_MS = 10_000;
const DESCRIBE_TIMEOUT_MS = 10_000;

/** Writes the record atomically (temp file + rename), creating its folder. */
async function recordServer(file, record) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temp, `${JSON.stringify({ pid: record.pid, exe: record.exe, startedAt: record.startedAt })}\n`, 'utf8');
  try {
    await rename(temp, file);
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {});
    throw error;
  }
}

/** The record, or undefined when the file is absent; null when it is present but not a valid record. */
async function readRecord(file) {
  let raw;
  try {
    raw = await readFile(file, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') return undefined;
    throw error;
  }
  let value;
  try { value = JSON.parse(raw.replace(/^﻿/, '')); } catch { return null; }
  if (!value || typeof value !== 'object') return null;
  const { pid, exe, startedAt } = value;
  if (!Number.isSafeInteger(pid) || pid <= 0) return null;
  if (typeof exe !== 'string' || !path.isAbsolute(exe)) return null;
  if (typeof startedAt !== 'number' || !Number.isFinite(startedAt)) return null;
  return { pid, exe, startedAt };
}

/** Removes the record only when it names `pid`: a record written by another launch since is left in place. */
async function clearServerRecord(file, pid) {
  const record = await readRecord(file);
  if (record && record.pid === pid) await rm(file, { force: true });
}

/** `\/Date(1796411081325)\/` (Windows PowerShell 5.1) or an ISO date (PowerShell 7) → epoch ms, else null. */
function parseCreationDate(value) {
  if (typeof value !== 'string') return null;
  const legacy = /^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/.exec(value);
  if (legacy) return Number(legacy[1]);
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * What the system says about `pid`: null when no such process exists; otherwise its executable path and creation
 * time, either of which is null when it cannot be read (a process of another user, a query that failed). Callers
 * treat a null field as "not ours".
 */
function describeProcess(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return Promise.resolve(null);
  if (process.platform !== 'win32') return describeElsewhere(pid);
  // pid is a checked integer: nothing else is interpolated into the command. The JSON leaves PowerShell as base64
  // of its UTF-8 bytes: Windows PowerShell 5.1 writes redirected output in the console's OEM code page (850 on a
  // French Windows), which would garble an accented path (C:\Users\Hélène\…) and make our own server never match.
  // Base64 is ASCII, the same bytes in every code page, and needs no console (a packaged app has none).
  const command = `$p = Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}' | Select-Object ExecutablePath,CreationDate; `
    + 'if ($p) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($p | ConvertTo-Json -Compress))) }';
  return new Promise(resolve => {
    execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', command],
      { timeout: DESCRIBE_TIMEOUT_MS, windowsHide: true, encoding: 'latin1', maxBuffer: 64 * 1024 },
      (error, stdout, stderr) => {
        // A failed or timed-out query says nothing: the process may exist, so it is never reported gone.
        if (error || String(stderr).trim()) { resolve({ path: null, createdAt: null }); return; }
        resolve(parseDescribeOutput(String(stdout)));
      });
  });
}

/**
 * The query's output: empty → null (it ran and found no such process); base64 of the UTF-8 JSON → path and creation
 * time; anything else (not strict base64, not JSON) → both unknown, never "gone".
 */
function parseDescribeOutput(stdout) {
  const unknown = { path: null, createdAt: null };
  const text = stdout.trim();
  if (!text) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text) || text.length % 4 !== 0) return unknown;
  try {
    const value = JSON.parse(Buffer.from(text, 'base64').toString('utf8'));
    const item = Array.isArray(value) ? value[0] : value;
    if (!item || typeof item !== 'object') return unknown;
    return {
      path: typeof item.ExecutablePath === 'string' && item.ExecutablePath ? item.ExecutablePath : null,
      createdAt: parseCreationDate(item.CreationDate),
    };
  } catch {
    return unknown;
  }
}

/** Not Windows: whether the process exists, and its path when readable; never a creation time, so never ours. */
async function describeElsewhere(pid) {
  try {
    process.kill(pid, 0);
  } catch (error) {
    if (error && error.code === 'ESRCH') return null;
  }
  let exe = null;
  try { exe = await readlink(`/proc/${pid}/exe`); } catch { /* not readable */ }
  return { path: exe, createdAt: null };
}

/** Kills `pid` and the processes it started. */
function killPid(pid) {
  if (process.platform === 'win32') {
    return new Promise(resolve => {
      const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      killer.on('error', () => resolve());
      killer.on('close', () => resolve());
    });
  }
  try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ }
  return Promise.resolve();
}

function samePath(a, b) {
  return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
}

/**
 * The server a crash left behind, if it is still ours: killed only when its path AND its creation time match the
 * record (see the header). The record is removed in every case; an absent file is 'none'.
 */
async function killRecordedServer(file, options = {}) {
  const describe = options.describe || describeProcess;
  const kill = options.kill || killPid;
  const record = await readRecord(file);
  if (record === undefined) return 'none';
  try {
    if (record === null || record.pid === process.pid) return 'not-ours';
    const found = await describe(record.pid);
    if (found === null) return 'gone';
    const ours = typeof found.path === 'string' && samePath(found.path, record.exe)
      && typeof found.createdAt === 'number' && Math.abs(found.createdAt - record.startedAt) <= START_TOLERANCE_MS;
    if (!ours) return 'not-ours';
    await kill(record.pid);
    return 'killed';
  } finally {
    await rm(file, { force: true });
  }
}

/** The name of a record file in the servers folder: one per launched server, never shared (`<uuid>.json`). */
const RECORD_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/i;

/** A new record file for one server launch, inside `dir` (each server writes and removes only its own). */
function serverRecordFile(dir) {
  return path.join(dir, `${randomUUID()}.json`);
}

/**
 * killRecordedServer for every record file of `dir` (the servers folder: several folders' turns may each run a server).
 * Anything else in it (a temp file of an interrupted write, a foreign file) is ignored. Never throws: a missing folder,
 * or one that is a link or a junction, gives []; a record that cannot be handled gives 'error' and the others go on.
 * One result per record file, in name order.
 */
async function killRecordedServers(dir, options = {}) {
  let names;
  try {
    const info = await lstat(dir);
    if (info.isSymbolicLink() || !info.isDirectory()) return [];
    names = (await readdir(dir, { withFileTypes: true })).filter(entry => entry.isFile() && RECORD_NAME.test(entry.name)).map(entry => entry.name).sort();
  } catch {
    return [];
  }
  const results = [];
  for (const name of names) {
    let result;
    try { result = await killRecordedServer(path.join(dir, name), options); } catch { result = 'error'; }
    results.push({ file: name, result });
  }
  return results;
}

module.exports = {
  recordServer, clearServerRecord, describeProcess, killRecordedServer, killRecordedServers, serverRecordFile,
  parseCreationDate, parseDescribeOutput, START_TOLERANCE_MS,
};
