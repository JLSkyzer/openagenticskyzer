// Op folder-runs (task T6b, review finding I2): the page loses a running turn's id when the user opens another folder.
// Coming back, it asks the worker what is still running in that folder and re-attaches to it: Stop, a pending
// permission request and the run's later events must all work again, with nothing duplicated or erased.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { mkdtemp, mkdir } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeAtEnd, terminateAtEnd } from './teardown.mts';
import { testWorkerOptions } from './support/test-model-provider.mts';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function callWorker(worker: Worker, op: string, payload: unknown): Promise<any> {
  return new Promise((resolve, reject) => {
    const id = `test-${Math.random()}`;
    const listener = (message: any) => {
      if (message.id !== id) return;
      worker.off('message', listener);
      message.ok ? resolve(message.result) : reject(new Error(message.error));
    };
    worker.on('message', listener);
    worker.postMessage({ id, op, payload });
  });
}

/** Every agent event of the worker, in the order posted. */
function record(worker: Worker) {
  const events: any[] = [];
  worker.on('message', (message: any) => { if (message?.type === 'event' && message.event === 'agent') events.push(message); });
  return { events, of: (runId: string) => events.filter(event => event.runId === runId) };
}

async function until(check: () => boolean, what: string, timeout = 15000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeout) throw new Error(`timed out waiting for ${what}`);
    await sleep(25);
  }
}
const ended = (events: any[]) => events.find(e => ['done', 'error', 'stopped', 'compacted', 'compact-failed'].includes(e.kind));

// A scripted model: one step per request. `hold` keeps the answer back until release().
type Step = { tool?: { name: string; args: Record<string, unknown> }; text?: string; hold?: boolean };
async function setup(t: any, steps: Step[]) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-folder-runs-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const project = join(root, 'project');
  const other = join(root, 'other');
  await Promise.all([mkdir(home), mkdir(project), mkdir(other)]);
  let requests = 0;
  const held: Array<() => void> = [];
  const open: ServerResponse[] = [];
  const server = createServer((request, response) => {
    request.resume();
    request.on('end', () => {
      const step = steps[Math.min(requests, steps.length - 1)];
      requests++;
      const answer = () => {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ choices: [{
          message: step.tool ? { content: '', tool_calls: [{ id: `call-${requests}`, type: 'function', function: { name: step.tool.name, arguments: JSON.stringify(step.tool.args) } }] } : { content: step.text ?? 'ok' },
          finish_reason: step.tool ? 'tool_calls' : 'stop',
        }] }));
      };
      if (step.hold) { open.push(response); held.push(answer); } else answer();
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { for (const response of open) response.destroy(); server.closeAllConnections?.(); server.close(() => resolve(undefined)); }));
  const port = (server.address() as { port: number }).port;
  const testModel = { base_url: `http://127.0.0.1:${port}/v1`, model: 'test-model' };
  const worker = new Worker(fileURLToPath(new URL('../worker.mjs', import.meta.url)), testWorkerOptions(home));
  terminateAtEnd(t, worker);
  const recorder = record(worker);
  return {
    worker, project, other, testModel, ...recorder,
    held: () => held.length,
    release: () => { for (const answer of held.splice(0)) answer(); },
    seed: (messages: unknown[]) => callWorker(worker, 'save-messages', { folder: project, branchId: 'main', messages }),
    stored: () => callWorker(worker, 'messages', { folder: project, branchId: 'main' }),
    runs: (folder: string) => callWorker(worker, 'folder-runs', { folder }),
  };
}

const say = (role: string, content: string) => ({ role, content });

test('a run waiting on a permission is listed for its folder only, answered from the listing, and ends done with nothing duplicated', async t => {
  const env = await setup(t, [{ tool: { name: 'create_file', args: { path: 'a.txt', content: 'x' } } }, { text: 'fait' }]);
  const history = [say('user', 'avant'), say('assistant', 'déjà répondu')];
  await env.seed(history);
  const { runId } = await callWorker(env.worker, 'send', { folder: env.project, branchId: 'main', text: 'crée a.txt', testModel: env.testModel });
  await until(() => env.of(runId).some(e => e.kind === 'permission-request'), 'the permission request');
  const request = env.of(runId).find(e => e.kind === 'permission-request');
  // Leftovers item 4: the event names its folder, so a page showing another folder can say which one waits.
  assert.equal(request.folder, env.project);

  assert.deepEqual(await env.runs(env.other), [], 'another folder has no run');
  const listed = await env.runs(env.project);
  assert.equal(listed.length, 1);
  const [run] = listed;
  assert.equal(run.kind, 'send');
  assert.equal(run.runId, runId);
  assert.equal(run.branchId, 'main');
  assert.equal(typeof run.startedAt, 'number');
  assert.equal(run.stopping, false);
  assert.deepEqual(run.pendingPermission, { requestId: request.requestId, tool: 'create_file', category: 'write', arguments: { path: 'a.txt', content: 'x' } });
  // What the page must show: the saved history, the message being answered, and what the run produced so far.
  assert.deepEqual(run.messages.slice(0, 3), [...history, say('user', 'crée a.txt')]);
  assert.equal(run.runStartIndex, 3, 'the run starts right after its user message');
  assert.equal(run.messages[3].role, 'assistant');
  assert.equal(run.messages[3].tool_calls[0].function.name, 'create_file');
  assert.equal(run.messages.length, 4);
  // The listing names the last event it covers: the page skips those it already has, and applies every later one.
  const seqs = env.of(runId).map(e => e.seq);
  assert.ok(seqs.every((seq, i) => Number.isInteger(seq) && (i === 0 || seq > seqs[i - 1])), `seq rises with every event: ${seqs}`);
  assert.equal(run.seq, seqs.at(-1), 'everything posted so far is in the listing');

  await callWorker(env.worker, 'permission-decision', { runId: run.runId, requestId: run.pendingPermission.requestId, allow: true, always: false });
  await until(() => Boolean(ended(env.of(runId))), 'the end of the run');
  const end = ended(env.of(runId));
  assert.equal(end.kind, 'done');
  assert.ok(end.seq > run.seq, 'the end comes after the listing');
  assert.deepEqual(await env.runs(env.project), [], 'an ended run is no longer listed');

  const after = env.of(runId).filter(e => e.seq > run.seq && e.kind === 'message').map(e => e.message);
  const saved = await env.stored();
  assert.equal(saved.length, run.messages.length + after.length, 'the listing plus the later messages are exactly what is saved');
  assert.deepEqual(saved.map((m: any) => m.role), [...run.messages, ...after].map((m: any) => m.role));
  assert.equal(saved.at(-1).content, 'fait');
});

test('a listed run can be stopped with the id from the listing, and says it is stopping until it ends', async t => {
  const env = await setup(t, [{ text: 'jamais', hold: true }]);
  const { runId } = await callWorker(env.worker, 'send', { folder: env.project, branchId: 'main', text: 'long', testModel: env.testModel });
  await until(() => env.held() === 1, 'the model call');
  const [run] = await env.runs(env.project);
  assert.equal(run.runId, runId);
  assert.equal(run.phase.phase, 'reading');
  assert.equal(run.pendingPermission, null);
  await callWorker(env.worker, 'stop', { runId: run.runId });
  const [stopping] = await env.runs(env.project);
  if (stopping) {
    assert.equal(stopping.stopping, true);
    assert.equal(stopping.phase.phase, 'stopping');
  }
  await until(() => Boolean(ended(env.of(runId))), 'the stop');
  assert.equal(ended(env.of(runId)).kind, 'stopped');
  assert.deepEqual(await env.runs(env.project), []);
});

test('a compaction in progress is listed for its folder with the branch it rewrites, and no longer once it ended', async t => {
  const env = await setup(t, [{ text: '- résumé', hold: true }]);
  const seeded = Array.from({ length: 8 }, (_, i) => [say('user', `question ${i + 1}`), say('assistant', `réponse ${i + 1}`)]).flat();
  await env.seed(seeded);
  const { compactionId } = await callWorker(env.worker, 'compact', { folder: env.project, branchId: 'main', testModel: env.testModel });
  await until(() => env.held() === 1, 'the summary request');
  assert.deepEqual(await env.runs(env.other), []);
  assert.deepEqual(await env.runs(env.project), [{ kind: 'compact', runId: compactionId, branchId: 'main', messages: seeded }]);
  env.release();
  await until(() => Boolean(ended(env.of(compactionId))), 'the end of the compaction');
  assert.equal(ended(env.of(compactionId)).kind, 'compacted');
  assert.deepEqual(await env.runs(env.project), []);
});

test('a compaction or a send that is refused is never listed', async t => {
  const env = await setup(t, [{ text: 'ok' }]);
  await env.seed([say('user', 'seul')]);
  await assert.rejects(callWorker(env.worker, 'compact', { folder: env.project, branchId: 'main', testModel: env.testModel }));
  await assert.rejects(callWorker(env.worker, 'send', { folder: env.project, branchId: 'main', text: 'x', keep: 99, testModel: env.testModel }));
  assert.deepEqual(await env.runs(env.project), []);
});
