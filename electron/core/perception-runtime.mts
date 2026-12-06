// The pinned llama.cpp program of the perception feature (Task 4): downloaded on click, resumable, verified, extracted
// safely, removable. The same care as the CUDA pack (cuda-pack.mts), for a single zip archive:
//   <dataHome>/perception/runtime/download/<fileName>.part   the download, resumed with Range from its size
//   <dataHome>/perception/runtime/.staging-<uuid>/            the working folder of one install
//   <dataHome>/perception/runtime/current/                    the program + LICENSE-llama.cpp.txt + runtime.json
//
// Nothing extracted is executed or reported installed before every check has passed: the archive's size and SHA-256
// equal the pinned ones, the hardened zip reader extracted exactly the pinned totals with llama-server.exe among them,
// and runtime.json (written last) names the expected build. A wrong fingerprint is the only thing that deletes the
// .part; an interrupted or cancelled download keeps it for the next attempt.
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, open, readdir, readFile, rename, rm, unlink, writeFile, type FileHandle } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { checkTestBaseUrl, freeBytes, renameWithRetry } from './cuda-pack.mts';
import { FFMPEG_FOLDER, FFMPEG_LICENSE_NOTICE, FFMPEG_RUNTIME, LLAMA_CPP_LICENSE, PERCEPTION_RUNTIME, type RuntimeAsset } from './perception-catalogue.mts';
import { formatBytes } from './units.mts';
import { extractZip, ZIP_CORRUPT } from './zip-reader.mts';

export type RuntimeState = 'absent' | 'installed' | 'outdated';
export interface RuntimeStatus { state: RuntimeState; installedBuild: string | null; expectedBuild: string; downloadBytes: number; licence: string }
/** The two programs this class installs: where it lives on disk, which file starts it, which licence text goes beside it. */
export interface ProgramSpec { dir: string; exe: string; licenseFile: string; licenseText: string; asset: RuntimeAsset }
export const LLAMA_PROGRAM: ProgramSpec = { dir: 'runtime', exe: 'llama-server.exe', licenseFile: 'LICENSE-llama.cpp.txt', licenseText: LLAMA_CPP_LICENSE, asset: PERCEPTION_RUNTIME };
export const FFMPEG_PROGRAM: ProgramSpec = { dir: 'media', exe: FFMPEG_FOLDER + '/bin/ffmpeg.exe', licenseFile: 'LICENSE-ffmpeg.txt', licenseText: FFMPEG_LICENSE_NOTICE, asset: FFMPEG_RUNTIME };
export interface ServerLaunch { command: string; args: string[]; cwd: string }

export const RUNTIME_BUSY = 'Une installation du programme de perception est déjà en cours.';
export const RUNTIME_CORRUPT = 'Programme de perception téléchargé altéré ou incomplet : rien n’a été installé.';
export const RUNTIME_URL_REFUSED = 'Adresse de téléchargement du programme de perception refusée : seules les adresses https de github.com et *.githubusercontent.com sont acceptées.';
export const RUNTIME_DISK = (required: number, free: number): string =>
  `Espace disque insuffisant pour le programme de perception : il faut ${formatBytes(required)} libres, il en reste ${formatBytes(free)}.`;
export const RUNTIME_MARGIN_BYTES = 268_435_456;

const RUNTIME_IN_USE = 'Le programme de perception précédent est encore utilisé : redémarre l’app puis relance l’installation.';
const runtimeStalled = (idleMs: number) =>
  `Téléchargement du programme de perception interrompu : aucune donnée reçue depuis ${String(idleMs / 1000).replace('.', ',')} s. Il reprendra où il s’est arrêté.`;
const runtimeHttp = (status: number) => `Téléchargement du programme de perception impossible : HTTP ${status}.`;

const IDLE_TIMEOUT_MS = 60_000;
const MAX_REDIRECTS = 5;
const MARKER = 'runtime.json';
const FILE_NAME = /^[A-Za-z0-9_+-][A-Za-z0-9._+-]{0,199}$/;

interface RuntimeMarker { build: string; sha256: string; installedAt: string }

const errorCode = (error: unknown) => (error as NodeJS.ErrnoException | null)?.code;
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** The only hosts the program may come from: https, github.com or a *.githubusercontent.com host, default port, no credentials. */
export function allowedRuntimeUrl(url: string): boolean {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return false; }
  if (parsed.protocol !== 'https:' || parsed.port !== '' || parsed.username !== '' || parsed.password !== '') return false;
  const host = parsed.hostname.toLowerCase();
  return host === 'github.com' || (host.endsWith('.githubusercontent.com') && host.length > '.githubusercontent.com'.length);
}

function abortError(): Error {
  return new DOMException('Téléchargement du programme de perception annulé.', 'AbortError');
}

function checkAsset(asset: RuntimeAsset): void {
  const ok = typeof asset.build === 'string' && asset.build !== '' && FILE_NAME.test(asset.fileName)
    && isCount(asset.size) && asset.size > 0 && isCount(asset.files) && isCount(asset.extractedBytes)
    && /^[0-9a-f]{64}$/.test(asset.sha256);
  if (!ok) throw new Error(RUNTIME_CORRUPT);
}

async function exists(path: string): Promise<boolean> {
  try { await lstat(path); return true; } catch { return false; }
}

async function sha256Of(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

export class PerceptionRuntime {
  private readonly dataHome: string;
  private readonly asset: RuntimeAsset;
  private readonly program: ProgramSpec;
  private readonly sourceUrl: string;
  private readonly seam: boolean;
  private readonly free: (dir: string) => Promise<number>;
  private readonly idleTimeoutMs: number;
  /**
   * The one operation that may change the runtime folder now: an install, an uninstall or the start-up cleanup. Taken
   * before the first await and held to the end, so a removal never runs beside an install (it could delete its
   * staging folder, its .part, or the program it just installed).
   */
  private task: 'install' | 'uninstall' | 'cleanup' | null = null;

  constructor(options: { dataHome: string; program?: ProgramSpec; asset?: RuntimeAsset; baseUrl?: string; freeBytes?: (dir: string) => Promise<number>; idleTimeoutMs?: number }) {
    this.dataHome = options.dataHome;
    this.program = options.program ?? LLAMA_PROGRAM;
    this.asset = options.asset ?? this.program.asset;
    checkAsset(this.asset);
    if (options.baseUrl !== undefined) {
      // The test seam: loopback http only, refused at once otherwise.
      try { checkTestBaseUrl(options.baseUrl); } catch { throw new Error(RUNTIME_URL_REFUSED); }
      this.sourceUrl = `${options.baseUrl.replace(/\/+$/, '')}/${this.asset.fileName}`;
      this.seam = true;
    } else {
      this.sourceUrl = this.asset.url;
      this.seam = false;
    }
    this.free = options.freeBytes ?? freeBytes;
    this.idleTimeoutMs = options.idleTimeoutMs ?? IDLE_TIMEOUT_MS;
  }

  get installing(): boolean { return this.task === 'install'; }

  private get perceptionDir(): string { return join(this.dataHome, 'perception'); }
  private get base(): string { return join(this.perceptionDir, this.program.dir); }
  private get current(): string { return join(this.base, 'current'); }
  private get downloadDir(): string { return join(this.base, 'download'); }
  private get partPath(): string { return join(this.downloadDir, `${this.asset.fileName}.part`); }

  /**
   * Every folder on the way (perception, runtime, and download when asked) must be a real directory: a link or
   * junction would make the removals below run outside the data home. Missing: created when `create`, else 'absent'.
   */
  private async checkDirs(create: boolean, withDownload = false): Promise<'ok' | 'absent'> {
    const chain = withDownload ? [this.perceptionDir, this.base, this.downloadDir] : [this.perceptionDir, this.base];
    for (const dir of chain) {
      for (;;) {
        try {
          const info = await lstat(dir);
          if (info.isSymbolicLink() || !info.isDirectory()) throw new Error(`Dossier du programme de perception refusé : ${dir} doit être un vrai dossier, sans lien ni jonction.`);
          break;
        } catch (error) {
          if (errorCode(error) !== 'ENOENT') throw error;
        }
        if (!create) return 'absent';
        await mkdir(this.dataHome, { recursive: true });
        // Non-recursive: an entry made meanwhile is lstat-checked by the next turn, never trusted.
        try { await mkdir(dir); } catch (error) { if (errorCode(error) !== 'EEXIST') throw error; }
      }
    }
    return 'ok';
  }

  /** current/runtime.json, read only through real directories, with whether llama-server.exe is a file beside it. */
  private async installed(): Promise<{ marker: RuntimeMarker; server: boolean } | null> {
    try {
      if ((await this.checkDirs(false)) !== 'ok') return null;
      const info = await lstat(this.current);
      if (info.isSymbolicLink() || !info.isDirectory()) return null;
    } catch {
      return null;
    }
    let marker: Partial<RuntimeMarker> | null;
    try { marker = JSON.parse(await readFile(join(this.current, MARKER), 'utf8')) as Partial<RuntimeMarker> | null; } catch { return null; }
    if (!marker || typeof marker.build !== 'string') return null;
    let server = false;
    try { server = (await lstat(join(this.current, this.program.exe))).isFile(); } catch { server = false; }
    return { marker: marker as RuntimeMarker, server };
  }

  async status(): Promise<RuntimeStatus> {
    const base = { expectedBuild: this.asset.build, downloadBytes: this.asset.size, licence: this.program.licenseText };
    const found = await this.installed();
    if (found && found.marker.build !== this.asset.build) return { state: 'outdated', installedBuild: found.marker.build, ...base };
    if (found && found.server) return { state: 'installed', installedBuild: found.marker.build, ...base };
    return { state: 'absent', installedBuild: null, ...base };
  }

  /** How to start the server: only when the expected build is installed. Nothing is run here. */
  /** ffprobe.exe beside ffmpeg.exe, only when the program is installed. */
  async probePath(): Promise<string | null> {
    if ((await this.status()).state !== 'installed') return null;
    return join(dirname(join(this.current, this.program.exe)), 'ffprobe.exe');
  }

  async launch(): Promise<ServerLaunch | null> {
    if ((await this.status()).state !== 'installed') return null;
    return { command: join(this.current, this.program.exe), args: [], cwd: dirname(join(this.current, this.program.exe)) };
  }

  async install(options: { signal?: AbortSignal; onProgress?(received: number, total: number): void } = {}): Promise<RuntimeStatus> {
    if (this.task !== null) throw new Error(RUNTIME_BUSY);
    this.task = 'install';                              // reserved before the first await
    try {
      await this.installOnce(options);
    } finally {
      this.task = null;
    }
    return this.status();
  }

  private async installOnce({ signal, onProgress }: { signal?: AbortSignal; onProgress?(received: number, total: number): void }): Promise<void> {
    if (signal?.aborted) throw abortError();
    if (!this.seam && !allowedRuntimeUrl(this.sourceUrl)) throw new Error(RUNTIME_URL_REFUSED);
    await this.checkDirs(true, true);
    const required = this.asset.size + this.asset.extractedBytes + RUNTIME_MARGIN_BYTES;
    const free = await this.free(this.base);
    if (free < required) throw new Error(RUNTIME_DISK(required, free));

    try {
      await this.download(signal, onProgress);
    } catch (error) {
      if (signal?.aborted) throw abortError();
      throw error;
    }
    // The archive must be the pinned one, byte for byte; only a wrong fingerprint deletes the .part.
    const part = await lstat(this.partPath);
    if (part.size !== this.asset.size || (await sha256Of(this.partPath)) !== this.asset.sha256) {
      await rm(this.partPath, { force: true, maxRetries: 3 }).catch(() => {});
      throw new Error(RUNTIME_CORRUPT);
    }
    if (signal?.aborted) throw abortError();

    const staging = join(this.base, `.staging-${randomUUID()}`);
    await mkdir(staging);
    try {
      const limits = { maxFiles: this.asset.files, maxBytes: this.asset.extractedBytes, maxEntryBytes: this.asset.extractedBytes };
      let result: { files: number; bytes: number; names: string[] };
      try {
        result = await extractZip(this.partPath, staging, limits, signal);
      } catch (error) {
        if (error instanceof Error && error.message === ZIP_CORRUPT) throw new Error(RUNTIME_CORRUPT);
        throw error;
      }
      if (result.files !== this.asset.files || result.bytes !== this.asset.extractedBytes || !result.names.includes(this.program.exe)) throw new Error(RUNTIME_CORRUPT);
      if (!(await lstat(join(staging, this.program.exe))).isFile()) throw new Error(RUNTIME_CORRUPT);
      // 'wx': an archive that brings its own licence file or marker (any case) cannot stand in for ours.
      try {
        await writeFile(join(staging, this.program.licenseFile), this.program.licenseText, { flag: 'wx' });
        const marker: RuntimeMarker = { build: this.asset.build, sha256: this.asset.sha256, installedAt: new Date().toISOString() };
        await writeFile(join(staging, MARKER), JSON.stringify(marker, null, 2) + '\n', { flag: 'wx' });
      } catch (error) {
        if (errorCode(error) === 'EEXIST') throw new Error(RUNTIME_CORRUPT);
        throw error;
      }
      if (signal?.aborted) throw abortError();

      await this.removeCurrent();
      if (await exists(this.current)) throw new Error(RUNTIME_IN_USE);
      await renameWithRetry(staging, this.current);
    } catch (error) {
      if (signal?.aborted) throw abortError();
      throw error;
    } finally {
      // The zip reader's own rollback may leave files an antivirus holds: the working folder is removed here, with
      // retries; a leftover is only ever a `.staging-*`, never read as installed, and finishPendingRemoval ends it.
      await rm(staging, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
    }
    await rm(this.partPath, { force: true, maxRetries: 3 }).catch(() => {});
    await rm(this.downloadDir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }

  /** GET with at most MAX_REDIRECTS redirects, each target checked before it is requested. No identity, no token. */
  private async get(offset: number, signal: AbortSignal): Promise<Response> {
    const headers: Record<string, string> = { 'accept-encoding': 'identity' };
    if (offset > 0) headers.range = `bytes=${offset}-`;
    let target = this.sourceUrl;
    for (let redirects = 0; ; redirects++) {
      const response = await fetch(target, { redirect: 'manual', signal, headers });
      if (response.status >= 300 && response.status < 400 && response.headers.has('location')) {
        await response.body?.cancel().catch(() => {});
        let next: string;
        try { next = new URL(response.headers.get('location')!, target).href; } catch { throw new Error(RUNTIME_URL_REFUSED); }
        if (redirects >= MAX_REDIRECTS || !allowedRuntimeUrl(next)) throw new Error(RUNTIME_URL_REFUSED);
        target = next;
        continue;
      }
      if ((response.status !== 200 && response.status !== 206) || !response.body) {
        await response.body?.cancel().catch(() => {});
        throw new Error(runtimeHttp(response.status));
      }
      return response;
    }
  }

  /**
   * Brings the .part to the pinned size: resumed with Range from its size; a 200 answer restarts it at zero. More
   * bytes than pinned delete it (it cannot be the pinned archive). idleTimeoutMs without a byte stops the download.
   */
  private async download(signal: AbortSignal | undefined, onProgress: ((received: number, total: number) => void) | undefined): Promise<void> {
    const total = this.asset.size;
    let offset = 0;
    try {
      const info = await lstat(this.partPath);
      if (info.isFile() && info.size <= total) offset = info.size;
      else await rm(this.partPath, { recursive: true, force: true });
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') throw error;
    }
    if (offset === total) return;                       // complete: verified by the caller

    const idle = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => idle.abort(), this.idleTimeoutMs); };
    const requestSignal = signal ? AbortSignal.any([signal, idle.signal]) : idle.signal;
    let handle: FileHandle | undefined;
    try {
      arm();
      const response = await this.get(offset, requestSignal);
      arm();
      if (response.status === 206 && offset > 0) {
        const range = /^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(response.headers.get('content-range') ?? '');
        if (!range || Number(range[1]) !== offset) {
          await response.body?.cancel().catch(() => {});
          throw new Error(runtimeHttp(206));
        }
        handle = await open(this.partPath, 'r+');
      } else {
        if (response.status !== 200) {                  // a 206 to a request without Range
          await response.body?.cancel().catch(() => {});
          throw new Error(runtimeHttp(response.status));
        }
        offset = 0;                                     // a 200 is the whole file: restart at zero
        handle = await open(this.partPath, 'w');
      }
      let received = offset;
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        clearTimeout(timer);
        if (received + chunk.length > total) {
          await handle.close();
          handle = undefined;
          await rm(this.partPath, { force: true, maxRetries: 3 }).catch(() => {});
          throw new Error(RUNTIME_CORRUPT);
        }
        await handle.write(chunk, 0, chunk.length, received);
        received += chunk.length;
        onProgress?.(received, total);
        arm();                                          // the disk's own time does not count as idle
      }
    } catch (error) {
      if (idle.signal.aborted && !signal?.aborted) throw new Error(runtimeStalled(this.idleTimeoutMs));
      throw error;
    } finally {
      clearTimeout(timer);
      await handle?.close().catch(() => {});
    }
  }

  /**
   * Marker first (the program is 'absent' at once and never launched again), then the folder. A file Windows still
   * holds (EBUSY/EPERM) keeps it: renamed aside if Windows allows, else left without its marker; finishPendingRemoval
   * ends it.
   */
  private async removeCurrent(): Promise<void> {
    let info;
    try { info = await lstat(this.current); } catch (error) { if (errorCode(error) === 'ENOENT') return; throw error; }
    if (info.isSymbolicLink() || !info.isDirectory()) {
      await rm(this.current, { force: true });          // only the link goes, nothing through it
      return;
    }
    try { await unlink(join(this.current, MARKER)); } catch (error) { if (errorCode(error) !== 'ENOENT') throw error; }
    try {
      await rm(this.current, { recursive: true, force: true, maxRetries: 3 });
    } catch (error) {
      const code = errorCode(error);
      if (code !== 'EBUSY' && code !== 'EPERM' && code !== 'EACCES' && code !== 'ENOTEMPTY') throw error;
      await rename(this.current, join(this.base, `.remove-pending-${randomUUID()}`)).catch(() => {});
    }
  }

  /** Removes the program and any kept download. Refused while an install, another uninstall or the cleanup runs. */
  async uninstall(): Promise<RuntimeStatus> {
    if (this.task !== null) throw new Error(RUNTIME_BUSY);
    this.task = 'uninstall';                            // reserved before the first await
    try {
      if ((await this.checkDirs(false)) === 'ok') {
        await this.removeCurrent();
        await rm(this.downloadDir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
      }
    } finally {
      this.task = null;
    }
    return this.status();
  }

  /**
   * Called at worker start: removes every `.remove-pending-*`, every `.staging-*` and a `current` without its marker.
   * Best effort, never throws: what is still held waits for the next start. A kept .part is left for a resume.
   * Skipped when another operation runs; while it runs, an install or uninstall is refused (RUNTIME_BUSY).
   */
  async finishPendingRemoval(): Promise<void> {
    if (this.task !== null) return;
    this.task = 'cleanup';                              // reserved before the first await
    try {
      try {
        if ((await this.checkDirs(false)) !== 'ok') return;
      } catch (error) {
        console.warn(`[perception-runtime] ${(error as Error).message}`);
        return;
      }
      let names: string[];
      try { names = await readdir(this.base); } catch { return; }
      for (const name of names) {
        const stale = name.startsWith('.remove-pending-') || name.startsWith('.staging-')
          || (name === 'current' && !(await exists(join(this.current, MARKER))));
        if (stale) await rm(join(this.base, name), { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
      }
    } finally {
      this.task = null;
    }
  }
}
