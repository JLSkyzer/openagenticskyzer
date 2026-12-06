// The perception reports as the conversation shows them (renderer-src/src/state/perception-reports.ts). A saved report
// is untrusted: it is read by core/perception-report.mts, the reader the worker and the export use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportName, reportSummary, reportsOf, toolCardParts, unseenNotice } from '../renderer-src/src/state/perception-reports.ts';
import { chatReducer, initialChatState } from '../renderer-src/src/state/reducer.ts';
import type { PerceptionReport } from '../core/perception-report.mts';

const report = (patch: Partial<PerceptionReport> = {}): PerceptionReport => ({
  source: { kind: 'attachment', index: 0, name: 'a.png', sha256: 'aa' },
  model: { id: 'gemma-4-e4b', name: 'Gemma 4 E4B' },
  question: 'Que vois-tu ?', status: 'ok', text: 'Un carré rouge.', durationMs: 3200,
  ...patch,
});

test('reportSummary: an ok report is labelled « indicatif » with its model and duration, a failed one says so', () => {
  assert.equal(reportSummary(report()), 'Rapport de perception · indicatif · Gemma 4 E4B · 3,2 s');
  assert.equal(reportSummary(report({ durationMs: 312_000 })), 'Rapport de perception · indicatif · Gemma 4 E4B · 5 min 12 s');
  assert.equal(reportSummary(report({ status: 'failed', text: 'délai dépassé' })), 'Perception échouée · Gemma 4 E4B');
});

test('reportName: an attachment by its name, a project file by its path', () => {
  assert.equal(reportName(report()), 'a.png');
  assert.equal(reportName(report({ source: { kind: 'file', path: 'images/plan.png' } })), 'images/plan.png');
});

test('reportsOf reads a user message’s list and a voir result’s single report, and ignores a malformed value', () => {
  const first = report();
  const second = report({ source: { kind: 'attachment', index: 1, name: 'b.png', sha256: 'bb' } });
  const bad = [null, 'texte', 12, {}, { ...first, status: 'maybe' }, { ...first, model: null }, { ...first, source: { kind: 'file' } }, { ...first, durationMs: 'x' }, { ...first, text: {} }];
  assert.deepEqual(reportsOf({ role: 'user', content: '', perception: [first, ...bad, second] }), [first, second]);
  assert.deepEqual(reportsOf({ role: 'tool', name: 'look_at_image', content: '', perception: first }), [first]);
  for (const value of bad) assert.deepEqual(reportsOf({ role: 'tool', name: 'look_at_image', content: '', perception: value }), []);
  // Each role has its own saved shape.
  assert.deepEqual(reportsOf({ role: 'user', content: '', perception: first }), []);
  assert.deepEqual(reportsOf({ role: 'tool', name: 'look_at_image', content: '', perception: [first] }), []);
  assert.deepEqual(reportsOf({ role: 'assistant', content: '', perception: [first] }), []);
  assert.deepEqual(reportsOf({ role: 'user', content: '' }), []);
  // A legacy role is a user message too; only the known fields come out.
  assert.deepEqual(reportsOf({ role: 'human' as 'user', content: '', perception: [{ ...first, html: '<img onerror=x>' }] }), [first]);
});

test('toolCardParts: a voir result with a readable report shows it folded in place of its body, which repeats it', () => {
  const result = { role: 'tool' as const, tool_call_id: 'c1', name: 'look_at_image', content: '<<RAPPORT DE PERCEPTION…>>', perception: report() };
  assert.deepEqual(toolCardParts(result), { reports: [report()], rawBody: false });
  const failed = report({ status: 'failed', text: 'délai dépassé' });
  assert.deepEqual(toolCardParts({ ...result, perception: failed }), { reports: [failed], rawBody: false });
  // An older result without its name: the card's name, read from the call.
  const { name: _name, ...unnamed } = result;
  assert.deepEqual(toolCardParts({ ...unnamed, _tool: 'look_at_image' }), { reports: [report()], rawBody: false });
  // No report that can be read: the body is all there is.
  for (const perception of [undefined, null, {}, 'x', [report()]]) assert.deepEqual(toolCardParts({ ...result, perception }), { reports: [], rawBody: true });
});

test('toolCardParts: another tool that saves `perception` (MCP, plugin) gets no report and keeps its body', () => {
  for (const name of ['mcp__x__voir', 'read_file', 'Voir', undefined]) {
    const result = { role: 'tool' as const, content: 'sortie', ...(name === undefined ? {} : { name, _tool: name }), perception: report() };
    assert.deepEqual(toolCardParts(result), { reports: [], rawBody: true }, String(name));
    assert.deepEqual(reportsOf(result), [], String(name));
  }
});

test('unseenNotice: the exact sentence, and the action that opens Réglages › Perception', () => {
  assert.deepEqual(unseenNotice('la perception est désactivée'), { text: 'Images non vues : la perception est désactivée.', action: { label: 'Ouvrir Perception', tab: 'perception' } });
});

test('reloading, switching branch and forking keep the saved reports on their messages', () => {
  const saved = [
    { role: 'user' as const, content: 'regarde', perception: [report()] },
    { role: 'assistant' as const, content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'look_at_image', arguments: '{}' } }] },
    { role: 'tool' as const, tool_call_id: 'c1', name: 'look_at_image', content: 'x', perception: report() },
  ];
  const loaded = chatReducer(initialChatState, { type: 'folder-loaded', messages: saved });
  const switched = chatReducer(loaded, { type: 'branch-switched', id: 'main', messages: saved });
  const forked = chatReducer(loaded, { type: 'branch-created', id: 'b', label: 'Branche 1', branches: [], messages: saved });
  for (const state of [loaded, switched, forked]) {
    assert.deepEqual(reportsOf(state.messages[0]), [report()]);
    assert.deepEqual(reportsOf(state.messages[2]), [report()]);
  }
});
