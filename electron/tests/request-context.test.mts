import { test } from 'node:test';
import assert from 'node:assert/strict';

const { requestMessages, requestPlan, fitToBudget, closeDanglingCalls, estimateRequestTokens, CONTEXT_FULL } = await import('../core/request-context.mts');
const { earlierReport } = await import('../core/perception-report.mts');
const budget = await import('../core/context-budget.mts');
const { contextBudget, characters, tokensFor, effectiveWindow, MIN_LOCAL_CONTEXT } = budget;

const TEXT = { name: 'notes.txt', content_type: 'text', content: 'FICHIER-SECRET-42', size_kb: 1 };
const callMessage = (id: string, name: string, args: string, content = '') => ({ role: 'assistant' as const, content, tool_calls: [{ id, type: 'function' as const, function: { name, arguments: args } }] });
const result = (id: string, content: string) => ({ role: 'tool' as const, tool_call_id: id, content });

test('earlier turns send only user messages and assistant TEXT; the turn in progress is sent whole', () => {
  const stored: any[] = [
    { role: 'user', content: 'lis', attachments: [TEXT] },
    callMessage('c1', 'read_file', '{"path":"a"}', 'Je lis.'),
    result('c1', 'contenu lu'),
    callMessage('c2', 'list_dir', '{}'),
    result('c2', 'a\nb'),
    { role: 'assistant', content: 'Voilà.' },
    { role: 'user', content: 'et maintenant ?', attachments: [TEXT] },
    callMessage('c3', 'read_file', '{"path":"b"}'),
    result('c3', 'contenu b'),
  ];
  const before = structuredClone(stored);
  assert.deepEqual(requestMessages(stored), [
    { role: 'user', content: '[pièce jointe : notes.txt]\nlis' },
    { role: 'assistant', content: 'Je lis.' },
    { role: 'assistant', content: 'Voilà.' },
    { role: 'user', content: '--- notes.txt ---\nFICHIER-SECRET-42\n---\n\net maintenant ?' },
    callMessage('c3', 'read_file', '{"path":"b"}'),
    result('c3', 'contenu b'),
  ]);
  assert.deepEqual(stored, before, 'the stored conversation is never modified');
  assert.deepEqual(requestMessages([callMessage('x', 'read', '{}'), result('x', 'r')] as any), [callMessage('x', 'read', '{}'), result('x', 'r')], 'no user message: everything is the current turn');
});

test('in the turn in progress, call arguments that are not a JSON object go out as {}; the stored messages keep them', () => {
  const stored: any[] = [
    { role: 'user', content: 'crée' },
    { role: 'assistant', content: '', tool_calls: [
      { id: 'c1', type: 'function', function: { name: 'create_file', arguments: '{"path":"a","content":"export' } },
      { id: 'c2', type: 'function', function: { name: 'list_dir', arguments: '{"path":"."}' } },
      { id: 'c3', type: 'function', function: { name: 'list_dir', arguments: 'null' } },
      { id: 'c4', type: 'function', function: { name: 'list_dir', arguments: '[1]' } },
    ] },
    result('c1', 'Erreur : arguments tronqués'),
  ];
  const before = structuredClone(stored);
  const sent = requestMessages(stored);
  assert.deepEqual(sent[1].tool_calls?.map(call => call.function.arguments), ['{}', '{"path":"."}', '{}', '{}']);
  assert.deepEqual(sent[1].tool_calls?.map(call => call.id), ['c1', 'c2', 'c3', 'c4']);
  assert.deepEqual(stored, before, 'only the request changes');
  const intact: any[] = [{ role: 'user', content: 'x' }, callMessage('c9', 'read_file', '{"path":"b"}')];
  assert.equal(requestMessages(intact)[1], intact[1], 'a message whose arguments are all readable is sent as is');
});

test('the estimate counts the system prompt, the tool schemas, texts, call arguments and results', () => {
  const tools = [{ type: 'function' as const, function: { name: 'read_file', description: 'd', parameters: {} } }];
  const messages: any[] = [{ role: 'user', content: 'x'.repeat(40) }, callMessage('c', 'read_file', 'y'.repeat(36)), result('c', 'z'.repeat(80))];
  const expected = tokensFor(8 + JSON.stringify(tools).length + 40 + 'read_file'.length + 36 + 80);
  assert.equal(estimateRequestTokens('s'.repeat(8), tools, messages), expected);
});

test('over budget, the OLDEST tool results of the turn in progress are replaced first, one by one', () => {
  const messages: any[] = [
    { role: 'user', content: 'avant' }, { role: 'assistant', content: 'r'.repeat(400) },
    { role: 'user', content: 'maintenant' },
    callMessage('c1', 'read_file', '{}'), result('c1', 'a'.repeat(1000)),
    callMessage('c2', 'grep_codebase', '{}'), result('c2', 'b'.repeat(1000)),
  ];
  const full = estimateRequestTokens('', [], messages);
  const fitted = fitToBudget(messages, { system: '', tools: [], budgetTokens: full - 100 });
  assert.equal(fitted[4].content, '[sortie de read_file retirée pour tenir dans le contexte : 1000 caractères. Pour la revoir, relis seulement la partie utile : read_file avec offset et limit]');
  assert.equal(fitted[6].content, 'b'.repeat(1000), 'the newest result is kept while the budget allows');
  assert.equal(fitted[1].content, 'r'.repeat(400), 'an earlier turn is never cut here');
  assert.equal(messages[4].content, 'a'.repeat(1000), 'the input array is not modified');
  assert.deepEqual(fitToBudget(messages, { system: '', tools: [], budgetTokens: full }), messages, 'within budget: unchanged');
});

test('when the history alone exceeds the budget, nothing is sent: "Contexte plein"', () => {
  const messages: any[] = [{ role: 'user', content: 'x'.repeat(4000) }, { role: 'assistant', content: 'ok' }, { role: 'user', content: 'suite' }];
  assert.equal(CONTEXT_FULL, 'Contexte plein : compacte ou efface la conversation');
  assert.throws(() => fitToBudget(messages, { system: '', tools: [], budgetTokens: 500 }), { message: CONTEXT_FULL });
  assert.throws(() => fitToBudget([{ role: 'user', content: 'q' }], { system: 'p'.repeat(4000), tools: [], budgetTokens: 500 }), { message: CONTEXT_FULL }, 'the system prompt counts too');
});

test('a tool call left without its result gets one, in call order; a complete transcript is untouched', () => {
  const messages: any[] = [
    { role: 'user', content: 'go' },
    { ...callMessage('c1', 'read_file', '{}'), tool_calls: [callMessage('c1', 'read_file', '{}').tool_calls[0], callMessage('c2', 'run_command', '{}').tool_calls[0]] },
    result('c1', 'lu'),
  ];
  const { messages: repaired, added } = closeDanglingCalls(messages, "Interrompu par l'utilisateur");
  assert.deepEqual(added, [{ role: 'tool', tool_call_id: 'c2', content: "Interrompu par l'utilisateur" }]);
  assert.deepEqual(repaired.map(m => [m.role, m.tool_call_id ?? null]), [['user', null], ['assistant', null], ['tool', 'c1'], ['tool', 'c2']]);
  const complete: any[] = [{ role: 'user', content: 'go' }, callMessage('c1', 'read_file', '{}'), result('c1', 'lu'), { role: 'assistant', content: 'fin' }];
  assert.deepEqual(closeDanglingCalls(complete, 'x'), { messages: complete, added: [] });
  assert.equal(closeDanglingCalls([{ role: 'user', content: 'go' }, callMessage('c9', 'git_commit', '{}')] as any, 'Interrompu : boom').added[0].content, 'Interrompu : boom');
});

test('the shared budget and the 4-characters estimate; no provider window table is left', () => {
  assert.equal('CONTEXT_WINDOWS' in budget, false, 'the window is the engine one, never a provider table');
  assert.equal('contextWindow' in budget, false);
  assert.equal(contextBudget(32_000, 2048), 29_952);
  assert.equal(contextBudget(100, 5000), 1);
  assert.equal(characters('😀😀'), 2);
  assert.equal(tokensFor(7), 1);
});

test('effectiveWindow: the engine window, capped by max_tokens', () => {
  assert.equal(effectiveWindow(16384, null), 16384); assert.equal(effectiveWindow(16384, 8192), 8192); assert.equal(effectiveWindow(16384, 100000), 16384);
  assert.equal(MIN_LOCAL_CONTEXT, 16384);
});

test('a tool result goes out as role, tool_call_id and content only: its saved name and category stay on disk', () => {
  const stored: any[] = [
    { role: 'user', content: 'avant' },
    callMessage('c0', 'read_file', '{"path":"x"}'),
    { ...result('c0', 'ancien'), name: 'read_file', category: 'read' },
    { role: 'assistant', content: 'ok' },
    { role: 'user', content: 'go' },
    callMessage('c1', 'read_file', '{"path":"a"}'),
    { ...result('c1', 'lu'), name: 'read_file', category: 'read' },
  ];
  const before = structuredClone(stored);
  const sent = requestMessages(stored);
  assert.deepEqual(sent.at(-1), result('c1', 'lu'));
  assert.equal(sent.some(message => 'category' in message || (message.role === 'tool' && 'name' in message)), false);
  assert.deepEqual(stored, before, 'the saved messages are untouched');
});

const IMAGE = { name: 'p.png', content_type: 'image', content: 'data:image/png;base64,QQ==', size_kb: 1 };
const report = (index: number, text: string, status: 'ok' | 'failed' = 'ok') => ({
  source: { kind: 'attachment' as const, index, name: 'p.png', sha256: 'ab' }, model: { id: 'm', name: 'M' }, question: 'q', status, text, durationMs: 12,
});

test('an earlier turn keeps the report shortened to 600 characters beside the file name, never the image', () => {
  const long = report(0, 'z'.repeat(900));
  const stored: any[] = [
    { role: 'assistant', content: 'bonjour' },
    { role: 'user', content: 'regarde', attachments: [TEXT, IMAGE, { ...IMAGE, name: 'q.png' }], perception: [long, report(1, 'raté', 'failed')] },
    { role: 'assistant', content: 'vu' },
    { role: 'user', content: 'suite' },
  ];
  const before = structuredClone(stored);
  const plan = requestPlan(stored);
  assert.deepEqual(plan.messages[1], { role: 'user', content: `[pièce jointe : notes.txt]\n${earlierReport('p.png', long)}\n[pièce jointe : q.png]\nregarde` });
  assert.ok((plan.messages[1].content as string).includes(`« ${'z'.repeat(600)}… »`));
  assert.equal(JSON.stringify(plan.messages).includes('base64'), false);
  assert.deepEqual([...plan.plainer], [[1, { role: 'user', content: '[pièce jointe : notes.txt]\n[pièce jointe : p.png]\n[pièce jointe : q.png]\nregarde' }]], 'only the message holding a report, at its index in the request');
  assert.deepEqual(requestMessages(stored), plan.messages);
  assert.deepEqual(stored, before);
  const without: any[] = [{ role: 'user', content: 'regarde', attachments: [IMAGE] }, { role: 'user', content: 'suite' }];
  assert.deepEqual(requestPlan(without).messages[0], { role: 'user', content: '[pièce jointe : p.png]\nregarde' }, 'no report: as before');
  assert.equal(requestPlan(without).plainer.size, 0);
});

test('with many earlier reports and a budget just too small, the oldest reports become name lines first and the request fits without CONTEXT_FULL', () => {
  const stored: any[] = [];
  for (let turn = 0; turn < 8; turn++) {
    stored.push({ role: 'user', content: `q${turn}`, attachments: [IMAGE], perception: [report(0, 'r'.repeat(600))] }, { role: 'assistant', content: 'ok' });
  }
  stored.push({ role: 'user', content: 'suite' });
  const plan = requestPlan(stored);
  const full = estimateRequestTokens('', [], plan.messages);
  const budgetTokens = full - 200;
  assert.throws(() => fitToBudget(plan.messages, { system: '', tools: [], budgetTokens }), { message: CONTEXT_FULL }, 'without the plainer forms it would not fit');
  const before = structuredClone(plan.messages);
  const fitted = fitToBudget(plan.messages, { system: '', tools: [], budgetTokens, plainer: plan.plainer });
  assert.ok(estimateRequestTokens('', [], fitted) <= budgetTokens);
  assert.deepEqual(fitted.flatMap((message, index) => message === plan.plainer.get(index) ? [index] : []), [0, 2], 'the oldest first, and no more than needed');
  assert.equal(fitted[0].content, '[pièce jointe : p.png]\nq0');
  assert.deepEqual(plan.messages, before, 'the input array is not modified');
  const reversed = new Map([...plan.plainer].reverse());
  assert.deepEqual(fitToBudget(plan.messages, { system: '', tools: [], budgetTokens, plainer: reversed }), fitted, 'the order is the messages’, not the map’s');
  assert.deepEqual(fitToBudget(plan.messages, { system: '', tools: [], budgetTokens: full, plainer: plan.plainer }), plan.messages, 'within budget: every report stays');
  assert.throws(() => fitToBudget(plan.messages, { system: '', tools: [], budgetTokens: 10, plainer: plan.plainer }), { message: CONTEXT_FULL });
});

test('plainer is applied before any tool result of the current turn is cut', () => {
  const stored: any[] = [
    { role: 'user', content: 'q', attachments: [IMAGE], perception: [report(0, 'r'.repeat(600))] },
    { role: 'assistant', content: 'ok' },
    { role: 'user', content: 'lis' },
    callMessage('c1', 'read_file', '{}'),
    result('c1', 'a'.repeat(1000)),
  ];
  const plan = requestPlan(stored);
  const full = estimateRequestTokens('', [], plan.messages);
  const first = fitToBudget(plan.messages, { system: '', tools: [], budgetTokens: full - 50, plainer: plan.plainer });
  assert.equal(first[0].content, '[pièce jointe : p.png]\nq');
  assert.equal(first[4].content, 'a'.repeat(1000), 'the tool result is kept while a report can give way');
  const both = fitToBudget(plan.messages, { system: '', tools: [], budgetTokens: full - 250, plainer: plan.plainer });
  assert.equal(both[0].content, '[pièce jointe : p.png]\nq');
  assert.match(both[4].content as string, /^a+\n\[… \d+ caractères retirés au milieu pour tenir dans le contexte : relance l’outil avec une demande plus ciblée …\]\na+$/, 'the newest result is cut, never removed');
  assert.ok(estimateRequestTokens('', [], both) <= full - 250);
});

test('a tool result saved with a report goes out without the field', () => {
  const stored: any[] = [{ role: 'user', content: 'q' }, { ...result('c', 'sortie'), perception: report(0, 't') }];
  assert.deepEqual(requestMessages(stored)[1], result('c', 'sortie'));
});

test('reasoning, reasoningMs and timing are never sent: not in the current turn, not in earlier turns', () => {
  const stored: any[] = [
    { role: 'user', content: 'q1' },
    { role: 'assistant', content: 'a', reasoning: 'r', reasoningMs: 5, timing: { totalMs: 1 } },
    { role: 'user', content: 'q2' },
    { ...callMessage('c1', 'read_file', '{"path":"a"}', 'b'), reasoning: 'r2', reasoningMs: 9, timing: { totalMs: 2 } },
    result('c1', 'lu'),
  ];
  const before = structuredClone(stored);
  const sent = requestMessages(stored);
  for (const message of sent) {
    for (const key of ['reasoning', 'reasoningMs', 'timing']) assert.equal(key in message, false, `${key} in ${JSON.stringify(message)}`);
  }
  assert.deepEqual(sent.map(message => message.content), ['q1', 'a', 'q2', 'b', 'lu'], 'the contents are unchanged');
  assert.deepEqual(sent[3].tool_calls, stored[3].tool_calls, 'the calls still go out');
  assert.deepEqual(stored, before, 'the saved messages keep them');
});

// A1 (audit 2026-12-05): a 16 384 window, read_file on a 63 kB file — the newest result was replaced by an empty
// notice, the model asked for the same read again, and the loop guard refused it.
const readOutput = (from: number, to: number, total: number, width = 99) => {
  const lines = Array.from({ length: to - from + 1 }, (_, index) => `${from + index}|${'x'.repeat(width)}`);
  return from === 1 && to === total ? lines.join('\n') : `[Lignes ${from}–${to} sur ${total}]\n${lines.join('\n')}`;
};

test('the newest tool result is never removed: it is cut at a line, with the offset and limit to read on', () => {
  const output = readOutput(1, 490, 640) + '\n[Tronqué : relis avec offset=491]';
  const messages: any[] = [{ role: 'user', content: 'lis big.txt' }, callMessage('c1', 'read_file', '{"path":"big.txt"}'), result('c1', output)];
  const budgetTokens = 16384 - 2048 - 6000;
  const fitted = fitToBudget(messages, { system: 's'.repeat(8000), tools: [], budgetTokens });
  assert.ok(estimateRequestTokens('s'.repeat(8000), [], fitted) <= budgetTokens, 'the request fits');
  const cut = fitted[2].content as string;
  assert.doesNotMatch(cut, /retirée/);
  assert.match(cut, /^\[Lignes 1–\d+ sur 640\]\n1\|x/);
  const shownLast = Number(/(\d+)\|x+\n\[Coupé/.exec(cut)![1]);
  assert.ok(shownLast > 0 && shownLast < 490);
  assert.match(cut, new RegExp(`lignes 1–${shownLast} affichées sur 640`), 'the notice names the last line shown');
  assert.ok(cut.endsWith(`read_file path="big.txt" offset=${shownLast + 1} limit=${shownLast}]`), 'the resume offset moves forward, the limit is what fitted');
  assert.equal(messages[2].content, output, 'the input is not modified');
});

test('a cut newest result keeps the loop warning at its end', () => {
  const warning = '[Attention : même appel 3 fois de suite avec les mêmes arguments. Un 4e sera refusé : change d’approche.]';
  const messages: any[] = [{ role: 'user', content: 'go' }, callMessage('c1', 'read_file', '{"path":"a"}'), result('c1', `${readOutput(1, 300, 300)}\n\n${warning}`)];
  const fitted = fitToBudget(messages, { system: '', tools: [], budgetTokens: 3000 });
  assert.ok((fitted[2].content as string).endsWith(`\n\n${warning}`));
  assert.match(fitted[2].content as string, /\[Coupé pour tenir dans le contexte/);
});

test('an older result is removed with a notice that says how to read a part again; its loop warning stays', () => {
  const warning = '[Attention : « a » modifié 4 fois de suite. Relis le fichier entier et corrige tout en une fois.]';
  const messages: any[] = [
    { role: 'user', content: 'go' },
    callMessage('c1', 'read_file', '{"path":"src/a.ts"}'), result('c1', `${'a'.repeat(1000)}\n\n${warning}`),
    callMessage('c2', 'grep_codebase', '{}'), result('c2', 'b'.repeat(1000)),
    callMessage('c3', 'list_dir', '{}'), result('c3', 'c'.repeat(100)),
  ];
  const full = estimateRequestTokens('', [], messages);
  const fitted = fitToBudget(messages, { system: '', tools: [], budgetTokens: full - 300 });
  assert.equal(fitted[2].content, `[sortie de read_file retirée pour tenir dans le contexte : ${1002 + warning.length} caractères. Pour la revoir, relis seulement la partie utile : read_file path="src/a.ts" avec offset et limit]\n\n${warning}`);
  assert.equal(fitted[4].content, '[sortie de grep_codebase retirée pour tenir dans le contexte : 1000 caractères. Pour la revoir, relance l’outil avec une demande plus ciblée]');
  assert.equal(fitted[6].content, 'c'.repeat(100));
});

test('a cut result of another tool keeps its beginning and its end (an error, an exit code)', () => {
  const output = `debut\n${'m'.repeat(20000)}\nErreur fatale\n[exit code: 2]`;
  const messages: any[] = [{ role: 'user', content: 'go' }, callMessage('c1', 'run_command', '{"command":"x"}'), result('c1', output)];
  const fitted = fitToBudget(messages, { system: '', tools: [], budgetTokens: 1500 });
  const cut = fitted[2].content as string;
  assert.ok(cut.startsWith('debut\n'));
  assert.ok(cut.endsWith('Erreur fatale\n[exit code: 2]'));
  assert.match(cut, /caractères retirés au milieu pour tenir dans le contexte/);
  assert.ok(estimateRequestTokens('', [], fitted) <= 1500);
});

test('when not even the cut newest result fits, nothing is sent', () => {
  const messages: any[] = [{ role: 'user', content: 'go' }, callMessage('c1', 'read_file', '{"path":"a"}'), result('c1', readOutput(1, 300, 300))];
  assert.throws(() => fitToBudget(messages, { system: 'p'.repeat(4000), tools: [], budgetTokens: 1000 }), { message: CONTEXT_FULL });
});

// Review C1: the room of each newest result assumed the others whole — two parallel reads gave « Contexte plein ».
const lonePair = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const twoCalls = (a: [string, string, string], b: [string, string, string]) => ({ role: 'assistant' as const, content: '',
  tool_calls: [a, b].map(([id, name, args]) => ({ id, type: 'function' as const, function: { name, arguments: args } })) });

test('the newest results share the room: two parallel reads of 41 500 characters both fit, cut', () => {
  const big = readOutput(1, 403, 403);
  assert.ok(big.length > 41_000 && big.length < 42_000, `${big.length}`);
  const messages: any[] = [{ role: 'user', content: 'lis a et b' },
    twoCalls(['c1', 'read_file', '{"path":"a.txt"}'], ['c2', 'read_file', '{"path":"b.txt"}']), result('c1', big), result('c2', big)];
  const fitted = fitToBudget(messages, { system: 's'.repeat(8000), tools: [], budgetTokens: 12_000 });
  assert.ok(estimateRequestTokens('s'.repeat(8000), [], fitted) <= 12_000);
  for (const [index, path] of [[2, 'a.txt'], [3, 'b.txt']] as const) {
    const cut = fitted[index].content as string;
    assert.ok(cut.length > 15_000, `each gets about half of the room: ${cut.length}`);
    assert.match(cut, new RegExp(`Suite : read_file path="${path.replace('.', '\\.')}" offset=\\d+ limit=\\d+\\]$`));
  }
});

test('a small newest result stays whole; the room it does not use goes to the large one', () => {
  const messages: any[] = [{ role: 'user', content: 'go' },
    twoCalls(['c1', 'list_dir', '{}'], ['c2', 'read_file', '{"path":"b.txt"}']), result('c1', 'a\nb\nc'), result('c2', readOutput(1, 403, 403))];
  const fitted = fitToBudget(messages, { system: '', tools: [], budgetTokens: 5000 });
  assert.equal(fitted[2].content, 'a\nb\nc');
  assert.ok((fitted[3].content as string).length > 19_000, `${(fitted[3].content as string).length}`);
  assert.ok(estimateRequestTokens('', [], fitted) <= 5000);
});

test('an older result shorter than its notice is kept as it is (review M3)', () => {
  const messages: any[] = [{ role: 'user', content: 'go' },
    callMessage('c1', 'list_dir', '{}'), result('c1', 'ok'),
    callMessage('c2', 'read_file', '{"path":"b"}'), result('c2', readOutput(1, 300, 300))];
  const fitted = fitToBudget(messages, { system: '', tools: [], budgetTokens: 4000 });
  assert.equal(fitted[2].content, 'ok');
});

test('one over-long line shown in part says how to reach the rest, never to read that same line again (review M4)', () => {
  const messages: any[] = [{ role: 'user', content: 'go' }, callMessage('c1', 'read_file', '{"path":"min.js"}'),
    result('c1', `[Lignes 1–1 sur 3]\n1|${'x'.repeat(40_000)}\n[Ligne 1 coupée : 40000 caractères affichés sur 90000 ; la suite de cette ligne n'est pas lisible avec read_file]\n[Tronqué : relis avec offset=2]`)];
  const cut = fitToBudget(messages, { system: '', tools: [], budgetTokens: 2000 })[2].content as string;
  assert.match(cut, /^\[Lignes 1–1 sur 3\]\n1\|x+\n\[Coupé pour tenir dans le contexte : ligne 1 affichée en partie\. Pour le reste de cette ligne, cherche ce qu’il te faut avec grep_codebase ou run_command ; la suite du fichier : read_file path="min\.js" offset=2\]$/);
  assert.doesNotMatch(cut, /limit=1/);
});

test('a cut never splits a surrogate pair (review M5)', () => {
  for (let budget = 900; budget < 912; budget++) {
    const out = fitToBudget([{ role: 'user', content: 'go' }, callMessage('c1', 'run_command', '{}'), result('c1', 'a😀'.repeat(5000))] as any, { system: '', tools: [], budgetTokens: budget })[2].content as string;
    assert.doesNotMatch(out, lonePair, `budget ${budget}`);
    const read = fitToBudget([{ role: 'user', content: 'go' }, callMessage('c1', 'read_file', '{}'), result('c1', `1|${'a😀'.repeat(5000)}\n2|b`)] as any, { system: '', tools: [], budgetTokens: budget })[2].content as string;
    assert.doesNotMatch(read, lonePair, `read_file, budget ${budget}`);
  }
});
