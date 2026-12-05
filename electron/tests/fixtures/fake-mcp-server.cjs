#!/usr/bin/env node
// A tiny, real MCP-like stdio JSON-RPC 2.0 server for tests. Not a mock: it is a real child
// process, reading real newline-delimited JSON-RPC from stdin and writing real responses to
// stdout, exactly the transport core/mcp-client.mts speaks. Exposes one tool, "echo", and a
// second, "boom", that always errors — enough to exercise success and failure paths for real.
// Opt-in: the arguments this process received, as JSON — proves what a .cmd wrapper really passed on.
if (process.env.FAKE_MCP_ARGV_FILE) require('node:fs').writeFileSync(process.env.FAKE_MCP_ARGV_FILE, JSON.stringify(process.argv.slice(2)));
// Opt-in: a startup failure that explains itself on stderr, quoting the env variable named here and the profile path.
if (process.env.FAKE_MCP_STDERR_QUOTE) {
  const quoted = process.env[process.env.FAKE_MCP_STDERR_QUOTE];
  process.stderr.write(`démarrage : clé ${quoted} lue dans ${require('node:os').homedir()}\\config\nError: module introuvable (fake)\n`, () => process.exit(1));
  return;
}
// Opt-in: this many bytes written to stderr, blocking, before anything is answered — a server that logs a lot.
if (process.env.FAKE_MCP_STDERR_BYTES) require('node:fs').writeSync(2, 'x'.repeat(Number(process.env.FAKE_MCP_STDERR_BYTES)));
if (process.env.FAKE_MCP_CRASH === '1') process.exit(1);
// Opt-in: proves a server really was (or was never) started — written before anything else runs.
if (process.env.FAKE_MCP_MARKER) require('node:fs').writeFileSync(process.env.FAKE_MCP_MARKER, 'started');
// Opt-in: one line per started process, its PID — lets a test check every process this server ever ran is gone.
if (process.env.FAKE_MCP_PID_FILE) require('node:fs').appendFileSync(process.env.FAKE_MCP_PID_FILE, `${process.pid}\n`);

let buffer = '';
process.stdin.on('data', chunk => {
  buffer += chunk.toString('utf8');
  let index;
  while ((index = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (line) handle(line);
  }
});

function reply(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
}
function replyError(id, code, message) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }) + '\n');
}

async function handle(line) {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  const { id, method, params } = message;
  // Opt-in: one line per message received, notifications included, in arrival order.
  if (process.env.FAKE_MCP_METHODS_FILE) require('node:fs').appendFileSync(process.env.FAKE_MCP_METHODS_FILE, `${method}\n`);
  // A notification (no id) is never answered.
  if (id === undefined) return;
  const delay = Number(process.env.FAKE_MCP_DELAY_MS || 0);
  if (delay) await new Promise(resolve => setTimeout(resolve, delay));

  if (method === 'initialize') {
    // Opt-in: a discovery that takes this long, the process staying alive meanwhile even once its stdin is closed (like
    // real servers and `npx` wrappers that ignore stdin EOF) — the app quitting in the middle of a discovery.
    const initDelay = Number(process.env.FAKE_MCP_INIT_DELAY_MS || 0);
    if (initDelay) await new Promise(resolve => setTimeout(resolve, initDelay));
    reply(id, { protocolVersion: '2024-11-05', capabilities: {}, serverInfo: { name: 'fake-mcp', version: '1.0' } });
  } else if (method === 'tools/list' && process.env.FAKE_MCP_PAGES === 'endless') {
    // Opt-in: a list that never ends — page n holds tool `t<n>` and points to page n + 1.
    const page = Number(params?.cursor ?? 0);
    reply(id, { tools: [{ name: `t${page}`, inputSchema: { type: 'object', properties: {} } }], nextCursor: String(page + 1) });
  } else if (method === 'tools/list' && process.env.FAKE_MCP_PAGES === '2') {
    // Opt-in: the same two tools over two pages.
    reply(id, params?.cursor === 'page2'
      ? { tools: [{ name: 'boom', description: 'Always fails', inputSchema: { type: 'object', properties: {} } }] }
      : { tools: [{ name: 'echo', description: 'Echoes the input text back', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } }], nextCursor: 'page2' });
  } else if (method === 'tools/call' && process.env.FAKE_MCP_CALL_RESULT) {
    // Opt-in: every call answers this result (JSON), e.g. an isError result or image content.
    reply(id, JSON.parse(process.env.FAKE_MCP_CALL_RESULT));
  } else if (method === 'tools/list') {
    reply(id, {
      tools: [
        { name: 'echo', description: 'Echoes the input text back', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
        { name: 'boom', description: 'Always fails', inputSchema: { type: 'object', properties: {} } },
        // Opt-in third tool with an arbitrary (possibly invalid) name, for tests only.
        ...(process.env.FAKE_MCP_EXTRA_TOOL_NAME ? [{ name: process.env.FAKE_MCP_EXTRA_TOOL_NAME, inputSchema: { type: 'object', properties: {} } }] : []),
      ],
    });
  } else if (method === 'tools/call') {
    // Opt-in: a call that takes this long (discovery stays fast) — a call still in flight when the app quits.
    const callDelay = Number(process.env.FAKE_MCP_CALL_DELAY_MS || 0);
    if (callDelay) await new Promise(resolve => setTimeout(resolve, callDelay));
    const name = params?.name;
    const args = params?.arguments || {};
    // An optional first CLI argument tags the echo, so a test can run two instances of this same
    // fixture (different args = different server identity) and tell which one actually answered.
    // Without that argument the output is unchanged.
    const tag = process.argv[2];
    const text = String(args.text ?? '');
    if (name === 'echo') reply(id, { content: [{ type: 'text', text: tag ? `[${tag}] ${text}` : text }] });
    else if (name === 'boom') replyError(id, -32000, 'Outil boom : échec volontaire');
    else replyError(id, -32601, `Outil inconnu : ${name}`);
  } else {
    replyError(id, -32601, `Méthode inconnue : ${method}`);
  }
}
