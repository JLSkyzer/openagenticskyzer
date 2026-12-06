import { useCallback, useEffect, useRef, useState } from 'react';
import { activateFolder, getGlobalSettings, gitStatus, initProject, listFolders, onAgentEvent, onIndexEvent, openFolderDialog, removeFolder, type ChatMessage, type FolderListItem, type GitStatus } from '../ipc/bridge';
import { noteAgentEvent, waitingFolders, type WaitingPermissions } from '../state/waiting-permissions';
import { useRegisterAction } from '../state/ActionRegistry';
import { KnowledgeSection } from './KnowledgeSection';
import { Modal } from './settings/Modal';
import { useToast } from '../state/ToastProvider';
import { cleanIpcError } from '../ipc/errors';
import { createLatestWins, shouldRefreshGitOn } from '../state/git-refresh';
import { createFolderActivation, type FolderActivation } from '../state/folder-activation';

interface SidebarProps {
  activeFolder: string | null;
  // Passes activate_folder's own history along with the folder — ChatProvider must not
  // re-fetch it separately: a second async round trip can resolve after a send has
  // already started and wipe it out.
  onActivated(folder: string, history: ChatMessage[]): void;
  // The active folder was forgotten from the history with its ✕: the parent closes the conversation like Zone Danger does.
  onActiveClosed?(): void;
  // Bumped by the parent when the history list changed behind the sidebar's back (e.g. a
  // folder removed from the settings' danger zone) so it re-reads it.
  refreshToken?: number;
}

// Mirrors sidebar.py's truncation of the path shown under each folder name.
function truncatePath(path: string, max = 30): string {
  return path.length > max ? `${path.slice(0, max)}…` : path;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
}

export function Sidebar({ activeFolder, onActivated, onActiveClosed, refreshToken = 0 }: SidebarProps) {
  const [folders, setFolders] = useState<FolderListItem[]>([]);
  const [opening, setOpening] = useState(false);
  // The folder each git status was read for travels with it (shown as data-folder on the widget).
  const [git, setGit] = useState<{ folder: string; status: GitStatus | null } | null>(null);
  const gitInfo = git?.status ?? null;
  const [initConfirm, setInitConfirm] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const { notify } = useToast();

  useEffect(() => {
    listFolders()
      .then(setFolders)
      .catch(() => {});
  }, [refreshToken]);

  // activate_folder also starts indexing, which writes <project>/.openagent/index/ — a read landing
  // mid-write can see the folder dirty (state/git-refresh.ts). So the status is read on activation AND
  // again once that folder's indexing settles, and only the latest read is shown.
  const activeFolderRef = useRef(activeFolder);
  activeFolderRef.current = activeFolder;
  const gitReads = useRef<ReturnType<typeof createLatestWins<{ folder: string; status: GitStatus | null }>> | null>(null);
  gitReads.current ??= createLatestWins(setGit);
  const refreshGit = useCallback((folder: string) => {
    gitReads.current?.run(() => gitStatus(folder).then(status => ({ folder, status })));
  }, []);
  useEffect(() => {
    gitReads.current?.cancel();
    setGit(null);
    if (!activeFolder) return;
    refreshGit(activeFolder);
    return () => gitReads.current?.cancel();
  }, [activeFolder, refreshGit]);
  useEffect(
    () =>
      onIndexEvent(event => {
        if (shouldRefreshGitOn(event, activeFolderRef.current)) refreshGit(event.folder);
      }),
    [refreshGit],
  );

  // A permission request asked in a folder that is not on screen: its entry says so (a click opens it, and its chat
  // shows the request). Answering stays in the chat, never here.
  const [waiting, setWaiting] = useState<WaitingPermissions>(() => new Map());
  useEffect(() => onAgentEvent(event => setWaiting(previous => noteAgentEvent(previous, event))), []);
  const waitingElsewhere = new Set(waitingFolders(waiting, activeFolder));

  // Every opening goes through one latest-wins activation (state/folder-activation.ts): two clicks close together
  // apply the folder asked last, and the start-up restore never overrides a folder the user asked for.
  const onActivatedRef = useRef(onActivated);
  onActivatedRef.current = onActivated;
  const activation = useRef<FolderActivation | null>(null);
  activation.current ??= createFolderActivation({
    activate: activateFolder,
    apply: result => {
      setFolders(result.folders);
      // Every opened folder (dialog, history, typed path) is activated under the spelling the history stores (the
      // worker's canonical path): its entry shows as active, and the index events keyed on it reach the indicator,
      // whatever separators were typed or junction was picked.
      onActivatedRef.current(result.folder, result.history);
    },
  });
  /** Resolves true once applied, false when a later opening superseded it; rejects with the worker's error. */
  const activate = useCallback((folder: string) => activation.current!.open(folder), []);
  // An opening that fails (folder deleted since, refused path) says why instead of doing nothing.
  const openFailed = useCallback(
    (error: unknown) => notify(`Impossible d’ouvrir ce dossier : ${cleanIpcError(error)}`, 'negative'),
    [notify],
  );

  // Restaure le dernier dossier utilisé au démarrage (main.py:254-267) — réutilise `activate()`
  // telle quelle : activate_folder renvoie déjà l'historique de chat, et ChatProvider résout déjà
  // la connexion/le modèle et les branches à chaque changement de `activeFolder`, quelle que soit
  // la façon dont il a changé (clic ou restauration automatique). Aucun nouvel op, aucune nouvelle
  // fonction bridge. `activeFolderRef` (plutôt que la prop close dans l'effet) pour ne jamais
  // écraser un dossier déjà activé entre-temps (onboarding, clic manuel) — la même course que
  // Python évite en testant `not state.active_folder` juste avant d'écrire ; et `restore` ne
  // démarre pas si l'utilisateur a déjà demandé un dossier, ni ne s'applique s'il en demande un
  // pendant qu'elle tourne. Une seule tentative par montage (`attempted`). Un dossier supprimé
  // depuis est signalé par un message ; une lecture impossible des réglages ou de l'historique
  // laisse simplement démarrer sans dossier actif.
  const attempted = useRef(false);
  useEffect(() => {
    if (attempted.current) return;
    attempted.current = true;
    (async () => {
      let last: string;
      try {
        const [settings, list] = await Promise.all([getGlobalSettings(), listFolders()]);
        if (activeFolderRef.current || settings.restore_last_folder === false || !list[0]) return;
        last = list[0].path;
      } catch {
        return; /* lecture impossible : on démarre sans dossier actif */
      }
      try {
        await activation.current!.restore(last);
      } catch (error) {
        notify(`Impossible de rouvrir le dernier dossier : ${cleanIpcError(error)}`, 'negative');
      }
    })();
    // Volontairement unique au montage : `activate`/`activeFolder` sont lus via des refs pour que
    // cet effet ne se redéclenche jamais lui-même.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleOpenFolder = useCallback(async () => {
    setOpening(true);
    try {
      // A cancelled dialog answers null: nothing to say.
      const picked = await openFolderDialog();
      if (picked) await activate(picked);
    } catch (error) {
      openFailed(error);
    } finally {
      setOpening(false);
    }
  }, [activate, openFailed]);

  // "📂 Ouvrir un dossier" of the command palette does exactly what the button does.
  useRegisterAction('open-folder', () => void handleOpenFolder());

  // « Chemin du dossier » + « Ouvrir » (parity row 2, sidebar.py::open_folder_prompt): the same activate() as the dialog
  // — history, restore, trust. The worker refuses a relative, missing or non-folder path (core/folders.mts); the toast
  // gives its own reason. Uncontrolled like the message box: Enter reads what is in the field right now.
  const pathRef = useRef<HTMLInputElement>(null);
  const handleOpenTyped = useCallback(async () => {
    const input = pathRef.current;
    if (!input) return;
    // Explorer's « Copier en tant que chemin d'accès » wraps the path in double quotes.
    const typed = input.value.trim().replace(/^"(.*)"$/, '$1').trim();
    if (!typed) { notify('Impossible d’ouvrir ce dossier : chemin vide', 'negative'); return; }
    setOpening(true);
    try {
      if (await activate(typed)) input.value = '';
    } catch (error) {
      openFailed(error);
    } finally {
      setOpening(false);
    }
  }, [activate, notify, openFailed]);

  const handleInitProject = useCallback(() => {
    if (!activeFolder) { notify("Ouvre un dossier d'abord.", 'warning'); return; }
    setInitConfirm(true);
  }, [activeFolder, notify]);

  const confirmInitProject = useCallback(async () => {
    if (!activeFolder) return;
    setInitConfirm(false);
    setInitializing(true);
    try {
      // The dialog's own wording already covers both "create" and "overwrite" — see the
      // rationale in tasks/todo.md (Tâche 85) for why this collapses Python's two-message
      // create-vs-overwrite flow into one confirmation instead of a separate exists-check op.
      const result = await initProject(activeFolder, true);
      notify(result.message, result.success ? 'positive' : 'negative');
    } catch (error) {
      notify(error instanceof Error ? error.message : "Impossible d'initialiser le projet.", 'negative');
    } finally {
      setInitializing(false);
    }
  }, [activeFolder, notify]);

  return (
    <div
      className="flex flex-col"
      style={{ width: 230, flexShrink: 0, background: 'var(--surface)', borderRight: '1px solid var(--border)' }}
    >
      <div className="border-b border-gray-800 p-2">
        <button
          id="oa-open-folder-btn"
          onClick={handleOpenFolder}
          disabled={opening}
          className="w-full rounded-lg bg-purple-600 px-3 py-2 text-xs font-bold text-white hover:bg-purple-700 disabled:opacity-60"
        >
          {opening ? '…' : '📂 Ouvrir un dossier'}
        </button>
        <div className="mt-2 flex gap-1">
          <input
            id="oa-folder-path-input"
            ref={pathRef}
            type="text"
            placeholder="Chemin du dossier"
            aria-label="Chemin du dossier"
            title="Chemin absolu d’un dossier, puis Entrée ou « Ouvrir »"
            spellCheck={false}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void handleOpenTyped();
              }
            }}
            className="min-w-0 flex-1 rounded border border-gray-800 bg-gray-900 px-2 py-1 font-mono text-[11px] text-gray-200 outline-none focus:border-purple-600"
          />
          <button
            id="oa-folder-path-open"
            type="button"
            onClick={() => void handleOpenTyped()}
            disabled={opening}
            className="rounded bg-gray-800 px-2 py-1 text-xs text-gray-200 hover:bg-gray-700 disabled:opacity-60"
          >
            Ouvrir
          </button>
        </div>
        <button
          id="oa-init-project-btn"
          onClick={handleInitProject}
          disabled={initializing}
          className="mt-2 w-full rounded text-xs text-gray-400 hover:text-gray-200 disabled:opacity-60"
        >
          {initializing ? 'Analyse…' : '⚡ Init projet'}
        </button>
      </div>
      {initConfirm && activeFolder && (
        <Modal onClose={() => setInitConfirm(false)}>
          <div className="mb-2 text-sm font-bold text-gray-200">
            Créer ou remplacer OPENAGENT.md à partir de l’analyse de ce dossier ?
          </div>
          <div className="mb-3 break-all font-mono text-xs text-gray-500">{activeFolder}</div>
          <div className="flex gap-2">
            <button id="oa-init-project-confirm-btn" onClick={() => void confirmInitProject()} className="rounded bg-purple-700 px-3 py-1.5 text-xs text-white hover:bg-purple-600">
              Confirmer
            </button>
            <button id="oa-init-project-cancel-btn" onClick={() => setInitConfirm(false)} className="rounded bg-gray-800 px-3 py-1.5 text-xs text-gray-300 hover:bg-gray-700">
              Annuler
            </button>
          </div>
        </Modal>
      )}
      {gitInfo && (
        <div
          data-testid="oa-git-status"
          data-dirty={gitInfo.dirty}
          data-folder={git?.folder}
          className={'px-3 py-1 font-mono text-xs ' + (gitInfo.dirty ? 'text-yellow-400' : 'text-green-400')}
        >
          ⎇ {gitInfo.branch}
          {gitInfo.dirty ? ' ●' : ' ✓'}
        </div>
      )}
      <div className="px-3 pb-1 pt-3 text-xs uppercase tracking-widest text-gray-600">Historique des dossiers</div>
      <div className="flex-1 overflow-y-auto">
        {folders.map(entry => {
          const isActive = entry.path === activeFolder;
          const asks = waitingElsewhere.has(entry.path);
          return (
            <div key={entry.path} className="group relative">
            <button
              data-testid="oa-folder-entry"
              data-path={entry.path}
              data-active={isActive}
              data-permission-waiting={asks ? 'true' : undefined}
              title={asks ? `Une autorisation attend ta réponse dans ${entry.name} : clique pour l’ouvrir.` : undefined}
              onClick={() => activate(entry.path).catch(openFailed)}
              className={
                'oa-folder-entry block w-full border-l-2 px-3 py-2 text-left text-xs ' +
                (isActive
                  ? 'border-purple-500 bg-indigo-950 text-purple-300'
                  : 'border-transparent text-gray-400 hover:bg-gray-900')
              }
            >
              <div className="oa-folder-name truncate font-medium">{entry.name}</div>
              <div className="oa-folder-path truncate text-[11px] text-gray-600">
                {truncatePath(entry.path)} · {formatDate(entry.last_used)}
              </div>
              {asks && (
                <div data-testid="oa-folder-permission-waiting" className="mt-0.5 text-[11px] font-medium text-yellow-500">
                  ⚠ Autorisation en attente
                </div>
              )}
            </button>
            <button
              type="button"
              data-testid="oa-folder-forget"
              aria-label={`${isActive ? 'Fermer' : 'Retirer'} ${entry.name} de l’historique`}
              title={isActive ? 'Fermer ce dossier et le retirer de l’historique (les fichiers ne sont pas touchés)' : 'Retirer de l’historique (les fichiers du dossier ne sont pas touchés)'}
              onClick={() => {
                removeFolder(entry.path).then(list => { setFolders(list); if (isActive) onActiveClosed?.(); }).catch(openFailed);
              }}
              className="absolute right-2 top-2 hidden rounded px-1.5 text-xs text-gray-500 hover:bg-red-950 hover:text-red-300 group-hover:block"
            >
              ✕
            </button>
            </div>
          );
        })}
      </div>
      <KnowledgeSection />
    </div>
  );
}
