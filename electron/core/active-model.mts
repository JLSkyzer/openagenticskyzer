// The ONE place that decides which model answers: the project's choice (core/project-models.mts), else
// active_local_model (global config.json), resolved through the .gguf library. The worker reads it itself on every send and compaction; an id sent by the page is never used.
import type { SettingsService } from './settings.mts';
import type { GgufEntry, GgufLibrary } from './gguf-library.mts';
import { loadedContextSize, loadedPlacement, plannedContextSize, type ContextRequest } from './local-engine.mts';
import { MIN_LOCAL_CONTEXT } from './context-budget.mts';
import { llamaCreated } from './llama-runtime.mts';
import { estimateKey, hardwareKey, type EstimateCache } from './offload-estimate.mts';
import type { Placement } from './placement.mts';
import { ProjectModels, ProjectModelsUnreadable } from './project-models.mts';

export const NO_LOCAL_MODEL = 'Aucun modèle local actif : ajoute ou choisis un fichier .gguf (bouton du modèle).';
export const LOCAL_MODEL_MISSING = 'Modèle local introuvable : il a peut-être été retiré de la bibliothèque. Choisis-en un autre.';

export const PROJECT_MODEL_FALLBACK = 'Le modèle de ce projet est introuvable : modèle par défaut utilisé.';
/** The same, with no default model to answer instead: every send is refused (final review M7). */
export const PROJECT_MODEL_GONE_NO_DEFAULT = 'Le modèle de ce projet est introuvable, et aucun modèle par défaut n’est utilisable : aucun message ne peut partir.';
/** project-models.json cannot be read: no project's choice is known, so the default model answers (or none can). */
export const PROJECT_MODELS_UNREADABLE_FALLBACK = 'Le fichier des modèles par projet est illisible : modèle par défaut utilisé.';
export const PROJECT_MODELS_UNREADABLE_NO_DEFAULT = 'Le fichier des modèles par projet est illisible, et aucun modèle par défaut n’est utilisable : aucun message ne peut partir.';
/** A send or a compaction refused because a run in progress holds the one engine with another load (worker.mjs
 * engineTaken): loading would dispose that engine under the running turn. */
export const OTHER_PROJECT_MODEL_RUNNING = 'Un autre projet utilise un autre modèle : attends la fin de son tour ou arrête-le.';

/** `fallback`: the project's chosen model is gone, or (`unreadable`) the file of the projects' choices cannot be
 * read, and the default one answered. */
export interface ActiveModel { id: string; name: string; path: string; fallback: boolean; unreadable?: true }
/** `placement` is omitted when unknown: the loaded truth once that model is loaded, else the cached estimate. */
/** `replacing`: added by worker.mjs while the model is reloaded between turns to put more layers on the card. */
/** `fallback` and `notice` (PROJECT_MODEL_FALLBACK): the project's model is gone and the default one answers; with no
 * usable default either, the notice is PROJECT_MODEL_GONE_NO_DEFAULT. */
/** `project`: the model is the one chosen for the folder asked about (model-status with a folder). */
/** `folder` and `runId` (worker.mjs, on a 'model' event only): the folder and the turn or compaction that posted it. */
export interface ModelStatus { id: string; name: string | null; missing: boolean; contextWindow: number; loaded: boolean; placement?: Placement; replacing?: boolean; fallback?: true; unreadable?: true; notice?: string; project?: true; folder?: string; runId?: string }

/** The project's choice for `folder`; `unreadable` when the file of the choices cannot be read. */
async function projectChoice(settings: SettingsService, folder?: string | null): Promise<{ chosen: string | null; unreadable: boolean }> {
  if (!folder) return { chosen: null, unreadable: false };
  try {
    return { chosen: await new ProjectModels(settings.home).get(folder), unreadable: false };
  } catch (error) {
    if (error instanceof ProjectModelsUnreadable) return { chosen: null, unreadable: true };
    throw error;
  }
}

/** The saved id ('' when none) and its library entry (null when the id is unknown or its file is gone). */
async function lookup(settings: SettingsService, library: GgufLibrary): Promise<{ id: string; entry: GgufEntry | null }> {
  const saved = (await settings.global()).active_local_model;
  const id = typeof saved === 'string' ? saved : '';
  if (!id) return { id, entry: null };
  return { id, entry: (await library.list()).find(entry => entry.id === id) ?? null };
}

/** The model a turn in `folder` runs on: the one chosen for that project (core/project-models.mts, the user's data,
 * never the project's .openagent/), else the global one. A project model whose file is gone gives way to the global
 * one with `fallback: true`. Null when neither is set. Throws LOCAL_MODEL_MISSING when the model that should answer is
 * set but its file is gone (moved, deleted, or removed from the library). */
export async function activeModel(settings: SettingsService, library: GgufLibrary, folder?: string | null): Promise<ActiveModel | null> {
  const { chosen, unreadable } = await projectChoice(settings, folder);
  if (chosen) {
    const entry = (await library.list()).find(candidate => candidate.id === chosen);
    if (entry) return { id: entry.id, name: entry.name, path: entry.path, fallback: false };
  }
  const { id, entry } = await lookup(settings, library);
  if (!id) {
    if (chosen) throw new Error(LOCAL_MODEL_MISSING);
    return null;
  }
  if (!entry) throw new Error(LOCAL_MODEL_MISSING);
  return { id, name: entry.name, path: entry.path, fallback: Boolean(chosen) || unreadable, ...(unreadable ? { unreadable: true as const } : {}) };
}

/** The engine context request (« Contexte des modèles locaux »): the folder's own when it sets one, else the global. */
export async function contextRequestOf(settings: SettingsService, folder?: string): Promise<ContextRequest> {
  const config = typeof folder === 'string' && folder ? await settings.effective(folder).catch(() => settings.global()) : await settings.global();
  return { setting: config.local_context as ContextRequest['setting'] };
}

/** The window planned for `path` before it loads; MIN_LOCAL_CONTEXT when the file cannot be read. */
async function plannedWindow(path: string, request: ContextRequest): Promise<number> {
  try {
    return await plannedContextSize(path, request);
  } catch {
    return MIN_LOCAL_CONTEXT;
  }
}

/** The cached estimate for `path` at `contextSize` on this machine, or null. Only once the Llama exists: reading the
 * hardware key would otherwise create it, and model-status never does. Never computes an estimate. */
async function cachedEstimate(cache: EstimateCache, path: string, contextSize: number): Promise<Placement | null> {
  if (!llamaCreated()) return null;
  try {
    return await cache.get(await estimateKey({ kind: 'file', path }, contextSize, await hardwareKey()));
  } catch {
    return null;
  }
}

/** What the page shows of the model. The window is the engine's real context size once that model is loaded, else
 * the size it will be loaded with (the setting capped by the file's train size); reading it never loads anything.
 * The placement of a loaded model is where it really sits (loadedPlacement): an estimate of it now would be skewed by
 * the model's own VRAM. Before a load, it is the cached estimate (`cache`, the worker's one EstimateCache), if any. */
/** With `folder`, the model a send there would run on (as activeModel): the project's model, marked `project`, else the
 * default one; a project model whose file is gone gives way to the default one with `fallback` and its notice (and,
 * with no default model either, it is the one reported missing). Without `folder`, the default model. */
export async function modelStatus(settings: SettingsService, library: GgufLibrary, cache: EstimateCache, folder?: string | null): Promise<ModelStatus> {
  const { chosen, unreadable } = await projectChoice(settings, folder).catch(error => {
    console.warn(`[repli] choix du modèle du projet illisible : ${error instanceof Error ? error.message : error}`);
    return { chosen: null, unreadable: false };
  });
  const own = chosen ? (await library.list()).find(candidate => candidate.id === chosen) ?? null : null;
  const fallback = unreadable || (Boolean(chosen) && !own);
  let { id, entry } = own ? { id: own.id, entry: own } : await lookup(settings, library);
  if (chosen && fallback && !id) id = chosen;
  const size = entry ? loadedContextSize(entry.path) : null;
  const contextWindow = size ?? (entry ? await plannedWindow(entry.path, await contextRequestOf(settings)) : MIN_LOCAL_CONTEXT);
  let status: ModelStatus = { id, name: entry?.name ?? null, missing: Boolean(id) && !entry, contextWindow, loaded: size !== null };
  const placement = !entry ? null : size !== null ? loadedPlacement(entry.path) : await cachedEstimate(cache, entry.path, contextWindow);
  if (placement) status = { ...status, placement };
  if (own) status = { ...status, project: true };
  if (unreadable) status = { ...status, fallback: true, unreadable: true, notice: entry ? PROJECT_MODELS_UNREADABLE_FALLBACK : PROJECT_MODELS_UNREADABLE_NO_DEFAULT };
  else if (fallback) status = { ...status, fallback: true, notice: entry ? PROJECT_MODEL_FALLBACK : PROJECT_MODEL_GONE_NO_DEFAULT };
  return status;
}

/** What the 'model' event of a turn reports: the model that turn resolved before it started (null on the test seam),
 * never a fresh read of the setting — the user may pick another one while the turn runs. Pure and synchronous: the
 * placement is the loaded one, or omitted. */
export function turnModelStatus(model: ActiveModel | null): ModelStatus {
  const size = model ? loadedContextSize(model.path) : null;
  const status: ModelStatus = { id: model?.id ?? '', name: model?.name ?? null, missing: false, contextWindow: size ?? MIN_LOCAL_CONTEXT, loaded: size !== null };
  const placement = model ? loadedPlacement(model.path) : null;
  const withPlacement = placement ? { ...status, placement } : status;
  if (!model?.fallback) return withPlacement;
  if (model.unreadable) return { ...withPlacement, fallback: true, unreadable: true, notice: PROJECT_MODELS_UNREADABLE_FALLBACK };
  return { ...withPlacement, fallback: true, notice: PROJECT_MODEL_FALLBACK };
}
