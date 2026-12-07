import { useState } from 'react';
import type { SettingsDraft } from './useSettingsDraft';
import { Group, Row, Section, Toggle } from './parts';
import { skillsSync } from '../../ipc/bridge';
import { cleanIpcError } from '../../ipc/errors';
import { syncActionLabel, syncRows, syncSummary, type SyncReportView } from './sync-view';
import { useT } from '../../i18n/useT';

const button = 'self-start rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs text-gray-300 disabled:cursor-not-allowed disabled:opacity-60';

// P-011 ideas 45-47: the skills of ~/.claude/skills copied into openagent. Claude's folder is only read.
export function SyncSection({ draft }: { draft: SettingsDraft }) {
  const t = useT();
  const [report, setReport] = useState<SyncReportView | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const run = async (dryRun: boolean) => {
    setBusy(true);
    setFailure(null);
    try { setReport(await skillsSync(dryRun)); }
    catch (error) { setFailure(cleanIpcError(error)); }
    finally { setBusy(false); }
  };
  const rows = syncRows(report);
  return (
    <div data-testid="oa-sync-section">
      <Section title={t('sync.title')} badge={t('sync.badge')} />
      <Group>
        <Row label={t('sync.toggleLabel')} hint={t('sync.toggleHint')}>
          <Toggle setting="sync_claude_skills" checked={draft.get('sync_claude_skills', false)} onChange={value => draft.set('sync_claude_skills', value)} />
        </Row>
        <div className="flex flex-col gap-2 px-4 py-3 text-xs">
          <span className="text-gray-600">
            {t('sync.note')}
          </span>
          <div className="flex gap-2">
            <button data-testid="oa-sync-plan" className={button} disabled={busy} onClick={() => void run(true)}>{t('sync.plan')}</button>
            <button data-testid="oa-sync-run" className={button} disabled={busy} onClick={() => void run(false)}>{t('sync.run')}</button>
          </div>
          {failure && <span className="text-red-400">{failure}</span>}
          {report && <span data-testid="oa-sync-summary" className="text-gray-400">{syncSummary(report)}</span>}
          {rows.map(item => (
            <div key={item.name} data-testid="oa-sync-item" data-action={item.action} className={item.action === 'conflit' ? 'text-yellow-600' : 'text-gray-500'}>
              <span className="font-mono">{item.name}</span> — {syncActionLabel(item.action)} ({item.reason})
            </div>
          ))}
        </div>
      </Group>
    </div>
  );
}
