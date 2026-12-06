import { useCallback, useEffect, useRef, useState } from 'react';
import { addGguf, cancelEstimate, estimateModel, getModelStatus, listGguf, onEstimateEvent, pickGguf, removeGguf, saveGlobalSettings, type EstimateEvent, type GgufEntry, type ModelStatus } from '../../ipc/bridge';
import { openSettings } from '../../ipc/bridge';
import { cleanIpcError } from '../../ipc/errors';
import { Modal } from '../settings/Modal';
import { ProjectCloudGroup } from '../settings/FolderTab';
import { memoryLabel, placementLabel } from './placement';

function formatSize(bytes: number): string {
  const gb = bytes / (1024 * 1024 * 1024);
  return gb >= 1 ? `${gb.toFixed(1)} Go` : `${Math.round(bytes / (1024 * 1024))} Mo`;
}

// "j'importe mes fichiers .gguf dans ma librairie et c'est nous qui alimentons ce fichier pour le
// réveiller si le modèle est sélectionné" — no URL, no API key, no external tool: the app's own engine loads
// the file. These .gguf files are the only models the app runs.
// `activeId` is the default model (active_local_model); `version` changes when the catalogue has added a model.
// `manage`: also offers the import and the removal (Réglages › Modèles); the chat's selector only picks an installed model.
export function LocalModelsSection({ activeId, onActivate, version, manage = false, onManage }: { activeId: string; onActivate(id: string): void; version: number; manage?: boolean; onManage?(): void }) {
  const [entries, setEntries] = useState<GgufEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => listGguf().then(setEntries).catch(error_ => setError(cleanIpcError(error_)));
  useEffect(() => { void refresh(); }, [version]);

  const activate = async (id: string) => {
    setError(null);
    try {
      await saveGlobalSettings({ active_local_model: id });
      onActivate(id);
    } catch (error_) {
      setError(cleanIpcError(error_));
    }
  };

  const importFile = async () => {
    setError(null);
    setBusy(true);
    try {
      const path = await pickGguf();
      if (!path) return; // the native dialog was cancelled
      const entry = await addGguf(path);
      await refresh();
      await activate(entry.id);
    } catch (error_) {
      setError(cleanIpcError(error_));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setError(null);
    try {
      await removeGguf(id);
      if (id === activeId) await activate('');
      await refresh();
    } catch (error_) {
      setError(cleanIpcError(error_));
    }
  };

  return (
    <div className="mt-4">
      <div className="mb-2 text-xs uppercase tracking-widest text-gray-500">Modèles locaux (.gguf)</div>
      <div data-testid="oa-local-models" className="flex flex-col gap-1.5">
        {entries === null ? (
          <div className="text-xs text-gray-600">Chargement…</div>
        ) : entries.length === 0 ? (
          <div className="text-xs text-gray-600">Aucun modèle importé.</div>
        ) : (
          entries.map(entry => (
            <div
              key={entry.id}
              data-testid="oa-local-model-entry"
              data-active={entry.id === activeId ? 'true' : undefined}
              className="flex items-center gap-2 rounded-lg px-3 py-2"
              style={{ background: entry.id === activeId ? '#1a0f2e' : '#1a1a1a', border: entry.id === activeId ? '1px solid #4c1d95' : '1px solid #2a2a2a' }}
            >
              <button
                type="button"
                data-testid="oa-local-model-select"
                onClick={() => void activate(entry.id)}
                className="flex flex-1 items-center gap-2 text-left"
              >
                {entry.id === activeId && <span className="text-purple-400">✓</span>}
                <span className="truncate font-mono text-xs text-gray-200">{entry.name}</span>
                <span className="ml-auto text-xs text-gray-600">{formatSize(entry.size_bytes)}</span>
              </button>
              {manage && (
                <button
                  type="button"
                  data-testid="oa-local-model-remove"
                  title="Retirer de la bibliothèque"
                  aria-label="Retirer de la bibliothèque"
                  onClick={() => void remove(entry.id)}
                  className="text-xs text-gray-600 hover:text-red-400"
                >
                  ✕
                </button>
              )}
            </div>
          ))
        )}
      </div>
      {activeId && <div className="mt-1.5 text-xs text-gray-600">Chargé en mémoire au premier message envoyé.</div>}
      {manage ? (
      <button
        type="button"
        id="oa-local-model-import-btn"
        disabled={busy}
        onClick={() => void importFile()}
        className="mt-2 rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs text-gray-300 hover:border-purple-500 disabled:opacity-60"
      >
        📁 Importer un fichier .gguf
      </button>
      ) : (
        <button
          type="button"
          data-testid="oa-model-manage-link"
          onClick={() => { onManage?.(); openSettings('models'); }}
          className="mt-2 rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs text-gray-300 hover:border-purple-500"
        >
          📚 Télécharger ou gérer les modèles (Réglages › Modèles)
        </button>
      )}
      {error && <div data-testid="oa-local-model-error" className="mt-2 text-xs text-red-400">{error}</div>}
    </div>
  );
}

// The background offload estimate of the active model (ruling F3d): it starts only here, once per model while the
// dialog is open, and only when the status has no placement yet (not loaded, nothing cached). The dialog owns the
// running job and cancels it when it closes or when another model becomes active. A finished estimate is cached by
// the worker, so re-reading the status shows it, here and on the model button.
function useActiveEstimate(status: ModelStatus | null, refresh: () => void) {
  const [running, setRunning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Refs, not effect cleanups, carry the job: StrictMode re-runs effects, and the worker answers the same job id for
  // the same key — a cleanup that cancelled would kill the very estimate the re-run is waiting for.
  const mounted = useRef(false);
  const runningRef = useRef<{ estimateId: string; modelId: string } | null>(null);
  const requested = useRef(new Set<string>());
  // An end may arrive before the request that started its job has answered: keep it until then.
  const early = useRef(new Map<string, Omit<EstimateEvent, 'type' | 'event'>>());

  const finish = useCallback((event: Omit<EstimateEvent, 'type' | 'event'>) => {
    runningRef.current = null;
    setRunning(null);
    if (event.state === 'error') setError(cleanIpcError(event.message ?? ''));
    if (event.state === 'done') refresh();
  }, [refresh]);

  useEffect(() => onEstimateEvent(event => {
    if (event.estimateId === runningRef.current?.estimateId) finish(event);
    else early.current.set(event.estimateId, event);
  }), [finish]);

  // Closing the dialog cancels the estimate it started.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const job = runningRef.current;
      runningRef.current = null;
      if (job) void cancelEstimate(job.estimateId).catch(() => {});
    };
  }, []);

  const id = status?.id ?? '';
  const needed = Boolean(id && status?.name && !status.missing && !status.loaded && !status.placement);
  const activeId = useRef(id);
  activeId.current = id;
  useEffect(() => {
    // Another model became active: its predecessor's estimate is no longer wanted.
    const job = runningRef.current;
    if (job && job.modelId !== id) {
      runningRef.current = null;
      setRunning(null);
      void cancelEstimate(job.estimateId).catch(() => {});
    }
    if (!needed || requested.current.has(id)) return;
    requested.current.add(id);
    setError(null);
    estimateModel(id)
      .then(({ estimateId, estimate }) => {
        if (estimateId === null) {
          if (estimate && mounted.current) refresh();
          return;
        }
        if (!mounted.current || activeId.current !== id) {
          void cancelEstimate(estimateId).catch(() => {});
          return;
        }
        const ended = early.current.get(estimateId);
        if (ended) {
          finish(ended);
          return;
        }
        runningRef.current = { estimateId, modelId: id };
        setRunning(estimateId);
      })
      .catch(error_ => { if (mounted.current) setError(cleanIpcError(error_)); });
  }, [id, needed, refresh, finish]);

  const cancel = useCallback(() => {
    const job = runningRef.current;
    if (job) void cancelEstimate(job.estimateId).catch(() => {});
  }, []);

  return { running: running !== null, error, cancel };
}

// model_modal.py's "Sélectionner un modèle", local only: the active .gguf as the worker sees it (model-status), then
// the library. No provider, no URL, no key: the model runs in the app, without a connection.
// `activeFolder`: the banner shows the model a send in that folder would run on — its project's own model (chosen in
// Réglages › Dossier) or the default one. The library below sets the default model.
export function ModelDialog({ onClose, activeFolder = null }: { onClose(): void; activeFolder?: string | null }) {
  const [status, setStatus] = useState<ModelStatus | null>(null);
  // The default model (active_local_model), which the library marks: the same as `status` unless the project has its own.
  const [defaultStatus, setDefaultStatus] = useState<ModelStatus | null>(null);
  const refresh = useCallback(() => {
    getModelStatus(activeFolder).then(setStatus).catch(() => {});
    getModelStatus(null).then(setDefaultStatus).catch(() => {});
  }, [activeFolder]);
  useEffect(() => { refresh(); }, [refresh]);
  const estimate = useActiveEstimate(status, refresh);

  const state = status === null ? null : status.missing ? 'missing' : status.name ? 'active' : 'none';
  const defaultId = defaultStatus && !defaultStatus.missing ? defaultStatus.id : '';

  return (
    <Modal width={640} onClose={onClose}>
      <div className="mb-3 text-sm font-bold text-gray-200">Sélectionner un modèle</div>

      {state === 'active' && (
        <div
          data-testid="oa-model-active"
          data-state="active"
          data-project={status?.project ? 'true' : undefined}
          className="mb-4 flex items-center gap-2 rounded-lg px-3 py-2"
          style={{ background: '#1a0f2e', border: '1px solid #4c1d95' }}
        >
          <span className="text-purple-400">✓</span>
          <span className="text-xs text-gray-400">{status?.project ? 'Modèle de ce projet' : 'Modèle actif'}</span>
          <span className="truncate font-mono text-xs text-purple-200">{status?.name}</span>
          <span className="ml-auto text-xs text-gray-600">local</span>
        </div>
      )}
      {state === 'active' && (status?.placement || estimate.running || estimate.error) && (
        <div data-testid="oa-model-placement-detail" className="-mt-2 mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 px-3 text-xs text-gray-500">
          {status?.placement && (
            <>
              <span data-source={status.placement.source}>{placementLabel(status.placement)}</span>
              <span>{memoryLabel(status.placement)}</span>
            </>
          )}
          {estimate.running && (
            <>
              <span data-testid="oa-model-estimate-running">Estimation en cours…</span>
              <button
                type="button"
                data-testid="oa-model-estimate-cancel"
                onClick={estimate.cancel}
                className="rounded border border-gray-700 px-2 py-0.5 text-gray-300 hover:border-purple-500"
              >
                Annuler
              </button>
            </>
          )}
          {estimate.error && <span data-testid="oa-model-estimate-error" className="text-red-400">{estimate.error}</span>}
        </div>
      )}
      {state === 'missing' && (
        <div
          data-testid="oa-model-active"
          data-state="missing"
          className="mb-4 rounded-lg px-3 py-2 text-xs text-yellow-600"
          style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
        >
          ⚠ Modèle local introuvable : choisis-en un autre.
        </div>
      )}
      {state === 'none' && (
        <div
          data-testid="oa-model-active"
          data-state="none"
          className="mb-4 rounded-lg px-3 py-2 text-xs text-yellow-600"
          style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
        >
          ⚠ Aucun modèle sélectionné — télécharges-en ou importes-en un dans Réglages › Modèles.
        </div>
      )}

      {status?.project && (
        <div data-testid="oa-model-project-note" className="-mt-2 mb-4 px-3 text-xs text-gray-500">
          Ce projet a son propre modèle (Réglages › Dossier). La liste ci-dessous règle le modèle par défaut, utilisé par les autres projets.
        </div>
      )}
      {status?.fallback && (
        <div data-testid="oa-model-fallback-note" className="-mt-2 mb-4 px-3 text-xs text-yellow-600">
          {status.notice}{status.unreadable ? '' : ' Choisis-en un autre dans Réglages › Dossier, ou reviens sur « Par défaut ».'}
        </div>
      )}

      <div className="mt-4 mb-1 text-xs uppercase tracking-widest text-gray-500">Modèles en ligne et ordre de repli{activeFolder ? ' (ce dossier)' : ''}</div>
      <ProjectCloudGroup folder={activeFolder} />

      <LocalModelsSection activeId={defaultId} onActivate={refresh} version={0} onManage={onClose} />

      <div className="mt-4 flex items-center gap-2">
        <button id="oa-model-close-btn" onClick={onClose} className="rounded-lg bg-gray-800 px-4 py-2 text-xs text-gray-300 hover:bg-gray-700">
          Fermer
        </button>
      </div>
    </Modal>
  );
}
