import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { runAgent, TRUNCATED_NOTICE, DEFAULT_MAX_STEPS, MAX_STEPS_LIMIT } = await import('../core/agent.mts');
const { createTestProvider } = await import('./support/test-model-provider.mts');
const { workspaceTools } = await import('../core/workspace.mts');
const { shellTools } = await import('../core/shell-tool.mts');
const { defineTool } = await import('../core/tool-kit.mts');
const { estimateRequestTokens } = await import('../core/request-context.mts');

/** Every assistant tool call's `arguments` that is not a JSON object: what a provider that parses them answers 400 to. */
function unreadableArguments(body: any): string[] {
  const bad: string[] = [];
  for (const message of body.messages ?? []) {
    for (const call of message.role === 'assistant' ? message.tool_calls ?? [] : []) {
      let parsed: unknown;
      try { parsed = JSON.parse(call.function.arguments); } catch { bad.push(call.function.arguments); continue; }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) bad.push(call.function.arguments);
    }
  }
  return bad;
}

/** A real OpenAI-compatible server: request N is answered with next(N). Like providers that parse the assistant's
 * tool-call arguments, it refuses (400) a request carrying arguments that are not a JSON object. */
async function scriptedModel(t: any, next: (index: number) => unknown) {
  const bodies: any[] = [];
  const server = createServer((request, response) => {
    let raw = '';
    request.on('data', chunk => { raw += chunk; });
    request.on('end', () => {
      bodies.push(JSON.parse(raw));
      const bad = unreadableArguments(bodies.at(-1));
      if (bad.length) {
        response.writeHead(400, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ error: { message: `invalid tool call arguments: ${bad[0]}` } }));
        return;
      }
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify(next(bodies.length - 1)));
    });
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise(resolve => server.close(() => resolve(undefined))));
  const port = (server.address() as { port: number }).port;
  const base_url = `http://127.0.0.1:${port}/v1`;
  return { bodies, base_url, provider: createTestProvider({ base_url }) };
}
const callAnswer = (id: string, name: string, args: string, finish = 'tool_calls') =>
  ({ choices: [{ message: { content: '', tool_calls: [{ id, type: 'function', function: { name, arguments: args } }] }, finish_reason: finish }] });
const textAnswer = (content: string, finish = 'stop') => ({ choices: [{ message: { content }, finish_reason: finish }] });
const auto = { mode: 'auto' as const, permission_mode: 'auto' as const };
const toolResults = (body: any) => body.messages.filter((m: any) => m.role === 'tool').map((m: any) => m.content);
const carriesFlag = (messages: any[]) => messages.some(m => Object.hasOwn(m, 'truncated'));
async function project(t: any) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-agent-parity-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}
const step = (count: { runs: number }) => defineTool({
  name: 'step', description: 'une étape', category: 'read', properties: { n: { type: 'integer' } }, required: ['n'],
  execute: async () => `étape ${++count.runs}`,
});

test('a reply cut by the output limit ends the turn with its text and a visible notice', async t => {
  const { bodies, provider } = await scriptedModel(t, () => textAnswer('Voici le début du composant', 'length'));
  const result = await runAgent({ provider, messages: [{ role: 'user', content: 'écris un long composant' }], instructions: '', tools: [], settings: auto, confirm: async () => true });
  assert.equal(bodies.length, 1, 'the turn ended: no new request');
  assert.equal(TRUNCATED_NOTICE, '[Réponse tronquée : limite de sortie atteinte]');
  assert.deepEqual(result.at(-1), { role: 'assistant', content: `Voici le début du composant\n\n${TRUNCATED_NOTICE}` }, 'the flag itself is never stored');
  assert.equal(carriesFlag(result), false, 'no message of the transcript carries the flag');
});

test('a tool call cut by the output limit is never executed: the model gets the error and the turn goes on', async t => {
  const root = await project(t);
  const { bodies, provider } = await scriptedModel(t, index => index === 0
    ? callAnswer('c1', 'create_file', '{"path":"composant.tsx","content":"export default function', 'length')
    : textAnswer('Je découpe en plusieurs fichiers.'));
  const emitted: any[] = [];
  const result = await runAgent({ provider, messages: [{ role: 'user', content: 'crée le composant' }], instructions: '', tools: await workspaceTools(root, ''), settings: auto, confirm: async () => true, emit: event => emitted.push(event) });
  await assert.rejects(stat(join(root, 'composant.tsx')), 'nothing was written, even with every permission granted');
  assert.deepEqual(toolResults(bodies[1]), ['Erreur : arguments tronqués par la limite de sortie — découpe le travail en appels plus petits']);
  assert.equal(bodies[1].messages.find((m: any) => m.tool_calls).content, TRUNCATED_NOTICE);
  assert.equal(result.at(-1)?.content, 'Je découpe en plusieurs fichiers.');
  // Only the request is repaired: the cut call went out as "{}", the transcript (what the worker saves) and the screen keep it as it came.
  const cut = '{"path":"composant.tsx","content":"export default function';
  assert.equal(bodies[1].messages.find((m: any) => m.tool_calls).tool_calls[0].function.arguments, '{}');
  assert.equal(result.find(m => m.tool_calls)?.tool_calls?.[0].function.arguments, cut, 'the saved transcript keeps the original cut arguments');
  assert.equal(emitted.find(e => e.type === 'message' && e.message.tool_calls).message.tool_calls[0].function.arguments, cut, 'so does the screen');
  assert.equal(carriesFlag(result), false, 'the transcript never holds the flag');
  assert.equal(carriesFlag(bodies[1].messages), false, 'the next request never sends the flag');
  assert.equal(carriesFlag(emitted.filter(e => e.type === 'message').map(e => e.message)), false, 'nor does the screen receive it');
});

test('30 tool calls in one turn complete under the default limit (it was 24)', async t => {
  const { bodies, provider } = await scriptedModel(t, index => index < 30 ? callAnswer(`c${index}`, 'step', JSON.stringify({ n: index + 1 })) : textAnswer('Fini.'));
  const count = { runs: 0 };
  const result = await runAgent({ provider, messages: [{ role: 'user', content: 'travaille' }], instructions: '', tools: [step(count)], settings: auto, confirm: async () => true });
  assert.equal(DEFAULT_MAX_STEPS, 400);
  assert.equal(count.runs, 30);
  assert.equal(bodies.length, 31);
  assert.equal(result.at(-1)?.content, 'Fini.');
});

test('the limit is accepted up to 2000, refused at 2001, and reaching it says how to resume', async t => {
  const { provider } = await scriptedModel(t, index => callAnswer(`c${index}`, 'step', JSON.stringify({ n: index + 1 })));
  const base = { provider, messages: [{ role: 'user' as const, content: 'x' }], instructions: '', tools: [step({ runs: 0 })], settings: auto, confirm: async () => true };
  assert.equal(MAX_STEPS_LIMIT, 2000);
  await assert.rejects(runAgent({ ...base, maxSteps: 2001 }), { message: 'Limite de tours invalide' });
  await assert.rejects(runAgent({ ...base, maxSteps: 200 }), /^Error: Limite de tours atteinte \(200 appels au modèle\)/);
  await assert.rejects(runAgent({ ...base, maxSteps: 3 }), { message: 'Limite de tours atteinte (3 appels au modèle). La génération a été arrêtée — réponds « continue » pour reprendre.' });
});

test('tool arguments: lenient numbers, extra keys dropped, and a refusal that names the field — seen by the model', async t => {
  const root = await project(t);
  const command = `node -e "console.log('coerce-ok')"`;
  const script = [
    callAnswer('c1', 'run_command', JSON.stringify({ command, timeout: '120', encoding: 'utf8' })),
    callAnswer('c2', 'run_command', JSON.stringify({ command, timeout: 'beaucoup' })),
    callAnswer('c3', 'run_command', JSON.stringify({ timeout: 5 })),
    callAnswer('c4', 'run_command', '{"command": '),
    textAnswer('fin'),
  ];
  const { bodies, provider } = await scriptedModel(t, index => script[index]);
  await runAgent({ provider, messages: [{ role: 'user', content: 'lance' }], instructions: '', tools: await shellTools(root), settings: auto, confirm: async () => true });
  assert.deepEqual(toolResults(bodies[4]), [
    'coerce-ok',
    'Erreur : Arguments invalides pour run_command : timeout doit être un entier entre 1 et 600',
    'Erreur : Arguments invalides pour run_command : command est requis',
    'Erreur : Arguments invalides pour run_command : JSON illisible',
  ]);
});

// M3: the output requested is reserved in the window. Without it, a large prompt plus the full cap could exceed
// the window (mistral: 32 000 window, 16 384 cap) and the provider answered 400.
test('the max_tokens sent is the output cap, reduced to what the window leaves after the estimated request', async t => {
  const { bodies, base_url } = await scriptedModel(t, () => textAnswer('ok'));
  const user = [{ role: 'user' as const, content: 'écris' }];
  const run = (instructions: string, contextWindow?: number, outputCap: number | null = 16_384) =>
    runAgent({ provider: createTestProvider({ base_url, outputCap: outputCap ?? undefined }), messages: user, instructions, tools: [], settings: auto, confirm: async () => true, contextWindow });
  const big = 'x'.repeat(40_000);
  await run(big, 20_000);
  const estimate = estimateRequestTokens(big, [], user);
  assert.ok(estimate > 3_616, 'the prompt leaves less than the 16 384 cap');
  assert.equal(bodies[0].max_tokens, 20_000 - estimate, 'a large prompt: reduced to the room left in the window');
  await run('court', 128_000);
  assert.equal(bodies[1].max_tokens, 16_384, 'a small prompt: the full cap');
  await run('court', 32_000);
  assert.equal(bodies[2].max_tokens, 16_384);
  await run(big, estimateRequestTokens(big, [], user));
  assert.equal(bodies[3].max_tokens, 1, 'never below 1, even when the request fills the window');
  await run(big, 20_000, null);
  assert.equal('max_tokens' in bodies[4], false, 'a model with no cap: still nothing sent');
  await run(big);
  assert.equal(bodies[5].max_tokens, 16_384, 'no window known: the cap of the model, as before');
});

// Moved from provider-parity.test.mts (the HTTP client's own tests are retired with it): the agent loop's half.
test('an agent turn sends the provider cap, never reserved_tokens', async t => {
  const { bodies, base_url } = await scriptedModel(t, () => textAnswer('ok'));
  const turn = (contextWindow?: number) => runAgent({
    provider: createTestProvider({ base_url, outputCap: 16_384 }), messages: [{ role: 'user', content: 'x' }], instructions: '', tools: [],
    settings: { mode: 'auto', permission_mode: 'auto', reserved_tokens: 2048 }, confirm: async () => true, contextWindow,
  });
  await turn();
  assert.equal(bodies[0].max_tokens, 16_384);
  await turn(128_000);
  assert.equal(bodies[1].max_tokens, 16_384, 'with a window too: reserved_tokens sizes the request budget, never the output asked for');
});

// A2 (audit 2026-12-05): the local engine returns only the finished calls when the output limit cuts one; the cut call
// is now reported, marked (`truncated` on the call), so the model hears TRUNCATED_ARGUMENTS instead of the turn ending.
/** A provider answering reply N with next(N), recording each request's messages. */
function fakeProvider(next: (index: number) => any) {
  const requests: any[][] = [];
  return {
    requests,
    provider: {
      complete: async (options: any) => { requests.push(structuredClone(options.messages)); return next(requests.length - 1); },
      contextWindow: async () => 32_768, outputCap: () => undefined,
    },
  };
}
const toolCall = (id: string, name: string, args: string, cut = false) => ({ id, type: 'function' as const, function: { name, arguments: args }, ...(cut ? { truncated: true } : {}) });

test('in a cut reply, the finished calls before the cut one run; only the cut one is refused, and the turn goes on', async t => {
  const count = { runs: 0 };
  const { requests, provider } = fakeProvider(index => index === 0
    ? { role: 'assistant', content: '', truncated: true, tool_calls: [toolCall('c1', 'step', '{"n":1}'), toolCall('c2', 'step', '{"n":', true)] }
    : { role: 'assistant', content: 'Fini.' });
  const result = await runAgent({ provider, messages: [{ role: 'user', content: 'go' }], instructions: '', tools: [step(count)], settings: auto, confirm: async () => true });
  assert.equal(count.runs, 1, 'the finished call ran, the cut one did not');
  assert.deepEqual(result.filter(m => m.role === 'tool').map(m => m.content), ['étape 1', 'Erreur : arguments tronqués par la limite de sortie — découpe le travail en appels plus petits']);
  assert.equal(requests.length, 2, 'the model was called again');
  assert.equal(result.at(-1)?.content, 'Fini.');
  assert.equal(result.some(m => m.tool_calls?.some(call => Object.hasOwn(call, 'truncated'))), false, 'the call flag is never stored');
  assert.equal(requests[1].some((m: any) => m.tool_calls?.some((call: any) => Object.hasOwn(call, 'truncated'))), false, 'nor sent');
});

test('a call marked cut is refused even when its arguments happen to parse', async t => {
  const count = { runs: 0 };
  const { provider } = fakeProvider(index => index === 0
    ? { role: 'assistant', content: '', truncated: true, tool_calls: [toolCall('c1', 'step', '{"n":1}', true)] }
    : { role: 'assistant', content: 'ok' });
  const result = await runAgent({ provider, messages: [{ role: 'user', content: 'go' }], instructions: '', tools: [step(count)], settings: auto, confirm: async () => true });
  assert.equal(count.runs, 0);
  assert.match(result.find(m => m.role === 'tool')!.content as string, /arguments tronqués/);
});

test('after 3 cut calls in a row the turn ends on the cut-reply notice; a reply that is not cut resets the count', async t => {
  const count = { runs: 0 };
  const cutReply = (id: string) => ({ role: 'assistant', content: 'Je crée le fichier.', truncated: true, tool_calls: [toolCall(id, 'step', '{"n":', true)] });
  const { requests, provider } = fakeProvider(index => index === 2
    ? { role: 'assistant', content: '', tool_calls: [toolCall('ok', 'step', '{"n":9}')] }
    : cutReply(`c${index}`));
  const result = await runAgent({ provider, messages: [{ role: 'user', content: 'go' }], instructions: '', tools: [step(count)], settings: auto, confirm: async () => true });
  assert.equal(requests.length, 6, 'two cuts, a good call (reset), then three cuts');
  assert.equal(count.runs, 1);
  assert.deepEqual(result.at(-1), { role: 'assistant', content: `Je crée le fichier.\n\n${TRUNCATED_NOTICE}` }, 'the last reply keeps its text and the notice, without its cut call');
  assert.equal(result.filter(m => m.role === 'tool').length, 5, 'every call left in the transcript has its result');
});

test('cut calls alternating with good ones still end the turn: 6 cuts in a turn at most (review I1)', async t => {
  const count = { runs: 0 };
  const { requests, provider } = fakeProvider(index => index % 2
    ? { role: 'assistant', content: '', tool_calls: [toolCall(`ok${index}`, 'step', `{"n":${index}}`)] }
    : { role: 'assistant', content: 'Je crée le fichier.', truncated: true, tool_calls: [toolCall(`c${index}`, 'step', '{"n":', true)] });
  const result = await runAgent({ provider, messages: [{ role: 'user', content: 'go' }], instructions: '', tools: [step(count)], settings: auto, confirm: async () => true });
  assert.equal(requests.length, 11, 'six cuts with a good call between each, the sixth ends the turn');
  assert.equal(count.runs, 5);
  assert.deepEqual(result.at(-1), { role: 'assistant', content: `Je crée le fichier.\n\n${TRUNCATED_NOTICE}` });
});

test('an empty reply after a tool is asked again with a reminder that is never saved; the task goes on', async () => {
  const sent: any[] = [];
  const answers = [
    { role: 'assistant', content: '', tool_calls: [{ id: 'c0', type: 'function', function: { name: 'step', arguments: JSON.stringify({ n: 1 }) } }] },
    { role: 'assistant', content: '' },
    { role: 'assistant', content: 'Fini.' },
  ];
  const provider = { name: 'scripted', outputCap: () => undefined, complete: async (options: any) => { sent.push(options.messages); return answers[sent.length - 1]; } } as any;
  const count = { runs: 0 };
  const result = await runAgent({ provider, messages: [{ role: 'user', content: 'travaille' }], instructions: '', tools: [step(count)], settings: auto, confirm: async () => true });
  assert.equal(result.at(-1)?.content, 'Fini.');
  assert.equal(sent.length, 3);
  assert.match(JSON.stringify(sent[2]), /Rappel automatique/);
  assert.doesNotMatch(JSON.stringify(result), /Rappel automatique/, 'the reminder is not saved');
  assert.ok(!result.some(message => message.role === 'assistant' && !message.content && !message.tool_calls), 'the empty reply is not kept');
});

test('empty replies scattered along a long task are each asked again: only EMPTY_NUDGES in a row end the turn', async () => {
  const sent: any[] = [];
  const call = (n: number) => ({ role: 'assistant', content: '', tool_calls: [{ id: `c${n}`, type: 'function', function: { name: 'step', arguments: JSON.stringify({ n }) } }] });
  const empty = { role: 'assistant', content: '' };
  // Three empty replies in one run, as the 4B local model did (2026-12-07), then three in a row at the end.
  const answers = [call(0), empty, call(1), empty, call(2), empty, call(3), empty, empty, empty, { role: 'assistant', content: 'jamais lu' }];
  const provider = { name: 'scripted', outputCap: () => undefined, complete: async (options: any) => { sent.push(options.messages); return answers[sent.length - 1]; } } as any;
  const result = await runAgent({ provider, messages: [{ role: 'user', content: 'travaille' }], instructions: '', tools: [step({ runs: 0 })], settings: auto, confirm: async () => true });
  assert.equal(result.filter(message => message.role === 'tool').length, 4, 'the task went on after each lone empty reply');
  assert.equal(sent.length, 10, 'the third empty reply in a row ends the turn');
});
