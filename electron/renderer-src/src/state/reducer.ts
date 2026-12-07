import type { AgentEvent, Attachment, BranchInfo, ChatMessage, FolderRun, TurnTiming } from '../ipc/bridge';
// Explicit `.ts`: the unit tests load this file with Node itself (type stripping), which does not resolve
// extension-less imports the way Vite does.
import { extractArtifact, type Artifact } from './artifacts.ts';
import { editCancelledBy, lastAssistantIndex, lastUserIndex } from './editing.ts';
import { unseenNotice, type PerceptionNotice } from './perception-reports.ts';
import { callsById, toolCard, toolDetail, withToolCards, type RenderedMessage } from './tool-cards.ts';
import type { TurnPhase } from './turn-status.ts';

// A message as shown, tool results with their card (name, category, detail): see tool-cards.ts.
export type { RenderedMessage } from './tool-cards.ts';

export interface ToolMeta {
  tool: string;
  category?: string;
  // The call's detail (path, command, query, url), read from the assistant message that made the call.
  detail?: string;
}

export interface PendingPermission {
  requestId: string;
  tool: string;
  category?: string;
  arguments: Record<string, unknown>;
}

export interface PendingQuestion {
  requestId: string;
  questions: Array<{ question: string; header?: string; multiple?: boolean; options: Array<{ label: string; description?: string }> }>;
}

export interface ChatState {
  messages: RenderedMessage[];
  liveToolStarts: Record<string, ToolMeta>;
  streamingText: string;
  // The reasoning of the reply being written (`thinking` events), shown in its « Réflexion » block.
  streamingReasoning: string;
  agentRunning: boolean;
  runId: string | null;
  error: string | null;
  pendingPermission: PendingPermission | null;
  // The questions the agent put to the user (ask_questions), waiting for the answers.
  pendingQuestion: PendingQuestion | null;
  // The folder's saved branches (main first) and the one whose messages are on screen. Empty /
  // 'main' until a folder is opened; the selector only shows once a fork exists.
  branches: BranchInfo[];
  currentBranchId: string;
  // A short positive message ("Branche 'X' créée.") shown once, like ui.notify(type="positive").
  notice: string | null;
  // The last message's images went to the chat model unseen (`perception-unavailable`): shown with « Ouvrir
  // Perception » until the next send, or until another conversation or a cut view takes its place.
  perceptionNotice: PerceptionNotice | null;
  // What the engine said about the last turn (`notice`: a context file not loaded, a conversation not saved): kept
  // after the turn ends, until the same moments as perceptionNotice.
  turnNotices: string[];
  // A summary of the conversation is being made in the background: `compactionId` is the id its
  // closing event will carry. It rewrites the branch on screen, so branch operations wait for it.
  compacting: boolean;
  compactionId: string | null;
  /** The pass in progress of a compaction in several passes (core/compact.mts), null before the first. */
  compactProgress: { pass: number; passes: number } | null;
  // Turns that ended normally since the folder was opened (not Stop, not error): what the automatic
  // compaction reacts to, as input_bar.py only checks the gauge after a successful turn.
  completedTurns: number;
  // ✏️: the view was cut to this many messages but the saved history was NOT (abandoning the edit must
  // destroy nothing, as in the NiceGUI app). The next send hands it to the worker as `keep`, which cuts
  // the saved history at the same place. null = the view matches what is saved.
  truncatedTo: number | null;
  // Counts the ✏️ edits a change of view cancelled (branch, fork, summary): the input box empties each time it moves, so
  // the edited text is never sent into another conversation nor appended instead of replacing. Kept across folders (a
  // reset would read as a change); a change of folder is handled by the input bar itself (InputBar.tsx).
  editCancels: number;
  // The side preview (artifact_panel.py): the first html/svg/mermaid/markdown block of the last reply that
  // ended normally. null = panel closed.
  artifact: Artifact | null;
  // The running turn's status line (TurnStatus): the phase the worker last posted, and when the message was sent (the
  // timer's start; null for a send-started that gave none). Both null outside a turn.
  phase: TurnPhase | null;
  turnStartedAt: number | null;
  // Stop was clicked and the turn has not ended yet: the line says « Arrêt en cours… » and the button is disabled.
  stopping: boolean;
  // The worker's phase while stopping (the one shown before the click, then any it posted since): what the line shows
  // again if the stop never reached the worker (stop-failed). null outside a stop.
  phaseBeforeStop: TurnPhase | null;
  // Where the running turn's messages start: right after its user message (send-started). The turn's timing goes on
  // its last reply at or after this index, never on an earlier turn's. null outside a turn.
  runStartIndex: number | null;
  // The user's open/fold choices on « Réflexion » blocks, by message index. The streaming bubble uses the index its
  // message will take (messages.length), so a choice made while the model reasons stays with the saved reply. Cleared
  // whenever the indices may change meaning (another conversation, branch, cut view, summary).
  reasoningChoices: Record<number, boolean>;
  // The `seq` of the last event of the running turn applied (or held by the snapshot it was re-attached from): an event
  // at or below it is one the page already has. 0 for a turn followed from its send.
  runSeq: number;
}

export const initialChatState: ChatState = {
  messages: [],
  liveToolStarts: {},
  streamingText: '',
  streamingReasoning: '',
  agentRunning: false,
  runId: null,
  error: null,
  pendingPermission: null, pendingQuestion: null,
  branches: [],
  currentBranchId: 'main',
  notice: null,
  perceptionNotice: null,
  turnNotices: [],
  compacting: false,
  compactionId: null,
  compactProgress: null,
  completedTurns: 0,
  truncatedTo: null,
  editCancels: 0,
  artifact: null,
  phase: null,
  turnStartedAt: null,
  stopping: false,
  phaseBeforeStop: null,
  runStartIndex: null,
  reasoningChoices: {},
  runSeq: 0,
};

export type ChatAction =
  | { type: 'folder-loaded'; messages: ChatMessage[] }
  // A run still going in the folder just opened (op folder-runs), whose id the page lost when it left the folder.
  | { type: 'run-attached'; run: FolderRun }
  | { type: 'branches-loaded'; branches: BranchInfo[] }
  | { type: 'branch-created'; id: string; label: string; branches: BranchInfo[]; messages: ChatMessage[] }
  | { type: 'branch-switched'; id: string; messages: ChatMessage[] }
  | { type: 'branch-failed'; error: string }
  | { type: 'compaction-started'; id: string }
  | { type: 'show-error'; error: string }
  | { type: 'clear-notice' }
  | { type: 'show-notice'; notice: string }
  | { type: 'send-started'; runId: string; text: string; keep?: number; attachments?: Attachment[]; startedAt?: number }
  | { type: 'stop-requested' }
  | { type: 'stop-failed'; error: string }
  | { type: 'messages-truncated'; keep: number }
  | { type: 'artifact-closed' }
  | { type: 'send-failed'; error: string }
  | { type: 'agent-event'; event: AgentEvent }
  | { type: 'permission-decided' }
  | { type: 'question-answered' }
  | { type: 'clear-error' }
  | { type: 'reasoning-toggled'; index: number; open: boolean };

// What every terminal event (done, stopped, error) resets: the status line, the stop in progress, the streamed
// reasoning and where the run started.
const turnEnded = { phase: null, turnStartedAt: null, stopping: false, phaseBeforeStop: null, streamingReasoning: '', runStartIndex: null } as const;

/** Puts the turn's `timing` on the last assistant message of THIS run (at or after `runStartIndex`, never an earlier
 * turn's reply), as worker.mjs::withTiming does in the saved file — its message events go out before the timing is
 * known. A run with no assistant message, or no timing: no change (the same array). */
function withRunTiming(messages: RenderedMessage[], timing: TurnTiming | undefined, runStartIndex: number | null): RenderedMessage[] {
  if (!timing) return messages;
  const from = runStartIndex ?? lastUserIndex(messages) + 1;
  for (let index = messages.length - 1; index >= from; index--) {
    if (messages[index].role === 'assistant') return messages.map((message, i) => (i === index ? { ...message, timing } : message));
  }
  return messages;
}

/** Which of a folder's running runs the page shows: the latest turn, else the compaction (the worker refuses a turn
 * and a compaction together in one folder), else none. */
export function runToAttach(runs: readonly FolderRun[]): FolderRun | null {
  let chosen: FolderRun | null = null;
  for (const run of runs) {
    if (run.kind === 'send' ? chosen?.kind !== 'send' || run.startedAt > chosen.startedAt : chosen === null) chosen = run;
  }
  return chosen;
}

/** The view of a run the page re-attaches to: its branch and conversation as the worker holds them, then for a turn
 * its id (Stop, the permission decision), streams, running tools with their cards, phase, stop and permission request. */
function attached(state: ChatState, run: FolderRun): ChatState {
  const messages = withToolCards(run.messages);
  const view = { ...state, currentBranchId: run.branchId, messages, truncatedTo: null, reasoningChoices: {} };
  if (run.kind === 'compact') return { ...view, compacting: true, compactionId: run.runId };
  const calls = callsById(messages);
  const liveToolStarts: Record<string, ToolMeta> = {};
  for (const live of run.liveTools) {
    const detail = toolDetail(live.tool, calls.get(live.id)?.arguments);
    liveToolStarts[live.id] = { tool: live.tool, ...(live.category ? { category: live.category } : {}), ...(detail ? { detail } : {}) };
  }
  return {
    ...view,
    agentRunning: true,
    runId: run.runId,
    runSeq: run.seq,
    runStartIndex: run.runStartIndex,
    streamingText: run.streamingText,
    streamingReasoning: run.streamingReasoning,
    liveToolStarts,
    pendingPermission: run.pendingPermission,
    pendingQuestion: run.pendingQuestion ?? null,
    phase: run.phase ?? { phase: 'preparing' },
    turnStartedAt: run.startedAt,
    stopping: run.stopping,
    phaseBeforeStop: null,
  };
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'folder-loaded':
      // A new folder always opens on main: its fork list arrives separately ('branches-loaded').
      return { ...initialChatState, editCancels: state.editCancels, messages: withToolCards(action.messages) };

    // Never over a run or a summary the page already follows (the same turn, seen from its own send, included).
    case 'run-attached':
      if (state.agentRunning || state.compacting) return state;
      return attached(state, action.run);

    case 'branches-loaded':
      return { ...state, branches: action.branches };

    // Fork and switch replace the messages on screen, so they are ignored while a run is in
    // flight: a late answer must never swap the view out from under the agent that is writing to it.
    case 'branch-created':
      if (state.agentRunning || state.compacting) return state;
      return {
        ...state,
        branches: action.branches,
        currentBranchId: action.id,
        messages: withToolCards(action.messages),
        truncatedTo: null,
        editCancels: state.editCancels + (editCancelledBy(state) ? 1 : 0),
        artifact: null,
        reasoningChoices: {},
        error: null,
        notice: `Branche '${action.label}' créée.`,
        perceptionNotice: null,
        turnNotices: [],
      };

    case 'branch-switched':
      if (state.agentRunning || state.compacting) return state;
      return {
        ...state,
        currentBranchId: action.id,
        messages: withToolCards(action.messages),
        truncatedTo: null,
        editCancels: state.editCancels + (editCancelledBy(state) ? 1 : 0),
        // Another branch's conversation: the preview of a reply that is not on screen any more closes.
        artifact: null,
        reasoningChoices: {},
        streamingText: '',
        streamingReasoning: '',
        liveToolStarts: {},
        pendingPermission: null, pendingQuestion: null,
        error: null,
        notice: null,
        perceptionNotice: null,
        turnNotices: [],
      };

    case 'branch-failed':
      return { ...state, error: action.error };

    case 'clear-notice':
      return { ...state, notice: null };

    case 'show-notice':
      return { ...state, notice: action.notice };

    // The pending cut stays: a summary that fails must not turn the next send into an append. Only its success, which
    // replaces the view, forgets it ('compacted').
    case 'compaction-started':
      return { ...state, compacting: true, compactionId: action.id, error: null };

    case 'show-error':
      return { ...state, error: action.error };

    // Like fork and switch, a cut replaces what is on screen: ignored while a run or a summary owns it.
    case 'messages-truncated':
      if (state.agentRunning || state.compacting) return state;
      // The preview closes: the reply it came from may be cut away.
      return { ...state, messages: state.messages.slice(0, action.keep), truncatedTo: action.keep, artifact: null, reasoningChoices: {}, error: null, notice: null, perceptionNotice: null, turnNotices: [] };

    case 'send-started': {
      // `keep` (🔄 regenerate) cuts the view before the message is added — in the same step, so a send
      // that the worker refuses never leaves a half-cut view behind.
      const messages = [
        ...(action.keep === undefined ? state.messages : state.messages.slice(0, action.keep)),
        { role: 'user' as const, content: action.text, ...(action.attachments?.length ? { attachments: action.attachments } : {}) },
      ];
      return {
        ...state,
        messages,
        runStartIndex: messages.length,
        reasoningChoices: action.keep === undefined ? state.reasoningChoices : {},
        truncatedTo: null,
        agentRunning: true,
        runId: action.runId,
        runSeq: 0,
        streamingText: '',
        streamingReasoning: '',
        liveToolStarts: {},
        error: null,
        perceptionNotice: null,
        turnNotices: [],
        phase: { phase: 'preparing' },
        turnStartedAt: action.startedAt ?? null,
        stopping: false,
        phaseBeforeStop: null,
      };
    }

    // Shown at once, before the worker's own « stopping » arrives, and held until the turn's terminal event.
    case 'stop-requested':
      if (!state.agentRunning || !state.runId) return state;
      if (state.stopping) return state;
      return { ...state, stopping: true, phase: { phase: 'stopping' }, phaseBeforeStop: state.phase };

    // The stop never reached the worker: the turn goes on, so the button and the worker's phase come back. A late
    // rejection, after the turn ended, changes nothing.
    case 'stop-failed':
      if (!state.agentRunning || !state.stopping) return state;
      return { ...state, stopping: false, phase: state.phaseBeforeStop, phaseBeforeStop: null, error: action.error };

    case 'send-failed':
      // The IPC round trip itself failed (e.g. a rejected connection resolution) before
      // any runId ever existed — nothing to mark as running, just surface the failure.
      return { ...state, error: action.error };

    case 'clear-error':
      return { ...state, error: null };

    case 'reasoning-toggled':
      return { ...state, reasoningChoices: { ...state.reasoningChoices, [action.index]: action.open } };

    case 'artifact-closed':
      return { ...state, artifact: null };

    case 'question-answered':
      return { ...state, pendingQuestion: null };
    case 'permission-decided':
      return { ...state, pendingPermission: null, pendingQuestion: null };

    case 'agent-event': {
      const event = action.event;
      // The end of a compaction carries the compaction's id, not the run's: a stale one (another
      // folder, an older request) matches nothing we wait for and changes nothing.
      if (event.kind === 'compact-progress') {
        if (!state.compacting || event.runId !== state.compactionId) return state;
        return { ...state, compactProgress: { pass: event.pass, passes: event.passes } };
      }
      if (event.kind === 'compacted' || event.kind === 'compact-failed') {
        if (!state.compacting || event.runId !== state.compactionId) return state;
        if (event.kind === 'compact-failed') return { ...state, compacting: false, compactionId: null, compactProgress: null, error: event.message };
        return {
          ...state, compacting: false, compactionId: null, compactProgress: null, messages: withToolCards(event.messages), reasoningChoices: {}, error: null, notice: 'Contexte compressé avec résumé IA.',
          truncatedTo: null, editCancels: state.editCancels + (editCancelledBy(state) ? 1 : 0),
        };
      }
      // A stale event from a run that Stop already superseded — ignore it rather than
      // corrupting the view of the (now different) active run.
      if (event.runId !== state.runId) return state;
      // Before the `seq` check: a run's snapshot (re-attach) does not hold this notice, so the event kept for it is
      // applied even when the snapshot is later. Applying it twice changes nothing.
      if (event.kind === 'perception-unavailable') return { ...state, perceptionNotice: unseenNotice(event.text) };
      if (event.kind === 'notice') return state.turnNotices.includes(event.text) ? state : { ...state, turnNotices: [...state.turnNotices, event.text] };
      // Already held by the snapshot this run was re-attached from (or applied): skipped, so nothing is shown twice.
      if (typeof event.seq === 'number') {
        if (event.seq <= state.runSeq) return state;
        state = { ...state, runSeq: event.seq };
      }
      switch (event.kind) {
        case 'turn':
          return state;
        case 'phase':
          // After Stop, the line says « Arrêt en cours… » whatever the worker was still doing.
          const phase = { phase: event.phase, ...(event.progress === undefined ? {} : { progress: event.progress }), ...(event.tool === undefined ? {} : { tool: event.tool }), ...(event.attempt === undefined ? {} : { attempt: event.attempt }), ...(event.index === undefined ? {} : { index: event.index }), ...(event.count === undefined ? {} : { count: event.count }) };
          if (state.stopping) {
            if (event.phase !== 'stopping') return { ...state, phaseBeforeStop: phase };
            return state;
          }
          return { ...state, phase };
        // The reports of this run's user message, at its place in the view; read defensively where they are shown.
        case 'perception':
          if (state.messages[event.index]?.role !== 'user') return state;
          return { ...state, messages: state.messages.map((message, index) => (index === event.index ? { ...message, perception: event.reports } : message)) };
        case 'delta':
          return { ...state, streamingText: state.streamingText + event.text };
        case 'thinking':
          // `movedBack`: the reasoning streamed so far was the answer (the template opened <think>, no </think> came).
          if (event.movedBack) return { ...state, streamingText: state.streamingText + event.text, streamingReasoning: '' };
          // `moved`: the text streamed so far was reasoning (a bare </think>): it leaves the answer.
          if (event.moved) return { ...state, streamingText: '', streamingReasoning: state.streamingReasoning + event.text };
          return { ...state, streamingReasoning: state.streamingReasoning + event.text };
        case 'tool-start': {
          // tool-start carries no arguments: the detail comes from the assistant message that made the call.
          const detail = toolDetail(event.tool, callsById(state.messages).get(event.id)?.arguments);
          return {
            ...state,
            liveToolStarts: { ...state.liveToolStarts, [event.id]: { tool: event.tool, category: event.category, ...(detail ? { detail } : {}) } },
          };
        }
        case 'message': {
          const message = event.message;
          if (message.role === 'tool' && message.tool_call_id) {
            const meta = state.liveToolStarts[message.tool_call_id];
            const { [message.tool_call_id]: _removed, ...remaining } = state.liveToolStarts;
            return {
              ...state,
              // The name and category the agent loop saved with it, else its tool-start's (a Stop closing result).
              messages: [...state.messages, toolCard(message, callsById(state.messages), meta)],
              liveToolStarts: remaining,
            };
          }
          return {
            ...state,
            messages: [...state.messages, message],
            streamingText: message.role === 'assistant' ? '' : state.streamingText,
            streamingReasoning: message.role === 'assistant' ? '' : state.streamingReasoning,
          };
        }
        case 'question-request':
          return { ...state, pendingQuestion: { requestId: event.requestId, questions: event.questions } };
        case 'permission-request':
          return {
            ...state,
            pendingPermission: {
              requestId: event.requestId,
              tool: event.tool,
              category: event.category,
              arguments: event.arguments,
            },
          };
        case 'done': {
          // input_bar.py: only a turn that ENDED looks for an artifact; one found replaces the open one, none
          // found leaves it alone.
          // A done that beat a Stop still ends the turn as done (ruling T3-m2).
          const reply = lastAssistantIndex(state.messages);
          const found = reply < 0 ? null : extractArtifact(state.messages[reply].content);
          return {
            ...state, agentRunning: false, runId: null, streamingText: '', liveToolStarts: {}, pendingPermission: null, pendingQuestion: null,
            ...turnEnded, messages: withRunTiming(state.messages, event.timing, state.runStartIndex),
            completedTurns: state.completedTurns + 1,
            artifact: found ?? state.artifact,
          };
        }
        case 'stopped':
          // Also clear liveToolStarts and any pendingPermission: a Stop while waiting
          // on a decision (or mid tool-execute) leaves no further event for that call
          // (agent.mts re-throws the abort before building one), so without this a
          // "pending" tool card or a stale permission banner would stay stuck forever.
          return {
            ...state, agentRunning: false, runId: null, streamingText: '', liveToolStarts: {}, pendingPermission: null, pendingQuestion: null,
            ...turnEnded, messages: withRunTiming(state.messages, event.timing, state.runStartIndex),
          };
        case 'error':
          // An error carries no timing (worker.mjs): the line goes, nothing is attached.
          return {
            ...state,
            ...turnEnded,
            agentRunning: false,
            runId: null,
            streamingText: '',
            liveToolStarts: {},
            pendingPermission: null, pendingQuestion: null,
            error: event.message,
          };
        default:
          return state;
      }
    }
    default:
      return state;
  }
}
