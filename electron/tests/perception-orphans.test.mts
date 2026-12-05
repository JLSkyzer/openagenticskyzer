// The record of the running llama-server and the clean-up after a crash (perception, Task 7). The targets are real
// `node` children of this test, described by the real system query: a process is killed only when its path AND its
// creation time match the record. The mismatch tests pass a kill spy, so even a wrong verdict could kill nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  clearServerRecord, describeProcess, killRecordedServer, killRecordedServers, parseCreationDate, parseDescribeOutput, recordServer,
  serverRecordFile, START_TOLERANCE_MS,
} from '../core/perception-orphans.cjs';
import { removeAtEnd, terminateAtEnd } from './teardown.mts';

type T = { after(fn: () => unknown): void; diagnostic?(m: string): void };

async function home(t: T): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'oa-perception-orphans-'));
  removeAtEnd(t, dir);
  return dir;
}

/** A real idle node child, killed when the test ends whatever happened; resolves once its code runs. */
async function idleChild(t: T): Promise<ChildProcess & { pid: number }> {
  const child = spawn(process.execPath, ['-e', 'process.stdout.write("ready"); setInterval(() => {}, 1000); setTimeout(() => process.exit(4), 60000)'],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child, 'exit');
    }
  });
  await once(child.stdout!, 'data');
  return child as ChildProcess & { pid: number };
}

function spyKill() {
  const calls: number[] = [];
  return { calls, kill: async (pid: number) => { calls.push(pid); } };
}

const running = (child: ChildProcess) => child.exitCode === null && child.signalCode === null;

test('recordServer writes the record and clearServerRecord removes only its own pid', async t => {
  const dir = await home(t);
  const file = join(dir, 'perception', 'server.json');
  await recordServer(file, { pid: 4242, exe: process.execPath, startedAt: 1000 });
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { pid: 4242, exe: process.execPath, startedAt: 1000 });
  await clearServerRecord(file, 4343);
  assert.equal(existsSync(file), true, 'another pid leaves the record');
  await clearServerRecord(file, 4242);
  assert.equal(existsSync(file), false);
  await clearServerRecord(file, 4242); // absent: nothing to do
});

test('describeProcess reads this process: its path and its start time', { skip: process.platform !== 'win32' && 'Windows query' }, async () => {
  const found = await describeProcess(process.pid);
  assert.ok(found);
  assert.equal(found.path?.toLowerCase(), process.execPath.toLowerCase());
  const startedAt = Date.now() - process.uptime() * 1000;
  assert.ok(found.createdAt !== null && Math.abs(found.createdAt - startedAt) < 5000, `${found.createdAt} vs ${startedAt}`);
});

test('parseCreationDate reads both PowerShell forms and nothing else', () => {
  assert.equal(parseCreationDate('/Date(1796411081325)/'), 1796411081325);
  assert.equal(parseCreationDate('2026-12-04T10:00:00.000Z'), Date.parse('2026-12-04T10:00:00.000Z'));
  assert.equal(parseCreationDate('later'), null);
  assert.equal(parseCreationDate(null), null);
});

test('an accented path survives a non-UTF-8 console code page (the query output is base64 of UTF-8)', () => {
  const path = 'C:\\Users\\Hélène\\AppData\\Local\\llama-server.exe';
  const json = JSON.stringify({ ExecutablePath: path, CreationDate: '/Date(1796411081325)/' });
  // What the old plain-JSON output became on a French Windows: PowerShell 5.1 writes code page 850 (é = 0x82,
  // è = 0x8A), and reading those bytes as UTF-8 garbles the path, so our own server never matched.
  const cp850 = Buffer.from(json.replace(/é/g, '\u0082').replace(/è/g, '\u008a'), 'latin1');
  assert.notEqual(JSON.parse(cp850.toString('utf8')).ExecutablePath, path);
  // The new output is ASCII: the same bytes in code page 850, 1252 or 65001.
  const output = `${Buffer.from(json, 'utf8').toString('base64')}\r\n`;
  assert.match(output, /^[\x20-\x7e\r\n]+$/);
  assert.deepEqual(parseDescribeOutput(Buffer.from(output, 'ascii').toString('latin1')), { path, createdAt: 1796411081325 });
  // Empty output is "no such process"; the old plain JSON or junk is "unknown", never a garbled path.
  assert.equal(parseDescribeOutput('\r\n'), null);
  assert.deepEqual(parseDescribeOutput(json), { path: null, createdAt: null });
  assert.deepEqual(parseDescribeOutput(cp850.toString('latin1')), { path: null, createdAt: null });
  assert.deepEqual(parseDescribeOutput('bm90IGpzb24='), { path: null, createdAt: null });
});

test('a real process run from a folder with an accented name is described and killed', { skip: process.platform !== 'win32' && 'Windows query' }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'oa-orphans-Hélène-ü-'));
  removeAtEnd(t, dir);
  const exe = join(dir, 'llama-server.exe');
  await copyFile(process.execPath, exe); // a node.exe under an accented path, standing in for llama-server
  // Taken just before the spawn: a slow system query below (describeProcess) cannot push it out of tolerance.
  const startedAt = Date.now();
  const child = spawn(exe, ['-e','process.stdout.write("ready"); setInterval(() => {}, 1000); setTimeout(() => process.exit(4), 60000)'],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  // Through terminateAtEnd: the child ends before the folder holding its executable is removed.
  terminateAtEnd(t, { terminate: async () => { if (running(child)) { child.kill(); await once(child, 'exit'); } } });
  await once(child.stdout!, 'data');
  const found = await describeProcess(child.pid!);
  assert.equal(found?.path, exe);
  const file = join(dir, 'server.json');
  await recordServer(file, { pid: child.pid!, exe, startedAt });
  const exited = once(child, 'exit');
  assert.equal(await killRecordedServer(file), 'killed');
  await exited;
  assert.equal(existsSync(file), false);
});

test('killRecordedServer kills a live process whose path and start time match, then clears the record', async t => {
  const dir = await home(t);
  const file = join(dir, 'server.json');
  const child = await idleChild(t);
  await recordServer(file, { pid: child.pid, exe: process.execPath, startedAt: Date.now() });
  const exited = once(child, 'exit');
  assert.equal(await killRecordedServer(file), 'killed');
  await exited;
  assert.equal(running(child), false);
  assert.equal(existsSync(file), false);
});

test('a live process with another path is never killed', async t => {
  const dir = await home(t);
  const file = join(dir, 'server.json');
  const child = await idleChild(t);
  const spy = spyKill();
  await recordServer(file, { pid: child.pid, exe: join(dir, 'llama-server.exe'), startedAt: Date.now() });
  assert.equal(await killRecordedServer(file, { kill: spy.kill }), 'not-ours');
  assert.deepEqual(spy.calls, []);
  // And with the real kill, still nothing is killed.
  await recordServer(file, { pid: child.pid, exe: join(dir, 'llama-server.exe'), startedAt: Date.now() });
  assert.equal(await killRecordedServer(file), 'not-ours');
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(running(child), true, 'the process is alive');
  assert.equal(existsSync(file), false, 'the record is cleared anyway');
});

test('a start time 60 s away is not-ours', async t => {
  const dir = await home(t);
  const file = join(dir, 'server.json');
  const child = await idleChild(t);
  for (const startedAt of [Date.now() - 60_000, Date.now() + 60_000]) {
    const spy = spyKill();
    await recordServer(file, { pid: child.pid, exe: process.execPath, startedAt });
    assert.equal(await killRecordedServer(file, { kill: spy.kill }), 'not-ours');
    assert.deepEqual(spy.calls, []);
    assert.equal(existsSync(file), false);
  }
  assert.equal(running(child), true);
});

test('a process the system cannot describe fully is not-ours', async t => {
  const dir = await home(t);
  const file = join(dir, 'server.json');
  for (const found of [{ path: null, createdAt: Date.now() }, { path: process.execPath, createdAt: null }]) {
    const spy = spyKill();
    await recordServer(file, { pid: 999_999, exe: process.execPath, startedAt: Date.now() });
    assert.equal(await killRecordedServer(file, { describe: async () => found, kill: spy.kill }), 'not-ours');
    assert.deepEqual(spy.calls, []);
  }
});

test('a record naming this very process, or unreadable, is not-ours and cleared', async t => {
  const dir = await home(t);
  const file = join(dir, 'server.json');
  const spy = spyKill();
  await recordServer(file, { pid: process.pid, exe: process.execPath, startedAt: Date.now() - process.uptime() * 1000 });
  assert.equal(await killRecordedServer(file, { kill: spy.kill }), 'not-ours');
  await writeFile(file, '{ not json');
  assert.equal(await killRecordedServer(file, { kill: spy.kill }), 'not-ours');
  await writeFile(file, JSON.stringify({ pid: '12; Stop-Process', exe: process.execPath, startedAt: 1 }));
  assert.equal(await killRecordedServer(file, { kill: spy.kill }), 'not-ours');
  assert.deepEqual(spy.calls, []);
  assert.equal(existsSync(file), false);
});

test('a dead pid is gone', async t => {
  const dir = await home(t);
  const file = join(dir, 'server.json');
  const child = spawn(process.execPath, ['-e', ''], { windowsHide: true, stdio: 'ignore' });
  await once(child, 'exit');
  const spy = spyKill();
  await recordServer(file, { pid: child.pid!, exe: process.execPath, startedAt: Date.now() });
  assert.equal(await killRecordedServer(file, { kill: spy.kill }), 'gone');
  assert.deepEqual(spy.calls, []);
  assert.equal(existsSync(file), false);
});

test('no file is none', async t => {
  const dir = await home(t);
  assert.equal(await killRecordedServer(join(dir, 'server.json')), 'none');
});

test('serverRecordFile gives a new <uuid>.json in the folder at each call', () => {
  const a = serverRecordFile(join('C:\\d', 'servers'));
  const b = serverRecordFile(join('C:\\d', 'servers'));
  assert.notEqual(a, b);
  for (const file of [a, b]) assert.match(file, /servers[\\/][0-9a-f-]{36}\.json$/);
});

test('killRecordedServers: every record of the folder, ours killed, a mismatched one left alive, a corrupt one does not stop the others, other files ignored', async t => {
  const dir = join(await home(t), 'servers');
  const ours = await idleChild(t);
  const foreign = await idleChild(t);
  const oursFile = serverRecordFile(dir);
  const foreignFile = serverRecordFile(dir);
  const corruptFile = serverRecordFile(dir);
  await recordServer(oursFile, { pid: ours.pid, exe: process.execPath, startedAt: Date.now() });
  // Its pid is live and runs node, but it was not created when the record says: never ours.
  await recordServer(foreignFile, { pid: foreign.pid, exe: process.execPath, startedAt: Date.now() - 10 * START_TOLERANCE_MS });
  await writeFile(corruptFile, '{ pas du json');
  await writeFile(join(dir, 'notes.txt'), 'pas un enregistrement');
  await writeFile(`${oursFile}.123.456.tmp`, 'écriture interrompue');
  const calls: number[] = [];
  const exited = once(ours, 'exit');
  const results = await killRecordedServers(dir, { kill: async pid => { calls.push(pid); process.kill(pid); } });
  const byFile = Object.fromEntries(results.map(entry => [join(dir, entry.file), entry.result]));
  assert.deepEqual(byFile, { [oursFile]: 'killed', [foreignFile]: 'not-ours', [corruptFile]: 'not-ours' });
  assert.deepEqual(calls, [ours.pid], 'only ours is killed');
  await exited;
  assert.equal(running(foreign), true, 'the mismatched process is left alone');
  for (const file of [oursFile, foreignFile, corruptFile]) assert.equal(existsSync(file), false, 'every record handled is removed');
  assert.equal(existsSync(join(dir, 'notes.txt')), true, 'a file that is no record is not touched');
  assert.equal(existsSync(`${oursFile}.123.456.tmp`), true);
});

test('killRecordedServers never throws: a missing folder gives no result', async t => {
  const dir = await home(t);
  assert.deepEqual(await killRecordedServers(join(dir, 'absent')), []);
  await writeFile(join(dir, 'fichier'), 'x');
  assert.deepEqual(await killRecordedServers(join(dir, 'fichier')), [], 'a file instead of the folder');
});
