import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backgroundShellTools } from '../core/shell-tool.mts';
import { stopAllBackground } from '../core/background-process.mts';

const dir = await mkdtemp(join(tmpdir(), 'openagent-bg-'));
const tools = await backgroundShellTools(dir);
const tool = (name: string) => tools.find(t => t.name === name)!;
const call = async (name: string, args: Record<string, unknown>) => { const t = tool(name); t.validate?.(args); return String(await t.execute(args, new AbortController().signal)); };
after(async () => { await stopAllBackground(); await rm(dir, { recursive: true, force: true }); });

// A tiny program: prints a line now, another after 4 s (past the 2.5 s startup window), then waits. `node -e` works on every platform.
const program = `node -e "console.log('boot');setTimeout(()=>console.log('Done ready'),4000);setInterval(()=>{},1000)"`;

test('run_background starts a program, read_background waits for a line, stop_background ends it', { timeout: 30000 }, async () => {
  const started = await call('run_background', { command: program });
  const id = /id=(bg\d+)/.exec(started)?.[1];
  assert.ok(id, started);
  assert.match(started, /boot/);
  assert.match(started, /en cours/);
  const read = await call('read_background', { id, wait_for: 'done ready', timeout: 10 });
  assert.match(read, /texte trouvé/);
  assert.match(read, /Done ready/);
  assert.match(await call('read_background', { id }), /aucune nouvelle sortie/);
  assert.match(await call('read_background', {}), new RegExp(id!));
  assert.match(await call('stop_background', { id }), /arrêté/);
  assert.match(await call('read_background', { id }), /Aucun processus/);
});

test('a program that ends is reported with its exit code, and a wait for absent text times out', { timeout: 30000 }, async () => {
  const started = await call('run_background', { command: `node -e "console.log('bye');process.exit(3)"` });
  assert.match(started, /Terminé aussitôt/);
  assert.match(started, /code 3/);
  const id = /id=(bg\d+)/.exec(started)![1];
  assert.match(await call('read_background', { id, wait_for: 'jamais', timeout: 1 }), /texte non trouvé|terminé/);
});
