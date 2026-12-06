// Which perception models are installed (<home>/perception-models.json), what each project chose
// (<home>/project-perception.json), and whether perception is ready. Both files live in the user's data, never in a
// project: a repository downloaded from the internet cannot enable running a program, so nothing here reads or writes
// a project's .openagent/. A project choice is keyed like the folders list (core/folders.mts). The data-home move
// rewrites each installed model's `dir` (core/home-paths.mts).
import { rm, stat } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { canonicalFolderPath, folderKey } from './folders.mts';
import { safeModelFileName } from './hf-catalogue.mts';
import { JsonStore } from './json-store.mts';
import type { DownloadJob } from './model-download.mts';
import { perceptionModel, type PerceptionModelInfo } from './perception-catalogue.mts';
import type { RuntimeState } from './perception-runtime.mts';

export interface InstalledPerceptionModel { id: string; dir: string; files: { name: string; size: number }[]; installedAt: string }
export type ProjectPerceptionMode = 'inherit' | 'on' | 'off';
/** `audioModelId`: the model that listens, for this project (null: the global one). */
export interface ProjectPerception { mode: ProjectPerceptionMode; modelId: string | null; audioModelId?: string | null }
/** 'unreadable': the state perception depends on could not be read (a state file corrupted or inaccessible, the
 * global settings unreadable): whether it is on is not known, and the message's images go unseen. */
export type NotReadyReason = 'off' | 'no-runtime' | 'outdated-runtime' | 'no-model' | 'model-missing' | 'unreadable';
export type PerceptionReadiness =
  | { ready: true; model: PerceptionModelInfo; installed: InstalledPerceptionModel }
  | { ready: false; reason: NotReadyReason };

export const NOT_READY_TEXT: Record<NotReadyReason, string> = {
  off: 'la perception est désactivée',
  'no-runtime': 'le programme de perception n\'est pas installé',
  'outdated-runtime': 'le programme de perception est à mettre à jour',
  'no-model': 'aucun modèle de perception n\'est choisi',
  'model-missing': 'le modèle de perception choisi n\'est pas téléchargé',
  unreadable: 'l’état de la perception est illisible (un de ses fichiers est corrompu ou inaccessible, et il est laissé tel quel)',
};

const NOT_A_PERCEPTION_JOB = 'Téléchargement de perception invalide';
const UNKNOWN_MODEL = 'Modèle de perception inconnu';
const INVALID_CHOICE = 'Choix de perception invalide';

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const isMode = (value: unknown): value is ProjectPerceptionMode => value === 'inherit' || value === 'on' || value === 'off';
const isKnownModel = (value: unknown): value is string => typeof value === 'string' && perceptionModel(value) !== null;
/** Shaped like a model id, known or not (a stored choice may name a model a later or earlier build had). */
const isModelId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 200;

/** A bare .gguf name, the one the download wrote: anything else could point outside the model's folder. */
function isOwnFileName(name: unknown): boolean {
  try { return safeModelFileName(name as string) === name; } catch { return false; }
}

/** A stored entry whose every path stays in its folder: the only kind that is listed, or whose files are deleted. */
function isEntry(value: unknown): value is InstalledPerceptionModel {
  return isObject(value) && typeof value.id === 'string' && typeof value.installedAt === 'string'
    && typeof value.dir === 'string' && isAbsolute(value.dir) && Array.isArray(value.files) && value.files.length > 0
    && value.files.every(file => isObject(file) && isOwnFileName(file.name) && Number.isSafeInteger(file.size));
}

/** The names the download gives a catalogue model's two files: the one source of the names `installed()` requires and
 * of the paths the server is started with (`perceptionFilePaths`). */
function catalogueFileNames(model: PerceptionModelInfo): { model: string; mmproj: string } {
  return { model: safeModelFileName(model.model.path), mmproj: safeModelFileName(model.mmproj.path) };
}

/** The model and projector files of an installed catalogue model, as the perception server is given them. */
export function perceptionFilePaths(model: PerceptionModelInfo, installed: InstalledPerceptionModel): { model: string; mmproj: string } {
  const names = catalogueFileNames(model);
  return { model: join(installed.dir, names.model), mmproj: join(installed.dir, names.mmproj) };
}

/** A known model's entry must hold the catalogue's two file names (names only: a size is checked against the disk). */
function hasCatalogueFiles(entry: InstalledPerceptionModel): boolean {
  const model = perceptionModel(entry.id);
  if (!model) return true;
  const names = catalogueFileNames(model);
  return [names.model, names.mmproj].every(name => entry.files.some(file => file.name === name));
}

const hasId = (value: unknown, id: string) => isObject(value) && value.id === id;
/** A state file whose JSON reads but is not of its shape is refused like an unreadable one (JsonStore): never taken as
 * empty, which made the next write replace it — every recorded model, or every project's choice, lost. */
const unreadableState = (file: string) => new Error(`État de la perception illisible : ${file}. Le fichier est conservé.`);

async function isComplete(entry: InstalledPerceptionModel): Promise<boolean> {
  const checks = entry.files.map(async file => {
    try {
      const info = await stat(join(entry.dir, file.name));
      return info.isFile() && info.size === file.size;
    } catch {
      return false;
    }
  });
  return (await Promise.all(checks)).every(Boolean);
}

export class PerceptionStore {
  private readonly modelsFile: string;
  private readonly projectsFile: string;
  private readonly store = new JsonStore();
  constructor(home: string) {
    if (!isAbsolute(home)) throw new Error('Répertoire de données absolu requis');
    this.modelsFile = join(home, 'perception-models.json');
    this.projectsFile = join(home, 'project-perception.json');
  }

  private entriesOf(raw: unknown): unknown[] {
    if (!Array.isArray(raw)) throw unreadableState(this.modelsFile);
    return raw;
  }

  private choicesOf(raw: unknown): Record<string, unknown> {
    if (!isObject(raw)) throw unreadableState(this.projectsFile);
    return { ...raw };
  }

  /** The recorded models whose files are all there at their recorded size — for a catalogue model, its two files by
   * the catalogue's names. A hidden entry is kept in the file. */
  async installed(): Promise<InstalledPerceptionModel[]> {
    const entries = this.entriesOf(await this.store.read<unknown>(this.modelsFile, [])).filter(isEntry).filter(hasCatalogueFiles);
    const complete = await Promise.all(entries.map(isComplete));
    return entries.filter((_, index) => complete[index]);
  }

  /** A finished perception download (`onPerceptionDone`). One entry per model: replayed after a crash, it changes nothing else. */
  async record(job: DownloadJob): Promise<void> {
    if (job.kind !== 'perception') throw new Error(NOT_A_PERCEPTION_JOB);
    const id = job.variantName;
    if (!isKnownModel(id)) throw new Error(UNKNOWN_MODEL);
    const entry: InstalledPerceptionModel = {
      id, dir: job.dir, files: job.files.map(file => ({ name: safeModelFileName(file.path), size: file.size })),
      installedAt: new Date().toISOString(),
    };
    if (!isEntry(entry)) throw new Error(NOT_A_PERCEPTION_JOB);
    await this.store.update<unknown>(this.modelsFile, [], current => [...this.entriesOf(current).filter(other => !hasId(other, id)), entry], { backup: false });
  }

  /** Deletes the model's files, then its entry. A file that cannot be deleted throws and the entry stays. */
  async remove(id: string): Promise<void> {
    // Inside the file's write queue: a record() of the same model cannot slip between the removals and the entry's.
    await this.store.update<unknown>(this.modelsFile, [], async current => {
      const entries = this.entriesOf(current);
      for (const entry of entries.filter(isEntry).filter(other => other.id === id)) {
        for (const file of entry.files) await rm(join(entry.dir, file.name), { force: true, maxRetries: 3 });
      }
      return entries.filter(other => !hasId(other, id));
    }, { backup: false });
  }

  /** What `folder` chose; « Hériter » without a model when nothing readable is stored. A stored model id this build does
   * not know (a downgrade, a catalogue change) is kept as it is: readiness then says the model is missing, rather than
   * the project silently using the global model. */
  async project(folder: string): Promise<ProjectPerception> {
    const none: ProjectPerception = { mode: 'inherit', modelId: null, audioModelId: null };
    if (typeof folder !== 'string' || !isAbsolute(folder)) return none;
    const key = folderKey(await canonicalFolderPath(folder));
    const saved = this.choicesOf(await this.store.read<unknown>(this.projectsFile, {}))[key];
    if (!isObject(saved)) return none;
    return {
      mode: isMode(saved.mode) ? saved.mode : 'inherit', modelId: isModelId(saved.modelId) ? saved.modelId : null,
      audioModelId: isModelId(saved.audioModelId) ? saved.audioModelId : null,
    };
  }

  async setProject(folder: string, choice: ProjectPerception): Promise<ProjectPerception> {
    if (typeof folder !== 'string' || !isAbsolute(folder)) throw new Error('Dossier absolu requis');
    if (!isObject(choice) || !isMode(choice.mode)) throw new Error(INVALID_CHOICE);
    const { mode, modelId } = choice;
    const audioModelId = choice.audioModelId ?? null;
    if (modelId !== null && !isKnownModel(modelId)) throw new Error(UNKNOWN_MODEL);
    if (audioModelId !== null && perceptionModel(audioModelId)?.audio !== true) throw new Error(UNKNOWN_MODEL);
    const key = folderKey(await canonicalFolderPath(folder));
    await this.store.update<unknown>(this.projectsFile, {}, current => {
      const choices = this.choicesOf(current);
      if (mode === 'inherit' && modelId === null && audioModelId === null) delete choices[key];
      else choices[key] = { mode, modelId, audioModelId };
      return choices;
    }, { backup: false });
    return { mode, modelId, audioModelId };
  }
}

export interface ReadinessInputs {
  enabled: boolean; globalModel: string; project: ProjectPerception | null; runtime: RuntimeState;
  installed: readonly InstalledPerceptionModel[];
}

/** perceptionReadiness of what `read` gathers; a `read` that throws (a state file unreadable) is the reason
 * 'unreadable' — said to the user like the others, never a silent skip — and its error is given to `onError`, for the
 * caller to log (the file's path is in it: it goes to the app log, not to the notice). */
export async function perceptionReadinessOf(read: () => Promise<ReadinessInputs>, onError: (error: unknown) => void): Promise<PerceptionReadiness> {
  let inputs: ReadinessInputs;
  try { inputs = await read(); }
  catch (error) {
    onError(error);
    return { ready: false, reason: 'unreadable' };
  }
  return perceptionReadiness(inputs);
}

/** Why a sound or a video cannot be listened to: what keeps images from being seen, or what is missing for hearing. */
export type ListeningNotReadyReason = NotReadyReason | 'no-media-runtime' | 'no-audio-model' | 'audio-model-missing';
export type ListeningReadiness =
  | { ready: true; model: PerceptionModelInfo; installed: InstalledPerceptionModel }
  | { ready: false; reason: ListeningNotReadyReason };

export const LISTENING_NOT_READY_TEXT: Record<ListeningNotReadyReason, string> = {
  ...NOT_READY_TEXT,
  'no-media-runtime': 'le programme de lecture du son et des vidéos (FFmpeg) n’est pas installé',
  'no-audio-model': 'aucun modèle d’écoute n’est choisi',
  'audio-model-missing': 'le modèle d’écoute choisi n’est pas téléchargé',
};

/** `needsMedia` false (the microphone, whose WAV the page makes): FFmpeg is not required. Absent: it is. */
export interface ListeningInputs extends ReadinessInputs { media: RuntimeState; globalAudioModel: string; needsMedia?: boolean }

/** Whether a turn may listen, and with which model. The switch, the llama.cpp program and the project's choice are the
 * images'; then FFmpeg, then a model that can listen (the project's own, else the global one) that is downloaded. */
export function listeningReadiness(p: ListeningInputs): ListeningReadiness {
  const mode = p.project?.mode ?? 'inherit';
  if (!(mode === 'on' || (mode === 'inherit' && p.enabled))) return { ready: false, reason: 'off' };
  if (p.runtime === 'absent') return { ready: false, reason: 'no-runtime' };
  if (p.runtime === 'outdated') return { ready: false, reason: 'outdated-runtime' };
  if (p.needsMedia !== false && p.media !== 'installed') return { ready: false, reason: 'no-media-runtime' };
  const id = p.project?.audioModelId ?? p.globalAudioModel;
  if (!id) return { ready: false, reason: 'no-audio-model' };
  const model = perceptionModel(id);
  const installed = p.installed.find(entry => entry.id === id);
  if (!model?.audio || !installed) return { ready: false, reason: 'audio-model-missing' };
  return { ready: true, model, installed };
}

/** listeningReadiness of what `read` gathers; an unreadable state is the reason 'unreadable', like perceptionReadinessOf. */
export async function listeningReadinessOf(read: () => Promise<ListeningInputs>, onError: (error: unknown) => void): Promise<ListeningReadiness> {
  let inputs: ListeningInputs;
  try { inputs = await read(); }
  catch (error) {
    onError(error);
    return { ready: false, reason: 'unreadable' };
  }
  return listeningReadiness(inputs);
}

/** Whether a turn may use perception, and with which model: the first thing missing is the one reported. */
export function perceptionReadiness(p: ReadinessInputs): PerceptionReadiness {
  const mode = p.project?.mode ?? 'inherit';
  if (!(mode === 'on' || (mode === 'inherit' && p.enabled))) return { ready: false, reason: 'off' };
  if (p.runtime === 'absent') return { ready: false, reason: 'no-runtime' };
  if (p.runtime === 'outdated') return { ready: false, reason: 'outdated-runtime' };
  const id = p.project?.modelId ?? p.globalModel;
  if (!id) return { ready: false, reason: 'no-model' };
  const model = perceptionModel(id);
  const installed = p.installed.find(entry => entry.id === id);
  if (!model || !installed) return { ready: false, reason: 'model-missing' };
  return { ready: true, model, installed };
}
