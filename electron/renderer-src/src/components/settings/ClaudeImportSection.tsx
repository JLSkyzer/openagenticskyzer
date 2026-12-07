import { useState } from 'react';
import type { SettingsDraft } from './useSettingsDraft';
import { Group, Row, Section, Toggle } from './parts';
import {
  claudeFilesSync, claudeImportMcp, claudeImportPlan, claudeTranscriptsBackup, claudeTranscriptsList,
  type FilesSyncReport, type ImportPlan, type TranscriptsReport, type TranscriptSummary,
} from '../../ipc/bridge';
import { cleanIpcError } from '../../ipc/errors';
import { filesSummary, importPlanSummary, mcpConfirmation, transcriptsSummary } from './claude-import-view';
import { useT } from '../../i18n/useT';

const button = 'self-start rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs text-gray-300 disabled:cursor-not-allowed disabled:opacity-60';

// P-011 ideas 46, 48-51, 53, 55. Claude's folder is only ever read. Nothing here is enabled by a toggle alone:
// an MCP server is added one at a time after a confirmation, and a hook is only shown as text to copy by hand.
export function ClaudeImportSection({ draft }: { draft: SettingsDraft }) {
  const t = useT();
  const [files, setFiles] = useState<FilesSyncReport | null>(null);
  const [transcripts, setTranscripts] = useState<TranscriptsReport | null>(null);
  const [list, setList] = useState<TranscriptSummary[] | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setFailure(null);
    try { await action(); } catch (error) { setFailure(cleanIpcError(error)); } finally { setBusy(false); }
  };
  return (
    <div data-testid="oa-claude-import-section">
      <Section title={t('ci.title')} badge={t('sync.badge')} />
      <Group>
        <Row label={t('ci.mdLabel')} hint={t('ci.mdHint')}>
          <Toggle setting="sync_claude_md" checked={draft.get('sync_claude_md', false)} onChange={value => draft.set('sync_claude_md', value)} />
        </Row>
        <Row label={t('ci.memoryLabel')} hint={t('ci.memoryHint')}>
          <Toggle setting="sync_claude_memory" checked={draft.get('sync_claude_memory', false)} onChange={value => draft.set('sync_claude_memory', value)} />
        </Row>
        <Row label={t('ci.transcriptsLabel')} hint={t('ci.transcriptsHint')}>
          <Toggle setting="backup_claude_transcripts" checked={draft.get('backup_claude_transcripts', false)} onChange={value => draft.set('backup_claude_transcripts', value)} />
        </Row>
        <div className="flex flex-col gap-2 px-4 py-3 text-xs">
          <div className="flex flex-wrap gap-2">
            <button data-testid="oa-claude-files-plan" className={button} disabled={busy} onClick={() => void run(async () => setFiles(await claudeFilesSync(true)))}>{t('ci.filesPlan')}</button>
            <button data-testid="oa-claude-files-run" className={button} disabled={busy} onClick={() => void run(async () => setFiles(await claudeFilesSync(false)))}>{t('ci.filesRun')}</button>
            <button data-testid="oa-claude-transcripts-plan" className={button} disabled={busy} onClick={() => void run(async () => setTranscripts(await claudeTranscriptsBackup(true)))}>{t('ci.transcriptsPlan')}</button>
            <button data-testid="oa-claude-transcripts-run" className={button} disabled={busy} onClick={() => void run(async () => setTranscripts(await claudeTranscriptsBackup(false)))}>{t('ci.transcriptsRun')}</button>
          </div>
          {failure && <span className="text-red-400">{failure}</span>}
          {files && <span data-testid="oa-claude-files-summary" className="text-gray-400">{filesSummary(files)}</span>}
          {transcripts && <span data-testid="oa-claude-transcripts-summary" className="text-gray-400">{transcriptsSummary(transcripts)}</span>}
          <button data-testid="oa-claude-transcripts-list" className={button} disabled={busy} onClick={() => void run(async () => setList(await claudeTranscriptsList()))}>{t('ci.browse')}</button>
          {list && !list.length && <span className="text-gray-500">{t('ci.noTranscript')}</span>}
          {list?.map(row => (
            <div key={`${row.project}/${row.session}`} data-testid="oa-claude-transcript" className="text-gray-500">
              <span className="font-mono">{row.modified.slice(0, 10)}</span> — {row.firstPrompt || t('ci.noText')} <span className="text-gray-600">({row.project})</span>
            </div>
          ))}
        </div>
      </Group>
      <Group>
        <div className="flex flex-col gap-2 px-4 py-3 text-xs">
          <span className="text-gray-600">{t('ci.mcpNote')}</span>
          <button data-testid="oa-claude-import-plan" className={button} disabled={busy} onClick={() => void run(async () => setPlan(await claudeImportPlan()))}>{t('ci.showConfig')}</button>
          {plan && <span className="text-gray-400">{importPlanSummary(plan)}</span>}
          {plan?.mcp.map(server => (
            <div key={server.name} data-testid="oa-claude-mcp" className="flex items-center justify-between gap-2 text-gray-500">
              <span><span className="font-mono">{server.name}</span> — {server.summary}</span>
              {added.includes(server.name)
                ? <span className="text-green-500">{t('ci.added')}</span>
                : <button className={button} disabled={busy} onClick={() => { if (window.confirm(mcpConfirmation(server))) void run(async () => { await claudeImportMcp(server.name); setAdded(current => [...current, server.name]); }); }}>{t('ci.add')}</button>}
            </div>
          ))}
          {plan && plan.hooks.length > 0 && (
            <div className="flex flex-col gap-1 text-gray-500">
              {plan.hooks.map((hook, index) => <div key={index} data-testid="oa-claude-hook"><span className="font-mono">{hook.event}</span> — {hook.reason}</div>)}
              {plan.hooksSnippet && <pre data-testid="oa-claude-hooks-snippet" className="overflow-x-auto rounded bg-gray-900 p-2 text-gray-400">{plan.hooksSnippet}</pre>}
            </div>
          )}
        </div>
      </Group>
    </div>
  );
}
