import { useEffect, useRef, useState } from 'react';
import type { SettingsDraft } from './useSettingsDraft';
import { Group, Row, Section, Toggle } from './parts';
import { ClaudeSection } from './ClaudeSection';
import { CloudSection } from './CloudSection';
import { SyncSection } from './SyncSection';
import { PluginsSection } from './PluginsSection';
import { ClaudeImportSection } from './ClaudeImportSection';
import { checkForUpdates, getUpdateStatus, maintenanceStatus, migrateDataDir, onUpdateStatus, openTurnLogs, performanceSummary, pickDataDir, restartApp, testHfToken, type MaintenanceStatus, type PerformanceSummary, type UpdateStatus } from '../../ipc/bridge';
import { cleanIpcError } from '../../ipc/errors';
import { chooseLanguage, useT } from '../../i18n/useT';
import type { LanguageSetting } from '../../../../core/i18n/index.mts';
import { TURN_LOG_OPTIONS, lastCleanupText, performanceRows } from './general-view';
import { useToast } from '../../state/ToastProvider';
import { migrationSummary } from '../../state/data-dir';

const button = 'self-start rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs text-gray-300';

// A migration wrote the redirect: the new folder is used only after a real restart (both processes resolve the data
// home at startup). Kept at module level, not in the tab's state, so closing and reopening Réglages still offers it.
let restartPending = false;
// The move in flight, kept at module level too: across drives it copies and checks every file, models included, for
// minutes (main.cjs gives this op no time cap). Reopening Réglages meanwhile shows it running and cannot start another.
let migrationInFlight: Promise<unknown> | null = null;

function updateText(update: UpdateStatus): string {
  if (!update.enabled) return update.packaged ? 'Mises à jour désactivées' : 'Mises à jour désactivées (version de développement)';
  switch (update.status) {
    case 'idle': return 'Pas encore vérifié';
    case 'checking': return 'Vérification…';
    case 'available': return `Version ${update.version} disponible — téléchargement…`;
    case 'downloading': return `Téléchargement : ${update.percent ?? 0} %`;
    case 'ready': return `Version ${update.version} prête — elle s’installera quand l’app quittera (« Quitter » dans l’icône de notification)`;
    case 'up-to-date': return 'À jour';
    case 'no-release': return 'Aucune version publiée pour l’instant';
    case 'error': return `Échec : ${update.message ?? 'erreur inconnue'}`;
  }
}

// Mirrors settings.py::_tab_general.
export function GeneralTab({ draft }: { draft: SettingsDraft }) {
  const [showToken, setShowToken] = useState(false);
  const [testing, setTesting] = useState(false);
  const [editingDataDir, setEditingDataDir] = useState(false);
  const [newDataDir, setNewDataDir] = useState('');
  const [migrating, setMigrating] = useState(migrationInFlight !== null);
  const [needsRestart, setNeedsRestart] = useState(restartPending);
  // A move started before this tab was (re)opened: its end is followed here too.
  useEffect(() => {
    if (!migrationInFlight) return;
    let alive = true;
    void migrationInFlight.finally(() => { if (alive) { setMigrating(false); setNeedsRestart(restartPending); } });
    return () => { alive = false; };
  }, []);
  const [restarting, setRestarting] = useState(false);
  // « Ouvrir le dossier des journaux » in flight: a double click opens the folder once. The ref blocks a second click
  // before React has re-rendered the disabled button.
  const [openingLogs, setOpeningLogs] = useState(false);
  const openingLogsRef = useRef(false);
  const { notify } = useToast();
  const [maintenance, setMaintenance] = useState<MaintenanceStatus | null>(null);
  useEffect(() => {
    let alive = true;
    maintenanceStatus().then(status => { if (alive) setMaintenance(status); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const [performance, setPerformance] = useState<PerformanceSummary | null>(null);
  useEffect(() => {
    let alive = true;
    performanceSummary().then(summary => { if (alive) setPerformance(summary); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const [update, setUpdate] = useState<UpdateStatus | null>(null);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    let alive = true;
    getUpdateStatus().then(status => { if (alive) setUpdate(status); }).catch(() => {});
    const off = onUpdateStatus(status => setUpdate(status));
    return () => { alive = false; off(); };
  }, []);
  const runCheck = async () => {
    setChecking(true);
    try { setUpdate(await checkForUpdates()); }
    catch (error) { notify(error instanceof Error ? error.message : 'Vérification impossible.', 'negative'); }
    finally { setChecking(false); }
  };

  const dataHome = draft.get<string>('data_home', '');

  const startEditingDataDir = () => {
    setNewDataDir(dataHome);
    setEditingDataDir(true);
  };
  const browseDataDir = async () => {
    const picked = await pickDataDir();
    if (picked) setNewDataDir(picked);
  };
  const applyDataDir = async () => {
    const target = newDataDir.trim();
    if (!target) { notify('Chemin vide.', 'warning'); return; }
    if (migrationInFlight) return; // one move at a time: a second click, or a tab reopened meanwhile
    setMigrating(true);
    // restartPending is set by the move itself, so a tab reopened meanwhile sees it at the end as well.
    const run = migrateDataDir(target).then(result => { restartPending = true; return result; });
    migrationInFlight = run.catch(() => {}).finally(() => { migrationInFlight = null; });
    try {
      const result = await run;
      const summary = migrationSummary(result);
      notify(summary.text, summary.kind);
      setNeedsRestart(true);
      setEditingDataDir(false);
    } catch (error) {
      notify(`Impossible de migrer : ${error instanceof Error ? error.message : 'erreur inconnue'}`, 'negative');
    } finally {
      setMigrating(false);
    }
  };

  const restartNow = async () => {
    setRestarting(true);
    try { await restartApp(); }
    catch (error) {
      notify(`Redémarrage impossible : ${error instanceof Error ? error.message : 'erreur inconnue'}`, 'negative');
      setRestarting(false);
    }
  };

  const openLogs = async () => {
    if (openingLogsRef.current) return;
    openingLogsRef.current = true;
    setOpeningLogs(true);
    try { await openTurnLogs(); }
    catch (error) { notify(cleanIpcError(error), 'negative'); }
    finally { openingLogsRef.current = false; setOpeningLogs(false); }
  };

  const handleTestToken = async () => {
    const token = draft.get<string>('hf_token', '').trim();
    if (!token) { notify(draft.configured('hf_token') ? 'Un token est déjà enregistré : colle-en un nouveau pour le tester.' : 'Token vide.', 'warning'); return; }
    setTesting(true);
    try {
      const result = await testHfToken(token);
      await draft.commit({}); // a token that works is saved right away
      notify(`✅ Connecté en tant que ${result.name} — token enregistré`, 'positive');
    } catch (error) {
      notify(`❌ ${error instanceof Error ? error.message : 'Token invalide'}`, 'negative');
    } finally {
      setTesting(false);
    }
  };
  const agentMode = draft.get<string>('agent_mode', 'auto');
  const t = useT();
  // The language applies at once and is saved by itself (not with the dialog's Enregistrer), like the theme.
  const savedLanguage = draft.get<string>('language', 'auto');
  const [pickedLanguage, setPickedLanguage] = useState<LanguageSetting | null>(null);
  const language: LanguageSetting = pickedLanguage ?? (savedLanguage === 'fr' || savedLanguage === 'en' ? savedLanguage : 'auto');
  const changeLanguage = async (next: LanguageSetting) => {
    const before = language;
    setPickedLanguage(next);
    try { await chooseLanguage(next); }
    catch (error) { setPickedLanguage(before); notify(cleanIpcError(error), 'negative'); }
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Section title="Général" badge="GLOBAL" />
        <Group>
          <Row label={t('language.label')} hint={t('language.hint')}>
            <select
              data-setting="language"
              value={language}
              onChange={event => void changeLanguage(event.target.value as LanguageSetting)}
              className="w-40 rounded px-2 py-1 text-xs text-gray-200 outline-none"
              style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
            >
              {(['auto', 'fr', 'en'] as const).map(value => (
                <option key={value} value={value}>{t(`language.${value}`)}</option>
              ))}
            </select>
          </Row>
          <Row label="Mode agent par défaut" hint="Mode utilisé à l’ouverture de chaque dossier">
            <div className="flex gap-3 text-xs text-gray-300">
              {['ask', 'auto', 'plan'].map(mode => (
                <label key={mode} className="flex cursor-pointer items-center gap-1">
                  <input
                    type="radio"
                    name="agent_mode"
                    data-setting="agent_mode"
                    value={mode}
                    checked={agentMode === mode}
                    onChange={() => draft.set('agent_mode', mode)}
                  />
                  {mode}
                </label>
              ))}
            </div>
          </Row>
          <Row label="Démarrer dans le dernier dossier" hint="Rouvre la dernière session au lancement">
            <Toggle setting="restore_last_folder" checked={draft.get('restore_last_folder', true)} onChange={value => draft.set('restore_last_folder', value)} />
          </Row>
          <Row label="Animations" hint="Transitions et effets visuels" last>
            <Toggle setting="animations" checked={draft.get('animations', true)} onChange={value => draft.set('animations', value)} />
          </Row>
        </Group>
      </div>

      <div>
        <Section title="Données & Stockage" />
        <Group>
          <div className="flex flex-col gap-2 px-4 py-3">
            <span className="text-xs font-medium text-gray-300">Répertoire de données</span>
            <span className="text-xs text-gray-600">
              Historiques, sessions et configuration. Déplacez-le sur un disque secondaire pour préserver votre disque principal.
            </span>
            <div
              data-testid="oa-data-dir"
              className="truncate rounded px-2 py-1 font-mono text-xs text-blue-400"
              style={{ background: '#0a0a1a', border: '1px solid #1e1e3a' }}
            >
              {dataHome || '~/.openagent'}
            </div>
            {migrating && (
              <span data-testid="oa-data-dir-migrating" className="text-xs text-yellow-600">
                Déplacement des données en cours… Vers un autre disque, cela peut prendre plusieurs minutes (les modèles
                sont copiés puis vérifiés). Ne quitte pas l’app : un message dira quand c’est fini.
              </span>
            )}
            {needsRestart && (
              <div data-testid="oa-restart-pending" className="flex flex-col gap-2 rounded border border-yellow-900 p-2" style={{ background: '#1a1200' }}>
                <span className="text-xs text-yellow-600">
                  Le nouveau dossier sera utilisé au prochain démarrage. Fermer la fenêtre ne suffit pas : l’app reste dans la zone de notification.
                </span>
                <button
                  id="oa-restart-now-btn"
                  onClick={() => void restartNow()}
                  disabled={restarting}
                  className="self-start rounded-lg bg-purple-600 px-3 py-1.5 text-xs text-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {restarting ? 'Redémarrage…' : 'Redémarrer maintenant'}
                </button>
              </div>
            )}
            {!editingDataDir ? (
              <button id="oa-data-dir-open-btn" onClick={startEditingDataDir} className={button}>
                📁 Changer le dossier…
              </button>
            ) : (
              <div className="flex flex-col gap-2 rounded border border-gray-700 p-3" style={{ background: '#0d0d0d' }}>
                <div className="flex gap-2">
                  <input
                    data-testid="oa-data-dir-input"
                    value={newDataDir}
                    onChange={event => setNewDataDir(event.target.value)}
                    placeholder="Ex: D:\openagent_data"
                    className="flex-1 rounded px-2 py-1.5 font-mono text-xs text-gray-200 outline-none"
                    style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
                  />
                  <button id="oa-data-dir-browse-btn" onClick={() => void browseDataDir()} className={button}>
                    …
                  </button>
                </div>
                <div className="flex items-start gap-2 rounded border border-yellow-900 p-2" style={{ background: '#1a1200' }}>
                  <span className="text-sm">⚠️</span>
                  <span className="text-xs text-yellow-600">
                    Le dossier choisi doit être vide. Après la migration, « Redémarrer maintenant » relance l’app sur le nouveau dossier.
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    id="oa-data-dir-apply-btn"
                    onClick={() => void applyDataDir()}
                    disabled={migrating}
                    className="self-start rounded-lg bg-purple-600 px-3 py-1.5 text-xs text-white disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {migrating ? 'Migration…' : 'Appliquer'}
                  </button>
                  <button id="oa-data-dir-cancel-btn" onClick={() => setEditingDataDir(false)} disabled={migrating} className={button}>
                    Annuler
                  </button>
                </div>
              </div>
            )}
          </div>
          <div className="border-t border-gray-900">
            <Row label="Journal des tours" hint="Complet : tout le tour, textes compris, jetons et secrets connus masqués. Sans contenu : événements et durées seulement. Conservé 14 jours, et 50 Mo au plus : les plus anciens jours partent d’abord.">
              <select
                data-setting="turn_log"
                value={draft.get<string>('turn_log', 'full')}
                onChange={event => draft.set('turn_log', event.target.value)}
                className="w-40 rounded px-2 py-1 text-xs text-gray-200 outline-none"
                style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
              >
                {TURN_LOG_OPTIONS.map(option => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </Row>
            <div className="px-4 pb-3">
              {/* After a migration, the logs live in the new folder only once the app has restarted (main.cjs refuses too). */}
              <button
                data-testid="oa-open-turn-logs"
                onClick={() => void openLogs()}
                disabled={needsRestart || openingLogs}
                title={needsRestart ? 'Redémarrez l’app pour ouvrir les journaux du nouveau dossier' : undefined}
                className={button + ' disabled:cursor-not-allowed disabled:opacity-60'}
              >
                Ouvrir le dossier des journaux
              </button>
            </div>
            <Row label="Dernière purge automatique" hint="Au démarrage : les historiques de projets inutilisés sont archivés (jamais supprimés), les vieux journaux supprimés." last>
              <span data-testid="oa-last-cleanup" className="text-xs text-gray-400">{lastCleanupText(maintenance)}</span>
            </Row>
          </div>
        </Group>
      </div>

      <div>
        <Section title="Performances locales" />
        <Group>
          {performanceRows(performance).map((row, index, rows) => (
            <Row key={row.label} label={row.label} last={index === rows.length - 1}>
              <span data-testid="oa-performance-row" className="text-xs text-gray-400">{row.value}</span>
            </Row>
          ))}
          <p className="px-4 pb-3 text-xs text-gray-600">
            Calculé à partir du journal des tours (14 jours au plus). Sans journal, rien à afficher.
          </p>
        </Group>
      </div>

      <SyncSection draft={draft} />
      <ClaudeImportSection draft={draft} />
      <PluginsSection draft={draft} />
      <ClaudeSection draft={draft} />
      <CloudSection draft={draft} />

      <div>
        <Section title="HuggingFace" />
        <Group>
          <div className="flex flex-col gap-2 px-4 py-3">
            <span className="text-xs font-medium text-gray-300">Token d’accès HuggingFace</span>
            <span className="text-xs text-gray-600">
              Lève les limites de débit anonymous du CDN HuggingFace. Aucune permission requise — le token sert uniquement à
              identifier votre compte. Créez-en un sur huggingface.co → Settings → Access Tokens.
            </span>
            <div className="flex w-full items-center gap-2">
              <input
                data-setting="hf_token"
                type={showToken ? 'text' : 'password'}
                value={draft.get<string>('hf_token', '')}
                placeholder={draft.configured('hf_token') ? '•••••• (token configuré)' : 'hf_…'}
                onChange={event => draft.set('hf_token', event.target.value)}
                // The token is kept as soon as the field is left: it no longer waits for the dialog's Enregistrer.
                onBlur={() => { if (draft.get<string>('hf_token', '').trim()) void draft.commit({}); }}
                autoComplete="off"
                className="flex-1 rounded px-2 py-1.5 font-mono text-xs text-gray-200 outline-none"
                style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
              />
              <button
                id="oa-hf-toggle"
                onClick={() => setShowToken(shown => !shown)}
                className="h-8 w-8 rounded border border-gray-700 bg-gray-900 text-xs text-gray-400"
              >
                👁
              </button>
            </div>
            <button
              id="oa-hf-test-btn"
              onClick={() => void handleTestToken()}
              disabled={testing}
              className={button + ' disabled:cursor-not-allowed disabled:opacity-60'}
            >
              {testing ? 'Test…' : 'Tester le token'}
            </button>
          </div>
        </Group>
      </div>

      <div>
        <Section title="Mises à jour" />
        <Group>
          <div className="flex flex-col gap-2 px-4 py-3 text-xs">
            <span className="text-gray-300">
              Version installée : <span data-testid="oa-update-version" className="font-mono">{update?.currentVersion ?? '…'}</span>
            </span>
            {update && (
              <span data-testid="oa-update-state" data-status={update.enabled ? update.status : 'disabled'} className="text-gray-500">
                {updateText(update)}
                {update.at && ` (${new Date(update.at).toLocaleString('fr-FR')})`}
              </span>
            )}
            <button
              id="oa-update-check"
              onClick={() => void runCheck()}
              disabled={checking || !update?.enabled}
              className={button + ' disabled:cursor-not-allowed disabled:opacity-60'}
            >
              {checking ? 'Vérification…' : 'Vérifier les mises à jour'}
            </button>
          </div>
        </Group>
      </div>
    </div>
  );
}
