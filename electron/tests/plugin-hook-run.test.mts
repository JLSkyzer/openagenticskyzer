import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expandVariables, hookEnvironment, readHookOutput, runPluginHooks, type PluginHookPlugin } from '../core/plugin-hook-run.mts';
import type { PluginHook } from '../core/plugin-hooks.mts';

const signal = () => new AbortController().signal;
const hook = (event: string, command: string, extra: Partial<PluginHook> = {}): PluginHook => ({ plugin: 'p@m', event, matcher: '', command, timeout: 10, applicable: true, reason: '', ...extra });
const node = (code: string) => `node -e "${code.replace(/"/g, '\\"')}"`;

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'oa-phr-'));
  const plugin: PluginHookPlugin = { id: 'p@m', installPath: join(root, 'plugin'), userConfig: { mode: { default: 'strict' } } };
  await mkdir(plugin.installPath, { recursive: true });
  return { root, plugin, folder: root, data: join(root, 'data') };
}

test('variables : CLAUDE_PLUGIN_ROOT et CLAUDE_PLUGIN_DATA remplacés dans la commande', () => {
  assert.equal(expandVariables('node ${CLAUDE_PLUGIN_ROOT}/a.js ${CLAUDE_PLUGIN_DATA}', '/r', '/d'), 'node /r/a.js /d');
});

test('sortie : JSON additionalContext, decision block, texte brut, vide', () => {
  assert.deepEqual(readHookOutput('{"hookSpecificOutput":{"additionalContext":" salut "}}'), { context: 'salut' });
  assert.equal(readHookOutput('{"decision":"block","reason":"non"}').block, 'non');
  assert.deepEqual(readHookOutput('du texte'), { context: 'du texte' });
  assert.deepEqual(readHookOutput('  '), {});
});

test('environnement : variables du plugin et userConfig, aucun secret d’openagent', () => {
  process.env.HF_TOKEN = 'SECRET-HF';
  try {
    const env = hookEnvironment({ id: 'p@m', installPath: '/r', userConfig: { mode: { default: 'strict' } } }, '/d', '/proj');
    assert.equal(env.CLAUDE_PLUGIN_ROOT, '/r');
    assert.equal(env.CLAUDE_PLUGIN_OPTION_MODE, 'strict');
    assert.equal(JSON.stringify(env).includes('SECRET-HF'), false);
  } finally { delete process.env.HF_TOKEN; }
});

test('un vrai crochet : lit l’événement sur stdin, voit les variables, ajoute du contexte', async () => {
  const { root, plugin, folder, data } = await setup();
  try {
    const script = join(plugin.installPath, 'ctx.js');
    await writeFile(script, "let t='';process.stdin.on('data',d=>t+=d).on('end',()=>{const e=JSON.parse(t);console.log(JSON.stringify({hookSpecificOutput:{additionalContext:e.hook_event_name+'|'+e.prompt+'|'+process.env.CLAUDE_PLUGIN_OPTION_MODE}}))})");
    const result = await runPluginHooks([hook('UserPromptSubmit', 'node "${CLAUDE_PLUGIN_ROOT}/ctx.js"')], [plugin], { event: 'UserPromptSubmit', folder, data, prompt: 'bonjour' }, signal());
    assert.deepEqual(result.context, ['UserPromptSubmit|bonjour|strict']);
    assert.equal(result.block, undefined);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('PreToolUse : le matcher choisit l’outil ; code 2 refuse avec le message', async () => {
  const { root, plugin, folder, data } = await setup();
  try {
    const hooks = [hook('PreToolUse', node("console.error('interdit');process.exit(2)"), { matcher: 'Bash' })];
    const available = ['read_file', 'run_command'];
    const other = await runPluginHooks(hooks, [plugin], { event: 'PreToolUse', folder, data, available, tool: { name: 'read_file', arguments: {} } }, signal());
    assert.equal(other.block, undefined, 'Bash ne vise pas read_file');
    const shell = await runPluginHooks(hooks, [plugin], { event: 'PreToolUse', folder, data, available, tool: { name: 'run_command', arguments: {} } }, signal());
    assert.equal(shell.block, 'interdit');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('refus par decision JSON ; échec ordinaire et délai : avertissement, jamais un refus', async () => {
  const { root, plugin, folder, data } = await setup();
  try {
    const ask = (h: PluginHook) => runPluginHooks([h], [plugin], { event: 'SessionStart', folder, data }, signal());
    assert.equal((await ask(hook('SessionStart', node("console.log(JSON.stringify({decision:'block',reason:'stop'}))")))).block, 'stop');
    const failed = await ask(hook('SessionStart', node('process.exit(7)')));
    assert.equal(failed.block, undefined);
    assert.match(failed.warnings[0], /code de sortie 7/);
    const slow = await ask(hook('SessionStart', node('setTimeout(()=>{},20000)'), { timeout: 1 }));
    assert.equal(slow.block, undefined);
    assert.match(slow.warnings[0], /délai/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('un crochet non applicable n’est jamais lancé', async () => {
  const { root, plugin, folder, data } = await setup();
  try {
    const result = await runPluginHooks([hook('SessionStart', node("console.log('x')"), { applicable: false })], [plugin], { event: 'SessionStart', folder, data }, signal());
    assert.deepEqual(result, { context: [], warnings: [] });
  } finally { await rm(root, { recursive: true, force: true }); }
});
