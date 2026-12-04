import { useEffect, useState, type ReactNode } from 'react';
import { useTheme } from '../../theme/ThemeProvider';
import { AppearanceTab } from './AppearanceTab';
import { ContextTab } from './ContextTab';
import { DangerTab } from './DangerTab';
import { FolderTab } from './FolderTab';
import { GeneralTab } from './GeneralTab';
import { HardwareTab } from './HardwareTab';
import { PerceptionTab } from './PerceptionTab';
import { PermissionsTab } from './PermissionsTab';
import { ToolsTab } from './ToolsTab';
import { Section } from './parts';
import { useSettingsDraft } from './useSettingsDraft';

export type TabId = 'general' | 'appearance' | 'context' | 'hardware' | 'perception' | 'permissions' | 'tools' | 'folder' | 'danger';
const TAB_IDS: readonly TabId[] = ['general', 'appearance', 'context', 'hardware', 'perception', 'permissions', 'tools', 'folder', 'danger'];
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
  const [tab, setTab] = useState<TabId>(initialTab);
  useEffect(() => { setTab(initialTab); }, [initialTab, tabRequest]);
  const draft = useSettingsDraft();
  const theme = useTheme();
  // After a global reset the live theme and the open form must show the defaults again.
  const globalReset = () => {
    void theme.reload();
    draft.reload();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'general', label: '🌐 Général' },
    { id: 'appearance', label: '🎨 Apparence' },
    { id: 'context', label: '🧠 Contexte & Mémoire' },
    { id: 'hardware', label: '🖥️ Matériel' },
    { id: 'perception', label: '👁️ Perception' },
    { id: 'permissions', label: '🔒 Permissions' },
    { id: 'tools', label: '🧩 Outils' },
    { id: 'folder', label: `📁 ${activeFolder ? basename(activeFolder) : 'Dossier'}` },
    { id: 'danger', label: '⚠️ Danger' },
  ];

  const panels: Record<TabId, ReactNode> = {
    general: <GeneralTab draft={draft} />,
    appearance: <AppearanceTab />,
    context: <ContextTab draft={draft} activeFolder={activeFolder} />,
    hardware: <HardwareTab draft={draft} />,
    perception: <PerceptionTab activeFolder={activeFolder} />,
    permissions: <PermissionsTab draft={draft} />,
    tools: <ToolsTab activeFolder={activeFolder} />,
    folder: <FolderTab activeFolder={activeFolder} />,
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
        <div className="px-4 pb-2 text-xs uppercase tracking-widest text-gray-600">Paramètres</div>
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
            onClick={() => void draft.save()}
            disabled={!draft.loaded || draft.saving}
            className="rounded-lg bg-purple-600 px-4 py-2 text-xs text-white hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Enregistrer
          </button>
          <button
            id="oa-settings-close-btn"
            onClick={onClose}
            className="rounded-lg bg-gray-800 px-4 py-2 text-xs text-gray-300 hover:bg-gray-700"
          >
            Fermer
          </button>
          {draft.status && (
            <span data-testid="oa-settings-status" className="text-xs text-green-500">
              {draft.status}
            </span>
          )}
          {draft.error && (
            <span data-testid="oa-settings-error" className="text-xs text-red-400">
              {draft.error}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
