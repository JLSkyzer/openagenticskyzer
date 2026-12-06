// The words of the catalogue screen (CatalogueSection.tsx), in French, for someone who knows nothing of models: no
// quantisation, VRAM or speed figure to understand. Pure: tested from electron/tests (catalogue-view.test.mts).
import { formatBytes } from '../../../../core/units.mts';
import type { DownloadJob, ModelFit, ModelScore, Recommendation, RecommendationInput } from '../../ipc/types';

/** « 4,5/5 (estimée) »: the note is never measured (spec: « Marquée estimée tant que le modèle n'a pas tourné »). */
export function formatScore(score: Pick<ModelScore, 'stars'>): string {
  return `${String(score.stars).replace('.', ',')}/5 (estimée)`;
}

export type StarPart = 'full' | 'half' | 'empty';
/** The five stars drawn for a note rounded to a half. */
export function starParts(stars: number): StarPart[] {
  return Array.from({ length: 5 }, (_, index) => (stars >= index + 1 ? 'full' : stars >= index + 0.5 ? 'half' : 'empty'));
}

export const isActiveJob = (job: DownloadJob) => job.state === 'queued' || job.state === 'downloading' || job.state === 'verifying';

/**
 * An active job that carries a reason: stopped by a data-folder move until the restart, where it resumes (worker.mjs
 * suspendedDownloads). Not « en cours »: no progress comes, and a new install is refused until the restart.
 */
export const isSuspendedJob = (job: DownloadJob) => isActiveJob(job) && job.error !== null;

/** What an install button of a version does, for the model's tool support (T7 review I1). */
export function variantInstall(tools: ModelScore['tools']): { label: string; activate: boolean; primary: boolean; note: string | null } {
  if (tools === 'yes') return { label: 'Installer et utiliser', activate: true, primary: true, note: null };
  if (tools === 'unknown') {
    return {
      label: 'Installer et essayer',
      activate: true,
      primary: true,
      note: 'On ne sait pas encore s’il sait utiliser les outils : essaie-le ; s’il ne convient pas, choisis un autre modèle dans la liste ci-dessous.',
    };
  }
  return {
    label: 'Installer sans l’activer',
    activate: false,
    primary: false,
    note: 'Ce modèle ne sait pas utiliser les outils : il pourra discuter mais pas travailler dans ton projet. Il sera installé sans être activé.',
  };
}

/**
 * Whether « Fermer » on a download's line removes the job for good (catalogue-cancel: marked cancelled, its .part
 * deleted) rather than only hiding it for the session. A failed job is kept across restarts for its .part, and would
 * otherwise come back, beside the model button too, at every start (re-review NEW-I1).
 */
export const closeDropsJob = (job: DownloadJob) => job.state === 'error';

/** What the model button shows of the catalogue's downloads, whether the dialog is open or not (final review I1). */
export interface DownloadBadge { kind: 'running' | 'done' | 'error'; text: string; title: string; jobId: string }

function runningText(job: DownloadJob): string {
  if (isSuspendedJob(job)) return '⬇ en pause';
  if (job.state === 'queued') return '⬇ en attente';
  if (job.state === 'verifying') return '⬇ vérification';
  return `⬇ ${Math.floor(progressOf(job) * 100)} %`;
}

/**
 * The one sign beside the model button, or null: a failure first (it needs the user), then a running download, then
 * a finished one. A done or failed job the user has `seen` (opened the dialog from it) is no longer shown.
 */
export function downloadBadge(jobs: readonly DownloadJob[], seen: ReadonlySet<string>): DownloadBadge | null {
  const failed = jobs.find(job => job.state === 'error' && !seen.has(job.id));
  if (failed) {
    return {
      kind: 'error', jobId: failed.id, text: '⚠ Téléchargement échoué',
      title: `${failed.repo} : ${failed.error ?? 'le téléchargement a échoué.'} Clique pour voir et réessayer.`,
    };
  }
  const running = jobs.find(job => isActiveJob(job) && !isSuspendedJob(job)) ?? jobs.find(isActiveJob);
  if (running) {
    const why = isSuspendedJob(running) ? `${running.error} ` : '';
    return {
      kind: 'running', jobId: running.id, text: runningText(running),
      title: `Téléchargement de ${running.repo}. ${why}Clique pour le suivre ou l’annuler.`,
    };
  }
  const done = jobs.find(job => job.state === 'done' && !seen.has(job.id));
  if (done) {
    return {
      kind: 'done', jobId: done.id, text: '✓ Modèle prêt',
      title: `${done.repo} est téléchargé, vérifié et installé. Clique pour le voir dans tes modèles.`,
    };
  }
  return null;
}

/** A listing whose tool checks were cut is looked at again by itself this many times, then a button offers it. */
export const RELOOK_LIMIT = 2;
export const RELOOK_DELAY_MS = 5000;
export type RelookPlan = 'none' | 'auto' | 'offer';
/** What the page does after a listing (`cut`: its toolChecksCut), `done` second looks already made for this search. */
export function relookPlan(cut: boolean, done: number): RelookPlan {
  if (!cut) return 'none';
  return done < RELOOK_LIMIT ? 'auto' : 'offer';
}
/** Said above the list while the analysis is not finished; null when it is. */
export function toolsCutText(plan: RelookPlan): string | null {
  if (plan === 'auto') return 'L’analyse n’est pas finie : pour certains modèles, on ne sait pas encore s’ils savent utiliser les outils. Nouvelle vérification dans quelques secondes…';
  if (plan === 'offer') return 'L’analyse n’est toujours pas finie pour certains modèles : leur « outils inconnus » vient peut-être du manque de temps, pas du modèle.';
  return null;
}

/** The end of an install, in words: activated, the default model answers next, unless this project has its own (I2). */
export function doneText(activated: boolean, projectHasModel: boolean): string {
  if (!activated) return 'Installé : il est dans tes modèles locaux, ci-dessous.';
  return projectHasModel
    ? 'Installé et choisi comme modèle par défaut : ce projet garde son propre modèle (Réglages › Dossier).'
    : 'Installé et activé : c’est lui qui répondra à ton prochain message.';
}

/** doneText for a finished job, from the wish it carries (DownloadJob.activate): true after a restart too (T7-M9). */
export function jobDoneText(job: DownloadJob, projectHasModel: boolean): string {
  return doneText(job.activate === true, projectHasModel);
}

/** What « Réessayer » asks for a failed job: the same model and version, with the same « use it » wish (T7-M9). */
export function retryInstall(job: DownloadJob): { repo: string; variantName: string; activate: boolean } {
  return { repo: job.repo, variantName: job.variantName, activate: job.activate === true };
}

/** What is left of a download, in words; what the job is doing when no time can be given; '' once it has ended. */
export function formatEta(job: DownloadJob): string {
  if (job.state === 'queued') return 'En attente : un autre téléchargement passe avant';
  if (job.state === 'verifying') return 'Vérification du fichier…';
  if (job.state !== 'downloading') return '';
  if (!job.bytesPerSecond || job.bytesPerSecond <= 0) return 'Temps restant inconnu';
  const seconds = Math.max(0, job.totalBytes - job.receivedBytes) / job.bytesPerSecond;
  if (seconds < 60) return 'Moins d’une minute restante';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `Environ ${minutes} min ${minutes > 1 ? 'restantes' : 'restante'}`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const plural = hours > 1 || rest > 0 ? 'restantes' : 'restante';
  return rest > 0 ? `Environ ${hours} h ${rest} min ${plural}` : `Environ ${hours} h ${plural}`;
}

export function formatSpeed(bytesPerSecond: number | null): string {
  return bytesPerSecond && bytesPerSecond > 0 ? `${formatBytes(bytesPerSecond)}/s` : '';
}

/** The share received, 0 to 1. */
export function progressOf(job: DownloadJob): number {
  return job.totalBytes > 0 ? Math.min(1, Math.max(0, job.receivedBytes / job.totalBytes)) : 0;
}

/** The recommendation card: a title and what it means, with what to do. */
export function recommendationText(rec: Recommendation): { title: string; text: string } {
  if (rec.kind === 'install') {
    return {
      title: 'Recommandé pour ta machine',
      text: 'Le meilleur choix trouvé pour ta machine : il y tourne et sait utiliser les outils pour travailler dans ton projet. Clique sur « Installer et utiliser » : il est téléchargé, vérifié, puis activé.',
    };
  }
  if (rec.kind === 'try') {
    return {
      title: 'À essayer',
      text: 'Aucun modèle trouvé n’est sûr de savoir utiliser les outils sur ta machine. Celui-ci y tourne, mais on ne sait pas encore s’il sait appeler des outils : ouvre-le dans la liste pour l’installer et l’essayer, ou fais une autre recherche.',
    };
  }
  if (rec.reason === 'offline') {
    return {
      title: 'Catalogue injoignable',
      text: 'Hugging Face est injoignable : vérifie ta connexion à internet, puis clique sur « Réessayer ». Les modèles déjà installés restent utilisables.',
    };
  }
  if (rec.reason === 'rate-limited') {
    // core/hf-catalogue.mts::HF_RATE_LIMITED, the same words.
    return { title: 'Catalogue momentanément limité', text: 'Hugging Face limite les requêtes pour le moment. Réessaie dans un instant.' };
  }
  if (rec.reason === 'gated-only') {
    return {
      title: 'Modèles à accès restreint',
      text: 'Les modèles trouvés sont à accès restreint sur Hugging Face : leur auteur doit d’abord t’autoriser, donc ils ne sont pas proposés en un clic. Essaie une autre recherche.',
    };
  }
  return {
    title: 'Aucun modèle adapté',
    text: 'Aucun modèle trouvé ne tient sur ta machine. Essaie une autre recherche, par exemple un modèle plus petit (« 3B » ou « 1B » dans son nom). Les modèles déjà installés restent utilisables.',
  };
}

const FIT_TEXT: Record<ModelFit, string> = {
  full: 'Tient en entier sur ta carte graphique',
  partial: 'Tient en partie sur ta carte graphique, le reste en mémoire vive',
  slow: 'Tient surtout en mémoire vive : lent sur ta machine',
  none: 'Trop gros pour ta machine',
};
/** Whether a file runs here, in words (estimated from its size: core/model-score.mts::fitOf). */
export function fitText(fit: ModelFit): string {
  return FIT_TEXT[fit];
}

/** Said next to an install button when the model would run slowly here (T3 review M2); null otherwise. */
export function slowNote(fit: ModelFit): string | null {
  return fit === 'slow' ? 'Il tournera lentement sur ta machine (il tient surtout en mémoire vive) : ses réponses seront longues à venir.' : null;
}

// core/model-download.mts::DOWNLOADS_CLOSED (a core module cannot be bundled into the page; the test pins the text).
const DOWNLOADS_CLOSED = 'Le gestionnaire de téléchargements est fermé.';
export const CATALOGUE_CLOSED_TEXT = 'Les téléchargements sont arrêtés depuis le déplacement du dossier de données : redémarre openagent pour en lancer un.';
/** An install or a cancel the worker refused, said so the user knows what to do. */
export function installErrorText(message: string): string {
  return message.includes(DOWNLOADS_CLOSED) ? CATALOGUE_CLOSED_TEXT : message;
}

export const VARIANTS_TRUNCATED_TEXT = 'Liste incomplète : seules les premières pages de ce dépôt ont été lues.';
// Mirrors core/catalogue-service.mts::HF_TOKEN_REFUSED_NOTICE (a test compares them).
export const TOKEN_REFUSED_TEXT = 'Hugging Face refuse ton jeton d’accès (révoqué, expiré ou mal copié) : le catalogue public est lu sans lui, les modèles restreints restent fermés. Corrige-le ou retire-le dans Réglages › Général › HuggingFace.';
export const GATED_TEXT ='Accès restreint : l’auteur de ce modèle doit d’abord t’autoriser sur Hugging Face, donc il n’est pas proposé en un clic. Choisis-en un autre.';
export const NO_HASH_TEXT = 'Pas d’empreinte publiée : ce fichier ne pourrait pas être vérifié, donc il n’est pas installable en un clic.';
export const TOO_LATE_TO_CANCEL = 'Trop tard pour annuler : le fichier est déjà en cours de vérification et d’installation.';

export type CatalogueSortChoice = 'score' | 'downloads' | 'lastModified';
export const SORT_OPTIONS: { value: CatalogueSortChoice; label: string }[] = [
  { value: 'score', label: 'Note' },
  { value: 'downloads', label: 'Téléchargements' },
  { value: 'lastModified', label: 'Récents' },
];

/** « Note » is sorted here, by stars then downloads (the service keeps Hugging Face's order); the others as served. */
export function sortItems(items: RecommendationInput[], sort: CatalogueSortChoice): RecommendationInput[] {
  if (sort !== 'score') return items;
  return [...items].sort((a, b) => b.score.stars - a.score.stars || b.model.downloads - a.model.downloads);
}
