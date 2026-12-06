// The words of Réglages › Perception (PerceptionTab.tsx), in French, for someone who knows nothing of models: what each
// model is good and bad at, what it takes, whether it runs here. Every size and memory figure is an estimate and says
// so. Pure: tested from electron/tests (perception-view.test.mts).
import { formatBytes } from '../../../../core/units.mts';
import type {
  DownloadJob, ModelFit, PerceptionLevel, PerceptionModelView, PerceptionRuntimeView, PerceptionStatusView, ProjectPerceptionMode,
} from '../../ipc/types';

/** core/perception-catalogue.mts::LEVEL_LABELS (a core module is not bundled into the page; the test pins the texts). */
export const LEVEL_LABELS: Record<PerceptionLevel, string> = {
  light: 'Léger',
  medium: 'Moyen',
  strong: 'Fort',
  'very-strong': 'Très fort',
};

export const LLAMA_CPP_URL = 'https://github.com/ggml-org/llama.cpp';

const percentOf = (received: number, total: number) => (total > 0 ? Math.min(100, Math.max(0, Math.floor(100 * received / total))) : 0);

// ── The program ───────────────────────────────────────────────────────────────────────────────────────────────────

export type RuntimeAction = 'install' | 'cancel' | 'update' | 'remove';

export const RUNTIME_ACTION_LABELS: Record<RuntimeAction, string> = {
  install: 'Installer',
  cancel: 'Annuler',
  update: 'Mettre à jour',
  remove: 'Supprimer',
};

/** Said beside « Supprimer »: the removal also deletes a download of the program left unfinished. */
export const RUNTIME_REMOVE_NOTE = '« Supprimer » retire le programme, et aussi un téléchargement du programme resté inachevé.';

/** The program's state in one line, and the buttons it offers. `view.install`: the install running, with its progress. */
export function runtimeLine(view: PerceptionRuntimeView): { text: string; actions: RuntimeAction[] } {
  const size = `environ ${formatBytes(view.downloadBytes)} à télécharger`;
  if (view.install !== null) {
    return { text: `Téléchargement et installation… ${percentOf(view.install.receivedBytes, view.install.totalBytes)} %`, actions: ['cancel'] };
  }
  if (view.state === 'outdated') {
    return {
      text: `La version ${view.installedBuild ?? '?'} est installée : à mettre à jour vers ${view.expectedBuild} (${size}).`,
      actions: ['update', 'remove'],
    };
  }
  if (view.state === 'installed') return { text: `Installé (version ${view.installedBuild ?? view.expectedBuild}).`, actions: ['remove'] };
  return { text: `Non installé : ${size}, depuis GitHub.`, actions: ['install'] };
}

/** The followed install's progress applied to the program's view (an event is newer than the last status). */
export function withInstallProgress(view: PerceptionRuntimeView, install: { installId: string; received: number; total: number } | null): PerceptionRuntimeView {
  if (install === null) return view;
  return { ...view, install: { installId: install.installId, receivedBytes: install.received, totalBytes: install.total } };
}

// ── The models ────────────────────────────────────────────────────────────────────────────────────────────────────

export type ModelAction = 'download' | 'cancel' | 'use' | 'remove';

export const MODEL_ACTION_LABELS: Record<ModelAction, string> = {
  download: 'Télécharger',
  cancel: 'Annuler',
  use: 'Utiliser',
  remove: 'Supprimer',
};

export const RECOMMENDED_BADGE = 'Recommandé pour cette machine';
export const USED_BADGE = 'Utilisé';

const FIT_TEXT: Record<ModelFit, string> = {
  full: 'Sur cette machine : tient en entier sur la carte graphique (estimation).',
  partial: 'Sur cette machine : tient en partie sur la carte graphique, le reste en mémoire vive ; plus lent (estimation).',
  slow: 'Sur cette machine : tient surtout en mémoire vive ; lent (estimation).',
  none: 'Sur cette machine : trop gros, il ne tournera pas (estimation).',
};
const FIT_READING = 'Sur cette machine : lecture du matériel en cours…';
const FIT_UNKNOWN = 'Sur cette machine : inconnu, le matériel n’a pas pu être lu.';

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
  return engineFailed
    ? 'Le moteur n’a pas démarré : l’adéquation des modèles à cette machine est inconnue.'
    : 'Le matériel n’a pas pu être lu : l’adéquation des modèles à cette machine est inconnue.';
}

const isActiveJob = (job: DownloadJob) => job.state === 'queued' || job.state === 'downloading' || job.state === 'verifying';
/** An active job stopped by a data-folder move until the restart (worker.mjs suspendedDownloads): no progress comes. */
const isSuspendedJob = (job: DownloadJob) => isActiveJob(job) && job.error !== null;

function downloadLine(job: DownloadJob): string | null {
  if (isSuspendedJob(job)) return `Téléchargement en pause : ${job.error}`;
  if (job.state === 'queued') return 'Téléchargement en attente : un autre téléchargement passe avant.';
  if (job.state === 'verifying') return 'Vérification des fichiers téléchargés…';
  if (job.state === 'downloading') return `Téléchargement… ${percentOf(job.receivedBytes, job.totalBytes)} % (${formatBytes(job.receivedBytes)} sur ${formatBytes(job.totalBytes)})`;
  if (job.state === 'error') return `Le téléchargement a échoué : ${job.error ?? 'raison inconnue'}`;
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
  const badges = [LEVEL_LABELS[model.level] ?? model.level];
  if (model.id === recommended) badges.push(RECOMMENDED_BADGE);
  badges.push(model.tried ? 'essayé' : 'non essayé');
  if (used) badges.push(USED_BADGE);

  const lines = [
    `Taille à télécharger : environ ${formatBytes(model.memory.downloadBytes)}`,
    `Mémoire carte estimée : environ ${formatBytes(model.memory.vramBytes)}`,
    `Mémoire vive estimée : environ ${formatBytes(model.memory.ramBytes)}, plus la part du modèle qui ne tient pas sur la carte`,
    model.fit !== null ? FIT_TEXT[model.fit] : reading === 'unknown' ? FIT_UNKNOWN : FIT_READING,
    `Forces : ${model.strengths}`,
    `Faiblesses : ${model.weaknesses}`,
    `Licence : ${model.licence}`,
  ];
  if (!model.installed && model.id === chosen) lines.push('Choisi, mais pas téléchargé : télécharge-le pour que la perception fonctionne.');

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
  return action === 'download' && model.download?.state === 'error' ? 'Réessayer' : MODEL_ACTION_LABELS[action];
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
  if (status.readiness.ready) return { ready: true, text: 'Perception prête : les images jointes à un message seront analysées avant la réponse.' };
  return { ready: false, text: `Perception pas prête : ${status.readiness.text}.` };
}

export const PROJECT_MODE_OPTIONS: ReadonlyArray<{ value: ProjectPerceptionMode; label: string }> = [
  { value: 'inherit', label: 'Hériter' },
  { value: 'on', label: 'Activée' },
  { value: 'off', label: 'Désactivée' },
];

/** What « Hériter » means now, from the global switch. */
export function inheritHint(enabled: boolean): string {
  return `« Hériter » suit le réglage global : la perception est actuellement ${enabled ? 'activée' : 'désactivée'}.`;
}

// ── Hearing (sound and video): FFmpeg and the model that listens ──────────────────────────────────────────────────

export const FFMPEG_URL = 'https://ffmpeg.org/';

/** Said under the listening choice: a transcriber, not a hearing person. */
export const LISTENING_HONESTY = 'Le modèle d’écoute est un transcripteur : il se trompe, surtout sur les noms propres et les mots rares. Relis ce qu’il écrit avant de t’y fier.';

/** Whether sound and video would be listened to for the folder the status was read for. */
export function listeningLine(status: PerceptionStatusView): { ready: boolean; text: string } {
  if (status.listening.ready) return { ready: true, text: 'Écoute prête : les sons et les vidéos joints à un message seront transcrits avant la réponse.' };
  return { ready: false, text: `Écoute pas prête : ${status.listening.text}.` };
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
      sizeLine: `Taille à télécharger : environ ${formatBytes(model.memory.downloadBytes)}${model.installed ? '' : ' — non téléchargé'}`,
      installed: model.installed,
      chosen,
      note: chosen && !model.installed ? 'Choisi, mais pas téléchargé : télécharge-le (carte ci-dessus) pour que l’écoute fonctionne.' : null,
      download: model.download,
    };
  });
}

/** The project's listening-model choices: « Modèle global » first, then the downloaded models that can listen. */
export function projectAudioModelOptions(status: PerceptionStatusView): Array<{ value: string; label: string }> {
  const global = status.models.find(model => model.id === status.globalAudioModel && model.audio);
  const options = [{ value: '', label: global ? `Modèle global (${global.name})` : 'Modèle global' }];
  const kept = status.project?.audioModelId ?? null;
  for (const model of status.models) {
    if (!model.audio) continue;
    if (model.installed) options.push({ value: model.id, label: model.name });
    else if (model.id === kept) options.push({ value: model.id, label: `${model.name} (pas téléchargé)` });
  }
  return options;
}

/** The project's model choices: « Modèle global » (null) first, then the downloaded models; a chosen model no longer
 * downloaded stays listed so the select shows what is stored. */
export function projectModelOptions(status: PerceptionStatusView): Array<{ value: string; label: string }> {
  const global = status.models.find(model => model.id === status.globalModel);
  const options = [{ value: '', label: global ? `Modèle global (${global.name})` : 'Modèle global' }];
  const kept = status.project?.modelId ?? null;
  for (const model of status.models) {
    if (model.installed) options.push({ value: model.id, label: model.name });
    else if (model.id === kept) options.push({ value: model.id, label: `${model.name} (pas téléchargé)` });
  }
  return options;
}
