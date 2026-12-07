'use strict';
// P-004 idea 16: a guard at the level of the main process. An uncaught exception or an unhandled rejection is written
// to <dataHome>/logs/process-errors.jsonl (date, kind, message, stack — nothing else) instead of vanishing, and the
// app says so once per session through `onFirst`, so the user can restart cleanly. The guard fixes nothing by itself.
// CommonJS on purpose, like update-log.cjs: main.cjs requires it. Packaged by the `core/**/*` entry of build.files.
const { appendFile, mkdir, readFile, writeFile } = require('node:fs/promises');
const path = require('node:path');

const PROCESS_ERROR_LOG = path.join('logs', 'process-errors.jsonl');
const MAX_LINES = 200;
const MAX_TEXT = 4000;

function describe(reason) {
  if (reason instanceof Error) return { message: reason.message, stack: reason.stack ?? '' };
  return { message: String(reason), stack: '' };
}

/** One line appended, the file cut to its last MAX_LINES lines. Never rejects: a guard that throws is no guard. */
async function recordProcessError(dataHome, kind, reason, now = new Date()) {
  try {
    if (typeof dataHome !== 'string' || !dataHome) return false;
    const file = path.join(dataHome, PROCESS_ERROR_LOG);
    await mkdir(path.dirname(file), { recursive: true });
    const { message, stack } = describe(reason);
    const line = JSON.stringify({ at: now.toISOString(), kind, message: message.slice(0, MAX_TEXT), stack: stack.slice(0, MAX_TEXT) });
    await appendFile(file, `${line}\n`, 'utf8');
    const lines = (await readFile(file, 'utf8')).split('\n').filter(Boolean);
    if (lines.length > MAX_LINES) await writeFile(file, `${lines.slice(-MAX_LINES).join('\n')}\n`, 'utf8');
    return true;
  } catch {
    return false;
  }
}

/**
 * Listens for the two events on `proc`. `dataHome` may be a value or a function (it is known only after the start).
 * `onFirst(kind, message)` runs once per session, for the first error. Returns a function that removes the listeners.
 */
function installProcessGuards({ proc = process, dataHome, onFirst = () => {}, log = line => console.error(line) }) {
  let announced = false;
  const handle = kind => reason => {
    const { message } = describe(reason);
    log(`[processus] ${kind} : ${reason instanceof Error ? (reason.stack || reason.message) : message}`);
    const home = typeof dataHome === 'function' ? dataHome() : dataHome;
    void recordProcessError(home, kind, reason);
    if (!announced) {
      announced = true;
      try { onFirst(kind, message); } catch { /* the announcement must not raise a second error */ }
    }
  };
  const onException = handle('uncaughtException');
  const onRejection = handle('unhandledRejection');
  proc.on('uncaughtException', onException);
  proc.on('unhandledRejection', onRejection);
  return () => {
    proc.off('uncaughtException', onException);
    proc.off('unhandledRejection', onRejection);
  };
}

module.exports = { PROCESS_ERROR_LOG, MAX_LINES, recordProcessError, installProcessGuards };
