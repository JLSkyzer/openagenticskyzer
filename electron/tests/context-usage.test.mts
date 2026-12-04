import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeContext,
  contextLevel,
  contextLimit,
  estimateTokens,
  formatContextLabel,
  shouldAutoCompact,
  shouldCompact,
} from '../renderer-src/src/state/context.ts';
import { characters } from '../core/context-budget.mts';
import { earlierReport, notSeen, wireReport, type PerceptionReport } from '../core/perception-report.mts';

const msg = (role: string, content: string) => ({ role, content });

test('estimateTokens: 4 characters per token, user and assistant messages only', () => {
  // 8 + 12 characters → 20 // 4 = 5. The tool output (a big one) and the system message do not count.
  const messages = [msg('user', '12345678'), msg('assistant', '123456789012'), msg('tool', 'x'.repeat(4000)), msg('system', 'y'.repeat(400))];
  assert.equal(estimateTokens(messages), 5);
});

test('estimateTokens reads legacy roles and rounds down like Python (//)', () => {
  assert.equal(estimateTokens([msg('human', 'abc'), msg('ai', 'de')]), 1, '5 characters // 4');
  assert.equal(estimateTokens([msg('user', 'abc')]), 0, 'under 4 characters is 0 tokens');
  assert.equal(estimateTokens([]), 0);
});

test('estimateTokens counts characters like Python len(): an emoji is one character, not two', () => {
  assert.equal(estimateTokens([msg('user', '😀😀😀😀')]), 1, '4 characters // 4, not 8 UTF-16 units // 4 = 2');
});

test('an assistant turn that only calls a tool (empty content) counts for nothing', () => {
  assert.equal(estimateTokens([msg('assistant', '')]), 0);
});

test('estimateTokens counts a message’s perception reports as they are sent: whole in the turn in progress, shortened before it', () => {
  const report = (index: number, status: 'ok' | 'failed', text: string) =>
    ({ source: { kind: 'attachment', index, name: `${index}.png`, sha256: 's' }, model: { id: 'm', name: 'M' }, question: 'q', status, text, durationMs: 1 });
  const image = (name: string) => ({ name, content_type: 'image', content: 'data:image/png;base64,AAAA' });
  const notes = { name: 'n.txt', content_type: 'text', content: 'x'.repeat(8000) };
  const long = 'r'.repeat(3000);
  const failed = report(1, 'failed', 'délai dépassé');
  const message = { role: 'user', content: 'regarde', attachments: [image('a.png'), notes, image('b.png')], perception: [report(0, 'ok', long), failed] };
  // The turn in progress (running): each report in full, a failed one as the « not seen » statement.
  const current = characters(message.content) + characters(wireReport(message.perception[0] as PerceptionReport)) + characters(notSeen('b.png', failed.text));
  assert.equal(estimateTokens([message], true), Math.floor(current / 4));
  assert.equal(estimateTokens([message, { role: 'assistant', content: 'vu' }], true), Math.floor((current + 2) / 4), 'its reply streaming in changes nothing');
  // Earlier: only a report that succeeded stays, shortened.
  const next = { role: 'user', content: 'et ensuite ?' };
  const earlier = characters(message.content) + characters(earlierReport('a.png', message.perception[0] as PerceptionReport)) + characters(next.content);
  assert.equal(estimateTokens([message, next]), Math.floor(earlier / 4));
  // A damaged saved value counts for nothing and breaks nothing.
  for (const damaged of [{ attachments: 'x', perception: [report(0, 'ok', long)] }, { attachments: [null, image('a.png')], perception: 'x' }, { attachments: [image('a.png')], perception: [null, {}] }]) {
    assert.equal(estimateTokens([{ role: 'user', content: 'abcd', ...damaged }], true), 1);
  }
});

test('once the turn has ended, the last message’s reports are counted shortened, as the next request sends them: no early compaction', () => {
  const report = (index: number) =>
    ({ source: { kind: 'attachment' as const, index, name: `${index}.png`, sha256: 's' }, model: { id: 'm', name: 'M' }, question: 'q', status: 'ok' as const, text: 'r'.repeat(2800), durationMs: 1 });
  const reports = [report(0), report(1), report(2)];
  const message = { role: 'user', content: 'regarde', attachments: reports.map(r => ({ name: r.source.name, content_type: 'image', content: 'data:image/png;base64,AAAA' })), perception: reports };
  const finished = [message, { role: 'assistant', content: 'vu' }];
  const sent = characters('regarde') + reports.reduce((total, r) => total + characters(earlierReport(r.source.name, r)), 0) + characters('vu');
  assert.equal(estimateTokens(finished), Math.floor(sent / 4));
  const settings = { contextWindow: 4096, max_tokens: null, reserved_tokens: 1024 };
  const after = computeContext(finished, settings);
  assert.equal(after.tokens, Math.floor(sent / 4));
  assert.equal(shouldAutoCompact({ auto_compact: true, compact_threshold: 70 }, after.pct), false);
  // While the turn runs, the same message is sent with its reports in full.
  const running = computeContext(finished, settings, true);
  assert.equal(running.tokens, Math.floor((characters('regarde') + reports.reduce((total, r) => total + characters(wireReport(r)), 0) + characters('vu')) / 4));
  assert.equal(shouldAutoCompact({ auto_compact: true, compact_threshold: 70 }, running.pct), true);
});

test('contextLimit: the engine window, capped by max_tokens (never raised by it); reserved tokens are deducted', () => {
  assert.equal(contextLimit(16_384, null, 2048), 16_384 - 2048);
  assert.equal(contextLimit(16_384, 10_000, 2048), 10_000 - 2048, 'a smaller max_tokens caps the window');
  assert.equal(contextLimit(16_384, 100_000, 2048), 16_384 - 2048, 'a larger max_tokens is only a ceiling: the engine window stays');
  assert.equal(contextLimit(32_768, null, 0), 32_768);
});

test('contextLimit never drops below 1', () => {
  assert.equal(contextLimit(16_384, 100, 5000), 1, 'reserved tokens larger than the window cannot make a zero or negative limit');
  assert.equal(contextLimit(1000, null, 5000), 1);
});

test('computeContext returns tokens and a percentage capped at 100', () => {
  const half = computeContext([msg('user', 'x'.repeat(4 * 7_000))], { contextWindow: 16_000, max_tokens: null, reserved_tokens: 2000 });
  assert.equal(half.tokens, 7_000);
  assert.equal(half.pct, 50, '7 000 / (16 000 - 2 000)');
  const over = computeContext([msg('user', 'x'.repeat(4 * 100_000))], { contextWindow: 16_000, max_tokens: null, reserved_tokens: 2000 });
  assert.equal(over.pct, 100, 'never above 100');
  assert.equal(over.tokens, 100_000, 'the token count itself is not capped');
  assert.deepEqual(computeContext([], { contextWindow: 16_384, max_tokens: null, reserved_tokens: 2048 }), { tokens: 0, pct: 0 });
});

test('the gauge reads the engine window, capped by max_tokens', () => {
  const messages = [{ role: 'user', content: 'x'.repeat(4000) }]; // 1000 tokens
  assert.equal(computeContext(messages, { contextWindow: 16384, max_tokens: null, reserved_tokens: 2048 }).pct.toFixed(3), '6.975');
  assert.equal(computeContext(messages, { contextWindow: 16384, max_tokens: 8192, reserved_tokens: 2048 }).pct.toFixed(3), '16.276');
  assert.equal(computeContext(messages, { contextWindow: 16384, max_tokens: 100000, reserved_tokens: 2048 }).pct.toFixed(3), '6.975');
});

test('contextLevel: purple under 70, yellow under 90, red from 90 (context_bar.py colours)', () => {
  assert.equal(contextLevel(0), 'normal');
  assert.equal(contextLevel(69.9), 'normal');
  assert.equal(contextLevel(70), 'warning');
  assert.equal(contextLevel(89.9), 'warning');
  assert.equal(contextLevel(90), 'critical');
  assert.equal(contextLevel(100), 'critical');
});

test('shouldCompact: from the threshold included', () => {
  assert.equal(shouldCompact(69.9, 70), false);
  assert.equal(shouldCompact(70, 70), true);
  assert.equal(shouldCompact(100, 95), true);
});

test('shouldAutoCompact needs BOTH the setting on and the threshold reached (input_bar.py:484)', () => {
  assert.equal(shouldAutoCompact({ auto_compact: true, compact_threshold: 70 }, 70), true);
  assert.equal(shouldAutoCompact({ auto_compact: true, compact_threshold: 70 }, 69.9), false);
  assert.equal(shouldAutoCompact({ auto_compact: false, compact_threshold: 70 }, 100), false, 'switched off: never, even when full');
});

test('formatContextLabel: rounded percentage, comma as thousands separator (as the f"{tokens:,}" of context_bar.py)', () => {
  assert.equal(formatContextLabel({ tokens: 1234567, pct: 41.6 }), '42% · ~1,234,567 tokens');
  assert.equal(formatContextLabel({ tokens: 0, pct: 0 }), '0% · ~0 tokens');
});

test('the gauge applies the same rule as the worker (core/context-budget.mts), not a copy', async () => {
  const core = await import('../core/context-budget.mts');
  for (const window of [16384, 32768]) {
    for (const max of [null, 8192, 100000]) {
      for (const reserved of [0, 2048]) {
        assert.equal(contextLimit(window, max, reserved), core.contextBudget(core.effectiveWindow(window, max), reserved), `${window} / ${max} / ${reserved}`);
      }
    }
  }
});
