import { readFile, stat } from 'node:fs/promises';
import { basename, extname, isAbsolute, join, resolve } from 'node:path';
import { JsonStore } from './json-store.mts';
import { chunkText, cosineSimilarity } from './semantic-chunk.mts';
import { embed } from './embeddings.mts';

const ALLOWED_EXTENSIONS = new Set(['.txt', '.md']);
const MAX_FILE_BYTES = 5 * 1024 * 1024;

export interface KnowledgeEntry {
  id: string;
  source: string;
  /** The file the chunk came from (addFileToKnowledge); absent in entries saved before it was recorded. */
  path?: string;
  chunk: number;
  text: string;
  vector: number[];
}
/** 2: vectors of the bundled quantized model (core/embeddings.mts). A version-1 base holds fp32 vectors; unlike a
 * project index it cannot be rebuilt from a folder, so its stored texts are re-embedded once (upgradeKnowledge). */
export const KNOWLEDGE_VERSION = 2;
export interface KnowledgeFile {
  version: number;
  entries: KnowledgeEntry[];
}
export interface KnowledgeSearchResult {
  source: string;
  content: string;
  score: number;
}

/** `~/.openagent/knowledge/knowledge.json` — one global store, distinct from a project's own
 * `codebase.json` (semantic-index.mts). Not routed through metadataDirectory: `home` is the
 * app's own trusted data directory, never a project folder an agent could redirect via junction. */
export function knowledgeStorePath(home: string): string {
  return join(home, 'knowledge', 'knowledge.json');
}

/**
 * Adds (or replaces) one source's chunks in the knowledge base. Unlike `indexFolder` (a full
 * rescan every call, so a wholesale store replacement was enough to avoid stale chunks), sources
 * are added one at a time here — so re-adding the same `source` must first drop its own previous
 * chunks before appending the freshly computed ones, or a shrunk document would leave stale
 * vectors behind (the same class of leak `indexFolder` fixes, applied per-source instead).
 */
export async function addToKnowledge(source: string, text: string, home: string): Promise<number> {
  return (await addChunks(source, text, home)).chunks;
}

/** A file's identity in the base: its path resolved, case-insensitive under Windows. */
function fileKey(path: string): string {
  return process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
}

/**
 * The source name a file is stored under: its base name, or `<nom> (2)`, `(3)`… when that name already holds the chunks
 * of another file (C8). A name whose chunks came from this same file is its own (re-adding replaces them); a name
 * whose chunks carry no path (saved before paths were recorded) belongs to a file that cannot be told apart, so it is
 * never taken over.
 */
export function sourceNameFor(entries: readonly KnowledgeEntry[], name: string, path: string): string {
  const key = fileKey(path);
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? name : `${name} (${n})`;
    const owners = entries.filter(entry => entry.source === candidate);
    if (owners.length === 0 || owners.every(entry => typeof entry.path === 'string' && fileKey(entry.path) === key)) return candidate;
  }
}

async function addChunks(source: string, text: string, home: string, path?: string): Promise<{ source: string; chunks: number }> {
  const chunks = chunkText(text);
  if (!chunks.length) return { source, chunks: 0 };
  await upgradeKnowledge(home);
  const vectors = await embed(chunks);
  const store = new JsonStore();
  let stored = source;
  await store.update<KnowledgeFile>(knowledgeStorePath(home), { version: KNOWLEDGE_VERSION, entries: [] }, current => {
    // Named inside the write: two adds of files of the same name never pick the same name.
    if (path !== undefined && Array.isArray(current?.entries)) stored = sourceNameFor(current.entries, source, path);
    const newEntries: KnowledgeEntry[] = chunks.map((chunkedText, i) => ({
      id: `${stored}:${i}`,
      source: stored,
      ...(path === undefined ? {} : { path }),
      chunk: i,
      text: chunkedText,
      vector: vectors[i],
    }));
    return withSource(current, stored, newEntries);
  });
  return { source: stored, chunks: chunks.length };
}

/** addToKnowledge's write: `source`'s chunks replaced by `newEntries`. Refuses a base of another version (written
 * between upgradeKnowledge and this write): stamping it KNOWLEDGE_VERSION would relabel its old vectors. */
export function withSource(current: KnowledgeFile, source: string, newEntries: KnowledgeEntry[]): KnowledgeFile {
  if (current.version !== KNOWLEDGE_VERSION) throw new Error(`Base de connaissances en version ${current.version}, ${KNOWLEDGE_VERSION} attendue : réessaie l’ajout.`);
  return { version: KNOWLEDGE_VERSION, entries: [...current.entries.filter(e => e.source !== source), ...newEntries] };
}

/**
 * Real, functional counterpart to sidebar.py's "+ Ajouter un document" button — which, verified by
 * reading the whole Python file, only ever shows a ui.notify() hint and never actually reads a
 * file (add_to_knowledge is never called anywhere in that repo). Reads a real .txt/.md file from
 * disk and adds it under its basename as `source` — `<nom> (2)`… when another file already holds that name.
 */
export async function addFileToKnowledge(filePath: string, home: string): Promise<{ source: string; chunks: number }> {
  if (!isAbsolute(filePath) || !isAbsolute(home)) throw new Error('Chemins absolus requis');
  if (!ALLOWED_EXTENSIONS.has(extname(filePath).toLowerCase())) throw new Error('Seuls les fichiers .txt et .md sont acceptés');
  const info = await stat(filePath);
  if (!info.isFile()) throw new Error('Fichier introuvable');
  if (info.size > MAX_FILE_BYTES) throw new Error('Fichier trop volumineux (5 Mio maximum)');
  const text = await readFile(filePath, 'utf8');
  // Under its base name, unless that name already holds another file's chunks (sourceNameFor).
  return addChunks(basename(filePath), text, home, filePath);
}

export async function listSources(home: string): Promise<string[]> {
  const store = new JsonStore();
  const data = await store.read<KnowledgeFile>(knowledgeStorePath(home), { version: KNOWLEDGE_VERSION, entries: [] });
  return [...new Set(data.entries.map(e => e.source))].sort();
}

export async function removeSource(source: string, home: string): Promise<number> {
  const store = new JsonStore();
  let removed = 0;
  await store.update<KnowledgeFile>(knowledgeStorePath(home), { version: KNOWLEDGE_VERSION, entries: [] }, current => {
    const kept = current.entries.filter(e => e.source !== source);
    removed = current.entries.length - kept.length;
    // The version found, never one this function did not compute: removing chunks does not re-embed the others.
    return { version: current.version, entries: kept };
  });
  return removed;
}

/**
 * Re-embeds every entry's stored text with the bundled model when the base is of another format version, and writes
 * KNOWLEDGE_VERSION; returns true if it rewrote. The store is read first and only written when the version differs, so
 * an up-to-date base is never touched; the version is checked again inside the write queue, where a concurrent call may
 * already have upgraded it. A base that does not exist yet needs nothing.
 */
export async function upgradeKnowledge(home: string): Promise<boolean> {
  const file = knowledgeStorePath(home);
  const store = new JsonStore();
  const found = await store.read<KnowledgeFile>(file, { version: KNOWLEDGE_VERSION, entries: [] });
  if (found.version === KNOWLEDGE_VERSION) return false;
  let rewrote = false;
  await store.update<KnowledgeFile>(file, { version: KNOWLEDGE_VERSION, entries: [] }, async current => {
    if (current.version === KNOWLEDGE_VERSION) return current;
    const vectors = await embed(current.entries.map(e => e.text));
    rewrote = true;
    return { version: KNOWLEDGE_VERSION, entries: current.entries.map((e, i) => ({ ...e, vector: vectors[i] })) };
  });
  return rewrote;
}

export async function searchKnowledge(query: string, home: string, n = 5): Promise<KnowledgeSearchResult[]> {
  if (n <= 0) return [];
  await upgradeKnowledge(home);
  const store = new JsonStore();
  const data = await store.read<KnowledgeFile>(knowledgeStorePath(home), { version: KNOWLEDGE_VERSION, entries: [] });
  if (!data.entries.length) return [];
  const [queryVector] = await embed([query]);
  return data.entries
    .map(entry => ({ source: entry.source, content: entry.text, score: cosineSimilarity(queryVector, entry.vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, n);
}
