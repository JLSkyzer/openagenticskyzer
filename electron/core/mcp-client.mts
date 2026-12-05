import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { homedir } from 'node:os';
import { win32 } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { object } from './json-store.mts';
import { killTree } from './process.mts';
import { mcpSecretValues, redact } from './turn-log.mts';
import type { AgentTool } from './agent.mts';

export interface McpServerTarget {
  command: string;
  args: string[];
  env?: Record<string, string>;
}
export interface McpRemoteTarget {
  type: 'sse' | 'http';
  url: string;
  headers?: Record<string, string>;
}
export type McpTarget = McpServerTarget | McpRemoteTarget;

function isRemoteTarget(target: McpTarget): target is McpRemoteTarget {
  return 'url' in target;
}
function targetLabel(target: McpTarget): string {
  return isRemoteTarget(target) ? target.url : target.command;
}

const DISCOVERY_TIMEOUT_MS = 10_000;
/** The `initialize` of a process just started: a first `npx`/`uvx` start fetches and unpacks its package (20 to 26 s
 * measured), far more than a discovery on a running server. A Stop does not wait for it: worker.mjs stops waiting on
 * the discovery (untilAborted); a kept server goes on starting for the next turn. */
const STARTUP_TIMEOUT_MS = 60_000;
const CALL_TIMEOUT_MS = 60_000;
const MAX_ARGS_BYTES = 1024 * 1024;
const PROTOCOL_VERSION = '2024-11-05';
/** tools/list pages read at most per discovery: a server whose cursor never ends cannot hold a turn forever. */
const MAX_TOOL_PAGES = 50;
/** A redirect chain longer than this is an error. */
const MAX_REDIRECTS = 5;
/** The end of a server's stderr kept to explain its exit, and how much of it the message shows. */
const STDERR_KEEP_CHARS = 8192;
const STDERR_SHOWN_CHARS = 1000;
/** How long an exit waits for the rest of stderr: a grandchild may hold the pipe open after the process is gone. */
const STDERR_GRACE_MS = 250;

// ---- Windows: running a command the way a shell would find it, without a shell's parsing.

/** What spawn really runs for a stdio server. */
export interface ResolvedCommand {
  file: string;
  args: string[];
  /** cmd.exe's line is built here, quoted for cmd and for the program: Node must pass it as it is. */
  windowsVerbatimArguments: boolean;
}

/** The PATHEXT extensions a process can be started from: a program directly, a batch file through cmd.exe. */
const PROGRAM_EXTENSIONS = new Set(['.com', '.exe']);
const BATCH_EXTENSIONS = new Set(['.bat', '.cmd']);

/** `name` in `env`, whatever its case: Windows variable names are case-insensitive, a plain object's keys are not. */
function envValue(env: NodeJS.ProcessEnv | Record<string, string | undefined>, name: string): string | undefined {
  const key = Object.keys(env).find(candidate => candidate.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : env[key];
}

function isFile(path: string): boolean {
  try { return statSync(path).isFile(); } catch { return false; }
}

/** One argument of a cmd.exe line, so that cmd.exe treats it as inert text and the program's C runtime gets it back
 * unchanged: quoted unless made only of characters neither of them reads; a `"` doubled (cmd.exe sees two quotes, so its
 * own quoting state never flips and `&|<>^()` stay inside quotes); the backslashes before a quote doubled for the C
 * runtime; and each `%` followed by `%cd:~,%`, an empty substring of a variable that always exists, so no `%NAME%`
 * can expand. The same escaping as Rust's std (BatBadBut, CVE-2024-24576). A line break or a NUL cannot be carried:
 * cmd.exe ends the command there. Refused, never dropped. */
function cmdArgument(arg: string, forceQuotes = false): string {
  if (/[\0\r\n]/.test(arg)) throw new Error('argument refusé : un retour à la ligne ou un caractère nul ne peut pas passer sûrement par cmd.exe');
  const quote = forceQuotes || arg === '' || arg.endsWith('\\') || !/^[A-Za-z0-9#$*+\-./:?@\\_]+$/.test(arg);
  let out = quote ? '"' : '';
  let backslashes = 0;
  for (const ch of arg) {
    if (ch === '\\') { backslashes++; out += ch; continue; }
    if (ch === '"') out += '\\'.repeat(backslashes) + '"';
    else if (ch === '%') out += '%%cd:~,';
    backslashes = 0;
    out += ch;
  }
  return quote ? `${out}${'\\'.repeat(backslashes)}"` : out;
}

/**
 * What to spawn for `command` + `args`. Elsewhere than Windows, exactly them. On Windows, spawn finds neither `npx`
 * (npm's npx.cmd: « commande introuvable ») nor, since Node's BatBadBut fix, runs a .cmd at all (`spawn EINVAL`); so a
 * bare name is looked up like a shell would, in `PATH` through `PATHEXT`, and a .cmd/.bat runs through
 * `%SystemRoot%\System32\cmd.exe /d /v:off /s /c` with every argument escaped by `cmdArgument` (a project's .mcp.json
 * is not to be trusted with cmd.exe's syntax, even approved). Only the application's own `PATH` is read — never the
 * server's `env` (a .mcp.json could point it at its own folder) — and only its absolute entries: neither the current
 * folder (`.` or an empty entry) nor any relative one. A command with a folder in it is taken as written.
 */
export function resolveStdioCommand(command: string, args: string[], env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env, platform: NodeJS.Platform = process.platform): ResolvedCommand {
  if (platform !== 'win32') return { file: command, args, windowsVerbatimArguments: false };
  const runnable = new Set([...PROGRAM_EXTENSIONS, ...BATCH_EXTENSIONS]);
  const extensions = (envValue(env, 'PATHEXT') || '.COM;.EXE;.BAT;.CMD').split(';').map(ext => ext.trim().toLowerCase()).filter(ext => runnable.has(ext));
  const named = runnable.has(win32.extname(command).toLowerCase());
  const candidates = (base: string) => (named ? [base] : extensions.map(ext => base + ext));
  let found: string | undefined;
  if (/[\\/]/.test(command)) {
    found = win32.isAbsolute(command) ? candidates(command).find(isFile) : undefined;
    if (!found) return { file: command, args, windowsVerbatimArguments: false };
  } else {
    const folders = (envValue(env, 'PATH') || '').split(';').map(folder => folder.trim().replace(/^"(.*)"$/, '$1')).filter(folder => folder && win32.isAbsolute(folder));
    for (const folder of folders) {
      found = candidates(win32.join(folder, command)).find(isFile);
      if (found) break;
    }
    if (!found) throw new Error(`commande introuvable : ${command}`);
  }
  if (!BATCH_EXTENSIONS.has(win32.extname(found).toLowerCase())) return { file: found, args, windowsVerbatimArguments: false };
  const systemRoot = envValue(env, 'SystemRoot');
  const cmd = win32.join(systemRoot && win32.isAbsolute(systemRoot) ? systemRoot : 'C:\\Windows', 'System32', 'cmd.exe');
  const line = [cmdArgument(found, true), ...args.map(arg => cmdArgument(arg))].join(' ');
  return { file: cmd, args: ['/d', '/v:off', '/s', '/c', `"${line}"`], windowsVerbatimArguments: true };
}

/** The end of a server's stderr as an error may show it: its secrets (env values, token shapes) masked, the user's
 * profile folder written `~`, on one line, the last STDERR_SHOWN_CHARS characters. */
function stderrForError(text: string, target: McpServerTarget): string {
  const secrets = mcpSecretValues([{ id: '', scope: 'global', command: target.command, args: target.args, ...(target.env ? { env: target.env } : {}) }]);
  let shown = redact(text, secrets) as string;
  const home = homedir();
  if (home) shown = shown.replace(new RegExp(home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), process.platform === 'win32' ? 'gi' : 'g'), '~');
  shown = shown.replace(/\s+/g, ' ').trim();
  return shown.length > STDERR_SHOWN_CHARS ? `…${shown.slice(-STDERR_SHOWN_CHARS)}` : shown;
}

export interface Session {
  /** `requestTimeoutMs`: this request's own limit; by default the one the session was opened with. `signal` (stdio): an
   * abort rejects the request and stops counting it as pending. */
  request(method: string, params?: unknown, requestTimeoutMs?: number, signal?: AbortSignal): Promise<any>;
  /** A JSON-RPC notification: no id, no answer awaited. */
  notify(method: string, params?: unknown): Promise<void>;
  close(): Promise<void>;
  /** False once the session can no longer answer: its process ended, or its pipe or connection broke. */
  alive(): boolean;
  /** The requests still waiting for their answer. */
  pendingRequests(): number;
}

/** The server's own JSON-RPC answer that a request failed: the process that said so is fine, and a kept one stays. */
class McpAnswerError extends Error {}

// Every stdio MCP process still running — a discovery or a call in flight — so the app can stop them when it quits: a
// worker thread's termination does not end the processes it spawned, and a server that ignores its stdin closing (some
// real servers, `npx` wrappers) would outlive the app.
const liveChildren = new Set<ChildProcess>();
const killing = new WeakMap<ChildProcess, Promise<void>>();

/** Kills a process tree once, whoever asks and however many times. Never a process already seen to exit: its PID is
 * free, and the system may have given it to something else. */
function killOnce(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  let kill = killing.get(child);
  if (!kill) {
    kill = killTree(child).catch(() => {});
    killing.set(child, kill);
  }
  return kill;
}

/** Kills every MCP process still running, whole process trees included — worker.mjs's 'shutdown' calls it. */
export async function stopAllMcpServers(): Promise<void> {
  const children = [...liveChildren];
  liveChildren.clear();
  await Promise.all(children.map(killOnce));
}

/** A JSON-RPC 2.0 session over stdio. Short-lived by default — one per discovery, one per call, exactly like
 * mcp_client/adapter.py's own _discover/_invoke; `onEnded` makes it the McpPool's long-lived one, and is told when the
 * process has ended. */
function openStdioSession(target: McpServerTarget, timeoutMs: number, onEnded?: () => void): Session {
  // Throws before anything runs for a command not found or an argument refused: the caller's start fails with it.
  const resolved = resolveStdioCommand(target.command, target.args);
  const child = spawn(resolved.file, resolved.args, {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, ...target.env },
    windowsHide: true,
    windowsVerbatimArguments: resolved.windowsVerbatimArguments,
  });
  liveChildren.add(child);
  child.on('exit', () => liveChildren.delete(child));
  child.on('error', () => liveChildren.delete(child));
  const pending = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  let buffer = '';
  let startupError: Error | null = null;
  let exited = false;
  // Always read: a server that logs must not fill its unread pipe and block. The end is kept to explain an exit.
  let stderrTail = '';
  const stderrDecoder = new StringDecoder('utf8');
  child.stderr.on('data', chunk => { stderrTail = (stderrTail + stderrDecoder.write(chunk)).slice(-STDERR_KEEP_CHARS); });
  const stderrEnded = new Promise<void>(resolve => {
    child.stderr.once('end', resolve);
    child.stderr.once('close', resolve);
    child.stderr.once('error', () => resolve());
  });

  child.stdout.on('data', chunk => {
    buffer += chunk.toString('utf8');
    let index: number;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;
      let message: any;
      try { message = JSON.parse(line); } catch { continue; }
      const waiting = typeof message.id === 'string' && pending.get(message.id);
      if (!waiting) continue;
      pending.delete(message.id);
      if (message.error) waiting.reject(new McpAnswerError(message.error.message || 'Erreur MCP'));
      else waiting.resolve(message.result);
    }
  });
  const fail = (error: Error) => {
    startupError = startupError ?? error;
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  };
  child.on('error', (error: NodeJS.ErrnoException) => fail(error?.code === 'ENOENT' ? new Error(`commande introuvable : ${target.command}`) : error));
  child.on('exit', code => {
    exited = true;
    // The requests still waiting fail with the reason the server gave, once its stderr has been read to the end.
    const timer = new Promise(resolve => setTimeout(resolve, STDERR_GRACE_MS));
    void Promise.race([stderrEnded, timer]).then(() => {
      const why = stderrForError(stderrTail + stderrDecoder.end(), target);
      fail(new Error(`serveur MCP terminé (code ${code})${why ? ` : ${why}` : ''}`));
    });
  });
  // A write to a server that has just died (EPIPE) fails its requests, never raises an uncaught error in the worker;
  // once its exit is seen, the exit's own reason (and stderr) is the one given.
  child.stdin.on('error', () => { if (!exited) fail(new Error('serveur MCP terminé (écriture impossible)')); });
  if (onEnded) {
    child.on('exit', onEnded);
    child.on('error', onEnded);
  }

  function send(message: object): void {
    // Past its exit, nothing is written: a pending request is failed by the exit's reason.
    if (!exited) child.stdin.write(JSON.stringify(message) + '\n');
  }
  function request(method: string, params?: unknown, requestTimeoutMs = timeoutMs, signal?: AbortSignal): Promise<any> {
    if (startupError) return Promise.reject(startupError);
    if (signal?.aborted) return Promise.reject(signal.reason);
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const settle = () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); };
      const onAbort = () => { settle(); pending.delete(id); reject(signal!.reason); };
      const timer = setTimeout(() => { settle(); pending.delete(id); reject(new Error(`délai dépassé (${method})`)); }, requestTimeoutMs);
      signal?.addEventListener('abort', onAbort, { once: true });
      pending.set(id, { resolve: v => { settle(); resolve(v); }, reject: e => { settle(); reject(e); } });
      try { send({ jsonrpc: '2.0', id, method, params }); }
      catch (error: any) { settle(); pending.delete(id); reject(error); }
    });
  }
  async function notify(method: string, params?: unknown): Promise<void> {
    if (startupError) throw startupError;
    send({ jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) });
  }
  async function close() {
    try { child.stdin.end(); } catch { /* already gone */ }
    await killOnce(child);
  }
  return { request, notify, close, alive: () => startupError === null && !exited, pendingRequests: () => pending.size };
}

/** Reads a Streamable-HTTP SSE response body until it finds the JSON-RPC message whose `id`
 * matches the request — the spec allows the server to send other messages first, but the matching
 * response SHOULD eventually arrive on this same stream before it closes. */
async function readSseJsonRpcResponse(response: Response, id: string): Promise<any> {
  if (!response.body) throw new Error('Flux SSE vide');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) throw new Error('Flux SSE terminé sans réponse');
      buffer += decoder.decode(value, { stream: true });
      // SSE allows CRLF, LF or CR line endings, and the official Python SDK (sse-starlette) sends
      // CRLF: normalize to LF so a single '\n\n' search finds every event boundary. A trailing '\r'
      // may be the first half of a CRLF split across two chunks — held back until the next one,
      // or it would become '\n' and its '\n' a second, fake one (a premature event boundary).
      const heldCr = buffer.endsWith('\r');
      buffer = (heldCr ? buffer.slice(0, -1) : buffer).replace(/\r\n?/g, '\n') + (heldCr ? '\r' : '');
      let index: number;
      while ((index = buffer.indexOf('\n\n')) >= 0) {
        const rawEvent = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        const dataLines = rawEvent.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trim());
        if (!dataLines.length) continue;
        let message: any;
        try { message = JSON.parse(dataLines.join('\n')); } catch { continue; }
        if (message?.id === id) return message;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

/** A short-lived MCP "Streamable HTTP" session — same one-shot philosophy as the stdio session
 * above (one per discovery, one per call), but over `fetch` instead of a spawned process. Verified
 * against the official spec (modelcontextprotocol.io/specification/2025-06-18/basic/transports)
 * before implementing: every JSON-RPC message is its own POST, the server may answer with a plain
 * JSON object or an SSE stream (both handled), and a server-assigned `Mcp-Session-Id` is captured
 * from `initialize` and replayed on every later request in the same session. */
function openRemoteSession(target: McpRemoteTarget, timeoutMs: number): Session {
  let sessionId: string | null = null;
  let startupError: Error | null = null;

  const headersNow = (): Record<string, string> => ({
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
    'mcp-protocol-version': PROTOCOL_VERSION,
    ...target.headers,
    ...(sessionId ? { 'mcp-session-id': sessionId } : {}),
  });

  /** One POST, its redirects followed on the server's own origin only: the configured headers (a key, a token) must
   * never reach another origin, so the redirect is refused before anything is sent there. */
  async function post(body: string, signal: AbortSignal): Promise<Response> {
    let url: URL;
    // fetch's own message, which names the URL as written (shown in the Outils tab).
    try { url = new URL(target.url); } catch { throw new TypeError(`Failed to parse URL from ${target.url}`); }
    for (let redirects = 0; ; redirects++) {
      const response = await fetch(url, { method: 'POST', headers: headersNow(), body, signal, redirect: 'manual' });
      const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
      if (location === null) return response;
      await response.body?.cancel().catch(() => {});
      const next = new URL(location, url);
      if (next.origin !== url.origin) throw new Error(`serveur MCP distant : redirection vers une autre origine refusée (${next.origin})`);
      if (redirects >= MAX_REDIRECTS) throw new Error('serveur MCP distant : trop de redirections');
      url = next;
    }
  }

  async function request(method: string, params?: unknown, requestTimeoutMs = timeoutMs): Promise<any> {
    if (startupError) throw startupError;
    const id = randomUUID();
    const controller = new AbortController();
    // The timer must stay armed until the response BODY is fully read, not just until headers
    // arrive: a server that sends 200 + headers promptly but then stalls the body (never finishes
    // an SSE event, dribbles a JSON response) must still be caught by discoveryTimeoutMs/
    // callTimeoutMs. Node's fetch keeps the body stream tied to the same AbortSignal through body
    // consumption, so aborting here still interrupts an in-progress readSseJsonRpcResponse/
    // response.json() — cleared in `finally` so it covers every exit path.
    const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
    const asTimeoutOrError = (error: any) =>
      error?.name === 'AbortError' ? new Error(`délai dépassé (${method})`) : error instanceof Error ? error : new Error(String(error));
    try {
      let response: Response;
      try {
        response = await post(JSON.stringify({ jsonrpc: '2.0', id, method, params }), controller.signal);
      } catch (error: any) {
        const wrapped = asTimeoutOrError(error);
        startupError = startupError ?? wrapped;
        throw wrapped;
      }
      if (!response.ok) {
        const error = new Error(`serveur MCP distant : HTTP ${response.status}`);
        startupError = startupError ?? error;
        throw error;
      }
      const returnedSessionId = response.headers.get('mcp-session-id');
      if (returnedSessionId) sessionId = returnedSessionId;
      const contentType = response.headers.get('content-type') || '';
      let message: any;
      try {
        message = contentType.includes('text/event-stream') ? await readSseJsonRpcResponse(response, id) : await response.json();
      } catch (error: any) {
        const wrapped = asTimeoutOrError(error);
        startupError = startupError ?? wrapped;
        throw wrapped;
      }
      if (message?.error) throw new Error(message.error.message || 'Erreur MCP');
      return message?.result;
    } finally {
      clearTimeout(timer);
    }
  }
  // No persistent connection to tear down over HTTP; an idle session simply expires server-side —
  // matches the stdio session's own "ephemeral, closed right after use" design, just with nothing
  // to actively close on this side.
  async function close() { /* no-op */ }
  /** Answered 202 with no body by the transport. Best effort: a server that answers otherwise, or not at all, is not
   * failed for it — its next request says whether it works (a redirect refused there is refused here too). */
  async function notify(method: string, params?: unknown): Promise<void> {
    if (startupError) throw startupError;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await post(JSON.stringify({ jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) }), controller.signal);
      await response.body?.cancel().catch(() => {});
    } catch { /* see above */ } finally {
      clearTimeout(timer);
    }
  }
  // pendingRequests: only McpPool.discard reads it, and the pool is given stdio servers alone (mcpTools).
  return { request, notify, close, alive: () => startupError === null, pendingRequests: () => 0 };
}

function openSession(target: McpTarget, timeoutMs: number, onEnded?: () => void): Session {
  return isRemoteTarget(target) ? openRemoteSession(target, timeoutMs) : openStdioSession(target, timeoutMs, onEnded);
}

/** `initialize` under the start's own limit, then `notifications/initialized`, which the protocol requires before any
 * other request. */
async function handshake(session: Session, startupTimeoutMs: number): Promise<Session> {
  try {
    await session.request('initialize', { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'openagent', version: '1.0' } }, startupTimeoutMs);
    await session.notify('notifications/initialized');
  } catch (error) {
    await session.close();
    throw error;
  }
  return session;
}

/** A remote server starts no process here: its `initialize` has the request's own limit. */
async function initialize(target: McpTarget, timeoutMs: number, startupTimeoutMs: number): Promise<Session> {
  return handshake(openSession(target, timeoutMs), isRemoteTarget(target) ? timeoutMs : startupTimeoutMs);
}

/** Every page of tools/list, following `nextCursor`, at most MAX_TOOL_PAGES of them: `complete` is false when the list
 * was cut there (or a cursor came back, which would loop). */
async function listTools(session: Session, timeoutMs: number): Promise<{ tools: McpRemoteTool[]; complete: boolean }> {
  const tools: McpRemoteTool[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < MAX_TOOL_PAGES; page++) {
    const result = await session.request('tools/list', cursor === undefined ? {} : { cursor }, timeoutMs);
    if (Array.isArray(result?.tools)) tools.push(...result.tools);
    const next = result?.nextCursor;
    if (typeof next !== 'string' || !next) return { tools, complete: true };
    if (seen.has(next)) return { tools, complete: false };
    seen.add(next);
    cursor = next;
  }
  return { tools, complete: false };
}

/** What makes two kept sessions one: the whole target, env included. Secrets are in it: it is never logged. A stdio
 * server is spawned with nothing else of a project's (no cwd of its own), so an identical target is an identical process. */
export const mcpTargetKey = (target: McpTarget): string => JSON.stringify(target);

interface KeptSession {
  target: McpTarget;
  session: Session;
  ready: Promise<Session>;
  idle: NodeJS.Timeout;
}

/** One live session per target, kept between turns and calls (lever mcpKeepAlive). Its processes are also in
 * liveChildren, so stopAllMcpServers reaches them. */
export class McpPool {
  private readonly idleMs: number;
  private readonly kept = new Map<string, KeptSession>();
  /** The targets opened and not closed by closeWhere since. */
  private readonly known = new Map<string, McpTarget>();
  /** Closed by closeWhere (removed, changed, no longer trusted): a turn still holding the tools must not start it again. */
  private readonly retired = new Set<string>();
  private closing = false;

  constructor({ idleMs = 600_000 }: { idleMs?: number } = {}) {
    this.idleMs = idleMs;
  }

  /** The live session of this exact target, opened and initialised once; a dead one is reopened. For a discovery: it
   * follows the current configuration, so it may bring back a target closeWhere retired. A server still starting is
   * waited for under its start's own limit (`startupTimeoutMs`, from the first caller), never a discovery's shorter one:
   * a turn after turn does not kill a server whose first start is slow. */
  async session(target: McpTarget, timeoutMs: number, startupTimeoutMs = STARTUP_TIMEOUT_MS): Promise<Session> {
    const key = mcpTargetKey(target);
    this.retired.delete(key);
    return this.live(key, target, timeoutMs, startupTimeoutMs);
  }

  /** The same for a tool call, from tools a discovery gave earlier: refused if the server has been retired since. */
  async sessionForCall(target: McpTarget, timeoutMs: number, startupTimeoutMs = STARTUP_TIMEOUT_MS): Promise<Session> {
    const key = mcpTargetKey(target);
    if (this.retired.has(key)) throw new Error('serveur MCP arrêté (retiré, configuration changée ou projet non approuvé)');
    return this.live(key, target, timeoutMs, startupTimeoutMs);
  }

  /** Synchronous up to the map insert: concurrent callers for a target share one process, its promise. */
  private live(key: string, target: McpTarget, timeoutMs: number, startupTimeoutMs: number): Promise<Session> {
    if (this.closing) return Promise.reject(new Error('application en cours de fermeture'));
    const current = this.kept.get(key);
    if (current?.session.alive()) {
      current.idle.refresh();
      return current.ready;
    }
    if (current) void this.drop(key, current);
    this.known.set(key, target);
    // Seen to exit, it leaves the pool at once: no entry waits 10 min holding a PID the system may reuse.
    const session = openSession(target, timeoutMs, () => void this.drop(key, entry));
    const entry: KeptSession = {
      target, session, ready: handshake(session, startupTimeoutMs),
      // unref: an unused session's timer never keeps the worker alive.
      idle: setTimeout(() => void this.drop(key, entry), this.idleMs).unref(),
    };
    // A failed start is not kept: the next caller tries again.
    entry.ready = entry.ready.catch(error => { void this.drop(key, entry); throw error; });
    this.kept.set(key, entry);
    return entry.ready;
  }

  private async drop(key: string, entry: KeptSession): Promise<void> {
    clearTimeout(entry.idle);
    if (this.kept.get(key) === entry) this.kept.delete(key);
    await entry.session.close();
  }

  /** After a call stopped or timed out, or a discovery with no answer: ends this session if it is still the target's
   * and nothing else is waiting on it. Folders share a server: one's Stop must not end another's call. */
  async discard(target: McpTarget, session: Session): Promise<void> {
    const key = mcpTargetKey(target);
    const entry = this.kept.get(key);
    if (entry?.session === session && session.pendingRequests() === 0) await this.drop(key, entry);
  }

  async closeWhere(predicate: (target: McpTarget) => boolean): Promise<void> {
    const closing: Promise<void>[] = [];
    for (const [key, target] of this.known) {
      if (!predicate(target)) continue;
      this.known.delete(key);
      this.retired.add(key);
      const entry = this.kept.get(key);
      if (entry) closing.push(this.drop(key, entry));
    }
    await Promise.all(closing);
  }

  /** Ends every session; none opens afterwards. */
  async closeAll(): Promise<void> {
    this.closing = true;
    await this.closeWhere(() => true);
  }
}

interface McpRemoteTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

/** One configured server's discovery: the tools it exposed, or why it failed (the bare reason — the caller knows
 * which server it is). worker.mjs remembers it for the Outils tab, which never starts a server itself (parity row 33). */
export interface McpServerOutcome {
  target: McpTarget;
  tools: AgentTool[] | null;
  error: string | null;
}

/** Discovers every configured server's tools in parallel, isolating a broken/slow/crashing server
 * from the rest — one bad entry in the MCP config must never keep the others from loading, the
 * same isolation agent.py's own try/except-per-server already had. Works identically for stdio and
 * remote (sse/http) targets. `servers` holds one outcome per target, in `targets` order; a server's
 * `tools` are the very objects listed in `tools`. With `pool`, a stdio server is discovered and called on its kept
 * session and nothing is closed here; a remote one has no process to keep and goes on as without a pool. */
export async function mcpTools(
  targets: McpTarget[],
  options: { discoveryTimeoutMs?: number; startupTimeoutMs?: number; callTimeoutMs?: number; pool?: McpPool } = {},
): Promise<{ tools: AgentTool[]; errors: string[]; servers: McpServerOutcome[] }> {
  const discoveryTimeoutMs = options.discoveryTimeoutMs ?? DISCOVERY_TIMEOUT_MS;
  const startupTimeoutMs = options.startupTimeoutMs ?? STARTUP_TIMEOUT_MS;
  const callTimeoutMs = options.callTimeoutMs ?? CALL_TIMEOUT_MS;
  const errors: string[] = [];
  const servers = await Promise.all(targets.map(async (target): Promise<McpServerOutcome> => {
    const failed = (reason: string, label = targetLabel(target)) => {
      errors.push(`MCP ${label}: ${reason}`);
      return { target, tools: null, error: reason };
    };
    const missing = isRemoteTarget(target) ? !target.url?.trim() : !target.command?.trim();
    if (missing) return failed(`${isRemoteTarget(target) ? 'URL' : 'commande'} absente`, '');
    const pool = isRemoteTarget(target) ? undefined : options.pool;
    for (let retry = pool !== undefined; ; retry = false) {
      let session: Session;
      try {
        session = pool ? await pool.session(target, discoveryTimeoutMs, startupTimeoutMs) : await initialize(target, discoveryTimeoutMs, startupTimeoutMs);
      } catch (error) {
        return failed(error instanceof Error ? error.message : String(error));
      }
      try {
        const { tools: remote, complete } = await listTools(session, discoveryTimeoutMs);
        // Cut short, the tools read so far are still offered: the server works, its list is only partial.
        if (!complete) errors.push(`MCP ${targetLabel(target)}: liste d’outils incomplète (arrêtée après ${MAX_TOOL_PAGES} pages)`);
        const named = remote.filter(t => typeof t?.name === 'string' && t.name);
        return { target, tools: named.map(t => toAgentTool(target, t, callTimeoutMs, startupTimeoutMs, pool)), error: null };
      } catch (error) {
        if (pool && !(error instanceof McpAnswerError)) {
          const died = !session.alive();
          await pool.discard(target, session);
          // Dead before its death was seen here: one new process. One that is alive and silent is not started again.
          if (retry && died) continue;
        }
        return failed(error instanceof Error ? error.message : String(error));
      } finally {
        if (!pool) await session.close();
      }
    }
  }));
  return { tools: servers.flatMap(server => server.tools ?? []), errors, servers };
}

/** How many bytes a base64 text holds. */
function base64Bytes(data: unknown): number {
  if (typeof data !== 'string') return 0;
  const clean = data.replace(/\s+/g, '');
  return Math.max(0, Math.floor(clean.length * 3 / 4) - (clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0));
}

/** One content block of a tool result as the model reads it: text as it is, anything binary as one short line — never
 * its base64, which would fill the context with what a text model cannot read. */
function describeContent(part: any): string {
  if (typeof part?.text === 'string') return part.text;
  const type = typeof part?.type === 'string' ? part.type : 'inconnu';
  if (type === 'image' || type === 'audio') {
    return `[${type} ${typeof part.mimeType === 'string' ? part.mimeType : 'de type inconnu'}, ${base64Bytes(part.data)} octets, non affichable]`;
  }
  if (type === 'resource') {
    const resource = part.resource ?? {};
    if (typeof resource.text === 'string') return resource.text;
    const what = [resource.mimeType, resource.uri].filter(value => typeof value === 'string' && value).join(' ');
    return `[ressource${what ? ` ${what}` : ''}, ${base64Bytes(resource.blob)} octets, non affichable]`;
  }
  if (type === 'resource_link' && typeof part.uri === 'string') return `[lien de ressource ${part.uri}]`;
  const json = JSON.stringify(part) ?? '';
  return json.length <= 1000 ? json : `[contenu ${type} non affichable, ${json.length} caractères]`;
}

function toAgentTool(target: McpTarget, remote: McpRemoteTool, callTimeoutMs: number, startupTimeoutMs: number, pool?: McpPool): AgentTool {
  const name = `mcp_${remote.name}`;
  const parameters = remote.inputSchema && typeof remote.inputSchema === 'object'
    ? remote.inputSchema
    : { type: 'object', properties: {} };
  return {
    name,
    description: remote.description || `Outil MCP ${remote.name}`,
    category: 'extension',
    parameters,
    validate(args) {
      object(args);
      if (JSON.stringify(args).length > MAX_ARGS_BYTES) throw new Error('Arguments trop volumineux');
      // Structural validation beyond "is an object" is left to the MCP server itself: its
      // inputSchema is arbitrary JSON Schema, and this app has no general-purpose JSON-Schema
      // validator — a bad call fails clearly with the server's own error instead of ours.
    },
    async execute(args, signal) {
      const session = pool ? await pool.sessionForCall(target, callTimeoutMs, startupTimeoutMs) : await initialize(target, callTimeoutMs, startupTimeoutMs);
      try {
        const aborted = new Promise<never>((_, reject) => {
          if (signal.aborted) { reject(signal.reason); return; }
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        });
        const result: any = await Promise.race([session.request('tools/call', { name: remote.name, arguments: args }, callTimeoutMs, pool ? signal : undefined), aborted]);
        const content = result?.content;
        const text = Array.isArray(content)
          ? content.map(describeContent).join('\n')
          : typeof content === 'string' ? content : JSON.stringify(content ?? result ?? {});
        // The tool's own « this failed » (isError): an error of the tool, given to the model as one (« Erreur : … »).
        // The server answered: like its JSON-RPC error, it says nothing against the process, which stays.
        if (result?.isError === true) throw new McpAnswerError(text || 'l’outil MCP a signalé une erreur sans message');
        return text || 'OK (pas de sortie)';
      } catch (error) {
        // A call stopped or timed out ends its process, as it does without a pool, unless another request shares it:
        // the server must not go on working for nobody. The server's own « this call failed » leaves it running.
        if (pool && !(error instanceof McpAnswerError)) await pool.discard(target, session);
        throw error;
      } finally {
        if (!pool) await session.close();
      }
    },
  };
}
