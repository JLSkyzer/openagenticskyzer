import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerReady, toAnswers } from '../renderer-src/src/state/question-view.ts';

test('a question can be passed with a choice, or with « Autre » and some text — not with an empty « Autre »', () => {
  assert.equal(answerReady({ selected: [], otherOn: false, other: '' }), false);
  assert.equal(answerReady({ selected: ['A'], otherOn: false, other: '' }), true);
  assert.equal(answerReady({ selected: [], otherOn: true, other: '   ' }), false);
  assert.equal(answerReady({ selected: [], otherOn: true, other: 'mon idée' }), true);
});

test('the answers carry the choices and the trimmed own words only when « Autre » is on', () => {
  assert.deepEqual(toAnswers([{ selected: ['A', 'B'], otherOn: true, other: ' plus ' }, { selected: ['C'], otherOn: false, other: 'oublié' }]), [{ selected: ['A', 'B'], other: 'plus' }, { selected: ['C'] }]);
});
