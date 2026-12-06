import { useCallback, useEffect, useRef, useState } from 'react';
import {
  cancelMediaRuntime,
  cancelPerceptionDownload,
  cancelPerceptionRuntime,
  downloadPerceptionModel,
  installMediaRuntime,
  installPerceptionRuntime,
  uninstallMediaRuntime,
  onEngineEvent,
  onPerceptionEvent,
  perceptionStatus,
  removePerceptionModel,
  saveGlobalSettings,
  setProjectPerception,
  uninstallPerceptionRuntime,
  type PerceptionModelView,
  type PerceptionStatusView,
  type ProjectPerceptionMode,
} from '../../ipc/bridge';
import { cleanIpcError } from '../../ipc/errors';
import {
  audioModelCards, FFMPEG_URL, listeningLine, LISTENING_HONESTY, projectAudioModelOptions,
  fitNotice, fitReading, inheritHint, isJobEnd, LEVEL_LABELS, LLAMA_CPP_URL, modelActionLabel, modelCard, projectModelOptions, PROJECT_MODE_OPTIONS,
  readinessLine, RECOMMENDED_BADGE, RUNTIME_ACTION_LABELS, RUNTIME_REMOVE_NOTE, runtimeLine, USED_BADGE, withInstallProgress, withJob,
  type FitReading, type ModelAction, type RuntimeAction,
} from './perception-view';
import { Group, Row, Section } from './parts';
import { MicDevicePicker } from './MicDevicePicker';

const buttonClass = 'rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs text-gray-300 hover:border-purple-500 disabled:cursor-not-allowed disabled:opacity-60';
const primaryClass = 'rounded-lg bg-purple-600 px-3 py-1.5 text-xs text-white hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-60';
const selectStyle = { background: '#1a1a1a', border: '1px solid #2a2a2a' };
// While the engine still starts, the models' fit and the recommendation are unknown (null): read again on the
// 'engine' event, and meanwhile every few seconds, FIT_RETRIES times at most (perception-view.ts fitReading); then the
// page and the cards say the fit is unknown.
const FIT_RETRY_MS = 5000;

const isHttps = (url: string) => url.startsWith('https://');

// « 👁️ Perception »: the llama.cpp program (install, cancel, update, remove), the global switch and model (saved at
// once, like the theme), the five model cards (download, use, remove) and, with a folder open, that project's choice.
// Nothing downloads unless the user clicks. Every text from a repository or the worker is rendered as text.
export function PerceptionTab({ activeFolder }: { activeFolder: string | null }) {
  const [status, setStatus] = useState<PerceptionStatusView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [projectError, setProjectError] = useState<string | null>(null);
  const [modelErrors, setModelErrors] = useState<Record<string, string>>({});
  // The operations in flight ('runtime', 'switch', 'project', 'model:<id>'): their buttons are disabled meanwhile.
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  // The same keys, read synchronously: two clicks before the next render still start one operation.
  const inFlight = useRef(new Set<string>());
  const [progress, setProgress] = useState<{ installId: string; received: number; total: number } | null>(null);
  const [engineFailed, setEngineFailed] = useState(false);
  const [fitRetries, setFitRetries] = useState(0);
  const [mediaProgress, setMediaProgress] = useState<{ installId: string; received: number; total: number } | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const mediaInstallId = useRef<string | null>(null);

  // Only the answer of the latest read is applied: one for a folder left since, or older than a later one, is dropped.
  const readSeq = useRef(0);
  const folderRef = useRef(activeFolder);
  folderRef.current = activeFolder;
  // The install this view follows (started here, or adopted from the status when the tab was left mid-install): its
  // events are the only ones it follows. The last end of an install it did not follow is kept, for an end that
  // arrives before the install's own answer (two IPC channels) or before an adoption.
  const installId = useRef<string | null>(null);
  const lastForeignEnd = useRef<{ installId: string; message: string | null } | null>(null);

  const apply = useCallback((seq: number, next: PerceptionStatusView) => {
    if (seq !== readSeq.current) return;
    const running = next.runtime.install;
    if (installId.current === null && running !== null && lastForeignEnd.current?.installId !== running.installId) {
      installId.current = running.installId;
      setProgress({ installId: running.installId, received: running.receivedBytes, total: running.totalBytes });
    }
    setStatus(next);
    setError(null);
  }, []);

  const read = useCallback(() => {
    const seq = ++readSeq.current;
    return perceptionStatus(folderRef.current)
      .then(next => apply(seq, next))
      .catch(error_ => { if (seq === readSeq.current) setError(cleanIpcError(error_)); });
  }, [apply]);

  // A folder change reads again (and drops what the previous folder's read would answer); unmounting drops every read.
  useEffect(() => {
    setFitRetries(0);
    void read();
  }, [activeFolder, read]);
  useEffect(() => () => { readSeq.current += 1; }, []);

  useEffect(() => onEngineEvent(event => {
    if (event.state === 'error') {
      setEngineFailed(true);
      return;
    }
    setEngineFailed(false);
    setFitRetries(0);
    void read();
  }), [read]);

  const loaded = status !== null;
  const fitState: FitReading = status === null ? 'reading' : fitReading(status, { engineFailed, retries: fitRetries });
  // Real fits came: the count starts over, should a later status lose them again.
  useEffect(() => {
    if (fitState === 'known') setFitRetries(0);
  }, [fitState]);
  useEffect(() => {
    if (!loaded || fitState !== 'reading') return;
    const timer = setTimeout(() => {
      setFitRetries(count => count + 1);
      void read();
    }, FIT_RETRY_MS);
    return () => clearTimeout(timer);
  }, [loaded, fitState, fitRetries, read]);

  const finishInstall = useCallback((message: string | null) => {
    installId.current = null;
    setProgress(null);
    if (message !== null) setRuntimeError(cleanIpcError(message));
    void read();
  }, [read]);

  // FFmpeg's install: its own id and progress, events 'media-runtime'. An end of an install this view did not start only
  // reads the status again.
  const finishMedia = useCallback((message: string | null) => {
    mediaInstallId.current = null;
    setMediaProgress(null);
    if (message !== null) setMediaError(cleanIpcError(message));
    void read();
  }, [read]);

  useEffect(() => onPerceptionEvent(event => {
    if (event.event === 'media-runtime') {
      if (event.installId !== mediaInstallId.current) {
        if (event.state !== 'progress') void read();
        return;
      }
      if (event.state === 'progress') setMediaProgress({ installId: event.installId, received: event.receivedBytes, total: event.totalBytes });
      else finishMedia(event.state === 'error' ? event.message : null);
      return;
    }
    if (event.event === 'perception-download') {
      setStatus(current => (current === null ? current : withJob(current, event.job)));
      if (isJobEnd(event.job)) void read();
      return;
    }
    if (event.installId !== installId.current) {
      if (event.state !== 'progress') {
        lastForeignEnd.current = { installId: event.installId, message: event.state === 'error' ? event.message : null };
        void read();
      }
      return;
    }
    if (event.state === 'progress') setProgress({ installId: event.installId, received: event.receivedBytes, total: event.totalBytes });
    else finishInstall(event.state === 'error' ? event.message : null);
  }), [finishInstall, finishMedia, read]);

  /** Runs `work` once at a time per key: a second click while it runs does nothing. */
  const guarded = async (key: string, work: () => Promise<void>) => {
    if (inFlight.current.has(key)) return;
    inFlight.current.add(key);
    setBusy(current => new Set(current).add(key));
    try {
      await work();
    } finally {
      inFlight.current.delete(key);
      setBusy(current => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    }
  };

  const runtimeActions: Record<RuntimeAction, () => Promise<void>> = {
    install: () => guarded('runtime', async () => {
      setRuntimeError(null);
      try {
        const started = await installPerceptionRuntime();
        const early = lastForeignEnd.current;
        if (early?.installId === started.installId) {
          lastForeignEnd.current = null;
          finishInstall(early.message);
          return;
        }
        installId.current = started.installId;
        setProgress(current => current ?? { installId: started.installId, received: 0, total: status?.runtime.downloadBytes ?? 0 });
      } catch (error_) {
        setRuntimeError(cleanIpcError(error_));
      }
    }),
    update: () => runtimeActions.install(),
    cancel: () => guarded('runtime', async () => {
      if (installId.current === null) return;
      try { await cancelPerceptionRuntime(installId.current); } catch (error_) { setRuntimeError(cleanIpcError(error_)); }
    }),
    remove: () => guarded('runtime', async () => {
      setRuntimeError(null);
      try {
        const runtime = await uninstallPerceptionRuntime();
        setStatus(current => (current === null ? current : { ...current, runtime }));
      } catch (error_) {
        setRuntimeError(cleanIpcError(error_));
      }
      await read();
    }),
  };

  const mediaActions: Record<RuntimeAction, () => Promise<void>> = {
    install: () => guarded('media', async () => {
      setMediaError(null);
      try {
        const started = await installMediaRuntime();
        mediaInstallId.current = started.installId;
        setMediaProgress(current => current ?? { installId: started.installId, received: 0, total: status?.media.downloadBytes ?? 0 });
      } catch (error_) {
        setMediaError(cleanIpcError(error_));
      }
    }),
    update: () => mediaActions.install(),
    cancel: () => guarded('media', async () => {
      if (mediaInstallId.current === null) return;
      try { await cancelMediaRuntime(mediaInstallId.current); } catch (error_) { setMediaError(cleanIpcError(error_)); }
    }),
    remove: () => guarded('media', async () => {
      setMediaError(null);
      try {
        const media = await uninstallMediaRuntime();
        setStatus(current => (current === null ? current : { ...current, media }));
      } catch (error_) {
        setMediaError(cleanIpcError(error_));
      }
      await read();
    }),
  };

  // « Utiliser pour l'écoute »: the global listening model, saved at once like the image model.
  const useForListening = (modelId: string) => guarded('audio', async () => {
    setAudioError(null);
    try {
      await saveGlobalSettings({ perception_audio_model: modelId });
    } catch (error_) {
      setAudioError(cleanIpcError(error_));
    }
    await read();
  });

  const chooseProjectAudio = (audioModelId: string | null) => guarded('project', async () => {
    const folder = folderRef.current;
    if (folder === null || status?.project == null) return;
    setProjectError(null);
    try {
      await setProjectPerception(folder, status.project.mode, status.project.modelId, audioModelId);
    } catch (error_) {
      if (folderRef.current === folder) setProjectError(cleanIpcError(error_));
    }
    await read();
  });

  const setModelError = (id: string, message: string | null) => setModelErrors(current => {
    const next = { ...current };
    if (message === null) delete next[id];
    else next[id] = message;
    return next;
  });

  const modelAction = (model: PerceptionModelView, action: ModelAction) => guarded(`model:${model.id}`, async () => {
    setModelError(model.id, null);
    try {
      if (action === 'download') {
        const job = await downloadPerceptionModel(model.id);
        setStatus(current => (current === null ? current : withJob(current, job)));
      }
      if (action === 'cancel' && model.download) {
        await cancelPerceptionDownload(model.download.id);
        await read();
      }
      if (action === 'use') {
        await saveGlobalSettings({ perception_model: model.id });
        await read();
      }
      if (action === 'remove') {
        const seq = ++readSeq.current;
        apply(seq, await removePerceptionModel(model.id, folderRef.current));
      }
    } catch (error_) {
      setModelError(model.id, cleanIpcError(error_));
    }
  });

  const toggle = (enabled: boolean) => guarded('switch', async () => {
    setSwitchError(null);
    try {
      await saveGlobalSettings({ perception_enabled: enabled });
    } catch (error_) {
      setSwitchError(cleanIpcError(error_));
    }
    await read();
  });

  const chooseProject = (mode: ProjectPerceptionMode, modelId: string | null) => guarded('project', async () => {
    const folder = folderRef.current;
    if (folder === null) return;
    setProjectError(null);
    try {
      await setProjectPerception(folder, mode, modelId);
    } catch (error_) {
      if (folderRef.current === folder) setProjectError(cleanIpcError(error_));
    }
    await read();
  });

  if (status === null) {
    return (
      <div data-testid="oa-perception" className="flex flex-col gap-3">
        <Section title="Perception" badge="GLOBAL" />
        {error
          ? <span data-testid="oa-perception-error" className="text-xs text-red-400">{error}</span>
          : <span className="text-xs text-gray-600">Lecture de l’état de la perception…</span>}
      </div>
    );
  }

  const runtimeView = withInstallProgress(status.runtime, progress);
  const runtime = runtimeLine(runtimeView);
  const readiness = readinessLine(status);
  const mediaView = withInstallProgress(status.media, mediaProgress);
  const media = runtimeLine(mediaView);
  const listening = listeningLine(status);
  const audioCards = audioModelCards(status);
  const levels = [...new Set(status.models.map(model => model.level))];

  return (
    <div data-testid="oa-perception" className="flex flex-col gap-5">
      <div>
        <Section title="Perception" badge="GLOBAL" />
        <p className="mb-2 max-w-3xl text-xs text-gray-400">
          La perception permet à l’app de regarder les images que tu joins à un message : un modèle local décrit chaque
          image, puis le modèle de discussion répond avec cette description. Tout reste sur ta machine.
          Pour commencer : installe le programme, télécharge un modèle (celui marqué « {RECOMMENDED_BADGE} » si tu
          hésites), puis active la perception.
        </p>
        {error && <span data-testid="oa-perception-error" className="mb-2 block text-xs text-red-400">{error}</span>}
        <Group>
          <div data-testid="oa-perception-runtime" data-state={runtimeView.install ? 'installing' : runtimeView.state} className="flex flex-col gap-2 border-b border-gray-900 px-4 py-3">
            <span className="text-xs font-semibold text-gray-300">Programme llama.cpp {status.runtime.expectedBuild}</span>
            <span data-testid="oa-perception-runtime-text" className={'text-xs ' + (runtimeView.state === 'outdated' ? 'text-yellow-600' : 'text-gray-400')}>
              {runtime.text}
            </span>
            {progress !== null && (
              <progress
                data-testid="oa-perception-runtime-progress"
                max={progress.total > 0 ? progress.total : 1}
                value={progress.total > 0 ? Math.min(progress.received, progress.total) : 0}
                className="h-1.5 w-full"
              />
            )}
            <div className="flex flex-wrap items-center gap-2">
              {runtime.actions.map(action => (
                <button
                  key={action}
                  type="button"
                  data-testid={`oa-perception-runtime-${action}-btn`}
                  disabled={busy.has('runtime')}
                  onClick={() => void runtimeActions[action]()}
                  className={action === 'install' || action === 'update' ? primaryClass : buttonClass}
                >
                  {RUNTIME_ACTION_LABELS[action]}
                </button>
              ))}
            </div>
            {runtime.actions.includes('remove') && <span className="text-xs text-gray-600">{RUNTIME_REMOVE_NOTE}</span>}
            {runtimeError && <span data-testid="oa-perception-runtime-error" className="text-xs text-red-400">{runtimeError}</span>}
            <details data-testid="oa-perception-licence" className="text-xs text-gray-500">
              <summary className="cursor-pointer">Licence de llama.cpp (MIT)</summary>
              <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap rounded p-2 font-mono text-gray-400" style={{ background: '#0d0d0d' }}>
                {status.runtime.licence}
              </pre>
              <a href={LLAMA_CPP_URL} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">{LLAMA_CPP_URL}</a>
            </details>
          </div>
          <Row label="Perception activée" hint="Réglage global, enregistré immédiatement. Un projet peut le changer dans « Ce projet ».">
            <input
              type="checkbox"
              data-testid="oa-perception-switch"
              data-setting="perception_enabled"
              checked={status.enabled}
              disabled={busy.has('switch')}
              onChange={event => void toggle(event.target.checked)}
              className="h-4 w-4 cursor-pointer accent-purple-500"
            />
          </Row>
          <div className="flex flex-col gap-1 px-4 py-3">
            <span data-testid="oa-perception-readiness" data-ready={readiness.ready} className={'text-xs ' + (readiness.ready ? 'text-green-500' : 'text-yellow-600')}>
              {readiness.text}
            </span>
            {switchError && <span data-testid="oa-perception-switch-error" className="text-xs text-red-400">{switchError}</span>}
          </div>
        </Group>
      </div>

      <div>
        <Section title="Modèles de perception" />
        <p className="mb-2 max-w-3xl text-xs text-gray-400">
          Du plus léger au plus fort. Les tailles et la mémoire sont des estimations, pas des mesures. Pendant l’analyse
          d’une image, le modèle de perception peut prendre la place du modèle de discussion sur la carte graphique ;
          celui-ci est rechargé ensuite. « Utiliser » le choisit pour tous les projets qui héritent du réglage global.
        </p>
        {fitNotice(fitState, engineFailed) !== null && (
          <span data-testid="oa-perception-fit-unknown" className="mb-2 block text-xs text-yellow-600">{fitNotice(fitState, engineFailed)}</span>
        )}
        <div className="flex flex-col gap-4">
          {levels.map(level => (
            <div key={level} data-testid="oa-perception-level" data-level={level}>
              <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-500">{LEVEL_LABELS[level] ?? level}</div>
              <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))' }}>
                {status.models.filter(model => model.level === level).map(model => (
                  <ModelCardView
                    key={model.id}
                    model={model}
                    chosen={status.globalModel}
                    recommended={status.recommended}
                    reading={fitState}
                    busy={busy.has(`model:${model.id}`)}
                    error={modelErrors[model.id] ?? null}
                    onAction={action => void modelAction(model, action)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div data-testid="oa-listening">
        <Section title="Écoute (sons et vidéos)" badge="GLOBAL" />
        <p className="mb-2 max-w-3xl text-xs text-gray-400">
          L’écoute permet à l’app de transcrire un son ou la bande-son d’une vidéo que tu joins, et aussi ta voix avec le
          bouton micro. Il faut FFmpeg (pour lire les fichiers) et un modèle d’écoute téléchargé. Tout reste sur ta machine.
        </p>
        <Group>
          <div data-testid="oa-media-runtime" data-state={mediaView.install ? 'installing' : mediaView.state} className="flex flex-col gap-2 border-b border-gray-900 px-4 py-3">
            <span className="text-xs font-semibold text-gray-300">Programme FFmpeg {status.media.expectedBuild}</span>
            <span data-testid="oa-media-runtime-text" className="text-xs text-gray-400">{media.text}</span>
            {mediaProgress !== null && (
              <progress
                data-testid="oa-media-runtime-progress"
                max={mediaProgress.total > 0 ? mediaProgress.total : 1}
                value={mediaProgress.total > 0 ? Math.min(mediaProgress.received, mediaProgress.total) : 0}
                className="h-1.5 w-full"
              />
            )}
            <div className="flex flex-wrap items-center gap-2">
              {media.actions.map(action => (
                <button
                  key={action}
                  type="button"
                  data-testid={`oa-media-runtime-${action}-btn`}
                  disabled={busy.has('media')}
                  onClick={() => void mediaActions[action]()}
                  className={action === 'install' || action === 'update' ? primaryClass : buttonClass}
                >
                  {RUNTIME_ACTION_LABELS[action]}
                </button>
              ))}
            </div>
            {mediaError && <span data-testid="oa-media-runtime-error" className="text-xs text-red-400">{mediaError}</span>}
            <details data-testid="oa-media-licence" className="text-xs text-gray-500">
              <summary className="cursor-pointer">Licence de FFmpeg (LGPL)</summary>
              <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap rounded p-2 font-mono text-gray-400" style={{ background: '#0d0d0d' }}>
                {status.media.licence}
              </pre>
              <a href={FFMPEG_URL} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">{FFMPEG_URL}</a>
            </details>
          </div>
          <div className="flex flex-col gap-2 px-4 py-3">
            <span className="text-xs font-semibold text-gray-300">Modèle qui écoute</span>
            {audioCards.length === 0 && <span className="text-xs text-gray-600">Aucun modèle du catalogue ne sait écouter.</span>}
            {audioCards.map(card => (
              <div key={card.id} data-testid="oa-listening-model" data-model={card.id} data-chosen={card.chosen} data-installed={card.installed} className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-gray-200">{card.name}</span>
                  <span className="text-xs text-gray-500">{card.sizeLine}</span>
                  {card.chosen && card.installed && <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: '#14532d', color: '#86efac' }}>{USED_BADGE}</span>}
                  {!card.chosen && (
                    <button
                      type="button"
                      data-testid="oa-listening-use-btn"
                      disabled={busy.has('audio')}
                      onClick={() => void useForListening(card.id)}
                      className={buttonClass}
                    >
                      Utiliser pour l’écoute
                    </button>
                  )}
                </div>
                {card.note && <span data-testid="oa-listening-note" className="text-xs text-yellow-600">{card.note}</span>}
              </div>
            ))}
            <span className="text-xs text-gray-600">{LISTENING_HONESTY}</span>
            <MicDevicePicker />
            {audioError && <span data-testid="oa-listening-error" className="text-xs text-red-400">{audioError}</span>}
            <span data-testid="oa-listening-readiness" data-ready={listening.ready} className={'text-xs ' + (listening.ready ? 'text-green-500' : 'text-yellow-600')}>
              {listening.text}
            </span>
          </div>
        </Group>
      </div>

      {activeFolder !== null && status.project !== null && (
        <div data-testid="oa-perception-project">
          <Section title="Ce projet" badge="PROJET" />
          <Group>
            <Row label="Perception dans ce projet" hint={inheritHint(status.enabled)}>
              <div className="flex gap-2">
                {PROJECT_MODE_OPTIONS.map(option => (
                  <button
                    key={option.value}
                    type="button"
                    data-testid="oa-perception-project-mode"
                    data-mode={option.value}
                    data-active={status.project!.mode === option.value}
                    disabled={busy.has('project')}
                    onClick={() => void chooseProject(option.value, status.project!.modelId)}
                    className="rounded-lg px-3 py-1.5 text-xs disabled:opacity-60"
                    style={{
                      background: status.project!.mode === option.value ? 'var(--accent)' : '#1f2937',
                      color: status.project!.mode === option.value ? '#fff' : '#d1d5db',
                    }}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </Row>
            <Row label="Modèle d’écoute de ce projet" hint="Un modèle qui écoute, déjà téléchargé, ou le modèle global.">
              <select
                data-testid="oa-perception-project-audio-model"
                value={status.project.audioModelId ?? ''}
                disabled={busy.has('project')}
                onChange={event => void chooseProjectAudio(event.target.value === '' ? null : event.target.value)}
                className="w-auto min-w-0 max-w-full rounded px-2 py-1 text-xs text-gray-200 outline-none"
                style={selectStyle}
              >
                {projectAudioModelOptions(status).map(option => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </Row>
            <Row label="Modèle de ce projet" hint="Un modèle déjà téléchargé, ou le modèle global." last>
              <select
                data-testid="oa-perception-project-model"
                value={status.project.modelId ?? ''}
                disabled={busy.has('project')}
                onChange={event => void chooseProject(status.project!.mode, event.target.value === '' ? null : event.target.value)}
                className="w-auto min-w-0 max-w-full rounded px-2 py-1 text-xs text-gray-200 outline-none"
                style={selectStyle}
              >
                {projectModelOptions(status).map(option => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </Row>
          </Group>
          {projectError && <span data-testid="oa-perception-project-error" className="mt-2 block text-xs text-red-400">{projectError}</span>}
        </div>
      )}
    </div>
  );
}

function ModelCardView({ model, chosen, recommended, reading, busy, error, onAction }: {
  model: PerceptionModelView;
  chosen: string;
  recommended: string | null;
  reading: FitReading;
  busy: boolean;
  error: string | null;
  onAction(action: ModelAction): void;
}) {
  const card = modelCard(model, chosen, recommended, reading);
  const job = model.download;
  const showProgress = job !== null && (job.state === 'downloading' || job.state === 'verifying') && job.error === null;
  const isRecommended = model.id === recommended;
  return (
    <div
      data-testid="oa-perception-card"
      data-model={model.id}
      data-recommended={isRecommended}
      data-installed={model.installed}
      className="flex flex-col gap-2 rounded-xl border px-4 py-3"
      style={{ background: '#111', borderColor: isRecommended ? '#7c3aed' : '#1f2937' }}
    >
      <span className="text-sm font-semibold text-gray-200">{card.title}</span>
      <div className="flex flex-wrap gap-1">
        {card.badges.map(badge => (
          <span
            key={badge}
            data-testid="oa-perception-card-badge"
            className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
            style={{
              background: badge === RECOMMENDED_BADGE ? '#2e1065' : badge === USED_BADGE ? '#14532d' : '#1e1e2e',
              color: badge === RECOMMENDED_BADGE ? '#c4b5fd' : badge === USED_BADGE ? '#86efac' : badge === 'non essayé' ? '#fbbf24' : '#a1a1aa',
            }}
          >
            {badge}
          </span>
        ))}
      </div>
      <div className="flex flex-col gap-0.5">
        {card.lines.map((line, index) => (
          <span key={index} data-testid="oa-perception-card-line" className="text-xs text-gray-400">{line}</span>
        ))}
        {isHttps(model.licenceUrl) && (
          <a href={model.licenceUrl} target="_blank" rel="noreferrer" className="text-xs text-blue-400 hover:underline">
            Voir le dépôt du modèle et sa licence
          </a>
        )}
      </div>
      {showProgress && (
        <progress
          data-testid="oa-perception-card-progress"
          max={job.totalBytes > 0 ? job.totalBytes : 1}
          value={job.totalBytes > 0 ? Math.min(job.receivedBytes, job.totalBytes) : 0}
          className="h-1.5 w-full"
        />
      )}
      {card.actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {card.actions.map(action => (
            <button
              key={action}
              type="button"
              data-testid={`oa-perception-${action}-btn`}
              disabled={busy}
              onClick={() => onAction(action)}
              className={action === 'download' || action === 'use' ? primaryClass : buttonClass}
            >
              {modelActionLabel(model, action)}
            </button>
          ))}
        </div>
      )}
      {error && <span data-testid="oa-perception-card-error" className="text-xs text-red-400">{error}</span>}
    </div>
  );
}
