// The words of Réglages › Perception (PerceptionTab.tsx), in French, for someone who knows nothing of models: what each
// model is good and bad at, what it takes, whether it runs here. Every size and memory figure is an estimate and says
// so. Pure: tested from electron/tests (perception-view.test.mts).
import { formatBytes } from '../../../../core/units.mts';
import { t } from '../../../../core/i18n/index.mts';
import type {
  DownloadJob, ModelFit, PerceptionLevel, PerceptionModelView, PerceptionRuntimeView, PerceptionStatusView, ProjectPerceptionMode,
} from '../../ipc/types';

/** core/perception-catalogue.mts::LEVEL_LABELS (a core module is not bundled into the page; the test pins the texts). */
export const levelLabel = (level: PerceptionLevel): string => t(`pc.level.${level}`);

export const LLAMA_CPP_URL = 'https://github.com/ggml-org/llama.cpp';

const percentOf = (received: number, total: number) => (total > 0 ? Math.min(100, Math.max(0, Math.floor(100 * received / total))) : 0);

// ── The program ───────────────────────────────────────────────────────────────────────────────────────────────────

export type RuntimeAction = 'install' | 'cancel' | 'update' | 'remove';

export const runtimeActionLabel = (action: RuntimeAction): string => t(`pc.act.${action}`);

/** Said beside « Supprimer »: the removal also deletes a download of the program left unfinished. */
export const runtimeRemoveNote = (): string => t('pc.removeNote');

/** The program's state in one line, and the buttons it offers. `view.install`: the install running, with its progress. */
export function runtimeLine(view: PerceptionRuntimeView): { text: string; actions: RuntimeAction[] } {
  const size = t('pc.rt.size', { size: formatBytes(view.downloadBytes) });
  if (view.install !== null) {
    return { text: t('pc.rt.installing', { percent: percentOf(view.install.receivedBytes, view.install.totalBytes) }), actions: ['cancel'] };
  }
  if (view.state === 'outdated') {
    return {
      text: t('pc.rt.outdated', { installed: view.installedBuild ?? '?', expected: view.expectedBuild, size }),
      actions: ['update', 'remove'],
    };
  }
  if (view.state === 'installed') return { text: t('pc.rt.installed', { version: view.installedBuild ?? view.expectedBuild }), actions: ['remove'] };
  return { text: t('pc.rt.absent', { size }), actions: ['install'] };
}

/** The followed install's progress applied to the program's view (an event is newer than the last status). */
export function withInstallProgress(view: PerceptionRuntimeView, install: { installId: string; received: number; total: number } | null): PerceptionRuntimeView {
  if (install === null) return view;
  return { ...view, install: { installId: install.installId, receivedBytes: install.received, totalBytes: install.total } };
}

// ── The models ────────────────────────────────────────────────────────────────────────────────────────────────────

export type ModelAction = 'download' | 'cancel' | 'use' | 'remove';

export const modelActionText = (action: ModelAction): string => t(`pc.act.${action}`);

export const recommendedBadge = (): string => t('pc.badge.recommended');
export const usedBadge = (): string => t('pc.badge.used');

const fitText = (fit: ModelFit): string => t(`pc.fit.${fit}`);

/** How many times the tab reads the status again while the fits are unknown (null) before it stops and says so. */
export const FIT_RETRIES = 12;

/**
 * Whether the models' fit to this machine is known, still being read (the engine starts: the tab reads again), or
 * unknown for good: the engine failed, or the retries are spent (the engine failed before the tab opened, or the
 * hardware read throws). A status with real fits is 'known', whatever came before.
 */
export type FitReading = 'known' | 'reading' | 'unknown';
export function fitReading(status: PerceptionStatusView, p: { engineFailed: boolean; retries: number }): FitReading {
  if (!status.models.some(model => model.fit === null)) return 'known';
  return p.engineFailed || p.retries >= FIT_RETRIES ? 'unknown' : 'reading';
}

/** The page's line when the fit is unknown for good; null otherwise. */
export function fitNotice(reading: FitReading, engineFailed: boolean): string | null {
  if (reading !== 'unknown') return null;
  return engineFailed ? t('pc.fitNotice.engine') : t('pc.fitNotice.hardware');
}

const isActiveJob = (job: DownloadJob) => job.state === 'queued' || job.state === 'downloading' || job.state === 'verifying';
/** An active job stopped by a data-folder move until the restart (worker.mjs suspendedDownloads): no progress comes. */
const isSuspendedJob = (job: DownloadJob) => isActiveJob(job) && job.error !== null;

function downloadLine(job: DownloadJob): string | null {
  if (isSuspendedJob(job)) return t('pc.dl.paused', { error: job.error ?? '' });
  if (job.state === 'queued') return t('pc.dl.queued');
  if (job.state === 'verifying') return t('pc.dl.verifying');
  if (job.state === 'downloading') {
    return t('pc.dl.progress', { percent: percentOf(job.receivedBytes, job.totalBytes), received: formatBytes(job.receivedBytes), total: formatBytes(job.totalBytes) });
  }
  if (job.state === 'error') return t('pc.dl.failed', { error: job.error ?? t('pc.dl.unknownReason') });
  return null;
}

/**
 * A model's card. `chosen`: the global model (perception_model, '' for none; « Utiliser » sets it, a project may
 * still pick its own in « Ce projet »); `recommended`: the one recommended
 * for this machine, if known. « non essayé » stays on a recommended card: the recommendation goes by size only.
 * `reading`: fitReading's answer, for a card whose fit is null (still being read, or unknown for good).
 */
export function modelCard(model: PerceptionModelView, chosen: string, recommended: string | null = null, reading: FitReading = 'reading'): {
  title: string; badges: string[]; lines: string[]; actions: ModelAction[];
} {
  const used = model.installed && model.id === chosen;
  const badges = [levelLabel(model.level) ?? model.level];
  if (model.id === recommended) badges.push(recommendedBadge());
  badges.push(model.tried ? t('pc.badge.tried') : t('pc.badge.untried'));
  if (used) badges.push(usedBadge());

  const lines = [
    t('pc.card.size', { size: formatBytes(model.memory.downloadBytes) }),
    t('pc.card.vram', { size: formatBytes(model.memory.vramBytes) }),
    t('pc.card.ram', { size: formatBytes(model.memory.ramBytes) }),
    model.fit !== null ? fitText(model.fit) : reading === 'unknown' ? t('pc.fit.unknown') : t('pc.fit.reading'),
    t('pc.card.strengths', { text: model.strengths }),
    t('pc.card.weaknesses', { text: model.weaknesses }),
    t('pc.card.licence', { text: model.licence }),
  ];
  if (!model.installed && model.id === chosen) lines.push(t('pc.card.chosenMissing'));

  const job = model.download;
  const progress = job ? downloadLine(job) : null;
  if (progress !== null) lines.push(progress);

  let actions: ModelAction[];
  if (job && isActiveJob(job)) actions = isSuspendedJob(job) ? [] : ['cancel'];
  else if (!model.installed) actions = ['download'];
  else actions = used ? ['remove'] : ['use', 'remove'];
  return { title: model.name, badges, lines, actions };
}

/** The label of a card's button: « Réessayer » for the download of a model whose last download failed. */
export function modelActionLabel(model: PerceptionModelView, action: ModelAction): string {
  return action === 'download' && model.download?.state === 'error' ? t('pc.act.retry') : modelActionText(action);
}

/** A finished, failed or cancelled download event: the installed list (or the job) changed, the status is read again. */
export const isJobEnd = (job: DownloadJob) => !isActiveJob(job);

/** A download event applied to the status: the card of that model shows the job (a status read again may be older). */
export function withJob(status: PerceptionStatusView, job: DownloadJob): PerceptionStatusView {
  if (job.kind !== 'perception') return status;
  const models = status.models.map(model => (model.id === job.variantName && model.repo === job.repo ? { ...model, download: job } : model));
  return { ...status, models };
}

// ── The switch, the readiness, the project ────────────────────────────────────────────────────────────────────────

/** Whether perception would run for the folder the status was read for (or globally without a folder). */
export function readinessLine(status: PerceptionStatusView): { ready: boolean; text: string } {
  if (status.readiness.ready) return { ready: true, text: t('pc.ready.yes') };
  return { ready: false, text: t('pc.ready.no', { reason: status.readiness.text }) };
}

export const projectModeOptions = (): ReadonlyArray<{ value: ProjectPerceptionMode; label: string }> => [
  { value: 'inherit', label: t('pc.mode.inherit') },
  { value: 'on', label: t('pc.mode.on') },
  { value: 'off', label: t('pc.mode.off') },
];

/** What « Hériter » means now, from the global switch. */
export function inheritHint(enabled: boolean): string {
  return t('pc.inherit', { state: enabled ? t('pc.inherit.on') : t('pc.inherit.off') });
}

// ── Hearing (sound and video): FFmpeg and the model that listens ──────────────────────────────────────────────────

export const FFMPEG_URL = 'https://ffmpeg.org/';

/** Said under the listening choice: a transcriber, not a hearing person. */
export const listeningHonesty = (): string => t('pc.honesty');

/** Whether sound and video would be listened to for the folder the status was read for. */
export function listeningLine(status: PerceptionStatusView): { ready: boolean; text: string } {
  if (status.listening.ready) return { ready: true, text: t('pc.listen.yes') };
  return { ready: false, text: t('pc.listen.no', { reason: status.listening.text }) };
}

/**
 * The models that can listen, for the global choice: size shown before any click, « non téléchargé » when absent.
 * The one chosen but not downloaded is flagged: the choice alone does not make listening work.
 */
export function audioModelCards(status: PerceptionStatusView): Array<{
  id: string; name: string; sizeLine: string; installed: boolean; chosen: boolean; note: string | null; download: DownloadJob | null;
}> {
  return status.models.filter(model => model.audio).map(model => {
    const chosen = model.id === status.globalAudioModel;
    return {
      id: model.id,
      name: model.name,
      sizeLine: `${t('pc.card.size', { size: formatBytes(model.memory.downloadBytes) })}${model.installed ? '' : t('pc.audio.notDownloaded')}`,
      installed: model.installed,
      chosen,
      note: chosen && !model.installed ? t('pc.audio.chosenMissing') : null,
      download: model.download,
    };
  });
}

/** The project's listening-model choices: « Modèle global » first, then the downloaded models that can listen. */
export function projectAudioModelOptions(status: PerceptionStatusView): Array<{ value: string; label: string }> {
  const global = status.models.find(model => model.id === status.globalAudioModel && model.audio);
  const options = [{ value: '', label: global ? t('pc.opt.globalNamed', { name: global.name }) : t('pc.opt.global') }];
  const kept = status.project?.audioModelId ?? null;
  for (const model of status.models) {
    if (!model.audio) continue;
    if (model.installed) options.push({ value: model.id, label: model.name });
    else if (model.id === kept) options.push({ value: model.id, label: t('pc.opt.notDownloaded', { name: model.name }) });
  }
  return options;
}

/** The project's model choices: « Modèle global » (null) first, then the downloaded models; a chosen model no longer
 * downloaded stays listed so the select shows what is stored. */
export function projectModelOptions(status: PerceptionStatusView): Array<{ value: string; label: string }> {
  const global = status.models.find(model => model.id === status.globalModel);
  const options = [{ value: '', label: global ? t('pc.opt.globalNamed', { name: global.name }) : t('pc.opt.global') }];
  const kept = status.project?.modelId ?? null;
  for (const model of status.models) {
    if (model.installed) options.push({ value: model.id, label: model.name });
    else if (model.id === kept) options.push({ value: model.id, label: t('pc.opt.notDownloaded', { name: model.name }) });
  }
  return options;
}
