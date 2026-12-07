// P-011 ideas 45-47 through a real worker: the plan writes nothing, the sync copies, a conflict leaves both sides alone,
// and the start-up copy happens only with the setting on. The « Claude » folder is a temporary one (OPENAGENT_CLAUDE_SKILLS_DIR).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { callWorker } from './support/worker-events.mts';
import { removeAtEnd, terminateAtEnd } from './teardown.mts';

const WORKER = fileURLToPath(new URL('../worker.mjs', import.meta.url));
type T = { after(fn: () => unknown): void };

const skill = (text: string) => `---\nname: x\ndescription: ${text}\n---\nCorps ${text}\n`;

async function setup(t: T, config: Record<string, unknown> = {}) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-sync-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const claude = join(root, 'claude-skills');
  await mkdir(join(claude, 'alpha'), { recursive: true });
  await mkdir(home, { recursive: true });
  await writeFile(join(claude, 'alpha', 'SKILL.md'), skill('un'));
  await writeFile(join(home, 'config.json'), JSON.stringify(config));
  const worker = terminateAtEnd(t, new Worker(WORKER, { env: { ...process.env, OPENAGENT_HOME: home, OPENAGENT_CLAUDE_SKILLS_DIR: claude } }));
  return { root, home, claude, worker, copy: join(home, 'skills', 'alpha', 'SKILL.md') };
}

test('le plan n’écrit rien, puis la synchronisation copie', { timeout: 60_000 }, async t => {
  const { worker, copy, home } = await setup(t);
  const plan = await callWorker(worker, 'skills-sync', { dryRun: true }) as { copied: number; dryRun: boolean };
  assert.equal(plan.copied, 1);
  assert.equal(plan.dryRun, true);
  assert.equal(existsSync(copy), false);
  assert.equal(existsSync(join(home, 'skills-sync.json')), false);
  const done = await callWorker(worker, 'skills-sync', { dryRun: false }) as { copied: number };
  assert.equal(done.copied, 1);
  assert.equal(await readFile(copy, 'utf8'), skill('un'));
});

test('une modification des deux côtés est un conflit : rien n’est écrasé', { timeout: 60_000 }, async t => {
  const { worker, copy, claude } = await setup(t);
  await callWorker(worker, 'skills-sync', { dryRun: false });
  await writeFile(join(claude, 'alpha', 'SKILL.md'), skill('claude'));
  await writeFile(copy, skill('openagent'));
  const report = await callWorker(worker, 'skills-sync', { dryRun: false }) as { conflicts: number; copied: number };
  assert.equal(report.conflicts, 1);
  assert.equal(report.copied, 0);
  assert.equal(await readFile(copy, 'utf8'), skill('openagent'));
  assert.equal(await readFile(join(claude, 'alpha', 'SKILL.md'), 'utf8'), skill('claude'));
});

test('au démarrage, la copie n’a lieu que si le réglage est activé', { timeout: 60_000 }, async t => {
  const off = await setup(t);
  await callWorker(off.worker, 'global-settings', {});
  assert.equal(existsSync(off.copy), false);
  const on = await setup(t, { sync_claude_skills: true });
  await callWorker(on.worker, 'global-settings', {});
  assert.equal(await readFile(on.copy, 'utf8'), skill('un'));
});

test('le réglage est refusé s’il n’est pas un booléen', { timeout: 60_000 }, async t => {
  const { worker } = await setup(t);
  await assert.rejects(callWorker(worker, 'save-global-settings', { settings: { sync_claude_skills: 'oui' } }));
});
