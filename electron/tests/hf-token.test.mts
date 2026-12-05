import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

async function fakeHf(t: any, handler: (request: any, response: any) => void) {
  const server = createServer(handler);
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise(resolve => server.close(() => resolve(undefined))));
  const { port } = server.address() as { port: number };
  return `http://127.0.0.1:${port}/api/whoami-v2`;
}

test('testHfToken resolves with the account name on a real 200 response', async t => {
  let receivedAuth = '';
  const baseUrl = await fakeHf(t, (request, response) => {
    receivedAuth = request.headers.authorization || '';
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ name: 'killian-dev' }));
  });
  const { testHfToken } = await import('../core/hf-token.mts');
  const result = await testHfToken('hf_secret123', { baseUrl });
  assert.deepEqual(result, { name: 'killian-dev' });
  assert.equal(receivedAuth, 'Bearer hf_secret123');
});

test('testHfToken rejects on a 401 (invalid token), with the status in the message', async t => {
  const baseUrl = await fakeHf(t, (_request, response) => {
    response.writeHead(401, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: 'Invalid credentials' }));
  });
  const { testHfToken } = await import('../core/hf-token.mts');
  await assert.rejects(testHfToken('hf_bad', { baseUrl }), /401/);
});

test('testHfToken says what went wrong: token refused, rate limit, server error, network absent', async t => {
  const { testHfToken } = await import('../core/hf-token.mts');
  const answering = (status: number) => fakeHf(t, (_request, response) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: 'x' }));
  });
  const refused = /^Error: Hugging Face refuse ce jeton \(HTTP 40[13]\) : il est révoqué, expiré ou mal copié\. Corrige-le ou retire-le dans Réglages › Général › HuggingFace\.$/;
  await assert.rejects(testHfToken('hf_bad', { baseUrl: await answering(401) }), refused);
  await assert.rejects(testHfToken('hf_bad', { baseUrl: await answering(403) }), refused);
  await assert.rejects(testHfToken('hf_ok', { baseUrl: await answering(429) }),
    /^Error: Hugging Face limite les requêtes pour le moment \(HTTP 429\)\. Réessaie dans un instant : ton jeton n’est pas en cause\.$/);
  await assert.rejects(testHfToken('hf_ok', { baseUrl: await answering(503) }),
    /^Error: Hugging Face a une erreur de son côté \(HTTP 503\)\. Réessaie plus tard : ton jeton n’est pas en cause\.$/);
  // A port that refuses the connection: listened on, then closed.
  const server = createServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const free = (server.address() as { port: number }).port;
  await new Promise(resolve => server.close(resolve));
  await assert.rejects(testHfToken('hf_ok', { baseUrl: `http://127.0.0.1:${free}/api/whoami-v2` }),
    /^Error: Hugging Face est injoignable : vérifie ta connexion à internet\. Ton jeton n’a pas pu être testé\.$/);
});

test('a redirect is not followed with the token and is said as a redirect, not as a connection problem', async t => {
  let followed = 0;
  const elsewhere = await fakeHf(t, (_request, response) => { followed++; response.end('{"name":"x"}'); });
  const baseUrl = await fakeHf(t, (_request, response) => { response.writeHead(302, { location: elsewhere }); response.end(); });
  const { testHfToken } = await import('../core/hf-token.mts');
  await assert.rejects(testHfToken('hf_ok', { baseUrl }),
    /^Error: Hugging Face a répondu par une redirection \(HTTP 302\) : ton jeton n’y est pas envoyé, il n’a pas pu être testé\.$/);
  assert.equal(followed, 0);
});

test('the module’s sentences say « jeton » and « Hugging Face »', async t => {
  const { testHfToken } = await import('../core/hf-token.mts');
  await assert.rejects(testHfToken('  '), /^Error: Jeton vide\.$/);
  const baseUrl = await fakeHf(t, (_request, response) => { response.writeHead(200, { 'content-type': 'application/json' }); response.end('{}'); });
  await assert.rejects(testHfToken('hf_ok', { baseUrl }), /^Error: Réponse inattendue de Hugging Face\.$/);
});

test('testHfToken rejects immediately on an empty/blank token, no request sent', async t => {
  let called = false;
  const baseUrl = await fakeHf(t, (_request, response) => { called = true; response.end('{}'); });
  const { testHfToken } = await import('../core/hf-token.mts');
  await assert.rejects(testHfToken('   ', { baseUrl }), /vide/i);
  assert.equal(called, false);
});

test('testHfToken rejects on a malformed response body', async t => {
  const baseUrl = await fakeHf(t, (_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end('not json');
  });
  const { testHfToken } = await import('../core/hf-token.mts');
  await assert.rejects(testHfToken('hf_ok', { baseUrl }));
});

test('testHfToken rejects on a real timeout, using a real slow server (short timeoutMs)', async t => {
  const baseUrl = await fakeHf(t, () => { /* never respond */ });
  const { testHfToken } = await import('../core/hf-token.mts');
  await assert.rejects(testHfToken('hf_slow', { baseUrl, timeoutMs: 100 }), /délai/i);
});
