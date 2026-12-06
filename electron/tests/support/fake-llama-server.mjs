// A fake llama-server for the perception tests, run as `process.execPath fake-llama-server.mjs <llama-server args>`.
// No model, no network beyond the loopback address it is told to listen on.
//
// Reads --host, --port, -m, --mmproj. Refuses to start without LLAMA_API_KEY. Once listening it writes
// `ready <pid>` then `listening on <host>:<port>` on stdout, and an `auth key: <key>` line on stderr, so the tests
// can prove that the wrapper masks the key in what it logs.
//   GET  /health                401 without `Authorization: Bearer <key>`, 503 for FAKE_LLAMA_LOAD_MS, then 200
//   POST /v1/chat/completions   401 without the key; else replies FAKE_LLAMA_REPLY (default "fake reply")
// FAKE_LLAMA_RECORD (optional) is a JSON-lines file: one line per event, each with this process's pid and its
// creation time (createdAt, epoch ms) —
//   { kind: 'start', pid, host, port, model, mmproj, argv, keyIsHex64 }
//   { kind: 'request', pid, body }   the body received, every `url` string replaced by { length, head } (16 chars)
//   { kind: 'bind-error', pid, port }
// FAKE_LLAMA_MODE: exit-at-start (7 lines on stderr then exit 1), never-healthy (/health stays 503), slow-answer
// (replies after FAKE_LLAMA_SLOW_MS, default 60 s), http-500, bind-error-once (the first launch that sees no
// bind-error line in FAKE_LLAMA_RECORD writes one, prints a bind failure and exits 1).
// Safety net: the process exits by itself after FAKE_LLAMA_MAX_LIFE_MS (default 300 s), so a test run that dies
// without stopping it never leaves it running for good.
import { appendFileSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const life = Number(process.env.FAKE_LLAMA_MAX_LIFE_MS ?? 300_000);
setTimeout(() => process.exit(3), life).unref();

const argv = process.argv.slice(2);
const arg = name => { const index = argv.indexOf(name); return index >= 0 ? argv[index + 1] : undefined; };
const host = arg('--host');
const port = Number(arg('--port'));
const model = arg('-m');
const mmproj = arg('--mmproj');
const key = process.env.LLAMA_API_KEY;
const mode = process.env.FAKE_LLAMA_MODE ?? '';
const recordFile = process.env.FAKE_LLAMA_RECORD;
const loadMs = Number(process.env.FAKE_LLAMA_LOAD_MS ?? 0);
const slowMs = Number(process.env.FAKE_LLAMA_SLOW_MS ?? 60_000);
const reply = process.env.FAKE_LLAMA_REPLY ?? 'fake reply';
const dieAfter = Number(process.env.FAKE_LLAMA_DIE_AFTER ?? 0);

function record(entry) {
  // createdAt: when this process started, so a test can tell this fake from a later process that reused its pid.
  if (recordFile) appendFileSync(recordFile, `${JSON.stringify({ ...entry, pid: process.pid, createdAt: Math.round(Date.now() - process.uptime() * 1000) })}\n`);
}

function recorded() {
  if (!recordFile) return [];
  try { return readFileSync(recordFile, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)); }
  catch { return []; }
}

/** The body without the image bytes: every `url` string becomes its length and first 16 characters. */
function withoutImages(value) {
  if (Array.isArray(value)) return value.map(withoutImages);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([name, item]) =>
      // `data` is an `input_audio` payload (base64 WAV): its head says it is a WAV ("UklGR" is "RIFF").
      [name, (name === 'url' || name === 'data') && typeof item === 'string' ? { length: item.length, head: item.slice(0, 16) } : withoutImages(item)]));
  }
  return value;
}

if (!key) {
  process.stderr.write('error: LLAMA_API_KEY is not set\n');
  process.exit(2);
}
process.stderr.write(`build: fake\nauth key: ${key}\n`);

if (mode === 'exit-at-start') {
  for (let i = 1; i <= 7; i++) process.stderr.write(`line ${i}\n`);
  process.exitCode = 1;
} else if (mode === 'bind-error-once' && !recorded().some(entry => entry.kind === 'bind-error')) {
  record({ kind: 'bind-error', port });
  process.stderr.write(`couldn't bind HTTP server socket, hostname: ${host}, port: ${port}\n`);
  process.exitCode = 1;
} else {
  const started = Date.now();
  const authorised = request => request.headers.authorization === `Bearer ${key}`;
  const send = (response, status, body) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(body));
  };
  const server = createServer((request, response) => {
    if (!authorised(request)) { send(response, 401, { error: { message: 'Invalid API Key' } }); return; }
    if (request.method === 'GET' && request.url === '/health') {
      const loading = mode === 'never-healthy' || Date.now() - started < loadMs;
      send(response, loading ? 503 : 200, loading ? { error: { message: 'Loading model' } } : { status: 'ok' });
      return;
    }
    if (request.method === 'POST' && request.url === '/v1/chat/completions') {
      const chunks = [];
      request.on('data', chunk => chunks.push(chunk));
      request.on('end', () => {
        let body;
        try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { send(response, 400, { error: { message: 'bad json' } }); return; }
        record({ kind: 'request', body: withoutImages(body) });
        // FAKE_LLAMA_DIE_AFTER=n: the n-th request is answered by the process dying (no answer at all).
        if (dieAfter && recorded().filter(entry => entry.kind === 'request').length >= dieAfter) { process.exit(9); }
        if (mode === 'http-500') { send(response, 500, { error: { message: 'fake failure' } }); return; }
        const answer = () => send(response, 200, {
          choices: [{ index: 0, message: { role: 'assistant', content: reply }, finish_reason: 'stop' }],
        });
        if (mode === 'slow-answer') setTimeout(answer, slowMs); else answer();
      });
      return;
    }
    send(response, 404, { error: { message: 'not found' } });
  });
  server.listen(port, host, () => {
    const address = server.address();
    record({ kind: 'start', host: address.address, port: address.port, model, mmproj, argv, keyIsHex64: /^[0-9a-f]{64}$/.test(key) });
    process.stdout.write(`ready ${process.pid}\nlistening on ${address.address}:${address.port}\n`);
  });
}
