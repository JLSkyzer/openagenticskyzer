// What the last discovery learned of each MCP server, kept across restarts (P-010, idea 44): `<dataHome>/mcp-status.json`.
// Before, the Outils tab knew nothing of a server until a turn started it again after every launch. The key a turn
// uses (core/mcp-config.mts::serverIdentity) holds the command, its arguments or the URL, where a token may sit: it is
// never written — only its SHA-256. The error text is masked for the known token shapes and cut. A diagnostic cache,
// not data: a missing, unreadable or malformed file is an empty cache, and a failed write is ignored.
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { JsonStore } from './json-store.mts';
import { redact } from './turn-log.mts';

export const MCP_STATUS_FILE = 'mcp-status.json';
export const MCP_STATUS_MAX_ENTRIES = 200;
const MAX_NAMES = 200;
const MAX_NAME_LENGTH = 100;
const MAX_ERROR_LENGTH = 500;

/** What a discovery found: the tool names a server exposed, or why it failed. */
export type McpStatusEntry = { names: string[] } | { error: string };
interface Stored { names?: string[]; error?: string; at: string }

export const hashKey = (key: string): string => createHash('sha256').update(key).digest('hex');

function clean(entry: McpStatusEntry): Omit<Stored, 'at'> {
  if ('names' in entry) {
    return { names: entry.names.filter(name => typeof name === 'string').slice(0, MAX_NAMES).map(name => name.slice(0, MAX_NAME_LENGTH)) };
  }
  return { error: String(redact(String(entry.error), [])).slice(0, MAX_ERROR_LENGTH) };
}

function parse(value: unknown): Stored | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.at !== 'string' || Number.isNaN(Date.parse(raw.at))) return null;
  if (Array.isArray(raw.names) && raw.names.every(name => typeof name === 'string')) return { names: raw.names.slice(0, MAX_NAMES), at: raw.at };
  if (typeof raw.error === 'string') return { error: raw.error.slice(0, MAX_ERROR_LENGTH), at: raw.at };
  return null;
}

export class McpStatusCache {
  readonly #file: string;
  readonly #store = new JsonStore();
  readonly #entries = new Map<string, Stored>();

  constructor(dataHome: string) { this.#file = join(dataHome, MCP_STATUS_FILE); }

  /** Reads the file once, at start. Anything wrong with it leaves the cache empty. */
  async load(): Promise<void> {
    try {
      const saved = await this.#store.read<unknown>(this.#file, {});
      const entries = saved && typeof saved === 'object' ? (saved as Record<string, unknown>).entries : null;
      if (!entries || typeof entries !== 'object' || Array.isArray(entries)) return;
      for (const [hash, value] of Object.entries(entries)) {
        const entry = parse(value);
        if (entry && /^[0-9a-f]{64}$/.test(hash)) this.#entries.set(hash, entry);
      }
    } catch { /* an empty cache */ }
  }

  /** The remembered discovery of `key`, or undefined. */
  get(key: string): McpStatusEntry | undefined {
    const entry = this.#entries.get(hashKey(key));
    if (!entry) return undefined;
    return entry.names ? { names: [...entry.names] } : { error: entry.error as string };
  }

  /** Remembers a discovery and writes the file (the newest MCP_STATUS_MAX_ENTRIES are kept). Resolves once written. */
  async set(key: string, entry: McpStatusEntry): Promise<void> {
    this.#entries.set(hashKey(key), { ...clean(entry), at: new Date().toISOString() });
    await this.#save();
  }

  async delete(key: string): Promise<void> {
    if (this.#entries.delete(hashKey(key))) await this.#save();
  }

  async #save(): Promise<void> {
    const newest = [...this.#entries.entries()].sort((a, b) => a[1].at.localeCompare(b[1].at)).slice(-MCP_STATUS_MAX_ENTRIES);
    this.#entries.clear();
    for (const [hash, entry] of newest) this.#entries.set(hash, entry);
    const snapshot = Object.fromEntries(newest);
    await this.#store.update<unknown>(this.#file, {}, () => ({ entries: snapshot }), { backup: false }).catch(() => {});
  }
}
