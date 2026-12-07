import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isInside, licenseOf, listClaudePlugins, listPluginSkills, namespacedSkill, pluginMcpPlan, syncPluginSkills } from '../core/claude-plugins.mts';

const skill = (name: string) => `---\nname: ${name}\ndescription: Skill ${name}\n---\nCorps ${name}\n`;

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'oa-plug-'));
  const claude = join(root, 'claude');
  const home = join(root, 'home');
  const plugins = join(claude, 'plugins');
  await mkdir(plugins, { recursive: true });
  await mkdir(home, { recursive: true });
  const put = async (file: string, text: string) => { await mkdir(join(file, '..'), { recursive: true }); await writeFile(file, text); };
  const register = async (entries: Record<string, string>, extra: unknown = {}) => {
    const plugs: Record<string, unknown> = {};
    for (const [id, path] of Object.entries(entries)) plugs[id] = [{ scope: 'user', installPath: path, version: '1.0.0' }];
    await put(join(plugins, 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: plugs }));
    if (extra) await put(join(plugins, 'blocklist.json'), JSON.stringify(extra));
  };
  return { root, claude, home, plugins, put, register };
}

test('namespacedSkill : plugin--skill, jamais un nom refusé', () => {
  assert.equal(namespacedSkill('Frontend Design', 'Frontend_Design'), 'frontend-design--frontend-design');
  assert.equal(namespacedSkill('!!!', 'x'), null);
});

test('isInside : un chemin hors du dossier ou son parent est refusé', () => {
  assert.equal(isInside('/a/b', '/a/b/c'), true);
  assert.equal(isInside('/a/b', '/a/b'), false);
  assert.equal(isInside('/a/b', '/a/c'), false);
  assert.equal(isInside('/a/b', '/a/b/../c'), false);
});

test('trois mises en page de skills : skills/, SKILL.md à la racine, dossier nommé par le manifeste', async () => {
  const { root, claude, plugins, put, register } = await setup();
  try {
    const a = join(plugins, 'cache', 'm', 'alpha', '1');
    const b = join(plugins, 'cache', 'm', 'beta', '1');
    const c = join(plugins, 'cache', 'm', 'gamma', '1');
    await put(join(a, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'alpha', license: 'MIT' }));
    await put(join(a, 'skills', 'un', 'SKILL.md'), skill('un'));
    await put(join(a, 'skills', 'deux', 'SKILL.md'), skill('deux'));
    await put(join(b, 'SKILL.md'), skill('beta'));
    await put(join(b, 'plugin.json'), JSON.stringify({ name: 'beta' }));
    await put(join(c, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'gamma', skills: ['./.claude/skills/pro'] }));
    await put(join(c, '.claude', 'skills', 'pro', 'SKILL.md'), skill('pro'));
    await register({ 'alpha@m': a, 'beta@m': b, 'gamma@m': c }, null);
    const list = await listClaudePlugins(claude);
    assert.deepEqual(list.map(p => p.id).sort(), ['alpha@m', 'beta@m', 'gamma@m']);
    assert.equal(list.find(p => p.id === 'alpha@m')!.license, 'MIT');
    assert.deepEqual((await listPluginSkills(list.find(p => p.id === 'alpha@m')!)).map(s => s.name).sort(), ['alpha--deux', 'alpha--un']);
    assert.deepEqual((await listPluginSkills(list.find(p => p.id === 'beta@m')!)).map(s => s.name), ['beta--beta']);
    assert.deepEqual((await listPluginSkills(list.find(p => p.id === 'gamma@m')!)).map(s => s.name), ['gamma--pro']);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('un chemin d’installation hors du dossier des plugins est ignoré', async () => {
  const { root, claude, put, register } = await setup();
  try {
    const outside = join(root, 'ailleurs');
    await put(join(outside, 'SKILL.md'), skill('x'));
    await register({ 'evil@m': outside }, null);
    assert.deepEqual(await listClaudePlugins(claude), []);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('un lien symbolique qui sort du dossier des plugins est ignoré', async (t) => {
  const { root, claude, plugins, put, register } = await setup();
  try {
    const outside = join(root, 'ailleurs');
    await put(join(outside, 'SKILL.md'), skill('x'));
    const link = join(plugins, 'cache', 'lien');
    await mkdir(join(link, '..'), { recursive: true });
    try { await symlink(outside, link, 'junction'); } catch { t.skip('lien impossible ici'); return; }
    await register({ 'lien@m': link }, null);
    assert.deepEqual(await listClaudePlugins(claude), []);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('licence : déclarée, reconnue dans LICENSE, ou absente', async () => {
  const { root, put } = await setup();
  try {
    assert.equal(await licenseOf(root, { license: 'Apache-2.0' }), 'Apache-2.0');
    await put(join(root, 'LICENSE'), 'MIT License\n\nPermission is hereby granted, free of charge');
    assert.equal(await licenseOf(root, {}), 'MIT');
    await rm(join(root, 'LICENSE'));
    assert.equal(await licenseOf(root, {}), null);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('MCP de plugin : seulement les plugins activés, variables et OAuth signalés, aucune valeur secrète', async () => {
  const { root, claude, plugins, put, register } = await setup();
  try {
    const a = join(plugins, 'cache', 'm', 'alpha', '1');
    const b = join(plugins, 'cache', 'm', 'beta', '1');
    await put(join(a, '.mcp.json'), JSON.stringify({ mcpServers: {
      web: { type: 'http', url: 'https://exemple.test', note: 'Uses OAuth', headers: { Authorization: 'Bearer SECRET123' } },
      local: { command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/srv.js'], env: { TOKEN: 'SECRET456' } },
      simple: { command: 'npx', args: ['-y', 'paquet'] },
    } }));
    await put(join(b, '.mcp.json'), JSON.stringify({ autre: { command: 'node', args: ['x.js'] } }));
    await register({ 'alpha@m': a, 'beta@m': b }, null);
    assert.deepEqual(await pluginMcpPlan(claude, []), []);
    const plan = await pluginMcpPlan(claude, ['alpha@m']);
    assert.deepEqual(plan.map(s => s.name).sort(), ['local', 'simple', 'web']);
    assert.equal(plan.find(s => s.name === 'web')!.mayNeedOAuth, true);
    assert.equal(plan.find(s => s.name === 'local')!.needsPluginVariables, true);
    assert.equal(plan.find(s => s.name === 'simple')!.needsPluginVariables, false);
    assert.deepEqual(plan.find(s => s.name === 'web')!.secretKeys, ['Authorization']);
    assert.equal(JSON.stringify(plan).includes('SECRET'), false, 'aucune valeur secrète ne sort du plan');
    const both = await pluginMcpPlan(claude, ['alpha@m', 'beta@m']);
    assert.equal(both.find(s => s.name === 'autre')!.plugin, 'beta@m', 'le format sans mcpServers est lu aussi');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('synchronisation : seuls les plugins activés sont copiés, un plugin bloqué jamais, le dossier de Claude intact', async () => {
  const { root, claude, home, plugins, put, register } = await setup();
  try {
    const a = join(plugins, 'cache', 'm', 'alpha', '1');
    const b = join(plugins, 'cache', 'm', 'bad', '1');
    await put(join(a, 'skills', 'un', 'SKILL.md'), skill('un'));
    await put(join(b, 'skills', 'x', 'SKILL.md'), skill('x'));
    await register({ 'alpha@m': a, 'bad@m': b }, { plugins: [{ plugin: 'bad@m', reason: 'security' }] });
    const before = await readFile(join(plugins, 'installed_plugins.json'), 'utf8');
    const none = await syncPluginSkills(home, claude, []);
    assert.equal(none.copied, 0);
    const dry = await syncPluginSkills(home, claude, ['alpha@m'], { dryRun: true });
    assert.equal(dry.copied, 1);
    await assert.rejects(readFile(join(home, 'skills', 'alpha--un', 'SKILL.md')));
    const real = await syncPluginSkills(home, claude, ['alpha@m', 'bad@m', 'absent@m'], {});
    assert.equal(real.copied, 1);
    assert.equal(await readFile(join(home, 'skills', 'alpha--un', 'SKILL.md'), 'utf8'), skill('un'));
    await assert.rejects(readFile(join(home, 'skills', 'bad--x', 'SKILL.md')));
    assert.deepEqual(real.skipped.map(s => s.id).sort(), ['absent@m', 'bad@m']);
    assert.equal(await readFile(join(plugins, 'installed_plugins.json'), 'utf8'), before, 'le dossier de Claude n’est pas modifié');
  } finally { await rm(root, { recursive: true, force: true }); }
});

