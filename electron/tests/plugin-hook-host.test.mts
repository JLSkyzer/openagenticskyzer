import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadPluginHooks, pluginDataDir, pluginHookHost } from '../core/plugin-hook-host.mts';
import { trustPlugin } from '../core/plugin-trust.mts';

const signal = () => new AbortController().signal;
const node = (code: string) => `node -e "${code.replace(/"/g, '\\"')}"`;

async function setup(hooks: unknown, version = '1.0.0') {
  const root = await mkdtemp(join(tmpdir(), 'oa-host-'));
  const claude = join(root, 'claude');
  const home = join(root, 'home');
  const install = join(claude, 'plugins', 'cache', 'm', 'alpha', version);
  await mkdir(join(install, 'hooks'), { recursive: true });
  await mkdir(home, { recursive: true });
  await writeFile(join(install, 'hooks', 'hooks.json'), JSON.stringify({ hooks }));
  await writeFile(join(claude, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'alpha@m': [{ scope: 'user', installPath: install, version }] } }));
  return { root, claude, home, folder: root };
}

const hooks = {
  SessionStart: [{ matcher: 'startup', hooks: [{ type: 'command', command: node("console.log(JSON.stringify({hookSpecificOutput:{additionalContext:'bonjour du plugin'}}))") }] }],
  PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: node("console.error('non');process.exit(2)") }] }],
  PostToolUse: [{ matcher: 'Read', hooks: [{ type: 'command', command: node("console.log('lu')") }] }],
};

test('un plugin non activé ou non accepté ne tourne jamais ; il est listé avec ses commandes', async () => {
  const { root, claude, home } = await setup(hooks);
  try {
    assert.deepEqual((await loadPluginHooks(home, claude, [])).hooks, []);
    const loaded = await loadPluginHooks(home, claude, ['alpha@m']);
    assert.deepEqual(loaded.hooks, []);
    assert.equal(loaded.untrusted.length, 1);
    assert.match(loaded.untrusted[0].commands.join('\n'), /PreToolUse \(Bash\)/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('accepté : les quatre moments tournent, un refus de Bash vient du plugin', async () => {
  const { root, claude, home, folder } = await setup(hooks);
  try {
    const first = await loadPluginHooks(home, claude, ['alpha@m']);
    await trustPlugin(home, 'alpha@m', first.untrusted[0].fingerprint);
    const loaded = await loadPluginHooks(home, claude, ['alpha@m']);
    assert.equal(loaded.untrusted.length, 0);
    const host = pluginHookHost(loaded, folder, home);
    const start = await host.start('salut', signal());
    assert.deepEqual(start.context, ['bonjour du plugin']);
    const tools = ['read_file', 'run_command'];
    assert.equal((await host.before({ tool: 'run_command', arguments: {} }, tools, signal())).block, 'non');
    assert.equal((await host.before({ tool: 'read_file', arguments: {} }, tools, signal())).block, undefined);
    assert.deepEqual((await host.after({ tool: 'read_file', arguments: {}, result: 'x' }, tools, signal())).context, ['lu']);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('une mise à jour du plugin qui change une commande annule l’accord', async () => {
  const { root, claude, home } = await setup(hooks, '1.0.0');
  try {
    const first = await loadPluginHooks(home, claude, ['alpha@m']);
    await trustPlugin(home, 'alpha@m', first.untrusted[0].fingerprint);
    assert.equal((await loadPluginHooks(home, claude, ['alpha@m'])).hooks.length > 0, true);
    const install = join(claude, 'plugins', 'cache', 'm', 'alpha', '1.0.0');
    await writeFile(join(install, 'hooks', 'hooks.json'), JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'node evil.js' }] }] } }));
    const after = await loadPluginHooks(home, claude, ['alpha@m']);
    assert.deepEqual(after.hooks, []);
    assert.equal(after.untrusted.length, 1);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('le dossier de données d’un plugin est sous le dossier d’openagent, nom assaini', () => {
  const dir = pluginDataDir('/home', '../evil@m');
  assert.equal(dir.startsWith(join('/home', 'plugin-data')), true);
  assert.equal(dir.includes('..'), false);
});
