// P-011 ideas 51 and 55. Claude Code deletes its transcripts after `cleanupPeriodDays` (30 days by default, third-party reports
// 2026-12-07: rzailabs.com, github anthropics/claude-code#62476). This module (1) copies the transcripts to the data home BEFORE
// that purge (append-only, never deleting), and (2) lists them read-only for a search. `~/.claude` is only ever read.
// A transcript can be several hundred MB: files over MAX_COPY_BYTES are listed but not copied.
import { copyFile, lstat, mkdir, readdir, open } from 'node:fs/promises';
import { join } from 'node:path';

export const TRANSCRIPTS_DIR = 'claude-transcripts';
export const MAX_COPY_BYTES = 100 * 1024 * 1024;
const SAFE = /^[\w.@ -]{1,200}$/;

export interface TranscriptsReport { dryRun: boolean; copied: number; alreadyThere: number; tooBig: number; bytes: number }
export interface TranscriptSummary { project: string; session: string; bytes: number; modified: string; firstPrompt: string }

async function listAll(claudeHome: string) {
  const root = join(claudeHome, 'projects');
  const out: { project: string; file: string; path: string }[] = [];
  for (const project of await readdir(root).catch(() => [] as string[])) {
    if (!SAFE.test(project)) continue;
    for (const file of await readdir(join(root, project)).catch(() => [] as string[])) {
      if (SAFE.test(file) && file.endsWith('.jsonl')) out.push({ project, file, path: join(root, project, file) });
    }
  }
  return out;
}

/** Copies what is not there yet. A transcript already copied is left alone (Claude appends to a live session: it is copied again
 * only when it has grown, never overwritten by a smaller file). */
export async function backupTranscripts(home: string, claudeHome: string, opts: { dryRun?: boolean } = {}): Promise<TranscriptsReport> {
  const report: TranscriptsReport = { dryRun: opts.dryRun === true, copied: 0, alreadyThere: 0, tooBig: 0, bytes: 0 };
  for (const item of await listAll(claudeHome)) {
    const info = await lstat(item.path).catch(() => null);
    if (!info || !info.isFile() || info.isSymbolicLink()) continue;
    if (info.size > MAX_COPY_BYTES) { report.tooBig++; continue; }
    const dest = join(home, TRANSCRIPTS_DIR, item.project, item.file);
    const existing = await lstat(dest).catch(() => null);
    if (existing && existing.size >= info.size) { report.alreadyThere++; continue; }
    report.copied++;
    report.bytes += info.size;
    if (!report.dryRun) {
      await mkdir(join(home, TRANSCRIPTS_DIR, item.project), { recursive: true });
      await copyFile(item.path, dest);
    }
  }
  return report;
}

async function firstPrompt(path: string): Promise<string> {
  const handle = await open(path, 'r');
  try {
    const buffer = Buffer.alloc(128 * 1024);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    for (const line of buffer.toString('utf8', 0, bytesRead).split('\n')) {
      try {
        const entry = JSON.parse(line);
        if (entry?.type !== 'user') continue;
        const content = entry.message?.content;
        const text = typeof content === 'string' ? content : Array.isArray(content) ? content.find((c: any) => c?.type === 'text')?.text : '';
        if (typeof text === 'string' && text.trim() && !text.startsWith('<')) return text.trim().slice(0, 200);
      } catch { /* a cut last line, or a non-message entry */ }
    }
  } finally { await handle.close(); }
  return '';
}

/** Read-only list of the transcripts, newest first (from the live folder, then from the backup for what Claude already purged). */
export async function listTranscripts(home: string, claudeHome: string, limit = 50): Promise<TranscriptSummary[]> {
  const seen = new Set<string>();
  const rows: TranscriptSummary[] = [];
  const sources = await listAll(claudeHome);
  const backup = join(home, TRANSCRIPTS_DIR);
  for (const project of await readdir(backup).catch(() => [] as string[])) {
    if (!SAFE.test(project)) continue;
    for (const file of await readdir(join(backup, project)).catch(() => [] as string[])) {
      if (SAFE.test(file) && file.endsWith('.jsonl')) sources.push({ project, file, path: join(backup, project, file) });
    }
  }
  for (const item of sources) {
    const key = `${item.project}/${item.file}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const info = await lstat(item.path).catch(() => null);
    if (info?.isFile() && !info.isSymbolicLink()) rows.push({ project: item.project, session: item.file.replace(/\.jsonl$/, ''), bytes: info.size, modified: info.mtime.toISOString(), firstPrompt: '' });
  }
  rows.sort((a, b) => b.modified.localeCompare(a.modified));
  const top = rows.slice(0, limit);
  for (const row of top) {
    const live = join(claudeHome, 'projects', row.project, `${row.session}.jsonl`);
    const path = await lstat(live).then(() => live, () => join(backup, row.project, `${row.session}.jsonl`));
    row.firstPrompt = await firstPrompt(path).catch(() => '');
  }
  return top;
}
