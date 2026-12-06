import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { anthropicProvider, toAnthropicMessages } from '../core/anthropic-provider.mts';
import { TEST_PROVIDER_MODULE } from './support/test-model-provider.mts';
import { callWorker, recordAgentEvents } from './support/worker-events.mts';
import { removeAtEnd, terminateAtEnd } from './teardown.mts';

const keys = createRequire(import.meta.url)('../core/anthropic-key.cjs');

/** A local stand-in of POST /v1/messages answering one SSE stream; `seen` keeps what was sent. */
async function fakeApi(blocks: any[], stopReason: string, status = 200) {
  const seen: { headers: any; body: any }[] = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', c => { raw += c; });
    req.on('end', () => {
      seen.push({ headers: req.headers, body: JSON.parse(raw) });
      if (status !== 200) { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })); return; }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = (type: string, data: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      send('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } });
      blocks.forEach((block, index) => {
        const tool = block.type === 'tool_use';
        send('content_block_start', { index, content_block: tool ? { ...block, input: {} } : { type: 'text', text: '' } });
        send('content_block_delta', { index, delta: tool ? { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } : { type: 'text_delta', text: block.text } });
        send('content_block_stop', { index });
      });
      send('message_delta', { delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: 5 } });
      send('message_stop', {});
      res.end();
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  return { seen, url: `http://127.0.0.1:${(server.address() as any).port}`, close: () => new Promise(resolve => server.close(resolve)) };
}

const tools = [{ type: 'function' as const, function: { name: 'read_file', description: 'lit', parameters: { type: 'object', properties: { path: { type: 'string' } } } } }];

test('the history becomes Anthropic turns: system apart, tool results in the following user turn', () => {
  const out = toAnthropicMessages([
    { role: 'system', content: 'règles' },
    { role: 'user', content: 'lis a et b' },
    { role: 'assistant', content: '', tool_calls: [{ id: 'a.1', type: 'function', function: { name: 'read_file', arguments: '{"path":"a"}' } }, { id: 'b', type: 'function', function: { name: 'read_file', arguments: '{cassé' } }] },
    { role: 'tool', tool_call_id: 'a.1', content: 'A' },
    { role: 'tool', tool_call_id: 'b', content: '' },
    { role: 'user', content: 'merci' },
  ]);
  assert.equal(out.system, 'règles');
  assert.deepEqual(out.messages.map(m => m.role), ['user', 'assistant', 'user']);
  assert.deepEqual(out.messages[1].content, [
    { type: 'tool_use', id: 'a_1', name: 'read_file', input: { path: 'a' } },
    { type: 'tool_use', id: 'b', name: 'read_file', input: {} },
  ]);
  assert.deepEqual((out.messages[2].content as any[]).map(b => b.tool_use_id ?? b.text), ['a_1', 'b', 'merci']);
});

test('a streamed reply gives the text, the tool calls and the figures; the key and the effort are sent', async () => {
  const api = await fakeApi([{ type: 'text', text: 'Je lis.' }, { type: 'tool_use', id: 'toolu_1', name: 'read_file', input: { path: 'a' } }], 'tool_use');
  try {
    let streamed = '';
    let stats: any;
    const provider = anthropicProvider({ apiKey: 'cle-de-test', model: 'claude-opus-5-5', effort: 'high', baseURL: api.url, maxRetries: 0 });
    const reply = await provider.complete({ messages: [{ role: 'user', content: 'lis a' }], tools, onDelta: t => { streamed += t; }, onStats: s => { stats = s; } });
    assert.equal(reply.content, 'Je lis.');
    assert.equal(streamed, 'Je lis.');
    assert.deepEqual(reply.tool_calls, [{ id: 'toolu_1', type: 'function', function: { name: 'read_file', arguments: '{"path":"a"}' } }]);
    assert.equal(stats.outputTokens, 5);
    const { headers, body } = api.seen[0];
    assert.equal(headers.authorization, 'Bearer cle-de-test');
    assert.deepEqual(body.output_config, { effort: 'high' });
    assert.deepEqual(body.thinking, { type: 'adaptive', display: 'summarized' });
    assert.equal(body.fallbacks, 'default');
    assert.equal(body.tools[0].input_schema.type, 'object');
  } finally { await api.close(); }
});

test('a call cut by the output limit is marked truncated; Haiku 4.5 gets no effort', async () => {
  const api = await fakeApi([{ type: 'tool_use', id: 'toolu_1', name: 'read_file', input: { path: 'a' } }], 'max_tokens');
  try {
    const provider = anthropicProvider({ apiKey: 'k', model: 'claude-haiku-4-5', effort: 'high', baseURL: api.url, maxRetries: 0 });
    const reply = await provider.complete({ messages: [{ role: 'user', content: 'x' }], tools });
    assert.equal(reply.truncated, true);
    assert.equal(reply.tool_calls?.[0].truncated, true);
    assert.equal(api.seen[0].body.output_config, undefined);
    assert.equal(api.seen[0].body.thinking, undefined);
  } finally { await api.close(); }
});

test('a refused key is said in French, without the key', async () => {
  const api = await fakeApi([], 'end_turn', 401);
  try {
    const provider = anthropicProvider({ apiKey: 'cle-secrete', model: 'claude-opus-5-5', effort: 'low', baseURL: api.url, maxRetries: 0 });
    await assert.rejects(provider.complete({ messages: [{ role: 'user', content: 'x' }] }), error => {
      assert.match((error as Error).message, /Clé API Claude refusée/);
      assert.doesNotMatch((error as Error).message, /cle-secrete/);
      return true;
    });
  } finally { await api.close(); }
});

test('a real worker with « Claude » chosen answers a send through the API, with no local model', { timeout: 120_000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'oa-claude-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const folder = join(root, 'projet');
  await Promise.all([mkdir(home), mkdir(folder)]);
  await writeFile(join(home, 'config.json'), JSON.stringify({ chat_provider: 'anthropic' }));
  const api = await fakeApi([{ type: 'text', text: 'Salut.' }], 'end_turn');
  t.after(() => api.close());
  const worker = terminateAtEnd(t, new Worker(fileURLToPath(new URL('../worker.mjs', import.meta.url)), {
    env: { ...process.env, OPENAGENT_HOME: home, OPENAGENT_ANTHROPIC_ENDPOINT: api.url },
    workerData: { testProviderModule: TEST_PROVIDER_MODULE },
  }));
  await assert.rejects(callWorker(worker, 'send', { folder, branchId: 'main', text: 'Bonjour' }), /Aucune clé API Claude/);
  const rec = recordAgentEvents(worker);
  const { runId } = await callWorker(worker, 'send', { folder, branchId: 'main', text: 'Bonjour', anthropicKey: 'cle-de-test' });
  const events = await rec.until(runId, { timeoutMs: 60_000 });
  rec.stop();
  assert.equal(events.at(-1)?.kind, 'done', JSON.stringify(events.at(-1)));
  assert.equal(api.seen[0].body.model, 'claude-opus-5-5');
  assert.ok(api.seen[0].body.tools.length > 0, 'the app’s tools are offered');
  const saved = await callWorker(worker, 'messages', { folder, branchId: 'main' });
  assert.match(JSON.stringify(saved), /Salut\./);
  assert.doesNotMatch(JSON.stringify(events), /cle-de-test/);
});

test('each project keeps who answers it, with Claude’s model and effort; the others follow the global choice', { timeout: 120_000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'oa-choice-'));
  removeAtEnd(t, root);
  const [home, first, second] = ['home', 'un', 'deux'].map(name => join(root, name));
  await Promise.all([home, first, second].map(dir => mkdir(dir)));
  const api = await fakeApi([{ type: 'text', text: 'Salut.' }], 'end_turn');
  t.after(() => api.close());
  const worker = terminateAtEnd(t, new Worker(fileURLToPath(new URL('../worker.mjs', import.meta.url)), {
    env: { ...process.env, OPENAGENT_HOME: home, OPENAGENT_ANTHROPIC_ENDPOINT: api.url },
    workerData: { testProviderModule: TEST_PROVIDER_MODULE },
  }));
  const sonnet = { provider: 'anthropic', model: 'claude-sonnet-5-5', effort: 'high' };
  assert.deepEqual(await callWorker(worker, 'chat-choice-set', { folder: first, choice: sonnet }), sonnet);
  assert.deepEqual(await callWorker(worker, 'chat-choice-get', { folder: second }), { provider: 'local' });
  assert.equal((await callWorker(worker, 'model-status', { folder: first }) as any).name, 'Claude sonnet-5-5');
  const rec = recordAgentEvents(worker);
  const { runId } = await callWorker(worker, 'send', { folder: first, branchId: 'main', text: 'x', anthropicKey: 'k' }) as any;
  assert.equal((await rec.until(runId, { timeoutMs: 60_000 })).at(-1)?.kind, 'done');
  rec.stop();
  assert.equal(api.seen[0].body.model, 'claude-sonnet-5-5');
  assert.deepEqual(api.seen[0].body.output_config, { effort: 'high' });
  // Claude by default, one project kept local: nothing of it leaves.
  await callWorker(worker, 'chat-choice-set', { folder: null, choice: sonnet });
  await callWorker(worker, 'chat-choice-set', { folder: second, choice: { provider: 'local' } });
  await assert.rejects(callWorker(worker, 'send', { folder: second, branchId: 'main', text: 'x', anthropicKey: 'k' }), /modèle/i);
  assert.equal(api.seen.length, 1);
  await assert.rejects(callWorker(worker, 'chat-choice-set', { folder: first, choice: { provider: 'ailleurs' } }), /Choix de modèle invalide/);
  await writeFile(join(home, 'chat-choices.json'), '[]');
  await assert.rejects(callWorker(worker, 'send', { folder: second, branchId: 'main', text: 'x', anthropicKey: 'k' }), /illisible/);
  assert.equal(await readFile(join(home, 'chat-choices.json'), 'utf8'), '[]');
});

test('the key is stored encrypted, added only to the ops that call Claude, and the page cannot supply one', async () => {
  const home = await mkdtemp(join(tmpdir(), 'oa-key-'));
  const safe = { isEncryptionAvailable: () => true, encryptString: (v: string) => Buffer.from(v).reverse(), decryptString: (b: Buffer) => Buffer.from(b).reverse().toString() };
  try {
    keys.saveKey(home, '  cle-abc \n'.replace('\n', ''), safe);
    assert.notEqual((await readFile(join(home, 'anthropic-key.bin'))).toString(), 'cle-abc');
    assert.equal(keys.withKey({ op: 'send', payload: { anthropicKey: 'page' } }, home, safe).payload.anthropicKey, 'cle-abc');
    assert.equal(keys.withKey({ op: 'messages', payload: {} }, home, safe).payload.anthropicKey, undefined);
    keys.clearKey(home);
    assert.equal(keys.withKey({ op: 'send', payload: { anthropicKey: 'page' } }, home, safe).payload.anthropicKey, undefined);
    assert.throws(() => keys.saveKey(home, 'a b', safe), /Clé API invalide/);
  } finally { await rm(home, { recursive: true, force: true }); }
});
