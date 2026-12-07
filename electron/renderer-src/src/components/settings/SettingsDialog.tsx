import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTheme } from '../../theme/ThemeProvider';
import { useT } from '../../i18n/useT';
import { AppearanceTab } from './AppearanceTab';
import { ContextTab } from './ContextTab';
import { DangerTab } from './DangerTab';
import { FolderTab } from './FolderTab';
import { GeneralTab } from './GeneralTab';
import { HardwareTab } from './HardwareTab';
import { ModelsTab } from './ModelsTab';
import { PerceptionTab } from './PerceptionTab';
import { PermissionsTab } from './PermissionsTab';
import { ToolsTab } from './ToolsTab';
import { Modal } from './Modal';
import { closeNeedsConfirm, saveSettingsParts, type SaveOutcome } from './settings-save';
import { useProjectDraft, useSettingsDraft } from './useSettingsDraft';

export type TabId = 'general' | 'appearance' | 'context' | 'hardware' | 'models' | 'perception' | 'permissions' | 'tools' | 'folder' | 'danger';
const TAB_IDS: readonly TabId[] = ['general', 'appearance', 'context', 'hardware', 'models', 'perception', 'permissions', 'tools', 'folder', 'danger'];
/** A tab named by a page event (bridge.ts openSettings), or null when it names none. */
export function asTabId(value: unknown): TabId | null {
  return TAB_IDS.includes(value as TabId) ? (value as TabId) : null;
}

function basename(path: string): string {
  return path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || path;
}

// Layout copied from settings.py: maximized dialog, 200px left rail (#111) with a
// "Paramètres" header and 9 vertical tabs (« Matériel » added after Contexte & Mémoire, « Perception » after Matériel),
// scrollable content on the right with the Enregistrer / Fermer footer at its end.
interface SettingsDialogProps {
  activeFolder: string | null;
  /** The tab shown when the dialog opens (« Ouvrir Perception »); « Général » by default. */
  initialTab?: TabId;
  /** Changed by each new request for a tab: asked again while open, the dialog goes back to initialTab. */
  tabRequest?: number;
  onClose(): void;
  onHistoryCleared(): void;
  onFolderRemoved(): void;
}

export function SettingsDialog({ activeFolder, initialTab = 'general', tabRequest = 0, onClose, onHistoryCleared, onFolderRemoved }: SettingsDialogProps) {
  const t = useT();
  const [tab, setTab] = useState<TabId>(initialTab);
  useEffect(() => { setTab(initialTab); }, [initialTab, tabRequest]);
  const draft = useSettingsDraft();
  // The folder's draft lives here, not in its tab: a change of tab keeps it and the footer saves it.
  const projectDraft = useProjectDraft(activeFolder);
  const theme = useTheme();
  // After a global reset the live theme and the open form must show the defaults again.
  const globalReset = () => {
    void theme.reload();
    draft.reload();
  };

  // The footer's own report of its last save (both drafts); null shows the global draft's own status, as before.
  const [outcome, setOutcome] = useState<SaveOutcome | null>(null);
  const [footerSaving, setFooterSaving] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  // A new edit, or a save started elsewhere (a tab committing on its own), makes the last report stale.
  useEffect(() => {
    if (draft.dirty || projectDraft.dirty) setOutcome(null);
  }, [draft.dirty, projectDraft.dirty]);
  useEffect(() => {
    if ((draft.saving || projectDraft.saving) && !footerSaving) setOutcome(null);
  }, [draft.saving, projectDraft.saving, footerSaving]);

  const saveAll = async (): Promise<SaveOutcome> => {
    setFooterSaving(true);
    try {
      const result = await saveSettingsParts(
        { dirty: draft.dirty, save: draft.trySave },
        activeFolder ? { dirty: projectDraft.dirty, save: projectDraft.trySave } : null,
      );
      setOutcome(result);
      return result;
    } finally {
      setFooterSaving(false);
    }
  };

  const requestClose = () => {
    if (closeNeedsConfirm([draft, activeFolder ? projectDraft : null])) setConfirmClose(true);
    else onClose();
  };
  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;

  useEffect(() => {
    // Stacked modals (the confirmation below included) catch Escape first, in the capture phase.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') requestCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const shownStatus = outcome ? outcome.status : draft.status;
  const shownError = outcome ? outcome.error : draft.error;

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'general', label: t('set.tab.general') },
    { id: 'appearance', label: t('set.tab.appearance') },
    { id: 'context', label: t('set.tab.context') },
    { id: 'hardware', label: t('set.tab.hardware') },
    { id: 'models', label: t('set.tab.models') },
    { id: 'perception', label: t('set.tab.perception') },
    { id: 'permissions', label: t('set.tab.permissions') },
    { id: 'tools', label: t('set.tab.tools') },
    { id: 'folder', label: `📁 ${activeFolder ? basename(activeFolder) : t('set.tab.folder')}` },
    { id: 'danger', label: t('set.tab.danger') },
  ];

  const panels: Record<TabId, ReactNode> = {
    general: <GeneralTab draft={draft} />,
    appearance: <AppearanceTab />,
    context: <ContextTab draft={draft} activeFolder={activeFolder} />,
    hardware: <HardwareTab draft={draft} />,
    models: <ModelsTab activeFolder={activeFolder} />,
    perception: <PerceptionTab activeFolder={activeFolder} />,
    permissions: <PermissionsTab draft={draft} activeFolder={activeFolder} />,
    tools: <ToolsTab activeFolder={activeFolder} />,
    folder: <FolderTab activeFolder={activeFolder} draft={projectDraft} />,
    danger: (
      <DangerTab
        activeFolder={activeFolder}
        onHistoryCleared={onHistoryCleared}
        onFolderRemoved={onFolderRemoved}
        onGlobalReset={globalReset}
      />
    ),
  };

  return (
    <div
      data-testid="oa-settings-dialog"
      className="fixed inset-0 z-50 flex"
      style={{ background: '#0d0d0d', gap: 0 }}
    >
      <div
        data-testid="oa-settings-rail"
        className="flex shrink-0 flex-col py-4"
        style={{ width: 200, background: '#111', borderRight: '1px solid #1e1e1e' }}
      >
        <div className="px-4 pb-2 text-xs uppercase tracking-widest text-gray-600">{t('set.title')}</div>
        {tabs.map(entry => {
          const active = entry.id === tab;
          return (
            <button
              key={entry.id}
              data-testid="oa-settings-tab"
              data-tab={entry.id}
              data-active={active}
              onClick={() => setTab(entry.id)}
              className={
                'block w-full truncate border-l-2 px-4 py-2 text-left text-xs ' +
                (active ? 'border-purple-500 bg-indigo-950 text-purple-300' : 'border-transparent text-gray-400 hover:bg-gray-900')
              }
            >
              {entry.label}
            </button>
          );
        })}
      </div>
      <div className="h-full flex-1 overflow-y-auto p-8">
        <div data-testid="oa-settings-panel" data-tab={tab}>
          {draft.loaded ? panels[tab] : null}
        </div>
        <div className="mt-6 flex items-center gap-2">
          <button
            id="oa-settings-save-btn"
            onClick={() => void saveAll()}
            disabled={!draft.loaded || draft.saving || projectDraft.saving || footerSaving}
            className="rounded-lg bg-purple-600 px-4 py-2 text-xs text-white hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {t('set.save')}
          </button>
          <button
            id="oa-settings-close-btn"
            onClick={requestClose}
            className="rounded-lg bg-gray-800 px-4 py-2 text-xs text-gray-300 hover:bg-gray-700"
          >
            {t('set.close')}
          </button>
          {shownStatus && (
            <span data-testid="oa-settings-status" className="text-xs text-green-500">
              {shownStatus}
            </span>
          )}
          {shownError && (
            <span data-testid="oa-settings-error" className="text-xs text-red-400">
              {shownError}
            </span>
          )}
        </div>
      </div>
      {confirmClose && (
        <UnsavedConfirm
          saving={footerSaving}
          onKeep={() => setConfirmClose(false)}
          onDiscard={() => {
            setConfirmClose(false);
            onClose();
          }}
          onSave={async () => {
            const result = await saveAll();
            setConfirmClose(false);
            if (result.error === null) onClose();
          }}
        />
      )}
    </div>
  );
}

// Fermer or Échap over edits not yet saved: nothing is thrown away without the user's say.
function UnsavedConfirm({ saving, onKeep, onDiscard, onSave }: { saving: boolean; onKeep(): void; onDiscard(): void; onSave(): void }) {
  const t = useT();
  return (
    <Modal onClose={onKeep}>
      <div data-testid="oa-settings-unsaved" className="mb-3 text-sm">
        {t('set.unsaved')}
      </div>
      <div className="flex justify-end gap-2">
        <button
          id="oa-settings-unsaved-save-btn"
          onClick={onSave}
          disabled={saving}
          className="rounded bg-purple-600 px-3 py-1.5 text-xs text-white hover:bg-purple-700 disabled:opacity-60"
        >
          {t('set.unsavedSave')}
        </button>
        <button
          id="oa-settings-unsaved-discard-btn"
          onClick={onDiscard}
          disabled={saving}
          className="rounded bg-red-900 px-3 py-1.5 text-xs text-red-300 hover:bg-red-800 disabled:opacity-60"
        >
          {t('set.unsavedDiscard')}
        </button>
        <button id="oa-settings-unsaved-keep-btn" onClick={onKeep} className="rounded bg-gray-800 px-3 py-1.5 text-xs text-gray-300 hover:bg-gray-700">
          {t('set.unsavedKeep')}
        </button>
      </div>
    </Modal>
  );
}
