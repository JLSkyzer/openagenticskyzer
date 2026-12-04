// The permission requests waiting for an answer, by run, with their folder (worker.mjs names it on the event): the
// Sidebar marks the folders that wait and are not on screen, so a request asked off screen is not left unseen. The
// chat of that folder shows the request itself once opened (re-attach, ChatProvider's folder-runs). Pure: tested from
// electron/tests (waiting-permissions.test.mts). Nothing here answers a request.
import type { AgentEvent } from '../ipc/types';

export type WaitingPermissions = ReadonlyMap<string, { folder: string; requestId: string }>;

// After a request, the run's next tool result means it was answered (allowed or refused); an end means it is gone.
const ENDS_THE_WAIT = new Set(['message', 'done', 'stopped', 'error']);

/** The map after `event`; the same map when the event changes nothing (no re-render). */
export function noteAgentEvent(waiting: WaitingPermissions, event: AgentEvent): WaitingPermissions {
  if (event.kind === 'permission-request') {
    if (!event.folder) return waiting;
    return new Map(waiting).set(event.runId, { folder: event.folder, requestId: event.requestId });
  }
  if (!ENDS_THE_WAIT.has(event.kind) || !waiting.has(event.runId)) return waiting;
  const next = new Map(waiting);
  next.delete(event.runId);
  return next;
}

/** The folders where a request waits, each once, the one on screen left out (its chat shows the request). */
export function waitingFolders(waiting: WaitingPermissions, activeFolder: string | null): string[] {
  return [...new Set([...waiting.values()].map(entry => entry.folder))].filter(folder => folder !== activeFolder);
}
