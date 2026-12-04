// Catalogue leftovers item 4: a permission request waiting in a folder that is not on screen gave no sign. The page
// keeps the requests by run (renderer-src/src/state/waiting-permissions.ts) and the Sidebar marks their folders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noteAgentEvent, waitingFolders, type WaitingPermissions } from '../renderer-src/src/state/waiting-permissions.ts';
import type { AgentEvent } from '../renderer-src/src/ipc/types.ts';

const request = (runId: string, folder: string | undefined, requestId = `q-${runId}`): AgentEvent => ({
  type: 'event', event: 'agent', runId, kind: 'permission-request', ...(folder ? { folder } : {}), requestId, tool: 'create_file', arguments: {},
});
const end = (runId: string, kind: 'done' | 'stopped'): AgentEvent => ({ type: 'event', event: 'agent', runId, kind });
const toolResult = (runId: string): AgentEvent => ({
  type: 'event', event: 'agent', runId, kind: 'message', message: { role: 'tool', content: 'ok', tool_call_id: 'c1' } as never,
});

function apply(events: AgentEvent[]): WaitingPermissions {
  return events.reduce(noteAgentEvent, new Map() as WaitingPermissions);
}

test('a request is kept by run with its folder, and the folders shown are those not on screen', () => {
  const waiting = apply([request('r1', 'C:\\a'), request('r2', 'C:\\b')]);
  assert.deepEqual(waitingFolders(waiting, 'C:\\a'), ['C:\\b']);
  assert.deepEqual(waitingFolders(waiting, null), ['C:\\a', 'C:\\b']);
  assert.deepEqual(waitingFolders(apply([request('r1', 'C:\\a'), request('r3', 'C:\\a')]), null), ['C:\\a'], 'a folder is named once');
});

test('the run going on after the decision, or ending, removes its request', () => {
  assert.deepEqual(waitingFolders(apply([request('r1', 'C:\\a'), toolResult('r1')]), null), [], 'decided: the tool answered');
  // Review I-3: an allowed tool starts at once (core/agent.mts emits tool-start after approval) and may run minutes.
  const started: AgentEvent = { type: 'event', event: 'agent', runId: 'r1', kind: 'tool-start', id: 'c1', tool: 'run_command' };
  assert.deepEqual(waitingFolders(apply([request('r1', 'C:\\a'), started]), null), [], 'allowed: the tool started');
  assert.deepEqual(waitingFolders(apply([request('r1', 'C:\\a'), end('r1', 'stopped')]), null), []);
  assert.deepEqual(waitingFolders(apply([request('r1', 'C:\\a'), end('r1', 'done')]), null), []);
  assert.deepEqual(waitingFolders(apply([request('r1', 'C:\\a'), end('r2', 'done')]), null), ['C:\\a'], 'another run changes nothing');
});

test('a request without a folder (an older worker) is not kept, and an unrelated event keeps the same map', () => {
  assert.deepEqual(waitingFolders(apply([request('r1', undefined)]), null), []);
  const waiting = apply([request('r1', 'C:\\a')]);
  const phase: AgentEvent = { type: 'event', event: 'agent', runId: 'r1', kind: 'phase', phase: 'stopping' };
  assert.equal(noteAgentEvent(waiting, phase), waiting, 'unchanged: no re-render');
  assert.equal(noteAgentEvent(new Map(), end('r9', 'done')).size, 0);
});
