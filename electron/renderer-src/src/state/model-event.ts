// What a 'model' event (worker.mjs::postModelStatus, postReplacing) changes on the chat of `activeFolder`. Pure.
// - The window of the gauge and of the auto-compaction is the one of the model of THAT folder: an event of another
//   folder's turn (another project, maybe on another model) changes nothing here (Task 6 review, ChatProvider).
// - The notice of a turn whose project model is gone (« … modèle par défaut utilisé. ») is said once per turn: `noticed`
//   keeps the runs already told, and a re-placement event, which has no run id, never says it (T6 review M4).
import type { ModelStatus } from '../ipc/types';

export function readModelEvent(status: ModelStatus, activeFolder: string | null, noticed: Set<string>): { contextWindow: number | null; notice: string | null } {
  if (status.folder !== undefined && status.folder !== activeFolder) return { contextWindow: null, notice: null };
  const contextWindow = typeof status.contextWindow === 'number' && Number.isFinite(status.contextWindow) ? status.contextWindow : null;
  let notice: string | null = null;
  if (status.fallback && status.notice && status.runId && !noticed.has(status.runId)) {
    noticed.add(status.runId);
    notice = status.notice;
  }
  return { contextWindow, notice };
}
