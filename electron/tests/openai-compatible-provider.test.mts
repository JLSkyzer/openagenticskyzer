// OpenRouter / Google AI Studio provider (cloud providers): a fake loopback server stands in; nothing real is called.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { CLOUD_PROVIDERS, OPENROUTER_BASE_URL, GOOGLE_BASE_URL, QuotaExhaustedError, cloudProvider } from '../core/openai-compatible-provider.mts';

async function fake(t: { after(fn: () => unknown): void }, reply: (body: any, res: import('node:http').ServerResponse, auth: string) => void) {
  const requests: { body: any; auth: string; url: string }[] = [];
  const server: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', c => { raw += c; });
    req.on('end', () => { const body = JSON.parse(raw || '{}'); requests.push({ body, auth: String(req.headers.authorization), url: req.url ?? '' }); reply(body, res, String(req.headers.authorization)); });
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, requests };
}
const sse = (res: import('node:http').ServerResponse, chunks: unknown[]) => {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  for (const c of chunks) res.write(`data: ${JSON.stringify(c)}\n\n`);
  res.end('data: [DONE]\n\n');
};

test('the presets are the fixed https addresses', () => {
  assert.equal(OPENROUTER_BASE_URL, 'https://openrouter.ai/api/v1');
  assert.equal(GOOGLE_BASE_URL, 'https://generativelanguage.googleapis.com/v1beta/openai');
  assert.equal(CLOUD_PROVIDERS.openrouter.defaultModel, 'openrouter/free');
});

test('text streams as deltas, tool calls are assembled, the key goes only in the Authorization header', async t => {
  const server = await fake(t, (_b, res) => sse(res, [
    { choices: [{ delta: { content: 'Bon' } }] }, { choices: [{ delta: { content: 'jour' } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'lire', arguments: '{"a":' } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '1}' } }] }, finish_reason: 'tool_calls' }] },
    { choices: [], usage: { prompt_tokens: 7, completion_tokens: 3 } },
  ]));
  const provider = cloudProvider({ provider: 'openrouter', apiKey: 'sk-test-KEY', model: 'openrouter/free', baseURL: server.url });
  const deltas: string[] = []; let stats: any;
  const message = await provider.complete({ messages: [{ role: 'user', content: 'salut' }], tools: [{ type: 'function', function: { name: 'lire', description: 'd', parameters: { type: 'object', properties: {} } } }],
    onDelta: (d: string) => deltas.push(d), onStats: (s: unknown) => { stats = s; } } as any);
  assert.deepEqual(deltas, ['Bon', 'jour']);
  assert.equal(message.content, 'Bonjour');
  assert.deepEqual(message.tool_calls, [{ id: 'c1', type: 'function', function: { name: 'lire', arguments: '{"a":1}' } }]);
  assert.equal(stats.inputTokens, 7); assert.equal(stats.outputTokens, 3);
  const [request] = server.requests;
  assert.equal(request.auth, 'Bearer sk-test-KEY');
  assert.equal(request.url, '/v1/chat/completions');
  assert.equal(request.body.model, 'openrouter/free');
  assert.ok(!JSON.stringify(request.body).includes('sk-test-KEY'));
});

test('a 429 is a QuotaExhaustedError, a 401 is a key error that never repeats the key, other refusals are plain', async t => {
  for (const [status, check] of [[429, (e: Error) => e instanceof QuotaExhaustedError], [401, (e: Error) => !(e instanceof QuotaExhaustedError) && /Clé API OpenRouter refusée/.test(e.message) && !e.message.includes('sk-test-KEY')], [500, (e: Error) => /ne répond pas pour le moment \(500\)/.test(e.message)]] as const) {
    const server = await fake(t, (_b, res) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end('{"error":{"message":"sk-test-KEY nope"}}'); });
    const provider = cloudProvider({ provider: 'openrouter', apiKey: 'sk-test-KEY', model: 'm', baseURL: server.url });
    await assert.rejects(provider.complete({ messages: [{ role: 'user', content: 'x' }] } as any), (e: Error) => check(e) && !e.message.includes('sk-test-KEY'), String(status));
  }
});

test('an abort stops the request with the abort reason', async t => {
  const server = await fake(t, () => { /* never answers */ });
  const provider = cloudProvider({ provider: 'google', apiKey: 'k', model: 'm', baseURL: server.url });
  const controller = new AbortController();
  const pending = provider.complete({ messages: [{ role: 'user', content: 'x' }], signal: controller.signal } as any);
  setTimeout(() => controller.abort(), 100);
  await assert.rejects(pending, { name: 'AbortError' });
});
