// The local llama-server that runs the perception model (perception, Task 7).
//
// Loopback only (`--host 127.0.0.1`), a free port read just before the launch, the web interface off, one slot, and a
// key drawn for each launch (32 random bytes in hex) passed in the LLAMA_API_KEY variable — never in an argument and
// never in a log line ([masqué]). Every wait is bounded: the load (LOAD_TOO_LONG), each answer (ANSWER_TOO_LONG).
// Every way out — stop(), the caller's signal, a timeout, the program exiting — kills the process tree and, once it is
// seen gone, clears the record (core/perception-orphans.cjs) that lets the next start kill a server a crash left behind.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { clearServerRecord, recordServer } from './perception-orphans.cjs';
import type { ServerLaunch } from './perception-runtime.mts';
import { killTree } from './process.mts';

export const PERCEPTION_LOAD_TIMEOUT_MS = 240_000;
export const PERCEPTION_ANSWER_TIMEOUT_MS = 120_000;

export const SERVER_EXITED = 'Le programme de perception s’est arrêté pendant son chargement.';
export const LOAD_TOO_LONG = 'Le modèle de perception a mis trop de temps à se charger : il a été arrêté.';
export const ANSWER_TOO_LONG = 'Le modèle de perception a mis trop de temps à répondre : il a été arrêté.';
export const ANSWER_FAILED = 'Le modèle de perception n’a pas donné de réponse lisible.';

const HEALTH_INTERVAL_MS = 250;
const HEALTH_REQUEST_MS = 2_000;
const PORT_ATTEMPTS = 3;
const LOG_LINE_MAX = 500;
const LOG_LINES_PER_LAUNCH = 200;
const MASK = '[masqué]';
/** After 'exit', how long to wait for the pipes to close (their last lines) before deciding. */
const CLOSE_GRACE_MS = 1_000;
/** After killTree, how long stop() waits to see the process exit. */
const EXIT_WAIT_MS = 5_000;

export function serverArgs(p: { model: string; mmproj: string; port: number; imageTokens: number }): string[] {
  return [
    '-m', p.model, '--mmproj', p.mmproj, '-c', '12288', '-b', '4096', '-ub', '4096',
    '--image-min-tokens', String(p.imageTokens), '--image-max-tokens', String(p.imageTokens),
    '--host', '127.0.0.1', '--port', String(p.port), '--no-webui', '-np', '1',
  ];
}

/** A copy of `base` without any variable whose name starts with LLAMA_ (case ignored), then LLAMA_API_KEY = key. */
export function serverEnv(base: NodeJS.ProcessEnv, key: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(base)) if (!name.toUpperCase().startsWith('LLAMA_')) env[name] = value;
  env.LLAMA_API_KEY = key;
  return env;
}

export interface StartOptions {
  launch: ServerLaunch; model: string; mmproj: string; imageTokens: number; recordFile: string;
  onLog?(line: string): void; loadTimeoutMs?: number; answerTimeoutMs?: number;
}

/** Every server started and not yet stopped, starting ones included: stopAllPerceptionServers() ends them. */
const live = new Set<PerceptionServer>();

export async function stopAllPerceptionServers(): Promise<void> {
  await Promise.allSettled([...live].map(entry => entry.stop()));
}

function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen({ host: '127.0.0.1', port: 0 }, () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => (port ? resolvePort(port) : reject(new Error('no free port'))));
    });
  });
}

const running = (child: ChildProcess) => child.exitCode === null && child.signalCode === null;
const delay = (ms: number) => new Promise(done => setTimeout(done, ms));
/** `promise`, waited for at most `ms` (its outcome then ignored); the timer never outlives the wait. */
async function within(promise: Promise<unknown>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([promise.catch(() => undefined), new Promise(done => { timer = setTimeout(done, ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

/** The output of one launch, line by line: masked, cut to 500 characters, at most 200 lines to onLog. */
class LaunchLog {
  sawBind = false;
  private sent = 0;
  private partial = { stdout: '', stderr: '' };
  private readonly key: string;
  private readonly onLog?: (line: string) => void;
  constructor(key: string, onLog?: (line: string) => void) {
    this.key = key;
    this.onLog = onLog;
  }

  feed(stream: 'stdout' | 'stderr', chunk: Buffer): void {
    const lines = (this.partial[stream] + chunk.toString('utf8')).split(/\r?\n/);
    this.partial[stream] = lines.pop() ?? '';
    // A line never ends: keep the buffer bounded (the key is 64 characters, so a cut cannot hide it past here).
    if (this.partial[stream].length > 64 * 1024) { lines.push(this.partial[stream]); this.partial[stream] = ''; }
    for (const line of lines) this.line(line);
  }

  /** A line of the wrapper's own about this launch (a failed spawn's error), masked and cut like the program's. */
  note(text: string): void { for (const line of text.split(/\r?\n/)) this.line(line); }

  flush(): void {
    for (const stream of ['stdout', 'stderr'] as const) {
      if (this.partial[stream]) this.line(this.partial[stream]);
      this.partial[stream] = '';
    }
  }

  private line(raw: string): void {
    if (!raw.trim()) return;
    if (/bind/i.test(raw)) this.sawBind = true;
    const line = raw.split(this.key).join(MASK).slice(0, LOG_LINE_MAX);
    if (this.sent >= LOG_LINES_PER_LAUNCH) return;
    this.sent += 1;
    try { this.onLog?.(line); } catch { /* a log sink never breaks the server */ }
  }
}

class BindFailed extends Error {}

export class PerceptionServer {
  private stopping: Promise<void> | null = null;
  private readonly exited: Promise<void>;
  private readonly child: ChildProcess;
  private readonly port: number;
  private readonly key: string;
  private readonly recordFile: string;
  private readonly answerTimeoutMs: number;

  private constructor(child: ChildProcess, port: number, key: string, recordFile: string, answerTimeoutMs: number) {
    this.child = child;
    this.port = port;
    this.key = key;
    this.recordFile = recordFile;
    this.answerTimeoutMs = answerTimeoutMs;
    this.exited = running(child) ? new Promise(done => child.once('exit', () => done())) : Promise.resolve();
  }

  get pid(): number { return this.child.pid ?? 0; }

  /** False once it was stopped (stop(), an answer past its delay, the caller's signal) or once the program exited:
   * such a server answers nothing more, a caller starts another. */
  get running(): boolean { return this.stopping === null && running(this.child); }

  static async start(options: StartOptions, signal?: AbortSignal): Promise<PerceptionServer> {
    signal?.throwIfAborted();
    const key = randomBytes(32).toString('hex');
    for (let attempt = 1; ; attempt += 1) {
      const port = await freePort();
      signal?.throwIfAborted();
      try {
        return await PerceptionServer.launch(options, key, port, signal);
      } catch (error) {
        if (error instanceof BindFailed) {
          if (attempt < PORT_ATTEMPTS) continue;
          throw new Error(error.message);
        }
        throw error;
      }
    }
  }

  /** One launch on `port`: resolves once /health says 200; on any failure the tree is gone and the record cleared. */
  private static async launch(options: StartOptions, key: string, port: number, signal?: AbortSignal): Promise<PerceptionServer> {
    const { launch, recordFile } = options;
    const loadTimeoutMs = options.loadTimeoutMs ?? PERCEPTION_LOAD_TIMEOUT_MS;
    const args = [...launch.args, ...serverArgs({ model: options.model, mmproj: options.mmproj, port, imageTokens: options.imageTokens })];
    const child = spawn(launch.command, args, {
      cwd: launch.cwd, env: serverEnv(process.env, key), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      // Elsewhere than Windows, its own process group so that killTree reaches what it starts.
      detached: process.platform !== 'win32',
    });
    const server = new PerceptionServer(child, port, key, recordFile, options.answerTimeoutMs ?? PERCEPTION_ANSWER_TIMEOUT_MS);
    const log = new LaunchLog(key, options.onLog);
    child.stdout!.on('data', (chunk: Buffer) => log.feed('stdout', chunk));
    child.stderr!.on('data', (chunk: Buffer) => log.feed('stderr', chunk));

    // Exit (or a failed spawn), once the pipes have given their last lines.
    const failure: { error?: Error } = {};
    const gone = new Promise<void>(done => {
      let timer: NodeJS.Timeout | undefined;
      const end = () => { clearTimeout(timer); log.flush(); done(); };
      child.once('error', error => { failure.error = error; end(); });
      child.once('exit', () => { timer = setTimeout(end, CLOSE_GRACE_MS); });
      child.once('close', end);
    });
    live.add(server);

    const controller = new AbortController(); // ends the health polling, whatever ends the wait
    let deadline: NodeJS.Timeout | undefined;
    let onAbort: (() => void) | undefined;
    try {
      if (child.pid) await recordServer(recordFile, { pid: child.pid, exe: resolve(launch.command), startedAt: Date.now() });
      const outcome = await new Promise<'healthy' | 'exited' | 'timeout' | 'aborted'>(settle => {
        deadline = setTimeout(() => settle('timeout'), loadTimeoutMs);
        onAbort = () => settle('aborted');
        if (signal?.aborted) settle('aborted'); else signal?.addEventListener('abort', onAbort, { once: true });
        gone.then(() => settle('exited'));
        void server.pollHealth(controller.signal).then(ok => { if (ok) settle('healthy'); });
      });
      if (outcome === 'healthy') {
        if (server.stopping) throw new Error(SERVER_EXITED); // stopped (stopAllPerceptionServers) while loading
        return server;
      }
      if (outcome === 'aborted') throw signal!.reason;
      if (outcome === 'timeout') throw new Error(LOAD_TOO_LONG);
      // The program's last lines and a failed spawn's error may hold the user's paths: they go to the turn log (onLog)
      // only. The message becomes a report's text — saved in the conversation, exported, sent to the chat model — and
      // keeps a plain reason.
      if (failure.error) log.note(failure.error.message);
      throw log.sawBind && !server.stopping ? new BindFailed(SERVER_EXITED) : new Error(SERVER_EXITED);
    } catch (error) {
      await server.stop();
      throw error;
    } finally {
      clearTimeout(deadline);
      controller.abort();
      if (onAbort) signal?.removeEventListener('abort', onAbort);
    }
  }

  /** GET /health every 250 ms with the key until 200 (true), or until `stop` aborts (false). */
  private async pollHealth(stop: AbortSignal): Promise<boolean> {
    while (!stop.aborted) {
      try {
        const response = await fetch(`http://127.0.0.1:${this.port}/health`, {
          headers: { authorization: `Bearer ${this.key}` },
          signal: AbortSignal.any([stop, AbortSignal.timeout(HEALTH_REQUEST_MS)]),
        });
        await response.arrayBuffer().catch(() => {});
        if (response.status === 200) return true;
      } catch { /* not listening yet, or the request was cut */ }
      if (stop.aborted) break;
      await delay(HEALTH_INTERVAL_MS);
    }
    return false;
  }

  /**
   * POST /v1/chat/completions with `body` as is. A status other than 200 or an unreadable answer → ANSWER_FAILED.
   * Past the answer delay → ANSWER_TOO_LONG, and the server is stopped (a generation that never ends would keep
   * the GPU busy and the only slot taken). The caller's signal stops it too, and rejects with the signal's reason.
   */
  async ask(body: Record<string, unknown>, signal?: AbortSignal): Promise<{ content: string; finish: string | null }> {
    signal?.throwIfAborted();
    if (this.stopping) throw new Error(`${ANSWER_FAILED} (programme arrêté)`);
    const timeout = AbortSignal.timeout(this.answerTimeoutMs);
    const signals = signal ? [signal, timeout] : [timeout];
    let response: Response;
    let text: string;
    try {
      response = await fetch(`http://127.0.0.1:${this.port}/v1/chat/completions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${this.key}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.any(signals),
      });
      text = await response.text();
    } catch (error) {
      if (signal?.aborted) { await this.stop(); throw signal.reason; }
      if (timeout.aborted) { await this.stop(); throw new Error(ANSWER_TOO_LONG); }
      throw new Error(`${ANSWER_FAILED} (${error instanceof Error ? error.message : String(error)})`.split(this.key).join(MASK));
    }
    if (response.status !== 200) throw new Error(`${ANSWER_FAILED} (statut ${response.status})`);
    let value: any;
    try { value = JSON.parse(text); } catch { throw new Error(`${ANSWER_FAILED} (JSON illisible)`); }
    const choice = Array.isArray(value?.choices) ? value.choices[0] : undefined;
    const content = choice?.message?.content;
    if (typeof content !== 'string') throw new Error(`${ANSWER_FAILED} (aucun texte)`);
    return { content, finish: typeof choice.finish_reason === 'string' ? choice.finish_reason : null };
  }

  /** Idempotent: the process tree killed (only while it still runs: a dead pid may be reused), the record cleared once
   * the process is seen gone. One that outlives its kill keeps its record: the next start (or main, at the worker's
   * end) kills it from there (core/perception-orphans.cjs). Every wait is bounded, taskkill's included. */
  stop(): Promise<void> {
    this.stopping ??= (async () => {
      try {
        if (running(this.child)) {
          await within(killTree(this.child), EXIT_WAIT_MS);
          await within(this.exited, EXIT_WAIT_MS);
        }
        if (!this.child.pid) return;
        if (running(this.child)) {
          console.warn(`[perception] le serveur de perception ${this.child.pid} ne s’est pas arrêté : son enregistrement est gardé pour le prochain démarrage`);
          return;
        }
        await clearServerRecord(this.recordFile, this.child.pid).catch(() => {});
      } finally {
        live.delete(this);
      }
    })();
    return this.stopping;
  }
}
