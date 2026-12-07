// P-014 end to end: a REAL worker, a fake « Claude » API and a temporary Claude folder holding one enabled plugin with a SessionStart
// hook, an agent and a command. A real turn must (1) ask the user before the plugin's first hook, (2) send the hook's context to the
// model, (3) offer `run_agent` for the plugin's agent, and (4) never run the hook when the user refuses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { TEST_PROVIDER_MODULE } from './support/test-model-provider.mts';
import { callWorker, recordAgentEvents } from './support/worker-events.mts';
import { removeAtEnd, terminateAtEnd } from './teardown.mts';

const WORKER = fileURLToPath(new URL('../worker.mjs', import.meta.url));
type T = { after(fn: () => unknown): void };

/** A stand-in of POST /v1/messages answering « Salut. » and keeping the request bodies. */
async function fakeApi() {
  const seen: any[] = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', c => { raw += c; });
    req.on('end', () => {
      seen.push(JSON.parse(raw));
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = (type: string, data: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      send('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } });
      send('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      send('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Salut.' } });
      send('content_block_stop', { index: 0 });
      send('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } });
      send('message_stop', {});
      res.end();
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  return { seen, url: `http://127.0.0.1:${(server.address() as any).port}`, close: () => new Promise(resolve => server.close(resolve)) };
}

async function setup(t: T) {
  const root = await mkdtemp(join(tmpdir(), 'oa-plugturn-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const claude = join(root, 'claude');
  const folder = join(root, 'projet');
  const install = join(claude, 'plugins', 'cache', 'm', 'alpha', '1');
  await Promise.all([mkdir(home, { recursive: true }), mkdir(folder, { recursive: true }), mkdir(join(install, 'hooks'), { recursive: true }), mkdir(join(install, 'agents'), { recursive: true }), mkdir(join(install, 'commands'), { recursive: true }), mkdir(join(install, '.claude-plugin'), { recursive: true })]);
  await writeFile(join(install, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'alpha', version: '1' }));
  // The hook writes a JSON answer on stdout: `additionalContext` becomes part of the turn's instructions.
  const answer = JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: 'CONTEXTE-DU-CROCHET-42' } });
  await writeFile(join(install, 'hooks', 'emit.js'), `process.stdout.write(${JSON.stringify(answer)});`);
  await writeFile(join(install, 'hooks', 'hooks.json'), JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/hooks/emit.js"' }] }] } }));
  await writeFile(join(install, 'agents', 'lecteur.md'), '---\nname: lecteur\ndescription: Lit des fichiers\ntools: Read\n---\nTu lis.\n');
  await writeFile(join(install, 'commands', 'salue.md'), '---\ndescription: Salue\n---\nDis bonjour à $ARGUMENTS\n');
  await writeFile(join(claude, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'alpha@m': [{ scope: 'user', installPath: install, version: '1' }] } }));
  await writeFile(join(home, 'config.json'), JSON.stringify({ chat_provider: 'anthropic', claude_plugins: ['alpha@m'] }));
  const api = await fakeApi();
  t.after(() => api.close());
  const worker = terminateAtEnd(t, new Worker(WORKER, {
    env: { ...process.env, OPENAGENT_HOME: home, OPENAGENT_CLAUDE_HOME: claude, OPENAGENT_ANTHROPIC_ENDPOINT: api.url },
    workerData: { testProviderModule: TEST_PROVIDER_MODULE },
  }));
  return { worker, folder, api };
}

/** Sends « Bonjour » and answers the plugin banner with `allow`. Returns the events and the banner asked, if any. */
async function turn(worker: Worker, folder: string, allow: boolean) {
  const rec = recordAgentEvents(worker);
  const { runId } = await callWorker(worker, 'send', { folder, branchId: 'main', text: 'Bonjour', anthropicKey: 'cle-de-test' });
  const asked = await rec.first(runId, event => event.kind === 'permission-request', 60_000).catch(() => null);
  if (asked) await callWorker(worker, 'permission-decision', { requestId: asked.requestId, allow });
  const events = await rec.until(runId, { timeoutMs: 60_000 });
  rec.stop();
  return { events, asked };
}

test('un plugin non accepté : la bannière liste la commande, le contexte du crochet arrive au modèle une fois accepté', { timeout: 120_000 }, async t => {
  const { worker, folder, api } = await setup(t);
  const { events, asked } = await turn(worker, folder, true);
  assert.equal(events.at(-1)?.kind, 'done', JSON.stringify(events.at(-1)));
  assert.ok(asked, 'the user is asked before the plugin hook runs');
  assert.match(JSON.stringify(asked.arguments), /emit\.js/);
  const body = JSON.stringify(api.seen[0]);
  assert.match(body, /CONTEXTE-DU-CROCHET-42/, 'the hook context reaches the model');
  assert.match(body, /run_agent/, 'the plugin agent is offered');
  assert.match(body, /alpha:lecteur/);
  // Saved apart from the conversation: the context is for this turn only.
  const saved = JSON.stringify(await callWorker(worker, 'messages', { folder, branchId: 'main' }));
  assert.doesNotMatch(saved, /CONTEXTE-DU-CROCHET-42/);
});

test('un plugin refusé : son crochet ne tourne pas et le tour se termine quand même', { timeout: 120_000 }, async t => {
  const { worker, folder, api } = await setup(t);
  const { events, asked } = await turn(worker, folder, false);
  assert.ok(asked);
  assert.equal(events.at(-1)?.kind, 'done', JSON.stringify(events.at(-1)));
  assert.doesNotMatch(JSON.stringify(api.seen[0]), /CONTEXTE-DU-CROCHET-42/);
});

test('la commande du plugin se développe avec ses arguments par le vrai worker', { timeout: 60_000 }, async t => {
  const { worker } = await setup(t);
  const list = await callWorker(worker, 'plugin-commands-list', {});
  assert.deepEqual(list.map((c: any) => c.name), ['alpha:salue']);
  assert.equal('file' in list[0], false);
  assert.deepEqual(await callWorker(worker, 'plugin-command-expand', { name: 'alpha:salue', arguments: 'Killian' }), { text: 'Dis bonjour à Killian' });
  await assert.rejects(callWorker(worker, 'plugin-command-expand', { name: 'alpha:inconnue', arguments: '' }), /inconnue/);
});
