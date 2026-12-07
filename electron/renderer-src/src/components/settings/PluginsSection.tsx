import { useEffect, useState } from 'react';
import type { SettingsDraft } from './useSettingsDraft';
import { Group, Section, Toggle } from './parts';
import { claudePluginsList, claudePluginsSync, type ClaudePluginView, type PluginSyncReportView } from '../../ipc/bridge';
import { cleanIpcError } from '../../ipc/errors';
import { syncActionLabel, syncRows, syncSummary } from './sync-view';
import { canEnable, licenseLabel, pluginsSummary, togglePlugin } from './plugins-view';

const button = 'self-start rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs text-gray-300 disabled:cursor-not-allowed disabled:opacity-60';

// P-014 lot 1: the plugins Claude installed. Each one is off until the user turns it on; only its skills are copied (read-only on
// Claude's side), under the name `plugin--skill`. Commands, agents and hooks are not read here.
export function PluginsSection({ draft }: { draft: SettingsDraft }) {
  const [plugins, setPlugins] = useState<ClaudePluginView[] | null>(null);
  const [report, setReport] = useState<PluginSyncReportView | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const enabled = draft.get<string[]>('claude_plugins', []);
  useEffect(() => { claudePluginsList().then(setPlugins).catch(error => setFailure(cleanIpcError(error))); }, []);
  const run = async (dryRun: boolean) => {
    setBusy(true);
    setFailure(null);
    try { setReport(await claudePluginsSync(dryRun)); }
    catch (error) { setFailure(cleanIpcError(error)); }
    finally { setBusy(false); }
  };
  const rows = syncRows(report);
  return (
    <div data-testid="oa-plugins-section">
      <Section title="Plugins de Claude" badge="AVANCÉ" />
      <Group>
        <div className="flex flex-col gap-2 px-4 py-3 text-xs">
          <span className="text-gray-600">
            Choisis les plugins dont openagent copie les compétences. Le dossier de Claude n’est jamais modifié. Un plugin est du code écrit par un tiers :
            lis sa licence avant de l’activer. Les commandes, agents et crochets des plugins ne sont pas repris ici.
          </span>
          {plugins && <span data-testid="oa-plugins-summary" className="text-gray-400">{pluginsSummary(plugins, enabled)}</span>}
          {(plugins ?? []).map(plugin => (
            <div key={plugin.id} data-testid="oa-plugin-row" data-plugin={plugin.id} className="flex items-start justify-between gap-3 border-t border-gray-800 pt-2">
              <div className="flex flex-col">
                <span className="font-mono text-gray-300">{plugin.id} <span className="text-gray-600">{plugin.version}</span></span>
                <span className="text-gray-500">{plugin.description}</span>
                <span className={plugin.license ? 'text-gray-600' : 'text-yellow-600'}>{licenseLabel(plugin)}</span>
                {plugin.blocked && <span className="text-red-400">Bloqué par Claude : {plugin.blocked}</span>}
              </div>
              <Toggle setting={`claude_plugin_${plugin.id}`} checked={enabled.includes(plugin.id)} disabled={!canEnable(plugin)}
                onChange={value => draft.set('claude_plugins', togglePlugin(enabled, plugin.id, value))} />
            </div>
          ))}
          <div className="flex gap-2">
            <button data-testid="oa-plugins-plan" className={button} disabled={busy} onClick={() => void run(true)}>Voir ce qui sera copié</button>
            <button data-testid="oa-plugins-run" className={button} disabled={busy} onClick={() => void run(false)}>Copier maintenant</button>
          </div>
          <span className="text-gray-600">Le plan et la copie portent sur les plugins déjà enregistrés : enregistre les réglages après avoir coché un plugin.</span>
          {failure && <span className="text-red-400">{failure}</span>}
          {report && <span data-testid="oa-plugins-report" className="text-gray-400">{syncSummary(report)}</span>}
          {report?.skipped.map(item => <div key={item.id} className="text-yellow-600">{item.id} — ignoré ({item.reason})</div>)}
          {rows.slice(0, 80).map(item => (
            <div key={item.name} data-testid="oa-plugins-item" data-action={item.action} className={item.action === 'conflit' ? 'text-yellow-600' : 'text-gray-500'}>
              <span className="font-mono">{item.name}</span> — {syncActionLabel(item.action)} ({item.reason})
            </div>
          ))}
          {rows.length > 80 && <span className="text-gray-600">… et {rows.length - 80} autres.</span>}
        </div>
      </Group>
    </div>
  );
}
