import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react';
import { useChat } from '../state/ChatProvider';
import { ModelButton } from './model/ModelButton';
import { ChatChoiceBar } from './model/ChatChoiceBar';
import { PromptPicker } from './PromptPicker';
import { AttachmentChips } from './AttachmentChips';
import { MicButton } from './MicButton';
import { useRegisterAction } from '../state/ActionRegistry';
import { useToast } from '../state/ToastProvider';
import { ACCEPT_ATTRIBUTE, isMediaFile, processMediaUpload, processUpload } from '../state/upload';
import { withUnsent } from '../state/unsent';
import { editCancelledBy } from '../state/editing';
import { sendBlock } from '../state/send-gate';
import { pluginCommandExpand, pluginCommandsList, type Attachment, type PluginCommandView } from '../ipc/bridge';
import { matchedCommand, slashSuggestions } from '../state/slash-commands';
import { useT } from '../i18n/useT';

// Uncontrolled textarea (ref, not useState) — matches input_bar.py's intent (plain text
// box, no per-keystroke React state) and avoids re-rendering the whole bar on every key.
export function InputBar() {
  const { state, activeFolder, send, stopRun, draft, unsentVersion, takeUnsent, compact } = useChat();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [dragging, setDragging] = useState(false);
  // Messages written while the agent works: they leave one by one when the turn ends by itself, or at once with
  // « Envoyer maintenant » (which stops the turn first). A manual Stop holds them until the user releases one.
  const [queue, setQueue] = useState<Array<{ id: number; text: string; files: Attachment[] }>>([]);
  const queueIdRef = useRef(0);
  const holdQueue = useRef(false);
  const [queueTick, setQueueTick] = useState(0);
  const { notify } = useToast();
  const t = useT();

  // P-014 idea 62: slash commands of the plugins the user enabled. Empty (the usual case) leaves the box as it was.
  const [slashCommands, setSlashCommands] = useState<PluginCommandView[]>([]);
  const [suggestions, setSuggestions] = useState<PluginCommandView[]>([]);
  const slashRef = useRef<PluginCommandView[]>([]);
  slashRef.current = slashCommands;
  const refreshCommands = useCallback(() => { pluginCommandsList().then(setSlashCommands).catch(() => setSlashCommands([])); }, []);
  useEffect(() => { refreshCommands(); }, [refreshCommands, activeFolder]);
  const updateSuggestions = useCallback(() => {
    setSuggestions(slashSuggestions(textRef.current?.value ?? '', slashRef.current));
  }, []);
  const pickSuggestion = useCallback((name: string) => {
    const el = textRef.current;
    if (!el) return;
    el.value = `/${name} `;
    setSuggestions([]);
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  // ✏️ hands a message back: like a prompt from the library it REPLACES what was typed, takes the focus and
  // puts the caret at the end. Keyed on the nonce, so editing the same message twice refills the box again. Its
  // files come back with it (cutting the message cut them too), so nothing has to be attached again.
  useEffect(() => {
    const el = textRef.current;
    if (!draft || !el) return;
    el.value = draft.text;
    setAttachments(draft.attachments);
    el.focus();
    el.setSelectionRange(draft.text.length, draft.text.length);
  }, [draft?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // A change of branch, a fork or a summary cancelled the ✏️ edit (reducer `editCancels`): the edited text and its files
  // leave the box, so they are neither sent into another conversation nor appended instead of replacing.
  const clearBox = useCallback(() => {
    if (textRef.current) textRef.current.value = '';
    setAttachments([]);
  }, []);
  const editCancels = useRef(state.editCancels);
  useEffect(() => {
    if (editCancels.current === state.editCancels) return;
    editCancels.current = state.editCancels;
    clearBox();
  }, [state.editCancels, clearBox]);
  // A change of folder cancels it too. Handled here, in the same commit as the folder change and BEFORE the effect
  // below: a message refused in the new folder comes back after the box was emptied, never wiped with it. The state
  // read is still the previous folder's (its 'folder-loaded' is dispatched after this commit).
  const editPending = useRef(false);
  const shownFolder = useRef(activeFolder);
  useEffect(() => {
    if (shownFolder.current === activeFolder) return;
    shownFolder.current = activeFolder;
    if (editPending.current) clearBox();
  }, [activeFolder, clearBox]);
  editPending.current = editCancelledBy(state);

  // A message the worker refused comes back here once its folder is on screen (at once, or when that folder is opened
  // again): unlike ✏️ it never replaces what was typed since — it goes first, the new text and files stay (state/unsent.ts).
  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    const back = takeUnsent();
    if (!back) return;
    el.value = withUnsent({ text: el.value, attachments: [] }, back).text;
    setAttachments(current => withUnsent({ text: '', attachments: current }, back).attachments);
    el.focus();
  }, [unsentVersion, activeFolder, takeUnsent]);

  // input_bar.py::_handle_upload, for a chosen, pasted or dropped file: processed here, added to what will be
  // sent, and reported the same three ways (added / unsupported / error).
  // Files still being read are counted: the send waits for them (state/send-gate.ts), and the bar says so.
  const readingRef = useRef(0);
  const [readingFiles, setReadingFiles] = useState(0);
  const addFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    readingRef.current += files.length;
    setReadingFiles(readingRef.current);
    for (const file of files) {
      try {
        const attachment = isMediaFile(file.name)
          ? processMediaUpload(file.name, window.openagent.pathForFile(file), file.size)
          : await processUpload(file.name, new Uint8Array(await file.arrayBuffer()));
        if (attachment) {
          setAttachments(current => [...current, attachment]);
          notify(t('input.added', { name: file.name }), 'positive');
        } else {
          notify(t('input.unsupported', { name: file.name }), 'warning');
        }
      } catch (error) {
        notify(`Erreur upload : ${error instanceof Error ? error.message : String(error)}`, 'negative');
      } finally {
        readingRef.current -= 1;
        setReadingFiles(readingRef.current);
      }
    }
  }, [notify]);

  // A file dropped anywhere else in the window would make Electron navigate to it and unload the whole app.
  useEffect(() => {
    const swallow = (event: globalThis.DragEvent) => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault(); };
    window.addEventListener('dragover', swallow);
    window.addEventListener('drop', swallow);
    return () => { window.removeEventListener('dragover', swallow); window.removeEventListener('drop', swallow); };
  }, []);

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...event.clipboardData.files];
    if (files.length === 0) return; // plain text: the box pastes it as usual
    event.preventDefault();
    void addFiles(files);
  };
  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');
  const handleDragOver = (event: DragEvent) => { if (hasFiles(event)) { event.preventDefault(); setDragging(true); } };
  const handleDragLeave = (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); };
  const handleDrop = (event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    setDragging(false);
    void addFiles([...event.dataTransfer.files]);
  };

  // True from the moment a message leaves the box until send() has answered. `state.agentRunning` only turns true once
  // the worker accepted the turn, and the worker does not refuse a second turn in the same folder: an Enter pressed in
  // between, the box refilled, started two turns at once (parity row 7, 2026-10-05).
  const sendingRef = useRef(false);

  const handleSend = useCallback(async () => {
    const el = textRef.current;
    // While a summary is being made the transcript is rewritten: a message sent now would be lost in it. While a file is
    // still being read, the message would leave without it. Checked BEFORE the box is emptied, so the typed text stays
    // for when the hold is over. `readingFiles` is the rendered count, updated in the same render as `attachments`.
    if (!el) return;
    const block = sendBlock({ text: el.value, sending: sendingRef.current, running: state.agentRunning, compacting: state.compacting, readingFiles });
    if (block === 'running' && !state.compacting && el.value.trim() && readingFiles === 0 && !sendingRef.current) {
      const entry = { id: ++queueIdRef.current, text: el.value, files: attachments };
      el.value = '';
      setAttachments([]);
      setQueue(current => [...current, entry]);
      return;
    }
    if (block !== null) return;
    let text = el.value;
    // A known plugin command is replaced by its prompt text (arguments filled in) before leaving; a refusal keeps the typed text.
    // « /compact »: summarises the conversation to start again light (e.g. before going from a 1M online model to a 32k
    // local one), like the context bar's button. Never sent to the model.
    if (text.trim().toLowerCase() === '/compact') {
      el.value = '';
      void compact();
      return;
    }
    const slash = matchedCommand(text, slashRef.current);
    if (slash) {
      try {
        text = (await pluginCommandExpand(slash.command.name, slash.args)).text;
      } catch (error) {
        notify(`Commande /${slash.command.name} : ${error instanceof Error ? error.message : String(error)}`, 'negative');
        return;
      }
    }
    const files = attachments;
    sendingRef.current = true;
    el.value = '';
    setSuggestions([]);
    setAttachments([]); // the files leave with the message (state.attached_files.clear()); a refusal gives both back
    try {
      await send(text, files);
    } finally {
      sendingRef.current = false;
    }
  }, [send, state.agentRunning, state.compacting, attachments, readingFiles, notify]);

  useEffect(() => { if (state.agentRunning) holdQueue.current = false; }, [state.agentRunning]);
  // The turn ended by itself: the first waiting message goes out.
  useEffect(() => {
    if (state.agentRunning || state.stopping || state.compacting || sendingRef.current || holdQueue.current || queue.length === 0) return;
    const [next, ...rest] = queue;
    setQueue(rest);
    sendingRef.current = true;
    void send(next.text, next.files).finally(() => { sendingRef.current = false; setQueueTick(tick => tick + 1); });
  }, [state.agentRunning, state.stopping, state.compacting, queue, queueTick, send]);
  const sendNow = (id: number) => {
    setQueue(current => [...current.filter(entry => entry.id === id), ...current.filter(entry => entry.id !== id)]);
    holdQueue.current = false;
    if (state.agentRunning) stopRun(); else setQueueTick(tick => tick + 1);
  };

  // The picker hands the filled-in template over. As in prompt_library.py it REPLACES what was typed (the
  // user chose it on purpose), gives the box the focus back and, here, puts the caret at the end so a
  // template that ends open ("Analyse cette erreur :") can be continued right away.
  const applyPrompt = useCallback((text: string) => {
    const el = textRef.current;
    setPickerOpen(false);
    if (!el) return;
    el.value = text;
    el.focus();
    el.setSelectionRange(text.length, text.length);
  }, []);

  // The microphone's text is appended to what is typed (after a space when the box does not end on one) and never sent.
  const appendDictation = useCallback((text: string) => {
    const el = textRef.current;
    if (!el) return;
    const before = el.value;
    el.value = before === '' || /\s$/.test(before) ? `${before}${text}` : `${before} ${text}`;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  // "📋 Bibliothèque de prompts" of the command palette opens the same window as the ✦ button.
  useRegisterAction('open-prompts', () => setPickerOpen(true));

  const closePicker = useCallback(() => {
    setPickerOpen(false);
    textRef.current?.focus();
  }, []);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      // "/" as the very first character of an empty box opens the prompt library. Unlike the NiceGUI
      // version the slash is NOT typed into the box (a stray "/" stayed behind when the picker was
      // closed). Shift is allowed: on an AZERTY keyboard "/" is Shift+":".
      // With plugin commands enabled the slash is typed instead, and the menu below the box suggests them (the ✦ button still opens the library).
      if (event.key === 'Tab' && suggestions.length > 0) {
        event.preventDefault();
        pickSuggestion(suggestions[0].name);
        return;
      }
      if (event.key === 'Escape' && suggestions.length > 0) { setSuggestions([]); return; }
      if (event.key === '/' && !event.ctrlKey && !event.altKey && !event.metaKey && event.currentTarget.value === '' && slashRef.current.length === 0) {
        event.preventDefault();
        setPickerOpen(true);
        return;
      }
      // Enter alone sends; Shift/Ctrl/Alt+Enter inserts a newline (native textarea
      // behavior, untouched).
      if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        void handleSend();
      }
    },
    [handleSend, suggestions, pickSuggestion],
  );

  return (
    <div
      data-testid="oa-input-col"
      data-dragging={dragging ? 'true' : undefined}
      className="oa-input-col flex flex-col gap-1 px-3 pb-3 pt-2"
      style={{ background: 'var(--surface, #111)', borderTop: '1px solid var(--border, #1e1e1e)', outline: dragging ? '2px dashed #9333ea' : 'none', outlineOffset: -4 }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="flex items-end gap-2">
        <textarea
          id="oa-input-ta"
          ref={textRef}
          rows={2}
          placeholder="Un message…"
          onKeyDown={handleKeyDown}
          onKeyUp={updateSuggestions}
          onPaste={handlePaste}
          className="oa-input-ta min-h-[40px] flex-1 resize-y rounded-lg px-3 py-2 text-xs outline-none"
          style={{ background: '#1a1a1a', border: '1px solid #2a2a2a', color: '#e0e0e0' }}
        />
        <ModelButton activeFolder={activeFolder} />
        <button
          id="oa-prompt-btn"
          type="button"
          title={t('input.prompts')}
          aria-label={t('input.prompts')}
          onClick={() => setPickerOpen(true)}
          className="flex h-10 w-8 shrink-0 items-center justify-center rounded-lg text-sm text-purple-400 hover:text-purple-300"
          style={{ background: '#111827', border: '1px solid #1f2937' }}
        >
          ✦
        </button>
        {/* input_bar.py: a hidden multi-file picker behind the 📎 button; the file types are the ones processUpload knows. */}
        <input
          ref={fileRef}
          id="oa-file-input"
          data-testid="oa-file-input"
          type="file"
          multiple
          accept={ACCEPT_ATTRIBUTE}
          className="hidden"
          onChange={event => {
            const files = [...(event.target.files ?? [])];
            event.target.value = ''; // the same file can be chosen again
            void addFiles(files);
          }}
        />
        <button
          id="oa-attach-btn"
          type="button"
          title="Joindre des fichiers"
          aria-label="Joindre des fichiers"
          onClick={() => fileRef.current?.click()}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm text-gray-300"
          style={{ background: '#111827', border: '1px solid #374151' }}
        >
          📎
        </button>
        <MicButton folder={activeFolder} onText={appendDictation} />
        {/* Disabled from the Stop click until the turn has really ended (stopped, or a done that beat it). */}
        <button
          id="oa-send-btn"
          onClick={() => { if (state.agentRunning) { holdQueue.current = true; stopRun(); } else void handleSend(); }}
          disabled={state.stopping || (!state.agentRunning && readingFiles > 0)}
          {...(state.stopping ? { title: t('input.stopping'), 'aria-label': t('input.stopping') } : {})}
          {...(!state.agentRunning && readingFiles > 0 ? { title: 'Lecture des fichiers joints en cours…', 'aria-label': 'Lecture des fichiers joints en cours…' } : {})}
          className="oa-send-btn flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white"
          style={{ background: state.agentRunning ? '#b91c1c' : '#9333ea', border: 'none', cursor: state.stopping ? 'wait' : 'pointer', opacity: state.stopping ? 0.6 : 1 }}
        >
          {state.agentRunning ? '■' : '➤'}
        </button>
      </div>
      {suggestions.length > 0 && (
        <div data-testid="oa-slash-menu" role="listbox" className="flex flex-col rounded-lg text-xs" style={{ background: '#111827', border: '1px solid #1f2937' }}>
          {suggestions.map(command => (
            <button key={command.name} type="button" role="option" aria-selected={false} onClick={() => pickSuggestion(command.name)}
              className="flex items-baseline gap-2 px-3 py-1.5 text-left text-gray-200 hover:bg-gray-800">
              <span className="text-purple-300">/{command.name}</span>
              {command.argumentHint && <span className="text-gray-500">{command.argumentHint}</span>}
              <span className="min-w-0 flex-1 truncate text-gray-500">{command.description}</span>
            </button>
          ))}
          <span className="px-3 py-1 text-[10px] text-gray-600">{t('input.slashHelp')}</span>
        </div>
      )}
      {queue.length > 0 && (
        <div data-testid="oa-queue" className="flex flex-col gap-1">
          {queue.map(entry => (
            <div key={entry.id} className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs text-gray-300" style={{ background: '#111827', border: '1px solid #1f2937' }}>
              <span className="text-gray-500">En attente</span>
              <span className="min-w-0 flex-1 truncate">{entry.text}</span>
              <button type="button" data-testid="oa-queue-now" onClick={() => sendNow(entry.id)} className="shrink-0 rounded border border-purple-500 px-2 py-0.5 text-purple-200 hover:bg-gray-800">
                Envoyer maintenant
              </button>
              <button type="button" aria-label="Retirer de la file" title="Retirer de la file" onClick={() => setQueue(current => current.filter(item => item.id !== entry.id))} className="shrink-0 text-gray-500 hover:text-red-400">✕</button>
            </div>
          ))}
        </div>
      )}
      <AttachmentChips
        attachments={attachments}
        onRemove={index => setAttachments(current => current.filter((_, i) => i !== index))}
        onReplace={(index, attachment) => setAttachments(current => current.map((item, i) => (i === index ? attachment : item)))}
      />
      {readingFiles > 0 && (
        <span data-testid="oa-attach-reading" role="status" className="text-[11px] text-yellow-500">
          ⏳ Lecture {readingFiles > 1 ? `de ${readingFiles} fichiers joints` : 'du fichier joint'} en cours… L’envoi attend qu’elle soit finie.
        </span>
      )}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px]" style={{ color: 'var(--text-muted, #6b7280)' }}>
          {t('input.help')}
        </span>
        <ChatChoiceBar activeFolder={activeFolder} />
      </div>
      {pickerOpen && <PromptPicker activeFolder={activeFolder} onApply={applyPrompt} onClose={closePicker} />}
    </div>
  );
}
