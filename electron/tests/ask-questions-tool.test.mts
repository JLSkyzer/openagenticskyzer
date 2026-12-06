import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askQuestionsTool, parseQuestions, formatAnswers, QUESTIONS_SKIPPED, type Question } from '../core/ask-questions-tool.mts';

const valid = { questions: [{ question: 'Quel loader ?', header: 'Loader', options: [{ label: 'Forge', description: 'Recommandé' }, { label: 'Fabric' }] }, { question: 'Quoi ajouter ?', multiple: true, options: ['A', 'B', 'C'] }] };

test('the questions are checked and cleaned: bare strings become labels, multiple defaults to false', () => {
  const parsed = parseQuestions(valid.questions);
  assert.equal(parsed[0].multiple, false);
  assert.equal(parsed[1].multiple, true);
  assert.deepEqual(parsed[1].options, [{ label: 'A' }, { label: 'B' }, { label: 'C' }]);
});

test('invalid questions are refused with a message the model can act on', () => {
  assert.throws(() => parseQuestions([]), /de 1 à 4/);
  assert.throws(() => parseQuestions([{ question: 'x', options: [{ label: 'seul' }] }]), /de 2 à 6 choix/);
  assert.throws(() => parseQuestions([{ question: '', options: ['a', 'b'] }]), /question/);
  assert.throws(() => parseQuestions('pas un tableau'), /de 1 à 4/);
  assert.throws(() => parseQuestions(Array.from({ length: 5 }, () => ({ question: 'q', options: ['a', 'b'] }))), /de 1 à 4/);
});

test('the answers reach the model as text, « Autre » included, and a skipped question says so', async () => {
  const tool = askQuestionsTool(async (questions: Question[]) => {
    assert.equal(questions.length, 2);
    return [{ selected: ['Forge'] }, { selected: ['A', 'C'], other: ' avec des tests ' }];
  });
  const args: Record<string, unknown> = structuredClone(valid);
  tool.validate(args);
  const text = String(await tool.execute(args, new AbortController().signal));
  assert.match(text, /1\. Quel loader \?\n {3}→ Forge/);
  assert.match(text, /→ A ; C ; Autre : avec des tests/);
  const none = askQuestionsTool(async () => null);
  const again: Record<string, unknown> = structuredClone(valid);
  none.validate(again);
  assert.equal(await none.execute(again, new AbortController().signal), QUESTIONS_SKIPPED);
  assert.equal(formatAnswers([{ question: 'q', multiple: false, options: [] }], [{ selected: [] }]), '1. q\n   → (sans réponse)');
});
