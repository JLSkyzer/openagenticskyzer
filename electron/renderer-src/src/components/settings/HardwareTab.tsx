import { useCallback, useEffect, useRef, useState } from 'react';
import {
  cancelCudaPackInstall,
  getCudaPackStatus,
  getHardwareInfo,
  indexGpuInstall,
  indexGpuRemove,
  indexGpuStatus,
  installCudaPack,
  onCudaPackEvent,
  onEngineEvent,
  pickModelsDir,
  restartApp,
  uninstallCudaPack,
  type CudaPackView,
  type GpuBackendChoice,
  type HardwareInfo,
  type IndexGpuView,
} from '../../ipc/bridge';
import { cleanIpcError } from '../../ipc/errors';
import { DEFAULT_LOCAL_CONTEXT, type LocalContextSetting } from '../../../../core/context-budget.mts';
import { adoptInstall, backendChoiceView, cudaAdvice, cudaPackView, GPU_BACKEND_OPTIONS, hardwareLines, IDLE_UNLOAD_OPTIONS, LOCAL_CONTEXT_OPTIONS, THOUGHT_BUDGET_OPTIONS } from './hardware-view';
import type { SettingsDraft } from './useSettingsDraft';
import { Group, Row, Section } from './parts';

const selectStyle = { background: '#1a1a1a', border: '1px solid #2a2a2a' };
const buttonClass = 'self-start rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs text-gray-300 hover:border-purple-500 disabled:opacity-60';

// « 🖥️ Matériel »: what the machine offers to the built-in engine (read-only, re-readable), the « Moteur » choice
// (gpu_backend) and the global « Contexte des modèles locaux » setting, saved by « Enregistrer » like every other tab,
// and the optional CUDA pack (hardware and offload, Task 11), installed or removed at once, used after a restart.
export function HardwareTab({ draft }: { draft: SettingsDraft }) {
  const [info, setInfo] = useState<HardwareInfo | null>(null);
  // The engine is still starting (worker.mjs, HARDWARE_WAIT_MS): read again on its 'engine' event.
  const [initializing, setInitializing] = useState(false);
  const [reads, setReads] = useState(0);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pack, setPack] = useState<CudaPackView | null>(null);
  const [progress, setProgress] = useState<{ received: number; total: number } | null>(null);
  const [packError, setPackError] = useState<string | null>(null);
  const [packBusy, setPackBusy] = useState(false);
  const [restartError, setRestartError] = useState<string | null>(null);
  // The settings save before a restart failed: its message is draft.error, shown beside the button.
  const [restartSaveFailed, setRestartSaveFailed] = useState(false);
  // The install this view follows (started here, or adopted from cuda-pack-status when the tab was left mid-install):
  // its events are the only ones it follows. The last end of an install it did not follow is kept (one, overwritten),
  // for an end that arrives before the install's own answer (two IPC channels) or before an adoption.
  const installId = useRef<string | null>(null);
  const lastForeignEnd = useRef<{ installId: string; message: string | null } | null>(null);

  const readPack = useCallback(() => getCudaPackStatus()
    .then(view => {
      const adopted = installId.current === null ? adoptInstall(view, null) : null;
      if (adopted && lastForeignEnd.current?.installId !== adopted.installId) {
        installId.current = adopted.installId;
        setProgress(adopted.progress);
      }
      setPack(view);
    })
    .catch(error_ => setPackError(cleanIpcError(error_))), []);
  const read = useCallback((refresh: boolean) => {
    setReading(true);
    setError(null);
    void readPack();
    return getHardwareInfo(refresh)
      .then(value => {
        if (value.initializing) {
          setInitializing(true);
          return;
        }
        setInitializing(false);
        setInfo(value);
        setReads(count => count + 1);
      })
      .catch(error_ => setError(cleanIpcError(error_)))
      .finally(() => setReading(false));
  }, [readPack]);
  useEffect(() => { void read(false); }, [read]);
  useEffect(() => onEngineEvent(event => {
    if (event.state === 'error') {
      setInitializing(false);
      setError(cleanIpcError(event.message));
      return;
    }
    void read(false);
  }), [read]);

  const finish = useCallback((message: string | null) => {
    installId.current = null;
    setProgress(null);
    if (message !== null) setPackError(cleanIpcError(message));
    void read(false);
  }, [read]);
  useEffect(() => onCudaPackEvent(event => {
    if (event.installId !== installId.current) {
      // Not followed (another view's, or one whose answer has not arrived yet): kept, and the state read again.
      if (event.state !== 'progress') {
        lastForeignEnd.current = { installId: event.installId, message: event.state === 'error' ? event.message : null };
        void read(false);
      }
      return;
    }
    if (event.state === 'progress') setProgress({ received: event.receivedBytes, total: event.totalBytes });
    else finish(event.state === 'error' ? event.message : null);
  }), [finish, read]);

  // A save may change what needs a restart (gpu_backend): read again once it is done.
  const wasSaving = useRef(false);
  useEffect(() => {
    if (wasSaving.current && !draft.saving) void read(false);
    wasSaving.current = draft.saving;
  }, [draft.saving, read]);

  const localContext = draft.get<LocalContextSetting>('local_context', DEFAULT_LOCAL_CONTEXT);
  const gpuBackend = draft.get<GpuBackendChoice>('gpu_backend', 'auto');
  const thoughtTokens = draft.get<number | null>('max_thought_tokens', null);
  const cuda = info !== null && pack !== null ? cudaPackView(pack, info, progress) : null;
  const choice = info !== null ? backendChoiceView(info, gpuBackend, cuda?.state ?? 'hidden') : { restart: null };
  const advice = info !== null ? cudaAdvice(info) : null;

  const download = async () => {
    setPackError(null);
    setPackBusy(true);
    try {
      const started = await installCudaPack();
      const early = lastForeignEnd.current;
      if (early?.installId === started.installId) {
        lastForeignEnd.current = null;
        finish(early.message);
        return;
      }
      installId.current = started.installId;
      setProgress(current => current ?? { received: 0, total: pack?.downloadBytes ?? 0 });
    } catch (error_) {
      setPackError(cleanIpcError(error_));
    } finally {
      setPackBusy(false);
    }
  };
  const cancel = async () => {
    if (installId.current === null) return;
    try { await cancelCudaPackInstall(installId.current); } catch (error_) { setPackError(cleanIpcError(error_)); }
  };
  const uninstall = async () => {
    setPackError(null);
    setPackBusy(true);
    try {
      setPack(await uninstallCudaPack());
      await read(false);
    } catch (error_) {
      setPackError(cleanIpcError(error_));
    } finally {
      setPackBusy(false);
    }
  };
  // The choice not saved yet is saved first (commit also saves the other tabs' pending edits, as « Enregistrer » does):
  // a restart must start with what the user sees selected.
  const restart = async () => {
    setRestartError(null);
    setRestartSaveFailed(false);
    if (!(await draft.commit({}))) {
      setRestartSaveFailed(true);
      return;
    }
    try { await restartApp(); } catch (error_) { setRestartError(cleanIpcError(error_)); }
  };
  const onCudaButton = { download, cancel, uninstall, restart };
  const shownRestartError = restartError ?? (restartSaveFailed ? draft.error : null);

  return (
    <div className="flex flex-col gap-5">
      <div data-testid="oa-hardware" data-reads={reads}>
        <Section title="Matériel" badge="GLOBAL" />
        <Group>
          <div className="flex flex-col gap-1 px-4 py-3">
            {info === null && !error && (
              <span data-testid={initializing ? 'oa-hardware-initializing' : undefined} className="text-xs text-gray-600">
                {initializing ? 'Moteur en cours d’initialisation…' : 'Lecture du matériel…'}
              </span>
            )}
            {info !== null && hardwareLines(info).map(line => (
              <span
                key={line.field}
                data-testid="oa-hardware-line"
                data-field={line.field}
                className={'text-xs ' + (line.field === 'notice' ? 'text-yellow-600' : 'text-gray-300')}
              >
                {line.text}
              </span>
            ))}
            {error && <span data-testid="oa-hardware-error" className="text-xs text-red-400">{error}</span>}
            <button
              type="button"
              data-testid="oa-hardware-refresh-btn"
              disabled={reading}
              onClick={() => void read(true)}
              className={'mt-2 ' + buttonClass}
            >
              Relire
            </button>
          </div>
        </Group>
      </div>
      <div>
        <Group>
          <Row label="Moteur" hint="Appliqué au prochain démarrage de l'app.">
            <select
              data-testid="oa-gpu-backend"
              data-setting="gpu_backend"
              value={gpuBackend}
              onChange={event => draft.set('gpu_backend', event.target.value)}
              className="w-auto min-w-0 max-w-full rounded px-2 py-1 text-xs text-gray-200 outline-none"
              style={selectStyle}
            >
              {GPU_BACKEND_OPTIONS.map(option => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </Row>
          <IndexGpuRow draft={draft} />
          {choice.restart && (
            <div data-testid="oa-restart" className="flex flex-col gap-2 border-b border-gray-800 px-4 py-3">
              <span className="text-xs text-yellow-600">{choice.restart.text}</span>
              <button type="button" data-testid="oa-restart-btn" disabled={draft.saving} onClick={() => void restart()} className={buttonClass}>
                {choice.restart.button.label}
              </button>
              {shownRestartError && <span data-testid="oa-restart-error" className="text-xs text-red-400">{shownRestartError}</span>}
            </div>
          )}
          {advice !== null && (
            <div className="border-b border-gray-800 px-4 py-3">
              <span data-testid="oa-cuda-advice" className="text-xs text-yellow-600">{advice}</span>
            </div>
          )}
          {cuda && (
            <div data-testid="oa-cuda-pack" data-state={cuda.state} className="flex flex-col gap-2 border-b border-gray-800 px-4 py-3">
              <span className="text-xs font-semibold text-gray-300">Pack CUDA</span>
              <span className={'text-xs ' + (cuda.state === 'failed' || cuda.state === 'mismatch' || cuda.state === 'restart' ? 'text-yellow-600' : 'text-gray-400')}>
                {cuda.text}
              </span>
              {progress !== null && (
                <progress
                  data-testid="oa-cuda-progress"
                  max={progress.total > 0 ? progress.total : 1}
                  value={progress.total > 0 ? Math.min(progress.received, progress.total) : 0}
                  className="h-1.5 w-full"
                />
              )}
              {cuda.button && (
                <button
                  type="button"
                  data-testid={`oa-cuda-${cuda.button.id}-btn`}
                  disabled={packBusy || (cuda.button.id === 'restart' && draft.saving)}
                  onClick={() => void onCudaButton[cuda.button!.id]()}
                  className={buttonClass}
                >
                  {cuda.button.label}
                </button>
              )}
              {cuda.button?.id === 'restart' && shownRestartError && <span data-testid="oa-restart-error" className="text-xs text-red-400">{shownRestartError}</span>}
            </div>
          )}
          {packError && <span data-testid="oa-cuda-error" className="block px-4 py-2 text-xs text-red-400">{packError}</span>}
          <Row
            label="Contexte des modèles locaux"
            hint="Plafonné par ce que le modèle supporte et par la limite de contexte (Contexte & Mémoire). Changer la valeur recharge le modèle au message suivant."
          >
            <select
              data-setting="local_context"
              value={String(localContext)}
              onChange={event => draft.set('local_context', event.target.value === 'max' ? 'max' : Number(event.target.value))}
              className="w-36 rounded px-2 py-1 text-xs text-gray-200 outline-none"
              style={selectStyle}
            >
              {LOCAL_CONTEXT_OPTIONS.map(option => (
                <option key={String(option.value)} value={String(option.value)}>{option.label}</option>
              ))}
            </select>
          </Row>
          <Row
            label="Libérer le modèle après"
            hint="Sans message pendant ce temps, le modèle local quitte la mémoire (utile si tu joues). Il se recharge au message suivant, ce qui prend quelques secondes."
          >
            <select
              data-setting="idle_unload_minutes"
              value={String(draft.get<number>('idle_unload_minutes', 0))}
              onChange={event => draft.set('idle_unload_minutes', Number(event.target.value))}
              className="w-36 rounded px-2 py-1 text-xs text-gray-200 outline-none"
              style={selectStyle}
            >
              {IDLE_UNLOAD_OPTIONS.map(option => (
                <option key={option.value} value={String(option.value)}>{option.label}</option>
              ))}
            </select>
          </Row>
          <Row
            label="Longueur maximale de la réflexion"
            hint="En jetons. Au-delà, le modèle arrête de réfléchir et écrit sa réponse."
            last
          >
            <select
              data-setting="max_thought_tokens"
              value={thoughtTokens === null ? 'none' : String(thoughtTokens)}
              onChange={event => draft.set('max_thought_tokens', event.target.value === 'none' ? null : Number(event.target.value))}
              className="w-36 rounded px-2 py-1 text-xs text-gray-200 outline-none"
              style={selectStyle}
            >
              {THOUGHT_BUDGET_OPTIONS.map(option => (
                <option key={String(option.value)} value={option.value === null ? 'none' : String(option.value)}>{option.label}</option>
              ))}
            </select>
          </Row>
        </Group>
      </div>
      <ModelsDirGroup draft={draft} />
    </div>
  );
}

// « Dossier des modèles » (models_dir): where the catalogue downloads, '' being <data home>/models. Saved by
// « Enregistrer » like the rest of the tab. Changing it moves nothing: the models already there stay in the library, and
// a download already started finishes in the folder it started in.
function ModelsDirGroup({ draft }: { draft: SettingsDraft }) {
  const modelsDir = draft.get<string>('models_dir', '');
  const [error, setError] = useState<string | null>(null);
  const choose = async () => {
    setError(null);
    try {
      const picked = await pickModelsDir();
      if (picked) draft.set('models_dir', picked);
    } catch (error_) {
      setError(cleanIpcError(error_));
    }
  };
  return (
    <div>
      <Group>
        <div data-testid="oa-models-dir" className="flex flex-col gap-2 px-4 py-3">
          <span className="text-xs font-medium text-gray-300">Dossier des modèles</span>
          <span className="text-xs text-gray-600">
            Où le catalogue télécharge les modèles. En changer ne déplace rien : les modèles déjà téléchargés restent utilisables là où ils sont.
          </span>
          <span data-testid="oa-models-dir-value" className="truncate font-mono text-xs text-blue-400">
            {modelsDir === '' ? 'Par défaut : le dossier « models » des données de l’app' : modelsDir}
          </span>
          <div className="flex items-center gap-2">
            <button type="button" data-testid="oa-models-dir-pick-btn" onClick={() => void choose()} className={buttonClass}>
              Choisir un dossier…
            </button>
            {modelsDir !== '' && (
              <button type="button" data-testid="oa-models-dir-default-btn" onClick={() => draft.set('models_dir', '')} className={buttonClass}>
                Revenir au dossier par défaut
              </button>
            )}
          </div>
          {error && <span data-testid="oa-models-dir-error" className="text-xs text-red-400">{error}</span>}
        </div>
      </Group>
    </div>
  );
}

// « Indexation sur la carte graphique »: DirectML (Windows). Ticking it downloads the fp32 model once (about 90 Mo); the
// next indexing then runs on the card, and falls back to the processor by itself if the card cannot.
function IndexGpuRow({ draft }: { draft: SettingsDraft }) {
  const [view, setView] = useState<IndexGpuView | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => { void indexGpuStatus().then(setView).catch(() => {}); }, []);
  useEffect(() => {
    if (!view?.installing) return;
    const timer = setInterval(() => { void indexGpuStatus().then(setView).catch(() => {}); }, 1000);
    return () => clearInterval(timer);
  }, [view?.installing]);
  const on = draft.get<boolean>('index_gpu', false);
  const change = async (checked: boolean) => {
    draft.set('index_gpu', checked);
    setFailure(null);
    if (checked && view && !view.ready) {
      try { setView(await indexGpuInstall()); } catch (error) { setFailure(cleanIpcError(error)); }
    }
  };
  const percent = view && view.total > 0 ? Math.min(100, Math.round((view.done / view.total) * 100)) : 0;
  const hint = !view ? 'Lecture…'
    : !view.available ? 'Disponible sous Windows uniquement (DirectML).'
    : view.installing ? `Téléchargement du modèle : ${percent} %`
    : view.error || failure ? (view.error ?? failure ?? '')
    : view.ready ? 'Modèle prêt. Appliqué à la prochaine indexation ; retour automatique au processeur si la carte échoue.'
    : 'Télécharge un modèle de 90 Mo, une fois. Utilise la carte pendant l’indexation (à laisser décochée si tu joues).';
  return (
    <Row label="Indexation sur la carte graphique" hint={hint}>
      <div className="flex items-center gap-3">
        <input data-testid="oa-index-gpu" data-setting="index_gpu" type="checkbox" checked={on} disabled={!view?.available} onChange={event => void change(event.target.checked)} />
        {view?.ready && (
          <button type="button" className={buttonClass} onClick={() => void indexGpuRemove().then(setView).catch(error => setFailure(cleanIpcError(error)))}>
            Supprimer le modèle
          </button>
        )}
      </div>
    </Row>
  );
}
