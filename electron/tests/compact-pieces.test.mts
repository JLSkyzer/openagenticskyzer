import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compactMessages, historyPieces, SUMMARY_PREFIX } from '../core/compact.mts';

// A long conversation (what a 1M online model held) and a small local window: the summary is made piece by piece.
const long = Array.from({ length: 400 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `message ${i} `.repeat(60) }));

test('a history that does not fit the window is cut at message boundaries into pieces that each fit', () => {
  const text = long.slice(0, -1).map(m => `[${m.role === 'user' ? 'USER' : 'AI'}]: ${m.content}`).join(String.fromCharCode(10, 10));
  const pieces = historyPieces(text, 32768);
  assert.ok(pieces.length > 1);
  assert.equal(pieces.join(String.fromCharCode(10, 10)), text, 'nothing lost, nothing repeated');
  for (const piece of pieces) assert.match(piece, /^\[(USER|AI)\]: /);
  assert.deepEqual(historyPieces('[USER]: court', 32768), ['[USER]: court']);
});

test('a small local model compacts a long conversation in several passes, carrying the summary from one to the next', async () => {
  const prompts: string[] = [];
  const provider = {
    outputCap: () => 2048,
    complete: async ({ messages }: { messages: { content: string }[] }) => {
      prompts.push(messages[0].content);
      return { role: 'assistant', content: `résumé ${prompts.length}`, truncated: false } as any;
    },
  };
  const after = await compactMessages({ provider: provider as any, messages: long, contextWindow: 32768 });
  assert.ok(prompts.length > 1, `${prompts.length} passes`);
  assert.ok(prompts[1].includes(`[RÉSUMÉ DE CE QUI PRÉCÈDE]: résumé 1`));
  assert.equal(after[0].content, SUMMARY_PREFIX + `résumé ${prompts.length}`);
  assert.equal(after.length, 3, 'the summary, then the last user message and the answer after it, kept as they were');
});
