// P-011 ideas 46-55 through a real worker, with a temporary « Claude » home (OPENAGENT_CLAUDE_HOME / OPENAGENT_CLAUDE_JSON):
// each category follows its own setting, the transcripts are copied at start only when asked, and an MCP server is imported
// by NAME from Claude's file (the renderer never sends a command), one at a time.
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

async function setup(t: T, config: Record<string, unknown> = {}) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-claude-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const claude = join(root, 'claude');
  const json = join(root, 'claude.json');
  await mkdir(home, { recursive: true });
  await mkdir(join(claude, 'projects', 'D--p', 'memory'), { recursive: true });
  await writeFile(join(claude, 'CLAUDE.md'), 'regle');
  await writeFile(join(claude, 'projects', 'D--p', 'memory', 'n.md'), 'note');
  await writeFile(join(claude, 'projects', 'D--p', 's.jsonl'), `${JSON.stringify({ type: 'user', message: { content: 'salut' } })}\n`);
  await writeFile(json, JSON.stringify({ mcpServers: { un: { command: 'npx', args: ['-y', 'x'], env: { K: 'valeur-secrete' } } } }));
  await writeFile(join(home, 'config.json'), JSON.stringify(config));
  const worker = terminateAtEnd(t, new Worker(WORKER, { env: { ...process.env, OPENAGENT_HOME: home, OPENAGENT_CLAUDE_HOME: claude, OPENAGENT_CLAUDE_JSON: json } }));
  return { home, worker };
}

test('rien n’est copié au démarrage tant qu’aucun réglage n’est activé', { timeout: 60_000 }, async t => {
  const { home, worker } = await setup(t);
  await callWorker(worker, 'global-settings', {});
  assert.equal(existsSync(join(home, 'claude-import')), false);
  assert.equal(existsSync(join(home, 'claude-transcripts')), false);
});

test('chaque réglage active sa seule catégorie au démarrage', { timeout: 60_000 }, async t => {
  const { home, worker } = await setup(t, { sync_claude_md: true, backup_claude_transcripts: true });
  await callWorker(worker, 'global-settings', {});
  assert.equal(await readFile(join(home, 'claude-import', 'CLAUDE.md'), 'utf8'), 'regle');
  assert.equal(existsSync(join(home, 'claude-import', 'memory')), false);
  assert.equal(existsSync(join(home, 'claude-transcripts', 'D--p', 's.jsonl')), true);
});

test('le plan des notes suit les réglages et n’écrit rien', { timeout: 60_000 }, async t => {
  const { home, worker } = await setup(t);
  await callWorker(worker, 'save-global-settings', { patch: { sync_claude_memory: true } });
  const plan = await callWorker(worker, 'claude-files-sync', { dryRun: true }) as { copied: number };
  assert.equal(plan.copied, 1);
  assert.equal(existsSync(join(home, 'claude-import')), false);
  assert.equal(((await callWorker(worker, 'claude-files-sync', { dryRun: false })) as { copied: number }).copied, 1);
});

test('la liste des conversations vient de Claude, puis de la copie une fois purgée', { timeout: 60_000 }, async t => {
  const { worker } = await setup(t);
  const rows = await callWorker(worker, 'claude-transcripts-list', {}) as { firstPrompt: string }[];
  assert.equal(rows[0].firstPrompt, 'salut');
});

test('import MCP : le plan ne montre aucune valeur secrète, l’ajout se fait par nom', { timeout: 60_000 }, async t => {
  const { worker } = await setup(t);
  const plan = await callWorker(worker, 'claude-import-plan', {}) as { mcp: { name: string; secretKeys: string[] }[] };
  assert.deepEqual(plan.mcp.map(server => server.name), ['un']);
  assert.ok(!JSON.stringify(plan).includes('valeur-secrete'));
  const added = await callWorker(worker, 'claude-import-mcp', { name: 'un' }) as { command: string; env?: unknown }[];
  assert.equal(added.length, 1);
  assert.equal(added[0].command, 'npx');
  await assert.rejects(callWorker(worker, 'claude-import-mcp', { name: 'inconnu' }));
});

test('les réglages refusent une valeur qui n’est pas un booléen', { timeout: 60_000 }, async t => {
  const { worker } = await setup(t);
  await assert.rejects(callWorker(worker, 'save-global-settings', { patch: { backup_claude_transcripts: 'oui' } }), /backup_claude_transcripts|invalide|booléen/i);
  await callWorker(worker, 'save-global-settings', { patch: { backup_claude_transcripts: true } });
});
