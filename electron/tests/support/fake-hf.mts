// A local stand-in for huggingface.co (catalogue and downloads), on 127.0.0.1 only: no test ever reaches the network.
// It serves the three endpoints the app reads:
//   GET /api/models                         the list given to setModels (raw JSON entries, as the real API shapes them);
//   GET /api/models/<owner>/<name>/tree/main the tree built from the files given to setFile;
//   GET /<owner>/<name>/resolve/<revision>/<file>  a 307 to the bytes, then the bytes (with Range when the file allows
//                                           it). Every revision serves the same bytes; `hits[].revision` says which was asked.
// setFile('owner/name/dir/file.gguf', bytes, options) — the first two segments are the repository:
//   lfs:      false lists the file without an `lfs` block (no SHA-256); default true, oid = SHA-256 of the bytes;
//   sha256:   overrides the listed oid (to serve bytes that do not match it);
//   ranges:   false ignores the Range header and never says Accept-Ranges (default true);
//   cutAfter: closes the connection after that many body bytes, for the first `cutTimes` requests (default 1);
//   holdAfter: sends that many body bytes then goes silent with the connection open, for the first `holdTimes` requests (default 1);
//   status:   401 or 403 on /resolve (and on the tree for that file's repository if `treeStatus` is set);
//   redirect: 'relative' (Location: /api/resolve-cache/...), 'other-port' (a second server) or 'none' (200 at once);
//   location: /resolve answers a 307 to exactly this Location (a loop, a refused scheme), whatever `redirect` says;
//   gate:     the bytes are sent only once this promise settles (a download held at a moment the test chooses).
// pageTrees(n) serves each tree n entries at a time, with a `Link: <…?cursor=…>; rel="next"` header while more remain.
// failApi(status) makes /api/* answer that status until failApi(null). redirectApi(true) answers the listing and the
// trees with a 307 to the same path on the second server (another origin). refuseToken(token) answers 401 to any request
// carrying that token, as for a revoked one (X-Error-Message « Invalid credentials in Authorization header »);
// removeRepo(repo) answers 401 X-Error-Code RepoNotFound for that repository. `hits` records every request.
import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';

export interface FakeFileOptions {
  lfs?: boolean;
  sha256?: string;
  ranges?: boolean;
  cutAfter?: number;
  cutTimes?: number;
  holdAfter?: number;
  holdTimes?: number;
  status?: 401 | 403 | 429;
  treeStatus?: 401 | 403;
  redirect?: 'relative' | 'other-port' | 'none';
  location?: string;
  gate?: Promise<unknown>;
}

export interface FakeHit {
  method: string; path: string; authorization: string | undefined; range: string | undefined; userAgent: string | undefined;
  /** The revision of a /resolve/ request; undefined for any other path. */
  revision: string | undefined;
}

const INVALID_CREDENTIALS = 'Invalid credentials in Authorization header';

interface StoredFile { bytes: Uint8Array; options: FakeFileOptions; cuts: number; holds: number }

export async function startFakeHf() {
  const files = new Map<string, StoredFile>(); // key: "owner/name/path"
  let models: unknown[] = [];
  let apiStatus: number | null = null;
  let apiElsewhere = false;
  let treePage = Infinity;
  let apiHeld = false;
  let refused: string | null = null;
  const removed = new Set<string>();
  const hits: FakeHit[] = [];

  const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

  function serveBytes(req: IncomingMessage, res: ServerResponse, file: StoredFile, gated = true) {
    if (gated && file.options.gate) {
      void file.options.gate.then(() => {}, () => {}).then(() => serveBytes(req, res, file, false));
      return;
    }
    const total = file.bytes.length;
    let start = 0;
    let end = total - 1;
    let partial = false;
    const range = /^bytes=(\d+)-(\d*)$/.exec(String(req.headers.range ?? ''));
    if (range && file.options.ranges !== false) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
      if (start >= total) { res.writeHead(416, { 'content-range': `bytes */${total}` }); res.end(); return; }
      partial = true;
    }
    const body = file.bytes.subarray(start, end + 1);
    const headers: Record<string, string | number> = { 'content-type': 'application/octet-stream', 'content-length': body.length };
    if (file.options.ranges !== false) headers['accept-ranges'] = 'bytes';
    if (partial) headers['content-range'] = `bytes ${start}-${end}/${total}`;
    res.writeHead(partial ? 206 : 200, headers);
    const cutTimes = file.options.cutTimes ?? 1;
    if (file.options.cutAfter !== undefined && file.cuts < cutTimes) {
      file.cuts++;
      // The delay lets the client read those bytes: an immediate destroy can reset the socket with them still unread.
      res.write(body.subarray(0, file.options.cutAfter), () => setTimeout(() => req.socket.destroy(), 50));
      return;
    }
    if (file.options.holdAfter !== undefined && file.holds < (file.options.holdTimes ?? 1)) {
      file.holds++;
      res.write(body.subarray(0, file.options.holdAfter));
      return;
    }
    res.end(body);
  }

  const find = (key: string) => files.get(key);

  /** The listing and a repository's tree; false when `path` is neither. */
  function serveApi(res: ServerResponse, url: URL): boolean {
    const path = url.pathname;
    if (path === '/api/models') { json(res, 200, models); return true; }
    const tree = /^\/api\/models\/([^/]+\/[^/]+)\/tree\/main$/.exec(path);
    if (!tree) return false;
    const repo = decodeURIComponent(tree[1]);
    const own = [...files].filter(([key]) => key.startsWith(`${repo}/`));
    if (own.some(([, f]) => f.options.treeStatus)) { json(res, own.find(([, f]) => f.options.treeStatus)![1].options.treeStatus!, { error: 'restricted' }); return true; }
    const entries = own.map(([key, f]) => {
      const name = key.slice(repo.length + 1);
      const entry: Record<string, unknown> = { type: 'file', oid: sha(new TextEncoder().encode(key)).slice(0, 40), size: f.bytes.length, path: name };
      if (f.options.lfs !== false) entry.lfs = { oid: f.options.sha256 ?? sha(f.bytes), size: f.bytes.length, pointerSize: 136 };
      return entry;
    });
    const from = Number(url.searchParams.get('cursor') ?? 0);
    const to = from + treePage;
    if (to < entries.length) res.setHeader('link', `<${path}?recursive=true&cursor=${to}>; rel="next"`);
    json(res, 200, entries.slice(from, to));
    return true;
  }

  // The second server: where an 'other-port' redirect lands. Path: /blob/<owner>/<name>/<file>, or the same /api/
  // path when redirectApi(true) sends the listing and the trees there.
  const other: Server = createServer((req, res) => {
    record(req);
    if ((req.url ?? '').startsWith('/api/') && serveApi(res, new URL(req.url ?? '/', 'http://x'))) return;
    const file = find(decodeURIComponent((req.url ?? '').replace(/^\/blob\//, '').split('?')[0]));
    if (!file) { res.writeHead(404); res.end(); return; }
    serveBytes(req, res, file);
  });

  function record(req: IncomingMessage) {
    hits.push({
      method: req.method ?? 'GET',
      path: req.url ?? '',
      authorization: req.headers.authorization,
      range: req.headers.range,
      userAgent: req.headers['user-agent'],
      revision: /^\/[^/]+\/[^/]+\/resolve\/([^/]+)\//.exec(req.url ?? '')?.[1],
    });
  }

  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  await new Promise<void>(resolve => other.listen(0, '127.0.0.1', resolve));
  const otherPort = (other.address() as AddressInfo).port;
  const otherUrl = `http://127.0.0.1:${otherPort}`;

  const main: Server = createServer((req, res) => {
    record(req);
    // A refused token: 401 on every path, as huggingface.co answers a revoked or invalid token, public files included,
    // with the X-Error-Message huggingface_hub reads (utils/_http.py::hf_raise_for_status).
    if (refused !== null && req.headers.authorization === `Bearer ${refused}`) {
      res.setHeader('x-error-message', INVALID_CREDENTIALS);
      json(res, 401, { error: INVALID_CREDENTIALS });
      return;
    }
    const url = new URL(req.url ?? '/', 'http://x');
    // A repository removed (or private): 401 with X-Error-Code RepoNotFound on its tree and its files, token or not.
    const repoOf = /^\/api\/models\/([^/]+\/[^/]+)\/|^\/([^/]+\/[^/]+)\/resolve\//.exec(url.pathname);
    const repo = repoOf ? decodeURIComponent(repoOf[1] ?? repoOf[2]) : null;
    if (repo !== null && removed.has(repo)) {
      res.setHeader('x-error-code', 'RepoNotFound');
      res.setHeader('x-error-message', 'Repository not found');
      json(res, 401, { error: 'Repository not found' });
      return;
    }
    const path = url.pathname;

    if (path.startsWith('/api/')) {
      if (apiHeld) return;
      if (apiStatus !== null) { json(res, apiStatus, { error: 'failed on purpose' }); return; }
      if (apiElsewhere && (path === '/api/models' || path.startsWith('/api/models/'))) {
        res.writeHead(307, { location: `${otherUrl}${req.url}` });
        res.end();
        return;
      }
      if (serveApi(res, url)) return;
      // /api/resolve-cache/models/<owner>/<name>/<rev>/<file> — what a relative redirect points at
      const cache = /^\/api\/resolve-cache\/models\/([^/]+\/[^/]+)\/[^/]+\/(.+)$/.exec(path);
      if (cache) {
        const file = find(`${decodeURIComponent(cache[1])}/${decodeURIComponent(cache[2])}`);
        if (!file) { res.writeHead(404); res.end(); return; }
        serveBytes(req, res, file);
        return;
      }
      json(res, 404, { error: 'not found' });
      return;
    }

    const resolve = /^\/([^/]+\/[^/]+)\/resolve\/([^/]+)\/(.+)$/.exec(path);
    if (resolve) {
      const repo = decodeURIComponent(resolve[1]);
      const revision = resolve[2];
      const name = decodeURIComponent(resolve[3]);
      const file = find(`${repo}/${name}`);
      if (!file) { res.writeHead(404); res.end(); return; }
      if (file.options.status) { res.writeHead(file.options.status); res.end(); return; }
      if (file.options.location) { res.writeHead(307, { location: file.options.location }); res.end(); return; }
      const mode = file.options.redirect ?? 'relative';
      if (mode === 'none') { serveBytes(req, res, file); return; }
      const key = `${repo}/${name}`;
      const location = mode === 'relative'
        ? `/api/resolve-cache/models/${repo}/${revision}/${encodeURI(name)}`
        : `${otherUrl}/blob/${encodeURI(key)}`;
      res.writeHead(307, { location });
      res.end();
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>(resolve => main.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(main.address() as AddressInfo).port}`;

  return {
    baseUrl,
    otherUrl,
    hits,
    setModels(list: unknown[]) { models = list; },
    setFile(path: string, bytes: Uint8Array, options: FakeFileOptions = {}) { files.set(path, { bytes, options, cuts: 0, holds: 0 }); },
    failApi(status: number | null) { apiStatus = status; },
    redirectApi(on: boolean) { apiElsewhere = on; },
    /** Every request that carries `Bearer <token>` is answered 401 (a revoked token); null accepts every token again. */
    refuseToken(token: string | null) { refused = token; },
    /** The repository answers 401 RepoNotFound on its tree and its files (removed or made private). */
    removeRepo(repo: string) { removed.add(repo); },
    pageTrees(entries: number) { treePage = entries; },
    /** /api/* requests are received (see `hits`) and never answered. */
    holdApi() { apiHeld = true; },
    async close() {
      main.closeAllConnections();
      other.closeAllConnections();
      await Promise.all([main, other].map(s => new Promise<void>(resolve => s.close(() => resolve()))));
    },
  };
}
