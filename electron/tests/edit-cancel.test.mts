import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatReducer, initialChatState, type ChatState } from '../renderer-src/src/state/reducer.ts';
import { editCancelledBy } from '../renderer-src/src/state/editing.ts';

const history = [
  { role: 'user', content: 'premier' },
  { role: 'assistant', content: 'réponse 1' },
  { role: 'user', content: 'second' },
  { role: 'assistant', content: 'réponse 2' },
] as const;
const preview = { type: 'html' as const, content: '<p/>' };
const loaded = (): ChatState => chatReducer(initialChatState, { type: 'folder-loaded', messages: [...history] });
const edited = (): ChatState => chatReducer({ ...loaded(), artifact: preview }, { type: 'messages-truncated', keep: 2 });

test('a change of branch cancels a pending edit: the box is told to empty, the cut is forgotten', () => {
  const cut = edited();
  for (const next of [
    chatReducer(cut, { type: 'branch-switched', id: 'b', messages: [...history] }),
    chatReducer(cut, { type: 'branch-created', id: 'b', label: 'Branche 1', branches: [], messages: [] }),
  ]) {
    assert.equal(next.truncatedTo, null);
    assert.equal(next.editCancels, cut.editCancels + 1, 'the input box empties instead of sending the old text elsewhere');
  }
});

test('a change of branch without an edit pending leaves the box alone', () => {
  const plain = loaded();
  assert.equal(chatReducer(plain, { type: 'branch-switched', id: 'b', messages: [] }).editCancels, plain.editCancels);
});

test('a new folder keeps the counter (the box is emptied by the input bar itself, before the refused message comes back)', () => {
  const cut = { ...edited(), editCancels: 3 };
  const next = chatReducer(cut, { type: 'folder-loaded', messages: [] });
  assert.equal(next.editCancels, 3, 'a reset to 0 would read as one more cancel');
  assert.equal(next.truncatedTo, null);
  assert.equal(editCancelledBy({ truncatedTo: 2 }), true);
  assert.equal(editCancelledBy({ truncatedTo: null }), false);
});

test('the cut stays while a summary is being made and after it fails; only its success forgets it', () => {
  const started = chatReducer(edited(), { type: 'compaction-started', id: 'c1' });
  assert.equal(started.truncatedTo, 2, 'a summary that fails must not turn the next send into an append');
  const failed = chatReducer(started, { type: 'agent-event', event: { kind: 'compact-failed', runId: 'c1', message: 'non' } as never });
  assert.equal(failed.truncatedTo, 2);
  assert.equal(failed.editCancels, started.editCancels);

  const again = chatReducer(edited(), { type: 'compaction-started', id: 'c2' });
  const done = chatReducer(again, { type: 'agent-event', event: { kind: 'compacted', runId: 'c2', messages: [{ role: 'user', content: 'résumé' }] } as never });
  assert.equal(done.truncatedTo, null);
  assert.equal(done.editCancels, again.editCancels + 1, 'the summary replaced the cut view: the edit is over');
});

test('the artifact preview closes on « Éditer » and on a change of branch', () => {
  assert.equal(edited().artifact, null, 'Éditer closes it');
  const open = { ...loaded(), artifact: preview };
  assert.equal(chatReducer(open, { type: 'branch-switched', id: 'b', messages: [] }).artifact, null);
  assert.equal(chatReducer(open, { type: 'branch-created', id: 'b', label: 'Branche 1', branches: [], messages: [] }).artifact, null);
});
