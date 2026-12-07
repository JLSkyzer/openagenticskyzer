import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { summarizePerformance, readPerformance } from '../core/perf-summary.mts';
import { turnLogDir } from '../core/turn-log.mts';
import { performanceRows } from '../renderer-src/src/components/settings/general-view.ts';

const line = (event: Record<string, unknown>) => JSON.stringify({ at: '2026-12-07T10:00:00.000Z', folder: 'D:\\p', ...event });
const day = (...events: Array<Record<string, unknown>>) => events.map(line).join('\n') + '\n';

test('1. an empty log is an empty summary, with no invented figure', () => {
  const summary = summarizePerformance([]);
  assert.deepEqual(summary, { days: [], turns: 0, stopped: 0, errors: 0, generations: 0, outputTokens: 0, tokensPerSecond: null, promptMs: null, loads: 0, loadMs: null, byModel: [] });
});

test('2. speed, prompt time, loads and per-model figures come from the three events read', () => {
  const text = day(
    { runId: 'a', event: 'turn-start', model: 'petit.gguf', text: 'secret', attachments: 0 },
    { runId: 'a', event: 'model-ready', loadMs: 3000 },
    { runId: 'a', event: 'generation', step: 1, inputTokens: 100, outputTokens: 200, generationMs: 4000, promptMs: 500 },
    { runId: 'a', event: 'generation', step: 2, inputTokens: 100, outputTokens: 100, generationMs: 1000, promptMs: null },
    { runId: 'a', event: 'end', kind: 'done' },
    { runId: 'b', event: 'turn-start', model: 'gros.gguf', text: 'x', attachments: 0 },
    { runId: 'b', event: 'model-ready', loadMs: 5000 },
    { runId: 'b', event: 'generation', step: 1, inputTokens: 1, outputTokens: 50, generationMs: 5000, promptMs: 1500 },
    { runId: 'b', event: 'end', kind: 'stopped' },
    { runId: 'c', event: 'turn-start', model: 'gros.gguf', text: 'x', attachments: 0 },
    { runId: 'c', event: 'end', kind: 'error', message: 'boum' },
  );
  const summary = summarizePerformance([{ day: '2026-12-07', text }]);
  assert.equal(summary.turns, 3);
  assert.equal(summary.stopped, 1);
  assert.equal(summary.errors, 1);
  assert.equal(summary.generations, 3);
  assert.equal(summary.outputTokens, 350);
  assert.equal(summary.tokensPerSecond, 35, '350 tokens over 10 s');
  assert.equal(summary.promptMs, 1000, 'mean of the two replies that reported it');
  assert.equal(summary.loads, 2);
  assert.equal(summary.loadMs, 4000);
  assert.deepEqual(summary.byModel, [
    { model: 'gros.gguf', turns: 2, generations: 1, outputTokens: 50, tokensPerSecond: 10 },
    { model: 'petit.gguf', turns: 1, generations: 2, outputTokens: 300, tokensPerSecond: 60 },
  ]);
});

test('3. lines that are not ours, negative or missing figures count for nothing, and no text is carried', () => {
  const text = [
    'pas du json',
    '{"event":"generation","runId":"z","outputTokens":-5,"generationMs":100}',
    '{"event":"generation","runId":"z","outputTokens":10}',
    '{"event":"generation","runId":"z","outputTokens":"dix","generationMs":100}',
    '[1,2]', 'null', '',
    line({ runId: 'z', event: 'reply', step: 1, text: 'texte privé', toolCalls: 0 }),
    line({ runId: 'z', event: 'generation', step: 1, inputTokens: 1, outputTokens: 40, generationMs: 2000, promptMs: -1 }),
  ].join('\n');
  const summary = summarizePerformance([{ day: '2026-12-07', text }]);
  assert.equal(summary.generations, 1);
  assert.equal(summary.tokensPerSecond, 20);
  assert.equal(summary.promptMs, null, 'a negative time is not a time');
  assert.deepEqual(summary.byModel, [{ model: 'modèle inconnu', turns: 0, generations: 1, outputTokens: 40, tokensPerSecond: 20 }]);
  assert.ok(!JSON.stringify(summary).includes('privé'));
});

test('5. performanceRows shows dashes for an unknown figure and never a made-up zero', () => {
  assert.deepEqual(performanceRows(null), [{ label: 'Tours', value: 'Aucun tour dans le journal' }]);
  assert.deepEqual(performanceRows(summarizePerformance([])), [{ label: 'Tours', value: 'Aucun tour dans le journal' }]);
  const only = summarizePerformance([{ day: '2026-12-07', text: day({ runId: 'a', event: 'turn-start', model: 'm.gguf', text: '', attachments: 0 }, { runId: 'a', event: 'end', kind: 'done' }) }]);
  const rows = performanceRows(only);
  assert.deepEqual(rows.map(row => row.label), ['Tours', 'Vitesse de génération', 'Lecture du prompt', 'Chargement du modèle', 'm.gguf']);
  assert.equal(rows[0].value, '1 sur 1 jour');
  assert.deepEqual(rows.slice(1, 4).map(row => row.value), ['—', '—', '—']);
  const timed = summarizePerformance([{ day: '2026-12-07', text: day(
    { runId: 'a', event: 'turn-start', model: 'm.gguf', text: '', attachments: 0 },
    { runId: 'a', event: 'model-ready', loadMs: 2500 },
    { runId: 'a', event: 'generation', step: 1, inputTokens: 1, outputTokens: 45, generationMs: 1000, promptMs: 1500 },
    { runId: 'a', event: 'end', kind: 'stopped' },
  ) }]);
  assert.deepEqual(performanceRows(timed).map(row => row.value), ['1 sur 1 jour · 1 arrêté', '45,0 tokens/s', '1,5 s', '2,5 s (1 fois)', '1 tour · 45,0 tokens/s']);
});

test('4. readPerformance reads the newest day files of the real log folder only', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'openagent-perf-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  assert.equal((await readPerformance(dir)).turns, 0, 'no logs folder: empty');
  const logs = turnLogDir(dir);
  await mkdir(logs, { recursive: true });
  const turn = (id: string) => day({ runId: id, event: 'turn-start', model: 'm', text: '', attachments: 0 });
  await writeFile(join(logs, '2026-12-05.jsonl'), turn('old'));
  await writeFile(join(logs, '2026-12-06.jsonl'), turn('mid'));
  await writeFile(join(logs, '2026-12-07.jsonl'), turn('new'));
  await writeFile(join(logs, 'notes.jsonl'), turn('foreign'));
  await mkdir(join(logs, '2026-12-08.jsonl'));
  const all = await readPerformance(dir);
  assert.deepEqual(all.days, ['2026-12-05', '2026-12-06', '2026-12-07']);
  assert.equal(all.turns, 3, 'a foreign file and a folder named like a day are skipped');
  const recent = await readPerformance(dir, 2);
  assert.deepEqual(recent.days, ['2026-12-06', '2026-12-07']);
  assert.equal(recent.turns, 2);
});
