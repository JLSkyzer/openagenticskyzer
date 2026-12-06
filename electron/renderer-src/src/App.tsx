import { useCallback, useEffect, useState } from 'react';
import { TopBar } from './components/TopBar';
import { asTabId, SettingsDialog, type TabId } from './components/settings/SettingsDialog';
import { Sidebar } from './components/Sidebar';
import { ArtifactPanel } from './components/ArtifactPanel';
import { ChatView } from './components/ChatView';
import { ContextBar } from './components/ContextBar';
import { CommandPalette } from './components/CommandPalette';
import { InputBar } from './components/InputBar';
import { Onboarding } from './components/Onboarding';
import { ChatProvider } from './state/ChatProvider';
import { OPEN_SETTINGS_EVENT, type ChatMessage } from './ipc/bridge';

// Layout copied from main.py: a full-width top bar (38px) above everything, then a row
// (sidebar 230px + flexible chat column) filling the rest of the window.
export default function App() {
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  // Lifted from ChatProvider via onBranchChange so TopBar's export menu can show "Depuis : <branche>"
  // without living inside the provider (see TopBar.tsx and ChatProvider.tsx).
  const [branch, setBranch] = useState<{ id: string; label: string }>({ id: 'main', label: '🌿 Main' });
  const [initialMessages, setInitialMessages] = useState<ChatMessage[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The tab the dialog opens on: « Général » from ⚙️ and the palette, another one when the page asks for it
  // (bridge.ts openSettings, e.g. « Ouvrir Perception »). `request` changes with each ask, even for the same tab.
  const [settingsTab, setSettingsTab] = useState<{ tab: TabId; request: number }>({ tab: 'general', request: 0 });
  const openSettingsOn = useCallback((tab: TabId) => {
    setSettingsTab(current => ({ tab, request: current.request + 1 }));
    setSettingsOpen(true);
  }, []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  useEffect(() => {
    const onOpen = (event: Event) => {
      const tab = asTabId((event as CustomEvent<{ tab?: unknown }>).detail?.tab);
      if (tab) openSettingsOn(tab);
    };
    window.addEventListener(OPEN_SETTINGS_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, onOpen);
  }, [openSettingsOn]);
  // Bumped to remount the chat (dropping its in-memory messages) and to make the sidebar
  // re-read the folder history after the settings' danger zone changed them on disk.
  const [chatEpoch, setChatEpoch] = useState(0);
  const [sidebarRefresh, setSidebarRefresh] = useState(0);
  const historyCleared = useCallback(() => {
    setInitialMessages([]);
    setChatEpoch(epoch => epoch + 1);
  }, []);
  const folderRemoved = useCallback(() => {
    setActiveFolder(null);
    setInitialMessages([]);
    setChatEpoch(epoch => epoch + 1);
    setSidebarRefresh(token => token + 1);
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%', background: 'var(--bg)' }}>
      <TopBar activeFolder={activeFolder} branch={branch} onOpenSettings={() => openSettingsOn('general')} />
      {settingsOpen && (
        <SettingsDialog
          activeFolder={activeFolder}
          initialTab={settingsTab.tab}
          tabRequest={settingsTab.request}
          onClose={closeSettings}
          onHistoryCleared={historyCleared}
          onFolderRemoved={folderRemoved}
        />
      )}
      {/* The model selector it opens (in the input bar) sits above it: every modal opened later is drawn higher
          (settings/modal-stack.ts). Kept before the sidebar and the chat in the tree all the same. */}
      <Onboarding activeFolder={activeFolder} />
      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <Sidebar
          activeFolder={activeFolder}
          refreshToken={sidebarRefresh}
          onActiveClosed={folderRemoved}
          onActivated={(folder, history) => {
            setActiveFolder(folder);
            setInitialMessages(history);
          }}
        />
        <ChatProvider key={chatEpoch} activeFolder={activeFolder} initialMessages={initialMessages} onBranchChange={setBranch}>
          <CommandPalette onOpenSettings={() => openSettingsOn('general')} onHistoryCleared={historyCleared} />
          <div style={{ display: 'flex', flex: 1, flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
            <ChatView />
            <ContextBar />
            <InputBar />
          </div>
          <ArtifactPanel />
        </ChatProvider>
      </div>
    </div>
  );
}
