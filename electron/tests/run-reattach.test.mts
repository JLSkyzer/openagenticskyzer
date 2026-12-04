// Task T6b, page side. I2: a run still going in a folder the user left is shown again when they come back (op
// folder-runs → 'run-attached'), and its later events apply once, after what the snapshot holds. I1: a refused send
// gives its text and files back to the folder it was typed in, never over what was typed since.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatReducer, initialChatState, runToAttach, type ChatState } from '../renderer-src/src/state/reducer.ts';
import { UnsentMessages, withUnsent } from '../renderer-src/src/state/unsent.ts';
import type { FolderRun } from '../renderer-src/src/ipc/types.ts';

const history = [{ role: 'user' as const, content: 'avant' }, { role: 'assistant' as const, content: 'déjà' }];
const call = { role: 'assistant' as const, content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'create_file', arguments: '{"path":"a.txt","content":"x"}' } }] };
const permission = { requestId: 'p1', tool: 'create_file', category: 'write', arguments: { path: 'a.txt', content: 'x' } };

function sendRun(extra: Partial<Extract<FolderRun, { kind: 'send' }>> = {}): Extract<FolderRun, { kind: 'send' }> {
  return {
    kind: 'send', runId: 'r1', branchId: 'b', startedAt: 1000, seq: 7,
    messages: [...history, { role: 'user', content: 'crée a.txt' }, call], runStartIndex: 3,
    streamingText: '', streamingReasoning: '', liveTools: [{ id: 'c1', tool: 'create_file', category: 'write' }],
    phase: { phase: 'tool', tool: 'create_file' }, stopping: false, pendingPermission: permission, ...extra,
  };
}
const agent = (event: Record<string, unknown>) => ({ type: 'agent-event' as const, event: { type: 'event', event: 'agent', runId: 'r1', ...event } as any });
const loaded = (): ChatState => chatReducer(initialChatState, { type: 'folder-loaded', messages: history });

test('a run re-attached after a folder switch is shown running: its branch, its messages, Stop, its permission request', () => {
  const next = chatReducer(loaded(), { type: 'run-attached', run: sendRun() });
  assert.equal(next.agentRunning, true);
  assert.equal(next.runId, 'r1', 'Stop and the permission decision use this id');
  assert.equal(next.currentBranchId, 'b');
  assert.deepEqual(next.messages.map(m => m.content), ['avant', 'déjà', 'crée a.txt', '']);
  assert.equal(next.runStartIndex, 3);
  assert.deepEqual(next.pendingPermission, permission);
  assert.deepEqual(next.phase, { phase: 'tool', tool: 'create_file' });
  assert.equal(next.turnStartedAt, 1000);
  assert.equal(next.stopping, false);
  assert.deepEqual(next.liveToolStarts, { c1: { tool: 'create_file', category: 'write', detail: 'a.txt' } }, 'the running tool keeps its card and detail');
  assert.equal(next.truncatedTo, null);
});

test('after a re-attach, events the snapshot already holds are skipped and later ones apply once', () => {
  let state = chatReducer(loaded(), { type: 'run-attached', run: sendRun({ pendingPermission: null, streamingText: 'Bon' }) });
  state = chatReducer(state, agent({ seq: 6, kind: 'delta', text: 'Bon' }));
  state = chatReducer(state, agent({ seq: 7, kind: 'delta', text: 'jour' }));
  assert.equal(state.streamingText, 'Bon', 'seq 6 and 7 are in the snapshot');
  state = chatReducer(state, agent({ seq: 8, kind: 'delta', text: 'jour' }));
  state = chatReducer(state, agent({ seq: 8, kind: 'delta', text: 'jour' }));
  assert.equal(state.streamingText, 'Bonjour', 'seq 8 applies once');
  state = chatReducer(state, agent({ seq: 9, kind: 'message', message: { role: 'tool', tool_call_id: 'c1', content: 'Créé' } }));
  state = chatReducer(state, agent({ seq: 10, kind: 'message', message: { role: 'assistant', content: 'fait' } }));
  state = chatReducer(state, agent({ seq: 11, kind: 'done', timing: { totalMs: 5 } }));
  assert.equal(state.agentRunning, false);
  assert.deepEqual(state.messages.map(m => m.content), ['avant', 'déjà', 'crée a.txt', '', 'Créé', 'fait'], 'nothing duplicated, nothing erased');
  assert.deepEqual(state.messages.at(-1)!.timing, { totalMs: 5 });
  assert.equal(state.messages[4]._tool, 'create_file');
});

test('a run that is stopping is re-attached as stopping', () => {
  const next = chatReducer(loaded(), { type: 'run-attached', run: sendRun({ stopping: true, phase: { phase: 'stopping' }, pendingPermission: null }) });
  assert.equal(next.stopping, true);
  assert.deepEqual(next.phase, { phase: 'stopping' });
});

test('a re-attach never replaces a run or a compaction the page already follows', () => {
  const running = chatReducer(loaded(), { type: 'send-started', runId: 'r1', text: 'crée a.txt' });
  assert.equal(chatReducer(running, { type: 'run-attached', run: sendRun() }), running, 'the same run, already followed from its send');
  const other = chatReducer(loaded(), { type: 'send-started', runId: 'r0', text: 'autre' });
  assert.equal(chatReducer(other, { type: 'run-attached', run: sendRun() }), other);
  const compacting = chatReducer(loaded(), { type: 'compaction-started', id: 'c9' });
  assert.equal(chatReducer(compacting, { type: 'run-attached', run: sendRun() }), compacting);
});

test('a new send starts its own numbering: the first events of the next run are not skipped', () => {
  let state = chatReducer(loaded(), { type: 'run-attached', run: sendRun({ pendingPermission: null }) });
  state = chatReducer(state, agent({ seq: 8, kind: 'done' }));
  state = chatReducer(state, { type: 'send-started', runId: 'r2', text: 'encore' });
  state = chatReducer(state, { type: 'agent-event', event: { type: 'event', event: 'agent', runId: 'r2', seq: 1, kind: 'delta', text: 'x' } as any });
  assert.equal(state.streamingText, 'x');
});

test('a compaction re-attached after a folder switch waits for its end on the branch it rewrites', () => {
  const summarised = [{ role: 'user' as const, content: 'q1' }, { role: 'assistant' as const, content: 'r1' }];
  let state = chatReducer(loaded(), { type: 'run-attached', run: { kind: 'compact', runId: 'c1', branchId: 'b', messages: summarised } });
  assert.equal(state.compacting, true);
  assert.equal(state.compactionId, 'c1');
  assert.equal(state.currentBranchId, 'b');
  assert.deepEqual(state.messages.map(m => m.content), ['q1', 'r1']);
  state = chatReducer(state, { type: 'agent-event', event: { type: 'event', event: 'agent', runId: 'c1', kind: 'compacted', messages: [{ role: 'assistant', content: 'résumé' }] } as any });
  assert.equal(state.compacting, false);
  assert.deepEqual(state.messages.map(m => m.content), ['résumé']);
});

test('the run to re-attach: the latest turn, else the compaction, else none', () => {
  const compaction: FolderRun = { kind: 'compact', runId: 'c1', branchId: 'main', messages: [] };
  assert.equal(runToAttach([]), null);
  assert.equal(runToAttach([compaction]), compaction);
  const older = sendRun({ runId: 'old', startedAt: 1 });
  const newer = sendRun({ runId: 'new', startedAt: 2 });
  assert.equal(runToAttach([older, compaction, newer]), newer);
});

// ── I1: a refused send ─────────────────────────────────────────────────────────────────────────────────────────
const file = (name: string) => ({ name, kind: 'text', text: name }) as any;

test('a refused message goes back into an empty box with its files', () => {
  assert.deepEqual(withUnsent({ text: '', attachments: [] }, { text: 'mon message', attachments: [file('a')] }), { text: 'mon message', attachments: [file('a')] });
  assert.deepEqual(withUnsent({ text: '  \n', attachments: [] }, { text: 'mon message', attachments: [] }).text, 'mon message', 'blanks are not text the user typed');
});

test('a refused message never overwrites what was typed since: it comes first, the new text and files are kept', () => {
  const merged = withUnsent({ text: 'tapé ensuite', attachments: [file('b')] }, { text: 'refusé', attachments: [file('a')] });
  assert.equal(merged.text, 'refusé\n\ntapé ensuite');
  assert.deepEqual(merged.attachments, [file('a'), file('b')]);
});

test('a refused message belongs to its folder: taken back only there, once, its error shown once', () => {
  const unsent = new UnsentMessages();
  unsent.refused('A', { text: 'pour A', attachments: [file('a')] }, 'Un autre modèle tourne');
  assert.equal(unsent.take('B'), null, 'never given to another folder');
  assert.equal(unsent.takeError('B'), null);
  assert.equal(unsent.takeError('A'), 'Un autre modèle tourne');
  assert.equal(unsent.takeError('A'), null, 'shown once');
  assert.deepEqual(unsent.take('A'), { text: 'pour A', attachments: [file('a')] });
  assert.equal(unsent.take('A'), null, 'given back once');
});

test('a refusal on screen keeps no error to show later, and two refusals in a folder keep both messages', () => {
  const unsent = new UnsentMessages();
  unsent.refused('A', { text: 'un', attachments: [] });
  unsent.refused('A', { text: 'deux', attachments: [file('x')] }, 'refus');
  assert.equal(unsent.takeError('A'), 'refus');
  assert.deepEqual(unsent.take('A'), { text: 'un\n\ndeux', attachments: [file('x')] }, 'oldest first');
});
