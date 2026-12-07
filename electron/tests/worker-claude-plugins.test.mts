// P-014 lots 1-2 through a real worker and a temporary « Claude » folder (OPENAGENT_CLAUDE_HOME): list, plan, copy, MCP.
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
const skill = `---\nname: un\ndescription: Un skill\n---\nCorps\n`;

async function setup(t: T, enabled: string[]) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-plug-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const claude = join(root, 'claude');
  const install = join(claude, 'plugins', 'cache', 'm', 'alpha', '1');
  await mkdir(join(install, 'skills', 'un'), { recursive: true });
  await mkdir(home, { recursive: true });
  await writeFile(join(install, 'skills', 'un', 'SKILL.md'), skill);
  await writeFile(join(install, '.mcp.json'), JSON.stringify({ mcpServers: {
    simple: { command: 'node', args: ['serveur.js'], env: { TOKEN: 'SECRET-XYZ' } },
    lourd: { command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/s.js'] },
  } }));
  await writeFile(join(claude, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'alpha@m': [{ scope: 'user', installPath: install, version: '1' }] } }));
  await writeFile(join(home, 'config.json'), JSON.stringify({ claude_plugins: enabled }));
  const worker = terminateAtEnd(t, new Worker(WORKER, { env: { ...process.env, OPENAGENT_HOME: home, OPENAGENT_CLAUDE_HOME: claude } }));
  return { home, worker, copy: join(home, 'skills', 'alpha--un', 'SKILL.md') };
}

test('la liste ne donne jamais le chemin d’installation', { timeout: 60_000 }, async t => {
  const { worker } = await setup(t, []);
  const list = await callWorker(worker, 'claude-plugins-list', {}) as Array<Record<string, unknown>>;
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'alpha@m');
  assert.equal('installPath' in list[0], false);
});

test('rien n’est activé : plan et copie ne trouvent aucune compétence', { timeout: 60_000 }, async t => {
  const { worker, copy } = await setup(t, []);
  assert.equal(((await callWorker(worker, 'claude-plugins-sync', { dryRun: false })) as { copied: number }).copied, 0);
  assert.equal(existsSync(copy), false);
});

test('activé : le plan n’écrit rien ; la copie du démarrage a créé plugin--skill', { timeout: 60_000 }, async t => {
  // Enabled in the config at start-up: the worker already copied (like the skills of Claude); the plan then has nothing left to do.
  const { worker, copy } = await setup(t, ['alpha@m']);
  await callWorker(worker, 'global-settings', {});
  assert.equal(await readFile(copy, 'utf8'), skill);
  const plan = await callWorker(worker, 'claude-plugins-sync', { dryRun: true }) as { copied: number };
  assert.equal(plan.copied, 0, 'déjà copié : rien à refaire');
});

test('activé après le démarrage : le plan n’écrit rien, puis la copie crée plugin--skill', { timeout: 60_000 }, async t => {
  const { worker, copy } = await setup(t, []);
  await callWorker(worker, 'save-global-settings', { patch: { claude_plugins: ['alpha@m'] } });
  const plan = await callWorker(worker, 'claude-plugins-sync', { dryRun: true }) as { copied: number };
  assert.equal(plan.copied, 1);
  assert.equal(existsSync(copy), false);
  await callWorker(worker, 'claude-plugins-sync', { dryRun: false });
  assert.equal(await readFile(copy, 'utf8'), skill);
});

test('MCP : la liste ne contient ni la commande ni les secrets ; un serveur à variables est refusé', { timeout: 60_000 }, async t => {
  const { worker, home } = await setup(t, ['alpha@m']);
  const servers = await callWorker(worker, 'claude-plugins-mcp', {}) as Array<Record<string, unknown>>;
  assert.deepEqual(servers.map(s => s.name).sort(), ['lourd', 'simple']);
  assert.equal(JSON.stringify(servers).includes('SECRET-XYZ'), false);
  assert.equal('commandLine' in servers[0], false);
  await assert.rejects(callWorker(worker, 'claude-plugins-mcp-add', { plugin: 'alpha@m', name: 'lourd' }), /variables de plugin/);
  await assert.rejects(callWorker(worker, 'claude-plugins-mcp-add', { plugin: 'alpha@m', name: 'inconnu' }), /introuvable/);
  await callWorker(worker, 'claude-plugins-mcp-add', { plugin: 'alpha@m', name: 'simple' });
  const saved = await readFile(join(home, 'mcp.json'), 'utf8');
  assert.match(saved, /serveur\.js/);
  assert.equal(saved.includes('SECRET-XYZ'), false, 'la valeur secrète n’est pas copiée');
});

test('le réglage des plugins est refusé s’il n’est pas une liste d’identifiants', { timeout: 60_000 }, async t => {
  const { worker } = await setup(t, []);
  await assert.rejects(callWorker(worker, 'save-global-settings', { patch: { claude_plugins: 'alpha' } }));
  await assert.rejects(callWorker(worker, 'save-global-settings', { patch: { claude_plugins: ['../../etc'] } }));
  await callWorker(worker, 'save-global-settings', { patch: { claude_plugins: ['alpha@m'] } });
});
