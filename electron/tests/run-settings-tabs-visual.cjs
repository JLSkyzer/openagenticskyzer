const { spawnSync } = require('node:child_process');
const { join } = require('node:path');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const executable = require('electron');
const result = spawnSync(executable, [join(__dirname, 'settings-tabs-visual.cjs')], {
  // timeout: the test's own run, plus up to 65 s for the worker's shutdown (end-worker.cjs).
  encoding: 'utf8', timeout: 130000, windowsHide: true, env,
});
process.stdout.write(result.stdout || '');
process.stderr.write(result.stderr || '');
if (result.error) process.stderr.write(`Electron test process: ${result.error.code}\n`);
// How the process ended, so an exit after PASS names itself (a crash code, a signal).
process.stderr.write(`Electron test process ended: status ${result.status}, signal ${result.signal}\n`);
process.exit(result.status === 0 && result.stdout?.includes('PASS settings tabs') ? 0 : 1);
