import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { forgetQuotaPauses, providerChain, type ChainEntry } from '../core/provider-chain.mts';

// The quota pauses are kept per process: each test starts without any.
beforeEach(() => forgetQuotaPauses());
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

test('OpenRouter is called again when the model it picked cannot answer (another free model may take it), then the order moves on', async () => {
  const { ProviderUnavailableError, cloudError } = await import('../core/openai-compatible-provider.mts');
  assert.ok(cloudError('OpenRouter', 502, 'bad gateway') instanceof ProviderUnavailableError);
  assert.ok(cloudError('OpenRouter', 404, '{"error":{"message":"No endpoints found for this model"}}') instanceof ProviderUnavailableError);
  assert.ok(!(cloudError('OpenRouter', 400, 'invalid request') instanceof ProviderUnavailableError));
  let calls = 0;
  const flaky = { outputCap: () => undefined, contextWindow: async () => 1000, complete: async () => { calls++; if (calls < 3) throw new ProviderUnavailableError('down'); return { role: 'assistant', content: `ok ${calls}` }; } } as any;
  const never = { outputCap: () => undefined, contextWindow: async () => 1000, complete: async () => { throw new Error('should not be called'); } } as any;
  const chain = providerChain([{ id: 'openrouter', name: 'OpenRouter', provider: flaky, retries: 3 }, { id: 'local', name: 'local', provider: never }]);
  assert.equal((await chain.complete({ messages: [] } as any)).content, 'ok 3');
  let tries = 0; const moved: string[] = [];
  const dead = { outputCap: () => undefined, contextWindow: async () => 1000, complete: async () => { tries++; throw new ProviderUnavailableError('down'); } } as any;
  const local = { outputCap: () => undefined, contextWindow: async () => 1000, complete: async () => ({ role: 'assistant', content: 'local' }) } as any;
  const chain2 = providerChain([{ id: 'openrouter', name: 'OpenRouter', provider: dead, retries: 3 }, { id: 'local', name: 'local', provider: local }], (from, to) => moved.push(`${from.id}>${to.id}`));
  assert.equal((await chain2.complete({ messages: [] } as any)).content, 'local');
  assert.equal(tries, 4, 'the first call and three more');
  assert.deepEqual(moved, ['openrouter>local']);
});

test('a provider with a spent quota is skipped at the next calls: it is not refused and announced again at every step', async () => {
  const { forgetQuotaPauses } = await import('../core/provider-chain.mts');
  forgetQuotaPauses();
  let claudeCalls = 0;
  const moved: string[] = [];
  const chain = providerChain([
    entry('anthropic', async () => { claudeCalls++; throw new QuotaExhaustedError('Claude'); }),
    entry('openrouter', ok('suite')),
  ], (from, to) => moved.push(`${from.id}>${to.id}`));
  for (let step = 0; step < 3; step++) assert.equal((await chain.complete({ messages: [] } as any)).content, 'suite');
  assert.equal(claudeCalls, 1, 'Claude asked once, then paused');
  assert.deepEqual(moved, ['anthropic>openrouter'], 'one notice, not one per step');
  forgetQuotaPauses();
});
