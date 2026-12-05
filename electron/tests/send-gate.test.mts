import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sendBlock } from '../renderer-src/src/state/send-gate.ts';

const ready = { text: 'bonjour', sending: false, running: false, compacting: false, readingFiles: 0 };

test('a message goes when nothing holds it', () => {
  assert.equal(sendBlock(ready), null);
});

test('Enter while an attached file is still being read does not send the message without it', () => {
  assert.equal(sendBlock({ ...ready, readingFiles: 1 }), 'reading');
  assert.equal(sendBlock({ ...ready, readingFiles: 3 }), 'reading');
});

test('the other holds are unchanged: empty box, a send in flight, a turn running, a summary being made', () => {
  assert.equal(sendBlock({ ...ready, text: '   ' }), 'empty');
  assert.equal(sendBlock({ ...ready, sending: true }), 'sending');
  assert.equal(sendBlock({ ...ready, running: true }), 'running');
  assert.equal(sendBlock({ ...ready, compacting: true }), 'compacting');
});
