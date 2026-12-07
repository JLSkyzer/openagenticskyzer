// The local performance board (P-010, idea 34): speed figures read back from the turn log (core/turn-log.mts), the
// replacement of a cost tracker for a model that costs nothing. Only figures are read — `generation` (tokens, time),
// `model-ready` (load time) and `end` (how a turn finished) — never a text, so it works at the « metadata » level too.
// Nothing is written: with the turn log off there is simply nothing to show.
import { lstat, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { realLogDir } from './log-dir.cjs';

const DAY_FILE = /^\d{4}-\d{2}-\d{2}\.jsonl$/;
/** A day file bigger than this is not read: the board is a glance, not an analysis. */
const MAX_DAY_BYTES = 64 * 1024 * 1024;

export interface ModelPerformance {
  model: string;
  turns: number;
  generations: number;
  outputTokens: number;
  /** Generated tokens per second over all this model's replies; null without a timed reply. */
  tokensPerSecond: number | null;
}

export interface PerformanceSummary {
  /** The local days read (day files of the log), oldest first. */
  days: string[];
  turns: number;
  stopped: number;
  errors: number;
  generations: number;
  outputTokens: number;
  tokensPerSecond: number | null;
  /** Mean time to read the prompt before the first token, over the replies that reported it. */
  promptMs: number | null;
  /** Model loads seen, and their mean duration. */
  loads: number;
  loadMs: number | null;
  byModel: ModelPerformance[];
}

const number = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);
const mean = (sum: number, count: number): number | null => (count > 0 ? Math.round(sum / count) : null);
/** Tokens per second, one decimal, from tokens and milliseconds. */
const speed = (tokens: number, ms: number): number | null => (ms > 0 ? Math.round((tokens / ms) * 10_000) / 10 : null);

/** The summary of the given JSON Lines `texts` (one per day file). A line that is not JSON, or not one of the events
 * read, counts for nothing. Pure: the caller reads the files. */
export function summarizePerformance(texts: ReadonlyArray<{ day: string; text: string }>): PerformanceSummary {
  const runModel = new Map<string, string>();
  const perModel = new Map<string, { turns: Set<string>; generations: number; tokens: number; ms: number }>();
  const slot = (model: string) => {
    let entry = perModel.get(model);
    if (!entry) perModel.set(model, entry = { turns: new Set(), generations: 0, tokens: 0, ms: 0 });
    return entry;
  };
  let stopped = 0, errors = 0, generations = 0, outputTokens = 0, generationMs = 0, promptMs = 0, prompted = 0, loads = 0, loadMs = 0;
  const turns = new Set<string>();
  for (const { text } of texts) {
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      let event: Record<string, unknown>;
      try { event = JSON.parse(line); } catch { continue; }
      if (!event || typeof event !== 'object') continue;
      const run = typeof event.runId === 'string' ? event.runId : '';
      if (event.event === 'turn-start' && run) {
        turns.add(run);
        const model = typeof event.model === 'string' && event.model ? event.model : 'modèle inconnu';
        runModel.set(run, model);
        slot(model).turns.add(run);
      } else if (event.event === 'end') {
        if (event.kind === 'stopped') stopped++;
        else if (event.kind === 'error') errors++;
      } else if (event.event === 'model-ready') {
        const ms = number(event.loadMs);
        if (ms !== null) { loads++; loadMs += ms; }
      } else if (event.event === 'generation') {
        const tokens = number(event.outputTokens);
        const ms = number(event.generationMs);
        if (tokens === null || ms === null) continue;
        generations++; outputTokens += tokens; generationMs += ms;
        const prompt = number(event.promptMs);
        if (prompt !== null) { promptMs += prompt; prompted++; }
        const entry = slot(runModel.get(run) ?? 'modèle inconnu');
        entry.generations++; entry.tokens += tokens; entry.ms += ms;
      }
    }
  }
  const byModel = [...perModel.entries()]
    .map(([model, entry]) => ({ model, turns: entry.turns.size, generations: entry.generations, outputTokens: entry.tokens, tokensPerSecond: speed(entry.tokens, entry.ms) }))
    .filter(entry => entry.turns > 0 || entry.generations > 0)
    .sort((a, b) => b.turns - a.turns || a.model.localeCompare(b.model));
  return {
    days: texts.map(item => item.day).sort(),
    turns: turns.size, stopped, errors, generations, outputTokens,
    tokensPerSecond: speed(outputTokens, generationMs),
    promptMs: mean(promptMs, prompted),
    loads, loadMs: mean(loadMs, loads),
    byModel,
  };
}

/** Reads `<dataHome>/logs/turns/` (the real folder only, never a link) and summarizes the newest `maxDays` day files.
 * A missing folder is an empty summary; a day file that is not a plain file, or too big, is skipped. */
export async function readPerformance(dataHome: string, maxDays = 14): Promise<PerformanceSummary> {
  const dir = await realLogDir(dataHome, { create: false });
  if (dir === null) return summarizePerformance([]);
  // Plain files first, then the newest: a folder named like a day file must not take the place of a real day.
  const names = (await readdir(dir, { withFileTypes: true })).filter(entry => entry.isFile() && DAY_FILE.test(entry.name)).map(entry => entry.name).sort().slice(-maxDays);
  const texts: Array<{ day: string; text: string }> = [];
  for (const name of names) {
    const file = join(dir, name);
    try {
      const stats = await lstat(file);
      if (!stats.isFile() || stats.isSymbolicLink() || stats.size > MAX_DAY_BYTES) continue;
      texts.push({ day: name.slice(0, 10), text: await readFile(file, 'utf8') });
    } catch { /* a day that cannot be read counts for nothing */ }
  }
  return summarizePerformance(texts);
}
