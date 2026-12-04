'use strict';
// Runs tests/perception-visual.cjs in Electron, once. Its whole output (stdout, then stderr) is written to a file:
// OPENAGENT_PERCEPTION_OUTPUT, else perception-visual-output.txt in OPENAGENT_PERCEPTION_SCREENSHOT_DIR, else in the
// temp folder. The test works in a run folder made here; afterwards any fake perception server of the run still alive
// (an Electron killed by the timeout cannot stop its worker's children) is killed, once its command line is checked.
const { spawnSync } = require('node:child_process');
const { dirname, join } = require('node:path');
const { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');

const env = { ...process.env, OPENAGENT_DISABLE_UPDATES: '1' };
delete env.ELECTRON_RUN_AS_NODE;
const runDir = mkdtempSync(join(tmpdir(), 'openagent-perception-run-'));
env.OPENAGENT_PERCEPTION_RUN_DIR = runDir;
const executable = require('electron');
const result = spawnSync(executable, [join(__dirname, 'perception-visual.cjs')], {
  // 8 min: the fit alone may take 150 s to settle (12 status reads, each waiting up to 20 s for the engine, 5 s apart).
  encoding: 'utf8', timeout: 480000, windowsHide: true, env, maxBuffer: 64 * 1024 * 1024,
});

// This run's folder as written and as resolved: the fake's -m and --mmproj point inside it (the test's seeded home).
const runPaths = [...new Set([runDir, (() => { try { return realpathSync.native(runDir); } catch { return runDir; } })()].map(p => p.toLowerCase()))];

/**
 * Whether `pid` is still a fake perception server of THIS run: alive, and its command line (read from the system) runs
 * fake-llama-server.mjs, with the port its start line recorded, on a model inside this run's folder. Another process
 * that reused the pid (a game, Java, another node) fails it and is never touched.
 */
function isOurFake(pid, port) {
  try { process.kill(pid, 0); } catch { return false; }
  const query = process.platform === 'win32'
    ? spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter 'ProcessId=${Number(pid)}').CommandLine`], { encoding: 'utf8', timeout: 20000, windowsHide: true })
    : spawnSync('ps', ['-o', 'args=', '-p', String(Number(pid))], { encoding: 'utf8', timeout: 20000 });
  const line = query.stdout || '';
  return line.includes('fake-llama-server.mjs') && new RegExp(`--port\\s+${Number(port)}(\\s|$)`).test(line)
    && runPaths.some(p => line.toLowerCase().includes(p));
}

/** The fake perception servers the run left alive, killed; their pids. */
function killLeftovers() {
  const killed = [];
  for (const name of existsSync(runDir) ? readdirSync(runDir) : []) {
    const record = join(runDir, name, 'fake-llama.jsonl');
    if (!existsSync(record)) continue;
    const starts = new Map();
    for (const line of readFileSync(record, 'utf8').split('\n').filter(Boolean)) {
      try { const entry = JSON.parse(line); if (entry.kind === 'start' && Number.isInteger(entry.pid)) starts.set(entry.pid, entry.port); } catch { /* a line cut by the kill */ }
    }
    for (const [pid, port] of starts) {
      if (!isOurFake(pid, port)) continue;
      try { process.kill(pid); killed.push(pid); } catch { /* gone meanwhile */ }
    }
  }
  return killed;
}

const killed = killLeftovers();
try { rmSync(runDir, { recursive: true, force: true, maxRetries: 5 }); } catch (error) { process.stderr.write(`(run folder not removed: ${error.message})\n`); }

let output = result.stdout || '';
if (result.stderr) output += `\n--- stderr ---\n${result.stderr}`;
if (result.error) output += `\nElectron test process: ${result.error.code}\n`;
if (killed.length) output += `\nFake perception servers left alive by the run, killed: ${killed.join(', ')}\n`;
const outputFile = process.env.OPENAGENT_PERCEPTION_OUTPUT || join(process.env.OPENAGENT_PERCEPTION_SCREENSHOT_DIR || tmpdir(), 'perception-visual-output.txt');
mkdirSync(dirname(outputFile), { recursive: true });
writeFileSync(outputFile, output);
process.stdout.write(output);
process.stdout.write(`\nOutput written to ${outputFile}\n`);
process.exit(result.status === 0 && result.stdout?.includes('PASS perception visual') && killed.length === 0 ? 0 : 1);
