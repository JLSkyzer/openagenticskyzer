import { test } from 'node:test';
import assert from 'node:assert/strict';
import { providerChain, type ChainEntry } from '../core/provider-chain.mts';
import { QuotaExhaustedError } from '../core/openai-compatible-provider.mts';

const entry = (id: string, act: (o: any) => Promise<any>, cap = 1000): ChainEntry => ({
  id, name: id, provider: { outputCap: () => cap, contextWindow: async () => cap * 10, complete: act } as any,
});
const ok = (text: string) => async (o: any) => { o.onDelta?.(text); return { role: 'assistant', content: text }; };
const quota = () => async () => { throw new QuotaExhaustedError('X'); };

test('a spent quota moves to the next provider, which answers the same request', async () => {
  const seen: string[] = [];
  const chain = providerChain([entry('a', quota()), entry('b', ok('de b')), entry('c', ok('de c'))], (f, t) => seen.push(`${f.id}>${t.id}`));
  const reply = await chain.complete({ messages: [{ role: 'user', content: 'x' }] } as any);
  assert.equal(reply.content, 'de b');
  assert.deepEqual(seen, ['a>b']);
});

test('the last provider (the local model) is reached after several spent quotas', async () => {
  const chain = providerChain([entry('a', quota()), entry('b', quota()), entry('local', ok('local'))]);
  assert.equal((await chain.complete({ messages: [] } as any)).content, 'local');
});

test('a refused key or any other error is shown, never switched over', async () => {
  const chain = providerChain([entry('a', async () => { throw new Error('Clé refusée'); }), entry('b', ok('b'))]);
  await assert.rejects(chain.complete({ messages: [] } as any), { message: 'Clé refusée' });
});

test('a quota error after text was streamed is not switched over; the last provider\'s quota error goes up', async () => {
  const partial = entry('a', async o => { o.onDelta('début'); throw new QuotaExhaustedError('A'); });
  await assert.rejects(providerChain([partial, entry('b', ok('b'))]).complete({ messages: [] } as any), QuotaExhaustedError);
  await assert.rejects(providerChain([entry('a', quota()), entry('b', quota())]).complete({ messages: [] } as any), QuotaExhaustedError);
});

test('an abort is not a reason to switch, and the caps are the smallest of the chain', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(providerChain([entry('a', quota()), entry('b', ok('b'))]).complete({ messages: [], signal: controller.signal } as any), QuotaExhaustedError);
  const chain = providerChain([entry('a', ok('a'), 5000), entry('b', ok('b'), 2000)]);
  assert.equal(chain.outputCap(), 2000);
  assert.equal(await chain.contextWindow(), 20000);
});

test('a window hint sizes the chain without calling the entry (a local model is never loaded just to size a request)', async () => {
  let called = false;
  const local: ChainEntry = { id: 'local', name: 'local', windowHint: 8192, provider: { outputCap: () => undefined, contextWindow: async () => { called = true; return 1; }, complete: ok('local') } as any };
  const chain = providerChain([entry('a', ok('a'), 5000), local]);
  assert.equal(await chain.contextWindow(), 8192);
  assert.equal(called, false);
  assert.equal(chain.outputCap(), 5000);
});
