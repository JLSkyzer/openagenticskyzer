import { useEffect, useState } from 'react';
import type { SettingsDraft } from './useSettingsDraft';
import { Group, Row, Section, Toggle } from './parts';
import { hooksStatus, type HooksFileStatus } from '../../ipc/bridge';
import { hooksEmptyText, hooksFileView } from './hooks-view';
import { useT } from '../../i18n/useT';

// P-010 idea 35: the user's hooks, read-only (the files are theirs; the app never writes them).
function HooksSection({ draft, activeFolder }: { draft: SettingsDraft; activeFolder: string | null }) {
  const t = useT();
  const [files, setFiles] = useState<HooksFileStatus[] | null>(null);
  useEffect(() => {
    let current = true;
    hooksStatus(activeFolder).then(list => { if (current) setFiles(list); }, () => { if (current) setFiles([]); });
    return () => { current = false; };
  }, [activeFolder]);
  const empty = files ? hooksEmptyText(files) : null;
  return (
    <div data-testid="oa-hooks-section">
      <Section title={t('perm.hooks.title')} badge={t('perm.hooks.badge')} />
      <Group>
        <Row label={t('perm.hooks.toggle')} hint={t('perm.hooks.hint')} last={!files?.length && !empty}>
          <Toggle setting="hooks_enabled" checked={draft.get('hooks_enabled', true)} onChange={value => draft.set('hooks_enabled', value)} />
        </Row>
        {files === null && <div className="px-4 py-3 text-xs text-gray-600">{t('perm.hooks.loading')}</div>}
        {empty && <div className="px-4 py-3 text-xs text-gray-600">{empty}</div>}
        {files?.map(file => {
          const view = hooksFileView(file);
          return (
            <div key={file.file} data-testid="oa-hooks-file" data-state={view.state} className="border-t border-gray-900 px-4 py-3 text-xs">
              <div className="font-medium text-gray-300">{view.title}</div>
              <div className={view.state === 'ok' ? 'text-gray-500' : 'text-yellow-600'}>{view.stateLabel}</div>
              {view.hooks.map((hook, index) => (
                <div key={index} className="mt-1 break-all font-mono text-[11px] text-gray-400">
                  <span className="text-gray-600">{hook.tool} → </span>{hook.command}
                </div>
              ))}
            </div>
          );
        })}
      </Group>
    </div>
  );
}

// Mirrors settings.py::_tab_permissions.
export function PermissionsTab({ draft, activeFolder = null }: { draft: SettingsDraft; activeFolder?: string | null }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-5">
      <div>
        <Section title={t('perm.title')} badge={t('perm.badge')} />
        <Group>
          <Row label={t('perm.level')} hint={t('perm.levelHint')}>
            <select
              data-setting="permission_mode"
              value={draft.get<string>('permission_mode', 'demander')}
              onChange={event => draft.set('permission_mode', event.target.value)}
              className="w-40 rounded px-2 py-1 text-xs text-gray-200 outline-none"
              style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
            >
              <option value="demander">{t('perm.optAsk')}</option>
              <option value="auto">{t('perm.optAuto')}</option>
              <option value="strict">{t('perm.optStrict')}</option>
            </select>
          </Row>
          {draft.get<string>('permission_mode', 'demander') === 'auto' && (
            <div
              data-setting-warning="permission_mode_auto"
              className="mx-3 my-2 rounded px-3 py-2 text-xs"
              style={{ background: '#2a1f12', border: '1px solid #5a3d12', color: '#f0c070' }}
            >
              {t('perm.autoWarn')}
            </div>
          )}
          <Row
            label={t('perm.shell')}
            hint={t('perm.shellHint')}
          >
            <Toggle setting="shell_ask" checked={draft.get('shell_ask', true)} onChange={value => draft.set('shell_ask', value)} />
          </Row>
          <Row label={t('perm.files')}>
            <Toggle setting="files_ask" checked={draft.get('files_ask', true)} onChange={value => draft.set('files_ask', value)} />
          </Row>
          <Row label={t('perm.search')} last>
            <Toggle setting="search_ask" checked={draft.get('search_ask', false)} onChange={value => draft.set('search_ask', value)} />
          </Row>
        </Group>
      </div>
      <HooksSection draft={draft} activeFolder={activeFolder} />
    </div>
  );
}
