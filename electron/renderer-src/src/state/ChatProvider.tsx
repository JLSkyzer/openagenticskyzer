import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import {
  compactConversation,
  decidePermission,
  answerQuestions,
  folderRuns,
  forkBranch,
  getGlobalSettings,
  getIndexStatus,
  getModelStatus,
  getMessages,
  listBranches,
  onAgentEvent,
  onIndexEvent,
  onModelEvent,
  onSettingsChanged,
  sendMessage,
  stop,
  type AgentEvent,
  type Attachment,
  type ChatMessage,
  type IndexState,
} from '../ipc/bridge';
import { cleanIpcError } from '../ipc/errors';
import { canForkAt, currentBranchLabel, nextBranchLabel } from './branches';
import { computeContext, shouldAutoCompact, type ContextUsage } from './context';
import { MIN_LOCAL_CONTEXT } from '../../../core/context-budget.mts';
import { lastUserIndex } from './editing';
import { chatReducer, initialChatState, runToAttach, type ChatState } from './reducer';
import { UnsentMessages, type Unsent } from './unsent';
import { readModelEvent } from './model-event';

// How many recent turn events are kept for a re-attach (see the folder effect): far more than can arrive between the
// worker's snapshot and the page applying it.
const RECENT_EVENTS = 500;

// What the gauge needs from the settings (all global) and from the active model: the window its engine runs with
// (the worker caps it by max_tokens itself — the gauge applies the same rule, state/context.ts).
export interface ContextSettings {
  show_context_bar: boolean;
  auto_compact: boolean;
  compact_threshold: number;
  max_tokens: number | null;
  reserved_tokens: number;
  contextWindow: number;
}
// Same defaults as the settings service, used until the first read answers.
const DEFAULT_CONTEXT_SETTINGS: ContextSettings = {
  show_context_bar: true, auto_compact: true, compact_threshold: 70, max_tokens: null, reserved_tokens: 2048, contextWindow: MIN_LOCAL_CONTEXT,
};

function readContextSettings(global: Record<string, unknown>, contextWindow: number): ContextSettings {
  const number = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
  return {
    show_context_bar: typeof global.show_context_bar === 'boolean' ? global.show_context_bar : DEFAULT_CONTEXT_SETTINGS.show_context_bar,
    auto_compact: typeof global.auto_compact === 'boolean' ? global.auto_compact : DEFAULT_CONTEXT_SETTINGS.auto_compact,
    compact_threshold: number(global.compact_threshold, DEFAULT_CONTEXT_SETTINGS.compact_threshold),
    max_tokens: typeof global.max_tokens === 'number' && Number.isFinite(global.max_tokens) ? global.max_tokens : null,
    reserved_tokens: number(global.reserved_tokens, DEFAULT_CONTEXT_SETTINGS.reserved_tokens),
    contextWindow: number(contextWindow, DEFAULT_CONTEXT_SETTINGS.contextWindow),
  };
}

interface ChatContextValue {
  state: ChatState;
  activeFolder: string | null;
  // The gauge: usage of the messages on screen, derived on every render, never stored.
  context: { usage: ContextUsage; settings: ContextSettings };
  // Summarise the conversation on screen (context_bar.py::trigger_compact). `auto` is the attempt
  // made by the app itself after a turn: it stays silent when there is simply nothing to summarise.
  // index_status (semantic search) for the active folder, shown in the context bar next to the
  // token gauge — real events from the worker's automatic indexing (Tâche 94), not polled.
  indexStatus: { state: IndexState; current?: number; total?: number; message?: string };
  compact(options?: { auto?: boolean }): Promise<void>;
  send(text: string, attachments?: Attachment[]): Promise<void>;
  stopRun(): Promise<void>;
  decide(allow: boolean, always: boolean): Promise<void>;
  // Answers the agent's questions (null: skipped).
  answer(answers: Array<{ selected: string[]; other?: string }> | null): Promise<void>;
  // Branch off the current view right after the user message at `index` (chat.py::_fork_from).
  forkFrom(index: number): Promise<void>;
  switchBranch(id: string): Promise<void>;
  // ✏️ (input_bar.py::edit_message): the message at `index` goes back into the input box and the
  // conversation is cut before it. `draft` is what the box must show; `nonce` changes on every edit so
  // editing the same text twice still refills a box the user emptied in between.
  editMessage(index: number): Promise<void>;
  draft: { text: string; attachments: Attachment[]; nonce: number } | null;
  // A message the worker refused (review finding I1) comes back to the box of the folder it was typed in: `unsentVersion`
  // changes when one is waiting; `takeUnsent` hands over the one of the folder on screen, once (state/unsent.ts).
  unsentVersion: number;
  takeUnsent(): Unsent | null;
  // 🔄 (input_bar.py::regenerate): drop the last user+AI turn and send that user message again.
  regenerate(): Promise<void>;
  // ✕ of the side preview (artifact_panel.py::_close_artifact).
  closeArtifact(): void;
  dismissNotice(): void;
  // The user opened or folded the « Réflexion » block of the message at `index` (ChatState.reasoningChoices).
  chooseReasoning(index: number, open: boolean): void;
}

const ChatContext = createContext<ChatContextValue | null>(null);

interface ChatProviderProps {
  activeFolder: string | null;
  // The Sidebar's own activate_folder call already returns this history — re-fetching
  // it here via a second async round trip is not just redundant, it is a real race: if
  // that fetch resolves after a send() has already started for the new folder, its
  // 'folder-loaded' dispatch resets the whole reducer state and silently discards the
  // in-flight run. Taking it as a prop keeps the dispatch synchronous with the folder
  // change instead.
  initialMessages: ChatMessage[];
  // Lifts {id, label} of the active branch up to App, for components that live OUTSIDE this
  // provider (TopBar's export menu) and so cannot call useChat() themselves — see TopBar.tsx.
  onBranchChange?: (branch: { id: string; label: string }) => void;
  children: ReactNode;
}

export function ChatProvider({ activeFolder, initialMessages, onBranchChange: onBranchChangeProp, children }: ChatProviderProps) {
  // Read through a ref so effects that depend on it (below) don't re-fire just because the parent
  // passed a new inline function identity on every render.
  const onBranchChangeRef = useRef(onBranchChangeProp);
  onBranchChangeRef.current = onBranchChangeProp;
  const onBranchChange = useCallback((branch: { id: string; label: string }) => onBranchChangeRef.current?.(branch), []);
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  const initialMessagesRef = useRef(initialMessages);
  initialMessagesRef.current = initialMessages;
  // Async branch operations run across several awaits: they must read the state and folder as they
  // are when each await resumes, not as they were when the click happened.
  const stateRef = useRef(state);
  stateRef.current = state;
  const activeFolderRef = useRef(activeFolder);
  activeFolderRef.current = activeFolder;

  // The end of a compaction can be delivered before compact() has seen the answer that names it:
  // keep it, compact() replays it right after registering the compaction, so the chat is never left
  // waiting for an event that already went by.
  const endedCompactions = useRef(new Map<string, AgentEvent>());
  // The last turn events, whatever their run: a re-attach replays those of its run, so an event that reached the page
  // before the snapshot's answer is not lost (the reducer skips, by `seq`, those the snapshot already holds).
  const recentEvents = useRef<AgentEvent[]>([]);
  // A run's `perception-unavailable`, posted at its start: no snapshot holds it, and the events of a long reply may push
  // it out of `recentEvents` while the user is in another folder.
  const unseenImages = useRef(new Map<string, AgentEvent>());
  // Refused messages waiting for their folder (I1).
  const unsent = useRef(new UnsentMessages());
  const [unsentVersion, setUnsentVersion] = useState(0);

  useEffect(() => {
    if (!activeFolder) return;
    dispatch({ type: 'folder-loaded', messages: initialMessagesRef.current });
    // A send refused after the user had left this folder: its message is back in the box (InputBar), its reason here.
    const refusal = unsent.current.takeError(activeFolder);
    if (refusal) dispatch({ type: 'send-failed', error: refusal });
    // The saved forks live on disk (unlike the NiceGUI app, which lost them at restart): list them
    // for this folder. `cancelled` drops the answer if the user already moved to another folder.
    let cancelled = false;
    listBranches(activeFolder)
      .then(branches => { if (!cancelled) dispatch({ type: 'branches-loaded', branches }); })
      .catch(error => {
        if (!cancelled) dispatch({ type: 'branch-failed', error: error instanceof Error ? error.message : 'Branches illisibles' });
      });
    // A turn or a summary still running here since the user left the folder (review finding I2): leaving reset the
    // chat, and with it the run's id. Shown again as it is now, so Stop, its permission request and its end work; never
    // over a run this page already follows (the reducer checks). No turn is interrupted by a folder switch.
    folderRuns(activeFolder)
      .then(runs => {
        const run = runToAttach(runs);
        if (cancelled || !run) return;
        dispatch({ type: 'run-attached', run });
        for (const event of recentEvents.current) if (event.runId === run.runId) dispatch({ type: 'agent-event', event });
        const unseen = unseenImages.current.get(run.runId);
        if (unseen) dispatch({ type: 'agent-event', event: unseen });
        const early = run.kind === 'compact' ? endedCompactions.current.get(run.runId) : undefined;
        if (early) dispatch({ type: 'agent-event', event: early });
      })
      .catch(() => { /* an older worker, or one shutting down: the folder opens as before, without the run */ });
    return () => { cancelled = true; };
    // Intentionally keyed on activeFolder alone: this must fire exactly once per folder
    // switch, reading whichever initialMessages the Sidebar handed over for that same
    // switch — not on every initialMessages identity change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFolder]);

  useEffect(
    () =>
      onAgentEvent(event => {
        if (event.kind === 'compacted' || event.kind === 'compact-failed') endedCompactions.current.set(event.runId, event);
        if (event.kind === 'perception-unavailable') unseenImages.current.set(event.runId, event);
        if (typeof event.seq === 'number') {
          recentEvents.current.push(event);
          if (recentEvents.current.length > RECENT_EVENTS) recentEvents.current.splice(0, recentEvents.current.length - RECENT_EVENTS);
        }
        dispatch({ type: 'agent-event', event });
        // An ended run is never re-attached: its notice is no longer needed here (the one on screen is in the state).
        if (event.kind === 'done' || event.kind === 'stopped' || event.kind === 'error') unseenImages.current.delete(event.runId);
      }),
    [],
  );

  // Settings and model window of the gauge: read again for each folder and after any save made elsewhere
  // (settings dialog, model dialog) — the bridge announces those — and kept live by the 'model' event each turn
  // posts once its engine has loaded (the real window may differ from MIN_LOCAL_CONTEXT).
  const [contextSettings, setContextSettings] = useState<ContextSettings>(DEFAULT_CONTEXT_SETTINGS);
  const [settingsVersion, setSettingsVersion] = useState(0);
  useEffect(() => onSettingsChanged(() => setSettingsVersion(version => version + 1)), []);
  // The window is the one of THIS folder's model: its project's own model when it has one, else the default one.
  useEffect(() => {
    let cancelled = false;
    Promise.all([getGlobalSettings(), getModelStatus(activeFolder)])
      .then(([global, status]) => {
        if (cancelled) return;
        setContextSettings(readContextSettings(global, status.contextWindow));
      })
      .catch(() => { /* keep what is shown: a gauge that cannot read its settings must not break the chat */ });
    return () => { cancelled = true; };
  }, [activeFolder, settingsVersion]);
  // Another folder's turn (another project, maybe another model) changes nothing here; a turn whose project model is
  // gone says so once (state/model-event.ts).
  const noticedRuns = useRef(new Set<string>());
  useEffect(
    () =>
      onModelEvent(status => {
        const { contextWindow, notice } = readModelEvent(status, activeFolderRef.current, noticedRuns.current);
        if (contextWindow !== null) {
          setContextSettings(previous => (previous.contextWindow === contextWindow ? previous : { ...previous, contextWindow }));
        }
        if (notice) dispatch({ type: 'show-notice', notice });
      }),
    [],
  );

  // index_status: read the current state once per folder switch (in case indexing already
  // finished or is mid-flight before this mount), then keep it live from the worker's own events —
  // filtered to the active folder, since the worker may be indexing a DIFFERENT one in the background
  // (e.g. the startup pre-warm of the last-used folder while the user has since opened another).
  const [indexStatus, setIndexStatus] = useState<{ state: IndexState; current?: number; total?: number; message?: string }>({ state: 'idle' });
  useEffect(() => {
    setIndexStatus({ state: 'idle' });
    if (!activeFolder) return;
    let cancelled = false;
    getIndexStatus(activeFolder)
      .then(status => { if (!cancelled) setIndexStatus(status); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [activeFolder]);
  useEffect(
    () =>
      onIndexEvent(event => {
        if (event.folder === activeFolderRef.current) setIndexStatus(event);
      }),
    [],
  );

  // Notifies App of the active branch's id/label whenever it changes, so TopBar (outside this
  // provider) can show "Depuis : <branche>" in the export menu without needing useChat() itself.
  useEffect(() => {
    onBranchChange?.({ id: state.currentBranchId, label: currentBranchLabel(state.branches, state.currentBranchId) });
  }, [state.currentBranchId, state.branches, onBranchChange]);

  const usage = useMemo(
    () => computeContext(state.messages, { contextWindow: contextSettings.contextWindow, max_tokens: contextSettings.max_tokens, reserved_tokens: contextSettings.reserved_tokens }, state.agentRunning),
    [state.messages, state.agentRunning, contextSettings],
  );

  const compact = useCallback(async (options?: { auto?: boolean }) => {
    const folder = activeFolderRef.current;
    const before = stateRef.current;
    if (!folder || before.agentRunning || before.compacting) return;
    try {
      const { compactionId } = await compactConversation(folder, before.currentBranchId);
      if (activeFolderRef.current !== folder) return;
      dispatch({ type: 'compaction-started', id: compactionId });
      const early = endedCompactions.current.get(compactionId);
      if (early) dispatch({ type: 'agent-event', event: early });
      endedCompactions.current.delete(compactionId);
    } catch (error) {
      // The worker's own reason (e.g. no .gguf active), without Electron's IPC wrapper.
      const message = error instanceof Error ? cleanIpcError(error) : 'Compression impossible';
      // Automatic attempts run after every turn: "nothing to summarise yet" is not worth an error each time.
      if (options?.auto && /Pas assez de messages/.test(message)) return;
      dispatch({ type: 'show-error', error: message });
    }
  }, []);

  // input_bar.py: after a turn that ended normally, compact when the setting is on and the gauge is at
  // the threshold. One attempt per finished turn — never a loop: if the summary still leaves the gauge
  // high (a huge last exchange), the next attempt waits for the next turn.
  useEffect(() => {
    if (state.completedTurns === 0) return;
    if (shouldAutoCompact(contextSettings, usage.pct)) void compact({ auto: true });
    // Keyed on the turn counter alone on purpose: the values read here are those of the render that
    // followed the turn's last message, which is exactly the moment the gauge must be judged.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.completedTurns]);

  const forkFrom = useCallback(async (index: number) => {
    const folder = activeFolderRef.current;
    const before = stateRef.current;
    if (!folder || before.agentRunning) return;
    const source = before.currentBranchId;
    const message = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);
    try {
      const persisted = await getMessages(folder, source);
      if (activeFolderRef.current !== folder) return;
      if (!canForkAt(persisted, before.messages, index)) {
        // Branching at a guessed place would be worse than not branching: show what is really saved.
        dispatch({ type: 'branch-switched', id: source, messages: persisted });
        dispatch({ type: 'branch-failed', error: 'La conversation affichée ne correspondait plus à celle enregistrée : elle a été rechargée, réessaie.' });
        return;
      }
      const created = await forkBranch(folder, source, index + 1, nextBranchLabel(before.branches));
      const [branches, messages] = await Promise.all([listBranches(folder), getMessages(folder, created.id)]);
      if (activeFolderRef.current !== folder) return;
      // A message sent while the fork was being created keeps the view it started on; the new
      // branch still exists, so it must appear in the selector.
      if (stateRef.current.agentRunning) { dispatch({ type: 'branches-loaded', branches }); return; }
      dispatch({ type: 'branch-created', id: created.id, label: created.label, branches, messages });
    } catch (error) {
      dispatch({ type: 'branch-failed', error: message(error, 'Impossible de créer la branche') });
    }
  }, []);

  const switchBranch = useCallback(async (id: string) => {
    const folder = activeFolderRef.current;
    const before = stateRef.current;
    if (!folder || before.agentRunning || id === before.currentBranchId) return;
    try {
      const messages = await getMessages(folder, id);
      if (activeFolderRef.current !== folder) return;
      dispatch({ type: 'branch-switched', id, messages });
    } catch (error) {
      dispatch({ type: 'branch-failed', error: error instanceof Error ? error.message : 'Impossible de changer de branche' });
    }
  }, []);

  // What ✏️ and 🔄 both need before touching the view: the saved conversation must still match what is
  // shown at `index` (same guard as the fork — cutting at a guessed place would destroy the wrong turn).
  // When it does not, the saved one is shown instead and the user is told. Returns the saved messages'
  // verdict: true = safe to cut here.
  const viewMatchesSaved = useCallback(async (folder: string, index: number): Promise<boolean> => {
    const before = stateRef.current;
    const persisted = await getMessages(folder, before.currentBranchId);
    if (activeFolderRef.current !== folder) return false;
    if (canForkAt(persisted, before.messages, index)) return true;
    dispatch({ type: 'branch-switched', id: before.currentBranchId, messages: persisted });
    dispatch({ type: 'branch-failed', error: 'La conversation affichée ne correspondait plus à celle enregistrée : elle a été rechargée, réessaie.' });
    return false;
  }, []);

  const [draft, setDraft] = useState<{ text: string; attachments: Attachment[]; nonce: number } | null>(null);

  const editMessage = useCallback(async (index: number) => {
    const folder = activeFolderRef.current;
    const before = stateRef.current;
    if (!folder || before.agentRunning || before.compacting) return;
    try {
      if (!(await viewMatchesSaved(folder, index))) return;
      const now = stateRef.current;
      if (now.agentRunning || now.compacting) return; // a run started while the saved copy was being read
      const text = now.messages[index].content;
      // Cutting the message also cuts its files: they come back with the text so nothing has to be attached again.
      const attachments = now.messages[index].attachments ?? [];
      dispatch({ type: 'messages-truncated', keep: index });
      setDraft(previous => ({ text, attachments, nonce: (previous?.nonce ?? 0) + 1 }));
    } catch (error) {
      dispatch({ type: 'show-error', error: error instanceof Error ? error.message : 'Impossible d’éditer ce message' });
    }
  }, [viewMatchesSaved]);

  const regenerate = useCallback(async () => {
    const folder = activeFolderRef.current;
    const before = stateRef.current;
    if (!folder || before.agentRunning || before.compacting) return;
    const index = lastUserIndex(before.messages);
    if (index < 0) return;
    try {
      if (!(await viewMatchesSaved(folder, index))) return;
      const now = stateRef.current;
      if (now.agentRunning || now.compacting) return;
      const text = now.messages[index].content;
      // The message goes again WITH its files (the original lost them, which silently changed the question).
      const attachments = now.messages[index].attachments;
      // The timer runs from the click, not from the worker's reply (which comes after the model is checked).
      const startedAt = Date.now();
      const { runId } = await sendMessage(folder, now.currentBranchId, text, index, attachments);
      // As for send: another folder opened meanwhile, the run is re-attached when this one is opened again.
      if (activeFolderRef.current !== folder) return;
      dispatch({ type: 'send-started', runId, text, keep: index, attachments, startedAt });
    } catch (error) {
      // Nothing was cut (the view is cut by send-started only): a refusal loses no text.
      if (activeFolderRef.current !== folder) return;
      dispatch({ type: 'show-error', error: error instanceof Error ? error.message : 'Impossible de régénérer la réponse' });
    }
  }, [viewMatchesSaved]);

  const dismissNotice = useCallback(() => dispatch({ type: 'clear-notice' }), []);
  const closeArtifact = useCallback(() => dispatch({ type: 'artifact-closed' }), []);
  const chooseReasoning = useCallback((index: number, open: boolean) => dispatch({ type: 'reasoning-toggled', index, open }), []);

  const send = useCallback(
    async (text: string, attachments?: Attachment[]) => {
      const folder = activeFolder;
      if (!folder || !text.trim()) return;
      // After ✏️ the view is shorter than what is saved: hand the cut over so the worker applies it.
      const keep = state.truncatedTo ?? undefined;
      try {
        const startedAt = Date.now();
        const { runId } = await sendMessage(folder, state.currentBranchId, text, keep, attachments);
        // Another folder opened meanwhile: this chat is not the run's. The run goes on; coming back re-attaches it.
        if (activeFolderRef.current !== folder) return;
        dispatch({ type: 'send-started', runId, text, keep, attachments, startedAt });
      } catch (error) {
        // Without this, a rejected IPC call (e.g. no .gguf active, or its file gone, or another model running) left
        // the send silently doing nothing. The box was emptied when the message left: the text and its files come
        // back to the folder they were typed in (I1), the reason is shown there, now or when it is opened again.
        const reason = error instanceof Error ? cleanIpcError(error) : 'Échec de l’envoi du message';
        const onScreen = activeFolderRef.current === folder;
        unsent.current.refused(folder, { text, attachments: attachments ?? [] }, onScreen ? undefined : reason);
        if (onScreen) dispatch({ type: 'send-failed', error: reason });
        setUnsentVersion(version => version + 1);
      }
    },
    [activeFolder, state.currentBranchId, state.truncatedTo],
  );

  const takeUnsent = useCallback(() => {
    const folder = activeFolderRef.current;
    return folder ? unsent.current.take(folder) : null;
  }, []);

  // « Arrêt en cours… » and a disabled button at once, until the turn's stopped (or done) arrives. A stop that never
  // reached the worker gives the button back with the reason, rather than a button stuck disabled.
  const stopRun = useCallback(async () => {
    const runId = state.runId;
    if (!runId) return;
    dispatch({ type: 'stop-requested' });
    try {
      await stop(runId);
    } catch (error) {
      dispatch({ type: 'stop-failed', error: cleanIpcError(error) });
    }
  }, [state.runId]);

  // Rejects when the decision did not reach the worker: the request stays on screen, the banner says why and gives its
  // buttons back (PermissionBanner.tsx).
  const decide = useCallback(
    async (allow: boolean, always: boolean) => {
      if (!state.runId || !state.pendingPermission) return;
      await decidePermission(state.runId, state.pendingPermission.requestId, allow, always);
      dispatch({ type: 'permission-decided' });
    },
    [state.runId, state.pendingPermission],
  );

  const answer = useCallback(
    async (answers: Array<{ selected: string[]; other?: string }> | null) => {
      if (!state.runId || !state.pendingQuestion) return;
      await answerQuestions(state.runId, state.pendingQuestion.requestId, answers);
      dispatch({ type: 'question-answered' });
    },
    [state.runId, state.pendingQuestion],
  );

  return (
    <ChatContext.Provider
      value={{ state, activeFolder, context: { usage, settings: contextSettings }, indexStatus, compact, send, stopRun, decide, answer, forkFrom, switchBranch, editMessage, draft, unsentVersion, takeUnsent, regenerate, closeArtifact, dismissNotice, chooseReasoning }}
    >
      {children}
    </ChatContext.Provider>
  );
}

export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat doit être utilisé à l’intérieur de ChatProvider');
  return ctx;
}
