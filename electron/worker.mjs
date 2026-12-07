import { parentPort, workerData } from 'node:worker_threads';
import { join, resolve, isAbsolute, relative, sep, basename, dirname } from 'node:path';
import { writeFile, realpath, lstat, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { getModuleVersion } from 'node-llama-cpp';
import { SettingsService } from './core/settings.mts';
import { Conversations } from './core/conversations.mts';
import { FoldersService, folderKey } from './core/folders.mts';
import { ProjectModels } from './core/project-models.mts';
import { GgufLibrary } from './core/gguf-library.mts';
import { assertGgufHeader } from './core/gguf-header.mts';
import { localProvider, plannedContextSize, loadedChatWrapper, loadedOutcome, outcomeNote, replacementCheck, replaceLoaded, generationsIdle, setLayerLimits, disposeEngine, holdFreedEngine, warmModelPath, isEngineLoaded } from './core/local-engine.mts';
import { IdleUnloader } from './core/idle-unload.mts';
import { resolveLanguage, setLanguage } from './core/i18n/index.mts';
import { TurnLog, pruneTurnLogs, pruneTurnLogsBySize, mcpSecretValues } from './core/turn-log.mts';
import { removeObsoleteSettings, readMaintenance, recordMaintenance } from './core/data-maintenance.mts';
import { McpStatusCache } from './core/mcp-status-cache.mts';
import { readPerformance } from './core/perf-summary.mts';
import { perfLevers, perfLeversAllowed, SHIPPED_LEVERS } from './core/perf-levers.mts';
import { isSensitiveFile, protectedPathMatcher } from './core/file-filter.mts';
import { EstimateCache, estimateAndRemember, estimateKey, hardwareKey, ESTIMATE_BUSY } from './core/offload-estimate.mts';
import { EstimateJobs } from './core/estimate-jobs.mts';
import { readHardware } from './core/hardware.mts';
import { disposeLlama, setCudaPackSource, setRuntimeStart, setTestLlamaDelay, runtimeLlama, llamaCreated, backendChoice, restartRequired, runtimeNotice, GPU_BACKEND_CHOICES } from './core/llama-runtime.mts';
import { untilAborted } from './core/abortable.mts';
import { CudaPack, releaseBaseUrl, checkTestBaseUrl, CUDA_PACK_BUSY, CUDA_PACK_TURN_BUSY, CUDA_PACK_UNAVAILABLE } from './core/cuda-pack.mts';
import { offeredTools, runAgent, TOOL_NAME_PATTERN } from './core/agent.mts';
import { basePrompt } from './core/system-prompt.mts';
import { appendCompactionSummary } from './core/memory-tools.mts';
import { builtInTools } from './core/builtin-tools.mts';
import { readSentFile, sentFileTools } from './core/sent-files.mts';
import { undoTools } from './core/file-history-tools.mts';
import { skillTools } from './core/skills-tools.mts';
import { syncSkills } from './core/skills-sync.mts';
import { listClaudePlugins, pluginMcpPlan, syncPluginSkills } from './core/claude-plugins.mts';
import { enabledCommands, resolveCommand } from './core/plugin-commands.mts';
import { agentTools, enabledAgents, GENERIC_AGENT } from './core/plugin-agents.mts';
import { todoTools } from './core/todo-tools.mts';
import { loadPluginHooks, pluginHookHost } from './core/plugin-hook-host.mts';
import { trustPlugin } from './core/plugin-trust.mts';
import { syncClaudeFiles } from './core/claude-files-sync.mts';
import { claudeImportPlan } from './core/claude-import-plan.mts';
import { backupTranscripts, listTranscripts } from './core/claude-transcripts.mts';
import { approveHooksFile, hooksStatus, isHooksFileApproved, loadHookFiles, runBeforeToolHooks } from './core/hooks.mts';
import { stopAllServers, backgroundShellTools } from './core/shell-tool.mts';
import { askQuestionsTool } from './core/ask-questions-tool.mts';
import { FolderAccess } from './core/folder-access.mts';
import { buildInstructions, ensureInstructionFile } from './core/context.mts';
import { compactMessages, planCompaction, SUMMARY_PREFIX } from './core/compact.mts';
import { PromptLibrary } from './core/prompts.mts';
import { readProjectMemory } from './core/project-memory.mts';
import { validateAttachments } from './core/attachments.mts';
import { saveAttachments } from './core/attachment-files.mts';
import { turnWindow } from './core/turn-window.mts';
import { TurnClock } from './core/turn-clock.mts';
import { activeModel, modelStatus, turnModelStatus, contextRequestOf, NO_LOCAL_MODEL, LOCAL_MODEL_MISSING, OTHER_PROJECT_MODEL_RUNNING } from './core/active-model.mts';
import { closeDanglingCalls } from './core/request-context.mts';
import { anthropicProvider, listAnthropicModels, NO_ANTHROPIC_KEY } from './core/anthropic-provider.mts';
import { ChatChoices, chatChoiceFor, validChoice, validOrder } from './core/chat-choices.mts';
import { CLOUD_PROVIDERS, cloudProvider } from './core/openai-compatible-provider.mts';
import { providerChain } from './core/provider-chain.mts';

const NO_CLOUD_KEY = 'Aucune clé API disponible pour les modèles en ligne choisis : ajoute-en une dans Réglages › Modèles en ligne.';

/** A fallback that is no longer silent (P-004, idea 17): the reason is logged once, then `value` is returned. Used where
 * an unreadable file (settings, history) would otherwise look like « nothing set ». */
function fallbackWith(label, value) {
  return error => {
    console.warn(`[repli] ${label} : ${error instanceof Error ? error.message : error}`);
    return value;
  };
}
import { buildHtml, buildJson, buildMarkdown, exportFilename, renderEntries } from './core/export.mts';
import { cleanupOldFolders } from './core/cleanup.mts';
import { ensureDataFolders, writeReadme } from './core/data-folders.mts';
import { gitStatus } from './core/git-status.mts';
import { testHfToken } from './core/hf-token.mts';
import { HF_BASE_URL } from './core/hf-catalogue.mts';
import { CatalogueService, CatalogueInstalls, ToolSupportChecker, checkHfTestBaseUrl, modelsDirOf, contextTargetOf, DOWNLOAD_SUSPENDED } from './core/catalogue-service.mts';
import { migrateDataDir, finishInterruptedMove, placeEntry } from './core/data-dir.mts';
import { resolveHomes } from './core/data-home.cjs';
import { initializeProject } from './core/project-analyzer.mts';
import { McpConfigStore, readProjectMcpConfig, mergeServerConfigs, redactSecrets, expandServerPlaceholders, serverIdentity } from './core/mcp-config.mts';
import { mcpTools, stopAllMcpServers, McpPool, mcpTargetKey } from './core/mcp-client.mts';
import { runIndexThread } from './core/index-runner.mts';
import { GPU_UNSUPPORTED, gpuAvailable, gpuModelReady, gpuModelsDir, installGpuModel, removeGpuModel } from './core/embeddings-gpu.mts';
import { setModelsDir, DEFAULT_MODELS_DIR, stopEmbeddings, embeddingsIdle } from './core/embeddings.mts';
import { loadPlugins, projectPythonPluginFiles } from './core/plugin-loader.mts';
import { ProjectTrustService } from './core/project-trust.mts';
import { KnowledgeOps } from './core/knowledge-ops.mts';
import { PERCEPTION_MODELS, perceptionModel, perceptionMemory, perceptionFit, recommendPerception } from './core/perception-catalogue.mts';
import { FFMPEG_PROGRAM, PerceptionRuntime, RUNTIME_BUSY } from './core/perception-runtime.mts';
import { PerceptionStore, perceptionReadiness, perceptionReadinessOf, listeningReadiness, listeningReadinessOf, perceptionFilePaths, NOT_READY_TEXT, LISTENING_NOT_READY_TEXT } from './core/perception-store.mts';
import { ListeningSession, listenTool } from './core/listening.mts';
import { reportForMedia } from './core/perception-report.mts';
import { extractPcm, probeDuration } from './core/audio-extract.mts';
import { extractFrame, videoTool } from './core/video-frames.mts';
import { pcmFromWav, BAD_WAV } from './core/audio-chunks.mts';
import { PerceptionServer, stopAllPerceptionServers } from './core/perception-server.mts';
import { PerceptionSession, voirTool, imageFromDataUri, imageFromBytes, perceptionQuestion, contextExcerpt, reusableReports } from './core/perception.mts';
import { killRecordedServer, killRecordedServers, serverRecordFile } from './core/perception-orphans.cjs';

// The data home, resolved by core/data-home.cjs exactly as main.cjs resolves it at startup: ~/.openagent followed
// through its redirect.json. OPENAGENT_HOME lets integration tests replace ~/.openagent with a temp directory — its
// own redirect.json is followed, the real one is never read.
// A data-home move cut short (core/data-dir.mts) is finished first, before anything reads the home: main.cjs does it at
// startup, this covers a worker started again after its thread died. Only an undo that could not complete throws.
{
  const recovery = await finishInterruptedMove((await resolveHomes()).defaultHome);
  if (recovery.action !== 'none') console.warn(`[données] déplacement interrompu ${recovery.action === 'finished' ? 'terminé' : 'annulé'}${recovery.errors.length ? ` : ${recovery.errors.join(' ; ')}` : ''}`);
}
const { defaultHome, dataHome } = await resolveHomes();
// The bundled embedding model: main.cjs passes where it lives (packaged: <resources>/models); a worker started
// without it (tests) uses the repository copy. Semantic search never downloads anything (core/embeddings.mts).
setModelsDir(workerData?.modelsDir ?? DEFAULT_MODELS_DIR);
// A send turn finishing at or beyond this duration is flagged 'longRunning' so main.cjs can
// raise a native OS notification (mirrors the previous NiceGUI app's notifier.py threshold).
// OPENAGENT_LONG_RUN_MS lets tests use a real (not mocked) but fast agent turn instead of
// waiting out a real 10s — never rely on it outside tests.
const LONG_RUN_MS = Number(process.env.OPENAGENT_LONG_RUN_MS) || 10_000;
// TEST SEAM. Only a test passes workerData.testProviderModule (the absolute path of the scripted test model client,
// kept beside the tests); main.cjs never does (its workerOptions, proven by tests/test-seam.test.mts), and tests/**
// is never packaged. Without it, payload.testModel of send/compact is never read.
const testSeam = typeof workerData?.testProviderModule === 'string' && workerData.testProviderModule
  ? await import(pathToFileURL(workerData.testProviderModule).href)
  : null;
const settings = new SettingsService(dataHome);
// P-013: one current language for this worker, from the `language` setting (auto: the system locale; fr if unknown).
const applyLanguage = (config) => setLanguage(resolveLanguage(config?.language, Intl.DateTimeFormat().resolvedOptions().locale));
await settings.global().then(applyLanguage).catch(() => {}); // unreadable settings: French, the default
// The CUDA pack (hardware and offload, Task 10). Its manifest is the copy shipped with the app (main.cjs passes
// where it lives; a worker started without it, in tests, uses the repository's resources/). Its parts come from the
// app's own GitHub release. TEST SEAM: only a test passes workerData.cudaPackBaseUrl, a loopback URL; anything else
// there stops the worker at start, and main.cjs never passes it (tests/test-seam.test.mts).
const testPackBaseUrl = workerData?.cudaPackBaseUrl == null ? null : checkTestBaseUrl(workerData.cudaPackBaseUrl);
// The release source is read from package.json's `repository` (electron-builder strips `build` from the packaged copy).
// Unreadable, the source stays empty: the CudaPack then says 'unavailable' and refuses any install, and the reason is
// logged once below.
let releaseUrl = '';
let releaseError = null;
try { releaseUrl = releaseBaseUrl(JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'))); }
catch (error) { releaseError = error instanceof Error ? error.message : String(error); }
const cudaPack = new CudaPack({
  dataHome,
  manifestPath: typeof workerData?.cudaPackManifest === 'string' && workerData.cudaPackManifest
    ? workerData.cudaPackManifest
    : fileURLToPath(new URL('./resources/cuda-pack/manifest.json', import.meta.url)),
  baseUrl: testPackBaseUrl ?? releaseUrl,
  engineVersion: await getModuleVersion(),
  allowLoopback: testPackBaseUrl !== null,
});
if (cudaPack.unavailableReason !== null) console.warn(`[cuda-pack] pack CUDA non proposé : ${releaseError ?? cudaPack.unavailableReason}`);
// Before any install can begin and before any Llama: what an earlier uninstall or install left is finished first.
await cudaPack.finishPendingRemoval();
setCudaPackSource(cudaPack);
// Perception (core/perception-*.mts): the pinned llama.cpp program, the installed models and each project's choice.
// TEST SEAM: only a test passes workerData.testPerception = { runtimeBaseUrl?, runtimeAsset?, serverScript? }; main.cjs
// never does (tests/test-seam.test.mts). runtimeBaseUrl must be a loopback URL (PerceptionRuntime checks it with
// checkTestBaseUrl) and serverScript the absolute path of a fake-llama-server.mjs: anything else stops the worker at
// start. With serverScript, a perception server is that script run by this Node (perceptionLaunch), never a program.
const testPerception = workerData?.testPerception == null ? null : checkTestPerception(workerData.testPerception);
function checkTestPerception(seam) {
  if (typeof seam !== 'object' || Array.isArray(seam)) throw new Error('Seam de test de perception refusé : un objet est attendu.');
  const script = seam.serverScript;
  if (script != null && (typeof script !== 'string' || !isAbsolute(script) || basename(script) !== 'fake-llama-server.mjs')) {
    throw new Error('Seam de test de perception refusé : serverScript doit être le chemin absolu de fake-llama-server.mjs.');
  }
  const ffmpeg = seam.ffmpegScript;
  if (ffmpeg != null && (typeof ffmpeg !== 'string' || !isAbsolute(ffmpeg) || basename(ffmpeg) !== 'fake-ffmpeg.mjs')) {
    throw new Error('Seam de test de perception refusé : ffmpegScript doit être le chemin absolu de fake-ffmpeg.mjs.');
  }
  return seam;
}
const perceptionRuntime = new PerceptionRuntime({
  dataHome,
  ...(testPerception?.runtimeAsset == null ? {} : { asset: testPerception.runtimeAsset }),
  ...(testPerception?.runtimeBaseUrl == null ? {} : { baseUrl: testPerception.runtimeBaseUrl }),
});
// The FFmpeg program (perception/media): installed on a click like the llama.cpp program, used to read audio and video.
const mediaRuntime = new PerceptionRuntime({
  dataHome,
  program: FFMPEG_PROGRAM,
  ...(testPerception?.mediaAsset == null ? {} : { asset: testPerception.mediaAsset }),
  ...(testPerception?.mediaBaseUrl == null ? {} : { baseUrl: testPerception.mediaBaseUrl }),
});
const perceptionStore = new PerceptionStore(dataHome);
// Where the running llama-servers are recorded (core/perception-orphans.cjs): one file per server in perception/servers/
// (two folders' turns may each run one). Those a crash left behind are killed here, before any op, only if still ours;
// each outcome is logged. The single perception/server.json of earlier builds is handled the same way. Then what an
// earlier install or uninstall left is finished.
const PERCEPTION_SERVERS_DIR = join(dataHome, 'perception', 'servers');
const LEGACY_SERVER_RECORD = join(dataHome, 'perception', 'server.json');
{
  const outcomes = (await killRecordedServers(PERCEPTION_SERVERS_DIR)).map(entry => entry.result);
  try {
    const legacy = await killRecordedServer(LEGACY_SERVER_RECORD);
    if (legacy !== 'none') outcomes.push(legacy);
  } catch (error) {
    outcomes.push(`vérification impossible : ${error instanceof Error ? error.message : error}`);
  }
  for (const outcome of outcomes.length ? outcomes : ['none']) console.info(`[perception] serveur de perception laissé par un arrêt précédent : ${outcome}`);
}
await perceptionRuntime.finishPendingRemoval();
// The global OPENAGENT.md, empty, in the data home when there is none: read before every project's own.
await ensureInstructionFile(dataHome);
await mediaRuntime.finishPendingRemoval();
/** How a perception server is started: the installed program, or under the test seam the fake server script run by this
 * Node (cwd its folder). null when the expected program is not installed. */
async function perceptionLaunch() {
  const launch = await perceptionRuntime.launch();
  if (!launch) return null;
  const script = testPerception?.serverScript;
  return script ? { command: process.execPath, args: [script], cwd: dirname(script) } : launch;
}
// The backend is decided once per worker (core/llama-runtime.mts): main.cjs passes the gpu_backend it read before
// putting the pack's runtime on PATH; a worker started without it (tests) reads the setting itself.
// The pack is activated only when it is the one main put on PATH (workerData.cudaRuntimeDir, null when none): a
// worker that disagrees with main (no runtime on PATH, another folder) runs without it, and restartRequired says so.
const savedBackend = () => settings.global().then(saved => saved.gpu_backend, () => 'auto');
const installedAtStart = await cudaPack.installedDir().catch(error => {
  console.warn(`[gpu-backend] pack CUDA illisible au démarrage : ${error?.message ?? error}`);
  return null;
});
const samePath = (a, b) => process.platform === 'win32' ? resolve(a).toLowerCase() === resolve(b).toLowerCase() : resolve(a) === resolve(b);
const mainRuntimeDir = typeof workerData?.cudaRuntimeDir === 'string' && workerData.cudaRuntimeDir ? workerData.cudaRuntimeDir : null;
const packAgreed = installedAtStart !== null && mainRuntimeDir !== null && samePath(join(installedAtStart, 'cuda-runtime'), mainRuntimeDir);
const startChoice = GPU_BACKEND_CHOICES.includes(workerData?.gpuBackend) ? workerData.gpuBackend : await savedBackend();
if (installedAtStart !== null && !packAgreed && (startChoice === 'auto' || startChoice === 'cuda')) {
  console.warn('[gpu-backend] pack CUDA installé mais absent du PATH de ce démarrage : non activé avant le prochain démarrage');
}
setRuntimeStart({ choice: startChoice, packDir: packAgreed ? installedAtStart : null });
// TEST SEAM: a slow first engine start (tests/worker-engine-start.test.mts). main.cjs never passes it (tests/test-seam.test.mts).
if (typeof workerData?.testLlamaDelayMs === 'number') setTestLlamaDelay(workerData.testLlamaDelayMs);
const trust = new ProjectTrustService(dataHome, settings);
const conversations = new Conversations();
const folders = new FoldersService(dataHome);
const ggufLibrary = new GgufLibrary(dataHome);
const projectModels = new ProjectModels(dataHome);
const chatChoices = new ChatChoices(dataHome);
const promptLibrary = new PromptLibrary(dataHome);
const mcpConfig = new McpConfigStore(dataHome);
// The worker's one estimate cache and job queue (hardware and offload): handed explicitly to whatever reads them.
const estimateCache = new EstimateCache(dataHome);
// The layer limits real loads proved (a step-down remembered: the next load of that key starts there) live beside it.
setLayerLimits(estimateCache.layerLimits());
const estimateJobs = new EstimateJobs();
// Everything this worker is doing in the background or for an op: turns, compactions, indexing, the CUDA pack
// install, the re-placement between turns, every op being answered. The shutdown op waits for all of it (see
// shutdownWorker): a turn's stop still saves the conversation and closes the turn log, and the thread never ends
// while one of them is inside a native call. Each is named (`label`) and dated: what the shutdown still waits for is
// reported by name (see shutdownSteps), so a quit that never ends says on what.
const work = new Map();
function track(promise, label) {
  const settled = promise.then(() => undefined, () => undefined);
  work.set(settled, { label, since: Date.now() });
  void settled.then(() => work.delete(settled));
  return promise;
}

// The Hugging Face catalogue (core/catalogue-service.mts). TEST SEAM: only a test passes workerData.hfBaseUrl, a
// loopback URL (the tests' fake Hugging Face); anything else there stops the worker at start, and
// main.cjs never passes it (tests/test-seam.test.mts), so the packaged app always reads huggingface.co.
const hfBaseUrl = workerData?.hfBaseUrl == null ? HF_BASE_URL : checkHfTestBaseUrl(workerData.hfBaseUrl);
// The Hugging Face token lives encrypted in the main process (core/hf-token-vault.cjs), which adds it to every op it
// forwards (`payload.hfToken`) and once at the start ('hf-token' message). Kept here in memory only. config.json is the
// fallback for a worker run without main (tests) and for a token not migrated yet.
let hfTokenInMemory = '';
const catalogueToken = () => hfTokenInMemory
  ? Promise.resolve(hfTokenInMemory)
  : settings.global().then(saved => (typeof saved.hf_token === 'string' && saved.hf_token ? saved.hf_token : undefined), () => undefined);
const CATALOGUE_ENGINE_WAIT_MS = 20000;
const CATALOGUE_ENGINE_STARTING = 'Le moteur démarre encore : réessaie le catalogue dans un instant.';
// The templates of the listed models are checked in a thread of their own, with a time limit (ruling T1b).
const toolChecks = new ToolSupportChecker();
const catalogue = new CatalogueService({
  baseUrl: hfBaseUrl,
  token: catalogueToken,
  // The fit needs the card and the RAM: the Llama, waited for a bounded time (engineWithin, below).
  hardware: async () => {
    if (!await engineWithin(CATALOGUE_ENGINE_WAIT_MS)) throw new Error(CATALOGUE_ENGINE_STARTING);
    return readHardware();
  },
  contextSize: async () => contextTargetOf(await settings.global()),
  toolSupport: template => toolChecks.check(template),
});
// One owner of model-downloads.json: this worker. What was pending when the app closed resumes now (each job came from
// a click); its progress and end reach the page as 'catalogue-download' events for a chat model, 'perception-download'
// for a perception model (the two kinds share the queue). A finished perception model is recorded in
// perception-models.json. The queue, its .part files and the default models folder live in the data home:
// migrate-data-dir closes the catalogue before moving it (see there).
const downloadEvent = job => (job.kind === 'perception' ? 'perception-download' : 'catalogue-download');
function openCatalogueInstalls() {
  const installs = new CatalogueInstalls({
    home: dataHome,
    library: ggufLibrary,
    settings,
    baseUrl: hfBaseUrl,
    token: catalogueToken,
    onChange: job => parentPort.postMessage({ type: 'event', event: downloadEvent(job), job }),
    onPerceptionDone: job => perceptionStore.record(job),
  });
  track(installs.resume().catch(error => console.warn(`[catalogue] reprise des téléchargements impossible : ${error?.message ?? error}`)), 'reprise des téléchargements de modèles');
  return installs;
}
let catalogueInstalls = openCatalogueInstalls();
// migrate-data-dir: one at a time, and none after a successful move until the restart.
let migrating = false;
let dataHomeMoved = false;
let foldersAtMove = [];
const MIGRATION_RUNNING = 'Un déplacement du dossier de données est déjà en cours : attends qu’il se termine.';
const MIGRATION_BUSY = 'Un message ou une compaction est en cours : attends la fin (ou arrête-le) avant de déplacer le dossier de données.';
// Two long writes into the data home that run past their op's reply or entry (review I-2): the move waits for neither,
// so it is refused while one runs, before anything moves.
const MIGRATION_CUDA_BUSY = 'L’installation du pack CUDA est en cours : attends sa fin (ou annule-la) avant de déplacer le dossier de données.';
const MIGRATION_KNOWLEDGE_BUSY = 'Un fichier est en cours d’ajout à la base de connaissances : attends la fin avant de déplacer le dossier de données.';
const MIGRATION_PERCEPTION_BUSY = 'L’installation du programme de perception est en cours : attends sa fin (ou annule-la) avant de déplacer le dossier de données.';
const knowledge = new KnowledgeOps(dataHome);
// TEST SEAM: workerData.testCrossDriveMove (never passed by main.cjs, tests/test-seam.test.mts): every entry moves as
// across drives (copy, check, remove the source), on the tests' one drive.
const testCrossDriveMove = workerData?.testCrossDriveMove === true;
const DATA_HOME_MOVED = 'Le dossier de données a déjà été déplacé : redémarre openagent avant de le déplacer à nouveau.';
// A send or a compaction loads the engine (its .gguf may lie in the data home) and writes the history and the turn log
// there: refused while the data home moves, and after a move until the restart (`dataHome` is still the old folder).
const DATA_HOME_MOVING = 'Le dossier de données est en cours de déplacement : attends qu’il se termine avant d’envoyer un message ou de compresser.';
const DATA_HOME_MOVED_RESTART = 'Le dossier de données a été déplacé : redémarre openagent pour continuer à discuter.';
/** The downloads of `kind` once the data home has moved: the pending ones (queued, downloading or verifying when the
 * catalogue closed) carry DOWNLOAD_SUSPENDED as their reason; the others are as they ended. */
function suspendedDownloads(kind = 'chat') {
  return catalogueInstalls.list(kind).map(job => (['queued', 'downloading', 'verifying'].includes(job.state) ? { ...job, error: DOWNLOAD_SUSPENDED } : job));
}
function dataHomeRefusal() {
  if (migrating) return DATA_HOME_MOVING;
  if (dataHomeMoved) return DATA_HOME_MOVED_RESTART;
  return null;
}
// The ops that write a choice of the user into the data home (final review m6): during a move they would race it, and
// after one, until the restart, they would land in the old home and be lost. Refused then; reads stay allowed. Left
// allowed, writing nothing into the home after a move: activate_folder (opens without recording, foldersAtMove) and
// estimates (estimateCache frozen); what is written in the project itself (history, branches, export, init-project)
// goes on. The catalogue and the turn log are closed by the move itself; send and compact have their own refusal
// (dataHomeRefusal); a move is refused while a CUDA pack install or a knowledge-add runs (MIGRATION_CUDA_BUSY…).
const HOME_WRITE_OPS = new Set([
  'save_settings', 'save-global-settings', 'reset-global-settings', // config.json (save_settings without a folder)
  'save-project-settings',            // the project's config is in the project, its approval in trusted-projects.json
  'gguf-add', 'gguf-remove',          // the model library
  'project-model-set',                // project-models.json
  'chat-choice-set',                  // chat-choices.json
  'trust-project',                    // trusted-projects.json
  'mcp-add', 'mcp-add-remote', 'mcp-remove', // the global MCP servers
  'knowledge-add', 'knowledge-remove',      // knowledge/
  'remove-folder',                    // folders.json: the folder would come back after the restart
  'cuda-pack-install', 'cuda-pack-uninstall', // cuda-pack/ (gigabytes written into the old home)
  'index-gpu-install', 'index-gpu-remove', // embeddings-gpu/
  'perception-runtime-install', 'perception-runtime-uninstall', // perception/runtime/
  'media-runtime-install', 'media-runtime-uninstall', // perception/media/
  'perception-model-download', 'perception-model-remove', // model-downloads.json, the models folder, perception-models.json
  'perception-project-set',           // project-perception.json
]);
const DATA_HOME_MOVING_WRITE = 'Le dossier de données est en cours de déplacement : attends qu’il se termine avant de faire ce changement.';
const DATA_HOME_MOVED_WRITE = 'Le dossier de données a été déplacé : redémarre openagent pour faire ce changement (il serait écrit dans l’ancien dossier et perdu).';
function homeWriteRefusal() {
  if (migrating) return DATA_HOME_MOVING_WRITE;
  if (dataHomeMoved) return DATA_HOME_MOVED_WRITE;
  return null;
}
// index_status (semantic search): folder (resolved absolute path) -> {state, current?, total?, message?}.
// state.index_status in the previous NiceGUI app was a single free-form string a background thread
// updated in place; here it is a real small state machine ('idle'|'indexing'|'ready'|'error') per
// folder, pushed to the renderer as events — 'error' is a real, distinct state the original never had
// (it silently fell back to "" on any exception).
const indexStatus = new Map();
function postIndexEvent(folder, patch) {
  const key = resolve(String(folder));
  const status = { state: 'idle', ...indexStatus.get(key), ...patch };
  indexStatus.set(key, status);
  parentPort.postMessage({ type: 'event', event: 'index', folder: key, ...status });
}
/** Fire-and-forget: indexes `folder`'s codebase in the background (semantic-index.mts), streaming
 * progress through the 'index' event. One run at a time per folder — a second trigger while one is
 * already in flight (e.g. re-activating the same folder) is a harmless no-op, not a queued restart. */
const indexAborts = new Map();
// The fp32 model download for the graphics card (core/embeddings-gpu.mts), polled by the settings through index-gpu-status.
let indexGpuJob = null;
async function indexGpuView() {
  const ready = await gpuModelReady(dataHome);
  const job = indexGpuJob;
  return { available: gpuAvailable(), ready, installing: Boolean(job && !job.finished), done: job?.done ?? 0, total: job?.total ?? 0, error: ready ? null : (job?.error ?? null) };
}
async function triggerIndexing(folder) {
  const key = resolve(String(folder));
  if (indexStatus.get(key)?.state === 'indexing') return;
  const abort = new AbortController();
  indexAborts.set(key, abort);
  postIndexEvent(folder, { state: 'indexing', current: 0, total: 0, message: undefined });
  try {
    // The project's ignored_patterns — the value the file tools get (settings.effective keeps it as the project wrote
    // it): an ignored or secret file is never indexed, and the rebuild purges what an older index held of it. An
    // unreadable project config ends in 'error' with nothing written.
    const { ignored_patterns: ignoredPatterns } = await settings.project(folder);
    const wantsGpu = gpuAvailable() && (await settings.global().catch(fallbackWith('réglages illisibles (index GPU)', {}))).index_gpu === true && await gpuModelReady(dataHome);
    await runIndexThread({ folder, home: dataHome, ignoredPatterns, modelsDir: workerData?.modelsDir ?? DEFAULT_MODELS_DIR, gpuDir: wantsGpu ? gpuModelsDir(dataHome) : null }, (current, total) => postIndexEvent(folder, { state: 'indexing', current, total }), abort.signal);
    postIndexEvent(folder, { state: 'ready', current: undefined, total: undefined, message: undefined });
  } catch (error) {
    if (abort.signal.aborted) postIndexEvent(folder, { state: 'idle', current: undefined, total: undefined, message: undefined });
    else postIndexEvent(folder, { state: 'error', current: undefined, total: undefined, message: error instanceof Error ? error.message : 'Erreur interne' });
  } finally {
    if (indexAborts.get(key) === abort) indexAborts.delete(key);
  }
}
// Archives (core/cleanup.mts: moves into <dataHome>/retention-archive/, never deletes) the conversation history of
// projects unused beyond session_retention_days (0 = keep forever). Run once at startup, before the worker starts
// taking requests. Never let a corrupt config/folders file crash the worker.
// P-010 (idea 42): the keys the app no longer reads are dropped from config.json, once.
await removeObsoleteSettings(dataHome).catch(error => console.error(`[data-home] clés obsolètes non retirées : ${error instanceof Error ? error.message : error}`));
const cleanupResult = await cleanupOldFolders(folders, (await settings.global().catch(fallbackWith('réglages illisibles (rétention des sessions)', { session_retention_days: 0 }))).session_retention_days, dataHome).catch(fallbackWith('nettoyage des anciens dossiers impossible', { cleaned: 0, failed: 0 }));
// The data folder explains itself (core/data-folders.mts): knowledge/, tools/ and logs/ created when missing, and
// LISEZMOI.txt — the one file the app rewrites there — regenerated. In the data home only (a redirected home, not the
// default one). A failure is logged and never stops the worker; no existing file is modified or moved.
await ensureDataFolders(dataHome).catch(error => console.error(`[data-home] dossiers non créés : ${error instanceof Error ? error.message : error}`));
await writeReadme(dataHome).catch(error => console.error(`[data-home] LISEZMOI.txt non écrit : ${error instanceof Error ? error.message : error}`));
// The turn log (core/turn-log.mts): one file per day, kept 14 days — expired days are removed here, once, at start.
const turnLog = new TurnLog(dataHome);
const prunedLogs = await pruneTurnLogs(dataHome, new Date()).catch(error => { console.error(`[turn-log] nettoyage impossible : ${error instanceof Error ? error.message : error}`); return []; });
// P-010 (idea 33): and the folder stays under 50 Mo, the oldest day going first. Idea 41: the purge's date is recorded.
const prunedBySize = await pruneTurnLogsBySize(dataHome).catch(error => { console.error(`[turn-log] plafond non appliqué : ${error instanceof Error ? error.message : error}`); return []; });
await recordMaintenance(dataHome, { archived: cleanupResult.cleaned, failed: cleanupResult.failed, logsRemoved: prunedLogs.length + prunedBySize.length })
  .catch(error => console.error(`[data-home] date de purge non écrite : ${error instanceof Error ? error.message : error}`));
// P-011 (ideas 45-47): with the setting on, the skills of ~/.claude/skills are copied at start. Read-only on Claude's side,
// conflicts are left untouched; a failure is logged and never stops the worker.
const claudeSkillsDir = process.env.OPENAGENT_CLAUDE_SKILLS_DIR || join(process.env.USERPROFILE || process.env.HOME || '', '.claude', 'skills');
if ((await settings.global().catch(() => ({}))).sync_claude_skills === true) {
  await syncSkills(dataHome, claudeSkillsDir).then(report => { if (report.copied || report.conflicts) console.error(`[sync] compétences : ${report.copied} copiée(s), ${report.conflicts} conflit(s)`); })
    .catch(error => console.error(`[sync] compétences non synchronisées : ${error instanceof Error ? error.message : error}`));
}
// P-011 ideas 46, 48, 53, 55: CLAUDE.md, memory/ and the transcripts backup, each behind its own setting (off by default).
const claudeHome = process.env.OPENAGENT_CLAUDE_HOME || join(process.env.USERPROFILE || process.env.HOME || '', '.claude');
const claudeJson = process.env.OPENAGENT_CLAUDE_JSON || join(process.env.USERPROFILE || process.env.HOME || '', '.claude.json');
{
  const current = await settings.global().catch(() => ({}));
  if (current.sync_claude_md === true || current.sync_claude_memory === true) {
    await syncClaudeFiles(dataHome, claudeHome, { claudeMd: current.sync_claude_md === true, memory: current.sync_claude_memory === true })
      .then(report => { if (report.copied || report.conflicts) console.error(`[sync] notes de Claude : ${report.copied} copiée(s), ${report.conflicts} conflit(s)`); })
      .catch(error => console.error(`[sync] notes de Claude non synchronisées : ${error instanceof Error ? error.message : error}`));
  }
  // P-014: the skills of the plugins the user turned on.
  if (Array.isArray(current.claude_plugins) && current.claude_plugins.length) {
    await syncPluginSkills(dataHome, claudeHome, current.claude_plugins)
      .then(report => { if (report.copied || report.conflicts) console.error(`[sync] plugins de Claude : ${report.copied} copiée(s), ${report.conflicts} conflit(s)`); })
      .catch(error => console.error(`[sync] plugins de Claude non synchronisés : ${error instanceof Error ? error.message : error}`));
  }
  if (current.backup_claude_transcripts === true) {
    await backupTranscripts(dataHome, claudeHome)
      .then(report => { if (report.copied) console.error(`[sync] conversations de Claude : ${report.copied} copiée(s)`); })
      .catch(error => console.error(`[sync] conversations de Claude non copiées : ${error instanceof Error ? error.message : error}`));
  }
}
// index_status parity: main.py sets state.active_folder to the last-used folder at startup when
// restore_last_folder is on, and a background thread indexes it from there. This worker mirrors
// that for the INDEX only (pre-warms it) — it does not select a folder as "active" in the renderer,
// which never auto-restores one today (a separate, pre-existing gap: verified Sidebar.tsx/App.tsx
// never call activate_folder on mount either way, so this is not a regression introduced here).
if ((await settings.global().catch(fallbackWith('réglages illisibles (dernier dossier)', { restore_last_folder: true }))).restore_last_folder) {
  const [mostRecent] = await folders.list().catch(fallbackWith('historique des dossiers illisible', []));
  if (mostRecent?.path) track(triggerIndexing(mostRecent.path), 'indexation');
}
const active = new Map();
// requestId -> { resolve(allow), folder, tool } — filled by the confirm() callback passed to
// runAgent, drained by the 'permission-decision' op below.
const pendingPermissions = new Map();
// requestId -> { resolve(answers | null), folder, runId, request } — the questions the agent put to the user (ask_questions).
const pendingQuestions = new Map();
// "Toujours" (any tool: write, shell, network, extension) is remembered for this worker's lifetime
// only — folder + tool, until the app closes — and never written to a settings file (decision of
// 2026-10-03: it used to save files_ask/search_ask:false for the whole project, i.e. every git and
// memory write too). « Toujours » saved by earlier versions stay: past decisions, not migrated.
const sessionAllowed = new Set();
const allowKey = (folder, tool) => `${folder}\0${tool}`;
// Withdrawing or refusing a project's trust also forgets its « Toujours » (the Outils tab says so).
function forgetSessionAllowed(folder) {
  for (const key of sessionAllowed) if (key.startsWith(`${folder}\0`)) sessionAllowed.delete(key);
}
// Parity row 33: what the last TURN learned of each MCP server, under mcpDiscoveryKey: { names } (every tool it exposed,
// before any filtering) or { error } (why its discovery failed). Only a turn starts a server; the Outils tab
// (plugin-list, mcp-list) only reads this map, through rememberedMcpStatus.
const mcpDiscoveries = new Map();
// P-010 idea 44: the same discoveries kept on disk (hashed keys), so the Outils tab still knows a server after a restart.
const mcpStatusCache = new McpStatusCache(dataHome);
await mcpStatusCache.load();
const rememberedDiscovery = key => mcpDiscoveries.get(key) ?? mcpStatusCache.get(key);
/** A project server's discovery belongs to that project alone — another project may run the same command, with its
 * own env; a global server is the same server in every folder. The identity is the config as a turn runs it. */
const mcpDiscoveryKey = (folder, server) => JSON.stringify([server.scope === 'project' ? resolve(String(folder)) : null, serverIdentity(server)]);
// The kept MCP sessions (lever mcpKeepAlive): null when it is off, a process per discovery and per call as ever.
const mcpPool = perfLevers().mcpKeepAlive ? new McpPool() : null;
// The folders whose turns went through the pool: what they run now is what may stay alive.
const mcpPoolFolders = new Set();
// 'shutdown' is internal: main.cjs sends it directly when the app closes; it is not in main's
// renderer-facing allow-list, so the page cannot call it.
const ops = new Set(['global-settings', 'project-settings', 'save-global-settings', 'save-project-settings', 'list-branches', 'messages', 'save-messages', 'fork', 'list_folders', 'activate_folder', 'settings', 'save_settings', 'send', 'stop', 'permission-decision', 'question-answer', 'folder-access-get', 'folder-access-set', 'clear-history', 'remove-folder', 'reset-global-settings', 'compact', 'anthropic-models', 'chat-choice-get', 'chat-choice-set','list-prompts', 'read-project-memory', 'export-conversation', 'gguf-list', 'gguf-add', 'gguf-remove', 'git-status', 'test-hf-token', 'model-status', 'hardware-info', 'estimate-model', 'estimate-cancel', 'index-gpu-status', 'index-gpu-install', 'index-gpu-remove', 'cuda-pack-status', 'cuda-pack-install', 'cuda-pack-cancel', 'cuda-pack-uninstall', 'migrate-data-dir', 'init-project', 'mcp-list', 'mcp-add', 'mcp-add-remote', 'mcp-remove', 'index-status', 'knowledge-list', 'knowledge-add', 'knowledge-remove', 'plugin-list', 'project-trust', 'trust-project', 'catalogue-list', 'catalogue-variants', 'catalogue-install', 'catalogue-cancel', 'catalogue-downloads', 'project-model-get', 'project-model-set', 'folder-runs', 'perception-status', 'perception-runtime-install', 'perception-runtime-cancel', 'perception-runtime-uninstall', 'media-runtime-install', 'media-runtime-cancel', 'media-runtime-uninstall', 'cloud-test', 'perception-model-download', 'perception-model-cancel', 'perception-model-remove', 'perception-project-set', 'read-sent-file', 'transcribe-mic', 'hooks-status', 'skills-sync', 'claude-plugins-list','plugin-commands-list','plugin-command-expand', 'claude-plugins-sync', 'claude-plugins-mcp', 'claude-plugins-mcp-add', 'claude-files-sync', 'claude-transcripts-backup', 'claude-transcripts-list', 'claude-import-plan', 'claude-import-mcp', 'maintenance-status', 'performance-summary', 'shutdown']);

// Anything in `active` on this folder — an agent run or a compaction — is writing its transcript.
function runningIn(folder) {
  const target = resolve(String(folder));
  return [...active.values()].some(run => resolve(String(run.folder)) === target);
}
function compactingIn(folder) {
  const target = resolve(String(folder));
  return [...active.values()].some(run => run.kind === 'compact' && resolve(String(run.folder)) === target);
}
// Sends past their checks but not yet in `active` (the await on turnProvider), by resolved folder: a second send or a
// compaction in that folder would start from the same saved history, and the last to end would overwrite the other.
const reservedSends = new Map();
const sendReservedIn = folder => (reservedSends.get(resolve(String(folder))) ?? 0) > 0;
function reserveSend(folder, delta) {
  const key = resolve(String(folder));
  const count = (reservedSends.get(key) ?? 0) + delta;
  if (count > 0) reservedSends.set(key, count); else reservedSends.delete(key);
}
const SEND_RUNNING = 'Un message est déjà en cours dans ce dossier : attends la fin (ou arrête-le) avant d’en envoyer un autre.';

/** Whether a run in `active` (a turn or a compaction, in any folder) holds the one engine with another load than
 * `engine` ({ path, contextSize }: what makes local-engine.mts::loadLocked reload; null for the test seam, which loads
 * nothing). Loading it would dispose that engine under the running run (review C1), so the caller refuses with
 * OTHER_PROJECT_MODEL_RUNNING. Synchronous: the caller registers its own engine with no await after this check, so two
 * requests arriving together cannot both pass. A run holds its engine until it leaves `active`. */
function engineTaken(engine) {
  if (!engine) return false;
  return [...active.values()].some(run => run.engine && (run.engine.path !== engine.path || run.engine.contextSize !== engine.contextSize));
}

/** Op folder-runs (review finding I2): the turns and compactions running in `folder`, for a page that opened another
 * folder meanwhile and lost their ids. Each is what the page needs to show it again (runSend's and the compact op's
 * `view`): Stop, the pending permission request and the later events then work as if it had never left. A run is
 * listed from the moment its request was answered until its end; a turn still « preparing » (its transcript not
 * assembled yet) is shown with the saved history cut at `keep` plus its message, which is what it will assemble. */
async function folderRuns(folder) {
  const target = resolve(String(folder));
  const runs = [];
  for (const [id, run] of [...active]) {
    if (!run.view || resolve(String(run.folder)) !== target) continue;
    let view = run.view();
    if (view.kind === 'send' && view.messages === null) {
      const saved = await conversations.messages(run.folder, view.branchId).catch(() => null);
      // Ended during the read: its terminal event is gone by, it must not be shown as running.
      if (!active.has(id)) continue;
      view = run.view();
      if (view.messages === null) {
        // An unreadable conversation also fails the turn itself, at once: nothing to show.
        if (!saved) continue;
        const history = servedMessages(view.keep === undefined ? saved : saved.slice(0, view.keep));
        const message = { role: 'user', content: view.text, ...(view.attachments.length ? { attachments: view.attachments } : {}) };
        view = { ...view, messages: [...history, message], runStartIndex: history.length + 1 };
      }
    }
    const { keep: _keep, text: _text, attachments: _attachments, ...shown } = view;
    runs.push(shown);
  }
  return runs;
}

/** The window a request must fit in (H3): the engine's real context size, capped by max_tokens when the user set
 * one (core/turn-window.mts). Shared by agent turns and compaction, so the two can never size a request differently.
 * provider.contextWindow() loads the engine. Its run is registered in `active` by now, so estimate-model refuses any
 * new estimate (ESTIMATE_BUSY): turnWindow cancels again one that started before that registration and waits for a
 * cancelled run to end. `options.signal` (the run's stop) cuts that wait and the load short; `options.onLoad` follows
 * the load. */
function windowFor(provider, maxTokens, options = {}) {
  return turnWindow(estimateJobs, provider, maxTokens, options);
}

/** Tells the page the model this turn runs on and the window its engine really runs with — known once windowFor has
 * loaded it. Built from the turn's own resolved model (never a fresh read of the setting), and best-effort: a status
 * that cannot be posted never fails the turn. `folder` and `runId` say whose it is: the page applies the window only to
 * the folder on screen, and says a fallback notice once per turn. */
function postModelStatus(model, folder, runId, cloud) {
  try {
    parentPort.postMessage({ type: 'event', event: 'model', ...(cloud ?? turnModelStatus(model)), folder, runId });
  } catch { /* the page keeps its last status; the turn goes on */ }
}

// Whether a bench lever is away from its shipped value in this worker (core/perf-levers.mts).
const leversChanged = () => Object.keys(SHIPPED_LEVERS).some(key => perfLevers()[key] !== SHIPPED_LEVERS[key]);

/** The turn log's model-ready line, from the same sources as postModelStatus: where the loaded model really sits, the
 * context it runs with (the request window for a model that is not a loaded .gguf), its chat wrapper, the load
 * time (`loadMs`, none for a warm engine) and how the load got its placement (`placement`: 'direct', 'step-down' or
 * 'fallback', with `placementNote` saying why when it is not direct — the [placement] line's own words — and
 * `layerLimit` when it started at a remembered limit, « limite mémorisée : 19 couches » in the note), and for a real
 * load its timed stages (`loadStages`) and the model's architecture (`load`: the load event's own figures).
 * Best-effort like postModelStatus. */
function logModelReady(model, contextTokens, loadMs, log, load = null) {
  try {
    const status = turnModelStatus(model);
    const placement = status.placement;
    const wrapper = model ? loadedChatWrapper(model.path) : null;
    const outcome = model ? loadedOutcome(model.path) : null;
    log({
      event: 'model-ready', backend: placement?.backend ?? null,
      ...(placement ? { gpuLayers: placement.gpuLayers, totalLayers: placement.totalLayers } : {}),
      ...(outcome ? {
        placement: outcome.kind,
        ...(outcomeNote(outcome) ? { placementNote: outcomeNote(outcome) } : {}),
        ...(outcome.kind === 'direct' ? {} : { refusedLayers: outcome.refused }),
        ...(outcome.limit === undefined ? {} : { layerLimit: outcome.limit }),
      } : {}),
      contextSize: placement?.contextSize ?? (status.loaded ? status.contextWindow : contextTokens),
      ...(wrapper ? { wrapper: wrapper.name, segments: wrapper.segments, opensThought: wrapper.opensThought } : {}),
      ...(loadMs === undefined ? {} : { loadMs }),
      ...(load?.stages ? { loadStages: load.stages } : {}),
      ...(load?.architecture ? { architecture: load.architecture } : {}),
      // The bench's levers as this worker applies them, only when one is away from its shipped value (M8).
      ...(leversChanged() ? { levers: perfLevers() } : {}),
    });
  } catch (error) {
    // A line missing never fails the turn, but it is said (M-f).
    console.warn(`[turn-log] ligne model-ready non écrite : ${error instanceof Error ? error.message : error}`);
  }
}

/**
 * Summarises a branch in the background and reports through events (like `send`: the IPC round trip
 * is capped at 30 s, a summary is not). Nothing is written unless the model answered AND the branch
 * is still exactly what it was when the summary was requested.
 */
// The folders whose history could not be read the last time it was served to the page (activate_folder, messages):
// the page holds no true view of it, so a send, an edit, a save of the messages or a fork — all counted on that view —
// are refused until a read succeeds (C5).
const unreadHistories = new Set();
const historyKey = folder => folderKey(resolve(String(folder)));
const HISTORY_UNREAD = 'L’historique de ce projet n’a pas pu être relu : rouvre le projet (ou recharge la conversation) avant d’envoyer ou de modifier un message. Rien n’a été modifié.';
/** The branch's messages, read for the page; a failure is remembered for the folder (and rethrown, with its reason). */
async function readHistory(folder, branchId) {
  try {
    const messages = await conversations.messages(folder, branchId);
    unreadHistories.delete(historyKey(folder));
    return messages;
  } catch (error) {
    unreadHistories.add(historyKey(folder));
    throw new Error(`L’historique de ce projet est illisible : ${error instanceof Error ? error.message : String(error)} Rien n’a été modifié ; corrige ou libère le fichier, puis rouvre le projet.`);
  }
}
function refuseUnreadHistory(folder) {
  if (unreadHistories.has(historyKey(folder))) throw new Error(HISTORY_UNREAD);
}

/** Dates `folder` as used now in the folder history (a send, a compaction): the retention reads that date. In the
 * background, its failure logged. */
function touchFolder(folder) {
  const write = folders.touch(folder).catch(error => console.warn(`[historique des dossiers] date d’utilisation de ${folder} non enregistrée : ${error instanceof Error ? error.message : error}`));
  folderTouches.add(write);
  void write.then(() => folderTouches.delete(write));
  track(write, 'date d’utilisation du projet');
}
// The folder-history writes of touchFolder still running: a move of the data home waits for them (folders.json moves).
const folderTouches = new Set();

async function runCompaction(compactionId, folder, branchId, before, { provider, model, cloud }) {
  const post = message => parentPort.postMessage({ type: 'event', event: 'agent', runId: compactionId, ...message });
  touchFolder(folder);
  let outcome;
  let log = null;
  const startedAt = Date.now();
  try {
    // max_tokens is a global setting only (core/settings.mts), so the global config is the whole answer here.
    const { signal } = active.get(compactionId).controller;
    const window = await windowFor(provider, (await settings.global()).max_tokens, { signal });
    postModelStatus(model, folder, compactionId, cloud);
    // Each pass is said to the screen (« Compression : passe 2 / 5 ») and written to the turn log (figures only).
    log = turnLog.begin({ runId: compactionId, folder, level: (await settings.global()).turn_log, secrets: [], isProtected: () => true });
    const after = await compactMessages({ provider, messages: before, contextWindow: window, signal, onPass: (pass, passes, historyChars) => {
      if (pass === 1) log.write({ event: 'compaction', step: 'start', passes, historyChars, window });
      log.write({ event: 'compaction', step: 'pass', pass, passes });
      post({ kind: 'compact-progress', pass, passes });
    } });
    await conversations.replaceIfUnchanged(folder, branchId, before, after);
    // context_bar.py::trigger_compact parity: persist the summary itself into the project's
    // memory so it survives a later clear-history/re-compaction. Awaited (not fire-and-forget)
    // so the write is guaranteed done before the 'compacted' event is announced — safe because
    // appendCompactionSummary itself never throws (a memory-write failure never turns an
    // already-successful compaction into a reported failure).
    await appendCompactionSummary(folder, dataHome, after[0].content.slice(SUMMARY_PREFIX.length));
    outcome = { kind: 'compacted', messages: servedMessages(after) };
  } catch (error) {
    const aborted = error?.name === 'AbortError';
    outcome = { kind: 'compact-failed', message: aborted ? 'Compaction interrompue.' : error instanceof Error ? error.message : 'Erreur interne' };
  }
  log?.write({ event: 'compaction', step: 'end', ok: outcome.kind === 'compacted', durationMs: Date.now() - startedAt, ...(outcome.kind === 'compacted' ? {} : { message: outcome.message }) });
  await log?.flush();
  // Release the folder BEFORE announcing the end, so whoever reacts to the event finds it free.
  active.delete(compactionId);
  post(outcome);
}

/** Every registered tool for this folder's settings, plus its effective settings — the single source
 * of truth `runSend`'s permission checks AND the exporter's tool tags both read from, so the two can
 * never drift apart. The project's trust is evaluated here, on EVERY turn: a plugin or .mcp.json
 * added during the session (git pull, or the agent itself) is not loaded before a new approval. */
async function registerTools(folder) {
  const projectTrust = await trust.evaluate(folder);
  const effective = await settings.effective(folder, { approvedRelaxations: projectTrust.approvedRelaxations });
  const others = await nonPluginTools(folder, effective, projectTrust);
  const { tools: pluginTools, errors: pluginErrors } = await pluginToolsBeside(folder, others, projectTrust);
  for (const error of pluginErrors) console.error(`[plugin] ${error}`);
  // projectTrust too: the turn log masks the secrets of exactly the MCP servers this turn runs (ruling M6).
  return { effective, tools: [...others, ...pluginTools], projectTrust };
}

/** The MCP servers a turn in `folder` runs, in its order: the project's .mcp.json ones only once the project is
 * trusted (never started or contacted before), then the global ones. Reading the config starts nothing. */
async function mcpServersFor(folder, projectTrust) {
  const projectServers = projectTrust.contentTrusted ? await readProjectMcpConfig(folder) : [];
  return mergeServerConfigs(await mcpConfig.list(), projectServers);
}

/** The values the turn log masks for the MCP servers a turn in `folder` runs (I3). mcpServersFor expands the project's
 * `${VAR}` placeholders, after which mcpSecretValues can no longer tell a `${VAR}` in an argument or a url: the project
 * entries as written (expandEnv: false) are added, and their placeholders are expanded there, from this env. */
async function mcpSecretsFor(folder, projectTrust) {
  const asWritten = projectTrust.contentTrusted ? await readProjectMcpConfig(folder, { expandEnv: false }) : [];
  return mcpSecretValues([...await mcpServersFor(folder, projectTrust), ...asWritten]);
}

/** Ends every kept MCP session that no folder would run any more: the configuration and the trust are read now, not
 * remembered, so a removal, a withdrawal or a changed config (in any spelling of the folder) all land here. Whatever
 * cannot be read counts for nothing: its sessions end. A session another trusted folder still runs stays. */
async function closeMcpSessionsNoLongerConfigured() {
  if (!mcpPool) return;
  const current = new Set((await mcpConfig.list().catch(() => [])).map(mcpTargetKey));
  for (const folder of mcpPoolFolders) {
    try {
      for (const server of await mcpServersFor(folder, await trust.evaluate(folder))) current.add(mcpTargetKey(server));
    } catch { /* a folder gone or unreadable keeps nothing alive */ }
  }
  await mcpPool.closeWhere(target => !current.has(mcpTargetKey(target)));
}

/** Built-in + MCP tools for a turn: the MCP servers are started here, and only here, to discover their tools. */
async function nonPluginTools(folder, effective, projectTrust) {
  const targets = await mcpServersFor(folder, projectTrust);
  // Listed before the discovery: another folder's sweep during it must count this folder's servers.
  if (mcpPool) mcpPoolFolders.add(folder);
  const { tools: mcpDiscovered, errors: mcpErrors, servers } = await mcpTools(targets, mcpPool ? { pool: mcpPool } : {});
  await closeMcpSessionsNoLongerConfigured();
  for (const { target, tools, error } of servers) {
    const learned = tools ? { names: tools.map(tool => tool.name) } : { error };
    mcpDiscoveries.set(mcpDiscoveryKey(folder, target), learned);
    void mcpStatusCache.set(mcpDiscoveryKey(folder, target), learned);
  }
  // A broken/unreachable MCP server never blocks the turn or surfaces to the chat — same
  // server-log-only isolation agent.py's own logging.getLogger("openagentic.mcp").warning had.
  for (const error of mcpErrors) console.error(`[mcp] ${error}`);
  const builtIn = await builtInTools(folder, dataHome, effective.ignored_patterns);
  // Beside the built-in set (pinned by tool-contracts): the tools that run a long program and read its output.
  const background = [...await backgroundShellTools(folder), ...sentFileTools(folder, dataHome, effective.ignored_patterns), ...undoTools(folder, dataHome, effective.ignored_patterns), ...skillTools(folder, dataHome)];
  return [...builtIn, ...background, ...mcpToolsBeside(mcpDiscovered, [...builtIn, ...background])];
}

/** The discovered MCP tools minus any whose name is invalid or already taken — by a built-in, or
 * by an EARLIER MCP tool: two different servers (e.g. a global and a project filesystem server)
 * easily expose the same tool name, and runAgent refuses a duplicated or invalid name for the
 * WHOLE turn. First registered wins; mergeServerConfigs lists project servers first, so a project
 * server's tool wins over a global one's. Same idiom as pluginToolsBeside, logged like mcpErrors. */
function mcpToolsBeside(discovered, others, log = message => console.error(`[mcp] ${message}`)) {
  const taken = new Set(others.map(tool => tool.name));
  const kept = [];
  for (const tool of discovered) {
    if (!TOOL_NAME_PATTERN.test(tool.name)) log(`${tool.name}: nom d’outil invalide, ignoré`);
    else if (taken.has(tool.name)) log(`${tool.name}: nom déjà utilisé par un autre outil, ignoré`);
    else { taken.add(tool.name); kept.push(tool); }
  }
  return kept;
}

/** For each of `servers` (what a turn in `folder` runs, in its order), what the Outils tab shows WITHOUT starting it:
 * `tools`, the names a turn would offer from the last discovery — filtered by mcpToolsBeside against `builtIn`, exactly
 * as the turn filters them — or `error`, why that discovery failed; both null when no turn has started it. */
function rememberedMcpStatus(folder, servers, builtIn, agentSettings = null) {
  const statuses = servers.map(server => {
    const last = rememberedDiscovery(mcpDiscoveryKey(folder, server));
    return { names: last?.names ?? [], tools: last?.names ? [] : null, error: last?.error ?? null };
  });
  // Every MCP tool is an 'extension' (core/mcp-client.mts::toAgentTool): registered as such, then offered or not by
  // the agent mode exactly as runSend's offeredTools decides.
  const discovered = statuses.flatMap(status => status.names.map(name => ({ name, category: 'extension', status })));
  const registered = mcpToolsBeside(discovered, builtIn, () => {});
  for (const { name, status } of agentSettings ? offeredTools(registered, agentSettings) : registered) status.tools.push(name);
  return statuses.map(({ tools, error }) => ({ tools, error }));
}

/** The agent settings a turn runs under, from its effective settings — the same object runSend gives runAgent. */
function agentSettingsOf(effective) {
  return { mode: effective.agent_mode, permission_mode: effective.permission_mode, files_ask: effective.files_ask, shell_ask: effective.shell_ask, search_ask: effective.search_ask, reserved_tokens: effective.reserved_tokens };
}

/** The global mode, for a list shown with no readable folder settings; null (names unfiltered by mode) if unreadable. */
function globalAgentSettings() {
  return settings.global().then(agentSettingsOf, () => null);
}

/** A discovery error shown beside a project entry displayed as written: each expanded field value (command, args, url)
 * is put back as written — an expanded ${VAR} is typically a secret and never reaches the renderer. */
function errorAsWritten(error, expanded, written) {
  if (!error) return null;
  const pairs = 'url' in expanded
    ? [[expanded.url, written.url]]
    : [[expanded.command, written.command], ...expanded.args.map((arg, i) => [arg, written.args?.[i] ?? ''])];
  return pairs.reduce((text, [value, raw]) => (value && value !== raw ? text.split(value).join(raw) : text), error);
}

/** The merged server list for the Outils tab. Trusted project: merged exactly as a turn merges it
 * (placeholders expanded, so the same entries dedupe), each project entry shown as written in
 * .mcp.json — an expanded `${TOKEN}` in args or url is a secret, and those fields are displayed.
 * Untrusted project: its entries are listed (trusted: false) but take no part in the merge — a turn
 * only runs the global ones, so a colliding global entry must not be hidden. A project whose trust
 * cannot be evaluated (invalid .openagent/config.json, folder gone) is untrusted — never a reason to
 * hide the global servers. */
async function mcpServersForDisplay(folder) {
  // Every entry carries `tools` and `error` (rememberedMcpStatus): never started here, only what a turn learned.
  const global = await mcpConfig.list();
  const withStatus = (servers, statuses) => servers.map((server, i) => ({ ...server, ...statuses[i] }));
  // No active folder: no turn here, no built-in tool to collide with — the global servers as a turn without project
  // servers would offer them.
  if (!folder) return withStatus(global, rememberedMcpStatus(null, global, [], await globalAgentSettings()));
  let projectTrust = null;
  try { projectTrust = await trust.evaluate(folder); }
  catch (error) { console.error(`[trust] ${folder} : confiance non évaluable, traité comme non approuvé : ${error instanceof Error ? error.message : error}`); }
  // Built-in tools only matter here as names an MCP tool could collide with; a folder whose settings or path cannot be
  // read gets none (a turn there would fail anyway).
  // The agent mode decides what is offered: the folder's effective settings, else the global ones.
  let builtIn = [];
  let agentSettings = await globalAgentSettings();
  if (projectTrust) {
    try {
      const effective = await settings.effective(folder, { approvedRelaxations: projectTrust.approvedRelaxations });
      agentSettings = agentSettingsOf(effective);
      builtIn = await builtInTools(folder, dataHome, effective.ignored_patterns);
    } catch { /* unreadable settings or path: the global mode, no built-in names */ }
  }
  const asWritten = await readProjectMcpConfig(folder, { expandEnv: false }).catch(() => []);
  if (!projectTrust?.contentTrusted) {
    // A turn runs only the global servers; the project's are listed « non approuvé », with no status.
    return [...withStatus(global, rememberedMcpStatus(folder, global, builtIn, agentSettings)), ...asWritten.map(server => ({ ...server, trusted: false, tools: null, error: null }))];
  }
  const byId = new Map(asWritten.map(server => [server.id, server]));
  const merged = mergeServerConfigs(global, asWritten.map(server => expandServerPlaceholders(server)));
  // The status is looked up on the EXPANDED entry (what a turn runs); a project entry is shown as written.
  const statuses = rememberedMcpStatus(folder, merged, builtIn, agentSettings);
  return merged.map((server, i) => {
    if (server.scope !== 'project') return { ...server, ...statuses[i] };
    const written = byId.get(server.id) ?? server;
    return { ...written, trusted: true, tools: statuses[i].tools, error: errorAsWritten(statuses[i].error, server, written) };
  });
}

/** The project's legacy .py plugins, listed beside its .mjs while the project is not approved — relative to the
 * project, as core/project-trust.mts lists the .mjs. Listing a directory runs nothing. */
async function projectPythonListing(folder) {
  try {
    const root = await realpath(folder);
    return (await projectPythonPluginFiles(root, dataHome)).map(file => relative(root, file).split(sep).join('/'));
  } catch {
    return [];
  }
}

/** The folder's plugin tools minus any whose name `others` already uses: runAgent refuses a
 * duplicated name for the WHOLE turn, so one plugin named like a built-in would otherwise break
 * every turn. The project's own plugins only once it is trusted — not even imported before.
 * Shared by registerTools and plugin-list, so the Outils tab shows exactly what a turn gets. */
async function pluginToolsBeside(folder, others, projectTrust) {
  // A project with nothing to approve (contentStatus 'none': no plugin to run, no .mcp.json server) still has its .py
  // reported as to port — listing a folder runs nothing.
  const { tools, errors } = await loadPlugins(folder, dataHome, {
    includeProject: projectTrust.contentTrusted,
    projectPython: projectTrust.contentTrusted || projectTrust.contentStatus === 'none',
  });
  const taken = new Set(others.map(tool => tool.name));
  const kept = [];
  for (const tool of tools) {
    if (taken.has(tool.name)) errors.push(`${tool.name}: nom déjà utilisé par un autre outil, ignoré`);
    else kept.push(tool);
  }
  return { tools: kept, errors };
}

/** What the renderer is shown about a project's trust: each part's own status (the aggregate `state`
 * alone cannot say what IS applied), never a secret (env/header values masked, like every mcp-*
 * reply — their NAMES stay, so the user sees e.g. a NODE_OPTIONS before approving). */
function trustView(projectTrust) {
  const { state, changed, token, contentStatus, unreadable, relaxationStatus, inventory } = projectTrust;
  return {
    state, changed, token, contentStatus, unreadable, relaxationStatus,
    plugins: inventory.plugins, mcpServers: redactSecrets(inventory.mcpServers), relaxations: inventory.relaxations,
  };
}

/** The user just saved these project fields themselves: approve them so they apply at once. Never
 * throws — the save already succeeded, and a failed approval only leaves the relaxation pending
 * (fail-closed: not applied until the user approves the project). */
async function approveSavedFields(folder, fields) {
  try {
    await trust.approveRelaxations(folder, fields);
  } catch (error) {
    console.error(`[trust] approbation de ${Object.keys(fields).join(', ')} impossible : ${error instanceof Error ? error.message : error}`);
  }
}

const EXPORT_FORMATS = new Set(['md', 'html', 'json']);

/** Writes the conversation to `<folder>/conversation_<timestamp>.<ext>` and returns its filename —
 * never a full path: main.cjs is the only one allowed to open a file, and only by folder + a
 * filename matching exactly what this function itself generates. */
async function exportConversation(folder, branchId, format) {
  if (!EXPORT_FORMATS.has(format)) throw new Error('Format d’export invalide');
  if (!isAbsolute(folder)) throw new Error('Dossier absolu requis');
  // As FoldersService.open (core/folders.mts): a folder realpath cannot resolve is refused with the worker's own reason,
  // not Node's « ENOENT … realpath '<absolute path>' », which the export toast showed as is (parity row 14, 2026-10-05).
  let root;
  try {
    root = await realpath(folder);
  } catch {
    throw new Error('Dossier introuvable');
  }
  if (!(await lstat(root)).isDirectory()) throw new Error('Dossier introuvable');
  const messages = await conversations.messages(folder, branchId);
  const { tools } = await registerTools(folder);
  const toolCategory = new Map(tools.map(tool => [tool.name, tool.category]));
  const entries = renderEntries(messages, name => toolCategory.get(name));
  // The header names the active .gguf, read here like a turn reads it: never a provider or a model sent by the page.
  // None active, or one whose file is gone: « Aucun modèle ».
  const model = (await activeModel(settings, ggufLibrary, folder).catch(() => null))?.name ?? 'Aucun modèle';
  const provider = 'local';
  const date = new Date();
  const filename = exportFilename(format, date);
  const content =
    format === 'md' ? buildMarkdown(entries, { folder: root, model, provider, date }) :
    format === 'html' ? buildHtml(entries, { model, date }) :
    buildJson(entries);
  await writeFile(join(root, filename), content, 'utf8');
  return { filename };
}

function normalizeRole(role) {
  if (role === 'ai') return 'assistant';
  if (role === 'human') return 'user';
  return role;
}
/** R3: the Python app saved `ai`/`human`; the screen and the model request only know `assistant`/`user`. Applied
 * wherever a history is served (folder activation, branch load, a finished compaction, a turn) — never written back
 * by a read, so the file stays exactly as the Python app left it until the next real save. */
function servedMessages(messages) {
  return messages.map(message => ({ ...message, role: normalizeRole(message.role) }));
}

/** Puts `timing` on the last assistant message of `messages` at an index >= `from` (this run's own), if any. */
function withTiming(messages, from, timing) {
  for (let i = messages.length - 1; i >= from; i--) {
    if (messages[i].role === 'assistant') { messages[i] = { ...messages[i], timing }; return; }
  }
}

function lastAssistantSummary(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'assistant' && typeof messages[i].content === 'string' && messages[i].content.trim()) {
      return messages[i].content.slice(0, 100);
    }
  }
  return 'Tâche terminée';
}

/** What the model button shows while « Claude » answers: no file, no load, no placement. */
const claudeStatus = model => ({ id: 'anthropic', name: `Claude ${model.replace(/^claude-/, '')}`, missing: false, contextWindow: 200_000, loaded: false });

/** Only the test seam may point the Claude API elsewhere: the key goes nowhere else. */
const anthropicEndpoint = () => (testSeam && process.env.OPENAGENT_ANTHROPIC_ENDPOINT ? { baseURL: process.env.OPENAGENT_ANTHROPIC_ENDPOINT, maxRetries: 0 } : {});

/**
 * The model of a send or a compaction ("réveiller" the .gguf): the project's model, else the active_local_model, that
 * the worker reads itself (core/active-model.mts), never an id or a connection sent by the page. None active: NO_LOCAL_MODEL; one whose
 * file is gone: LOCAL_MODEL_MISSING — both before anything starts. The test seam answers only when no model is
 * active. The engine itself is loaded on the first request (windowFor), not here.
 */
async function turnProvider(payload) {
  // Claude chosen for this project (else in the settings): no local model is read or loaded. The key came from main.
  const chosen = await chatChoiceFor(settings, chatChoices, payload.folder);
  if (chosen.provider === 'anthropic') {
    if (!payload.anthropicKey) throw new Error(NO_ANTHROPIC_KEY);
    const provider = anthropicProvider({ apiKey: payload.anthropicKey, model: chosen.model, effort: chosen.effort, ...anthropicEndpoint() });
    return { provider, model: null, engine: null, cloud: claudeStatus(chosen.model) };
  }
  // « Modèles en ligne »: the providers of the order, each with the user's key (from main), tried one after the other
  // when a free quota is spent. A provider without a key is skipped; none left is said before anything starts.
  if (chosen.provider === 'cloud') {
    const global = await settings.global();
    const keys = payload.cloudKeys ?? {};
    const entries = [];
    for (const id of chosen.order) {
      if (id === 'anthropic') {
        if (!payload.anthropicKey) continue;
        const claudeModel = global.anthropic_model;
        entries.push({ id, name: `Claude ${claudeModel.replace(/^claude-/, '')}`, provider: anthropicProvider({ apiKey: payload.anthropicKey, model: claudeModel, effort: global.anthropic_effort, ...anthropicEndpoint() }) });
      } else if (keys[id]) {
        const modelId = id === 'google' ? global.google_model : global.openrouter_model;
        entries.push({ id, name: `${CLOUD_PROVIDERS[id].name} ${modelId}`, provider: cloudProvider({ provider: id, apiKey: keys[id], model: modelId }), ...(id === 'openrouter' ? { retries: 3 } : {}) });
      }
    }
    // The chosen local model closes the chain (unless switched off): read like a local send, never loaded to size a request.
    let local = null;
    if (global.cloud_local_fallback !== false) {
      try {
        const model = await activeModel(settings, ggufLibrary, payload.folder);
        if (model) {
          const request = await contextRequestOf(settings, payload.folder);
          const generation = { thoughtTokens: global.max_thought_tokens ?? null };
          const contextSize = await plannedContextSize(model.path, request).catch(() => null);
          local = { model, contextSize, engine: contextSize === null ? null : { path: model.path, contextSize }, provider: localProvider(model.path, request, generation) };
        }
      } catch { local = null; }
    }
    if (local) {
      entries.push({ id: 'local', name: 'modèle local', provider: local.provider, ...(local.contextSize === null ? {} : { windowHint: local.contextSize }) });
      estimateJobs.cancelAll();
    }
    if (!entries.length) throw new Error(NO_CLOUD_KEY);
    if (entries.length === 1 && local) return { provider: local.provider, model: local.model, engine: local.engine };
    const provider = providerChain(entries, (from, to) => parentPort.postMessage({ type: 'event', event: 'cloud-fallback', from: from.name, to: to.name, folder: payload.folder ?? null }));
    return { provider, model: local?.model ?? null, engine: local?.engine ?? null, cloud: { id: 'cloud', name: entries.map(e => e.name).join(' › '), missing: false, contextWindow: local?.contextSize ?? 128_000, loaded: false } };
  }
  // The project's model (else the global one) is read here, at the send: a turn keeps the model it started with.
  const model = await activeModel(settings, ggufLibrary, payload.folder);
  // The engine context comes from « Contexte des modèles locaux », read on every send: a changed setting reloads the
  // model at the next message. max_tokens is not part of it (it caps the request window only, windowFor).
  if (model) {
    const request = await contextRequestOf(settings, payload.folder);
    // « Longueur maximale de la réflexion » (Matériel), read on every send like the context; null: no cap, no budgets.
    const generation = { thoughtTokens: (await settings.global()).max_thought_tokens ?? null };
    // A turn has the machine to itself: a background estimate would compete with its load for the same memory.
    // Cancelled with no await left before the caller registers the run in `active` (after which estimate-model is
    // refused); windowFor cancels again and waits for the cancelled run to end before the load.
    // The engine load this run needs (engineTaken): the context size loadLocked will ask for, from the same request.
    // A header that cannot be read fails the run's own load the same way, before it touches the engine: such a run
    // holds nothing (null) and its error still comes as the turn's event, as before.
    const contextSize = await plannedContextSize(model.path, request).catch(() => null);
    const engine = contextSize === null ? null : { path: model.path, contextSize };
    estimateJobs.cancelAll();
    return { provider: localProvider(model.path, request, generation), model, engine };
  }
  if (testSeam && payload.testModel) return { provider: testSeam.createTestProvider(payload.testModel), model: null, engine: null };
  throw new Error(NO_LOCAL_MODEL);
}

// The one « Tester les modèles » run of this worker, if any: { id, controller }.
let cloudTest = null;
const PING = 'ping, réponds : pong';
/** Tests each model of the order with a ping (online ones first, the local one last), posting one event per step. */
async function runCloudTest(job, payload) {
  const post = patch => parentPort.postMessage({ type: 'event', event: 'cloud-test', testId: job.id, ...patch });
  try {
    const global = await settings.global();
    const chosen = await chatChoiceFor(settings, chatChoices, payload.folder);
    const order = chosen.provider === 'cloud' ? chosen.order : validOrder(global.cloud_order) ? global.cloud_order : ['anthropic', 'google', 'openrouter'];
    const keys = payload.cloudKeys ?? {};
    const steps = [];
    for (const id of order) {
      if (id === 'anthropic') {
        steps.push({ id, name: `Claude ${global.anthropic_model.replace(/^claude-/, '')}`, key: payload.anthropicKey,
          make: () => anthropicProvider({ apiKey: payload.anthropicKey, model: global.anthropic_model, effort: 'low', ...anthropicEndpoint() }) });
      } else {
        const modelId = id === 'google' ? global.google_model : global.openrouter_model;
        steps.push({ id, name: `${CLOUD_PROVIDERS[id].name} ${modelId}`, key: keys[id], make: () => cloudProvider({ provider: id, apiKey: keys[id], model: modelId }) });
      }
    }
    let localModel = null;
    try { localModel = await activeModel(settings, ggufLibrary, payload.folder); } catch { localModel = null; }
    if (localModel) {
      steps.push({ id: 'local', name: `Modèle local ${localModel.name ?? ''}`.trim(), key: 'local', local: true,
        make: async () => localProvider(localModel.path, await contextRequestOf(settings, payload.folder), { thoughtTokens: global.max_thought_tokens ?? null }) });
    }
    post({ state: 'start', total: steps.length });
    for (const step of steps) {
      if (job.controller.signal.aborted) break;
      if (!step.key) { post({ state: 'result', id: step.id, name: step.name, ok: false, skipped: true, message: 'Aucune clé enregistrée.' }); continue; }
      post({ state: 'running', id: step.id, name: step.name, ...(step.local ? { note: 'chargement du modèle…' } : {}) });
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new Error('délai dépassé')), step.local ? 300_000 : 60_000);
      job.controller.signal.addEventListener('abort', () => controller.abort(), { once: true });
      const started = Date.now();
      try {
        const provider = await step.make();
        const answer = await provider.complete({ messages: [{ role: 'user', content: PING }], signal: controller.signal, maxTokens: 256 });
        const text = String(answer.content ?? '').trim().slice(0, 120);
        post({ state: 'result', id: step.id, name: step.name, ok: text.length > 0, pong: /pong/i.test(text), ms: Date.now() - started, reply: text });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Erreur interne';
        post({ state: 'result', id: step.id, name: step.name, ok: false, quota: error?.quota === true, ms: Date.now() - started, message });
      } finally { clearTimeout(timer); }
    }
    post({ state: 'done' });
  } catch (error) {
    post({ state: 'error', message: error instanceof Error ? error.message : 'Erreur interne' });
  } finally {
    if (cloudTest === job) cloudTest = null;
  }
}

/**
 * Op estimate-model: where `modelId`'s layers (else the active model's) would go with the context it would be
 * loaded with. A cached estimate answers at once; otherwise a background job starts, the op answers its id, and the
 * job posts one 'estimate' event (done, cancelled or error). Refused during a turn or a compaction: an expected
 * refusal, so answered as a result ({ busy: true, message: ESTIMATE_BUSY }), never thrown (main logs what is thrown).
 */
const estimateBusy = () => ({ busy: true, message: ESTIMATE_BUSY, estimateId: null, estimate: null });

async function estimateModel(payload) {
  let model;
  if (payload.modelId) {
    model = (await ggufLibrary.list()).find(entry => entry.id === payload.modelId);
    if (!model) throw new Error(LOCAL_MODEL_MISSING);
  } else {
    model = await activeModel(settings, ggufLibrary, payload.folder);
    if (!model) throw new Error(NO_LOCAL_MODEL);
  }
  if (active.size > 0 || replacement) return estimateBusy();
  const contextSize = await plannedContextSize(model.path, await contextRequestOf(settings, payload.folder));
  const source = { kind: 'file', path: model.path };
  const modelId = model.id;
  const onEnd = outcome => {
    const { id: estimateId, ...rest } = outcome;
    parentPort.postMessage({ type: 'event', event: 'estimate', estimateId, modelId, ...rest });
  };
  if (!llamaCreated()) {
    // The hardware part of the key needs the Llama, still starting (item 3): the job reads its key itself, so the op
    // answers at once instead of waiting for the engine under main's 30 s IPC cap.
    if (active.size > 0) return estimateBusy();
    const { id } = estimateJobs.start(JSON.stringify(['engine-starting', source.path, contextSize]), async signal => {
      const key = await estimateKey(source, contextSize, await untilAborted(hardwareKey(), signal));
      const cached = await estimateCache.get(key);
      return cached ?? estimateAndRemember(estimateCache, key, source, { contextSize, signal });
    }, onEnd);
    return { estimateId: id, estimate: null };
  }
  const key = await estimateKey(source, contextSize, await hardwareKey());
  const cached = await estimateCache.get(key);
  if (cached) return { estimateId: null, estimate: cached };
  // Checked again after the awaits above: a turn that started meanwhile has already cancelled every job.
  if (active.size > 0) return estimateBusy();
  const { id } = estimateJobs.start(key, signal => estimateAndRemember(estimateCache, key, source, { contextSize, signal }), onEnd);
  return { estimateId: id, estimate: null };
}

// ── Perception in a turn (core/perception.mts) ─────────────────────────────────────────────────────────────────────
// The pinned program cannot read WebP: main converts it to PNG, or to JPEG when the PNG would be too large
// (image-convert.cjs); the answer's type is read from its bytes. A request { type: 'image-convert', id, base64 } goes to
// the parent, whose { type: 'image-converted', id, ok, base64?, error? } is taken before `handle` (parentPort listener
// below). Bounded: past IMAGE_CONVERT_MS, or on any refusal, the conversion has failed.
const IMAGE_CONVERT_MS = 20_000;
const IMAGE_CONVERT_FAILED = 'conversion de l’image impossible';
const pendingConversions = new Map();
function convertImage(image, signal, zone) {
  return new Promise((resolveImage, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    const id = randomUUID();
    let timer;
    const onAbort = () => settle(signal.reason);
    function settle(error, bytes) {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      pendingConversions.delete(id);
      if (error) reject(error); else resolveImage(imageFromBytes(image.name, bytes));
    }
    timer = setTimeout(() => settle(new Error(IMAGE_CONVERT_FAILED)), IMAGE_CONVERT_MS);
    signal?.addEventListener('abort', onAbort, { once: true });
    pendingConversions.set(id, answer => {
      if (answer.ok === true && typeof answer.base64 === 'string') { settle(null, Buffer.from(answer.base64, 'base64')); return; }
      // Main's own reason (image-convert.cjs: too long, too many, the app closing) goes into the image's report.
      const reason = typeof answer.error === 'string' ? answer.error.slice(0, 300).trim() : '';
      console.warn(`[perception] ${IMAGE_CONVERT_FAILED} : ${reason || 'refusée'}`);
      settle(new Error(reason || IMAGE_CONVERT_FAILED));
    });
    parentPort.postMessage({ type: 'image-convert', id, base64: image.bytes.toString('base64'), ...(zone === undefined ? {} : { zone }) });
  });
}

/** Whether a turn in `folder` may use perception (core/perception-store.mts::perceptionReadiness), from the global
 * switch and model (`config`), the project's choice, the program and the installed models. A state that cannot be
 * read — the global settings included (`config` null) — is the reason 'unreadable': the user is told the images go
 * unseen, never that perception is off when that is not known; the error itself goes to the app log. */
async function turnPerception(folder, config) {
  return perceptionReadinessOf(async () => {
    if (!config) throw new Error('réglages globaux illisibles');
    const [runtime, installed, project] = await Promise.all([perceptionRuntime.status(), perceptionStore.installed(), perceptionStore.project(folder)]);
    return {
      enabled: config.perception_enabled === true, globalModel: config.perception_model ?? '', project, runtime: runtime.state, installed,
    };
  }, error => console.warn(`[perception] état de la perception illisible : ${error instanceof Error ? error.message : error}`));
}

/** Whether a turn in `folder` may listen (core/perception-store.mts::listeningReadiness): the images' conditions, FFmpeg
 * installed and a downloaded model that can listen. Unreadable state: the reason 'unreadable', never a silent skip. */
async function turnListening(folder, config, { needsMedia = true } = {}) {
  return listeningReadinessOf(async () => {
    if (!config) throw new Error('réglages globaux illisibles');
    const [runtime, media, installed, project] = await Promise.all([perceptionRuntime.status(), mediaRuntime.status(), perceptionStore.installed(), perceptionStore.project(folder)]);
    return {
      enabled: config.perception_enabled === true, globalModel: config.perception_model ?? '', globalAudioModel: config.perception_audio_model ?? '',
      project, runtime: runtime.state, media: media.state, installed, needsMedia,
    };
  }, error => console.warn(`[perception] état de l’écoute illisible : ${error instanceof Error ? error.message : error}`));
}

/** A listening session (core/listening.mts) wired to the app: the perception server, FFmpeg, and the chat engine's lease.
 * `phase` shows the progress, `log` writes the turn log, `beforeHold` frees another session's engine before this one takes
 * it. Shared by a turn (sound and video attached, listen_to_audio) and the microphone (op transcribe-mic). */
function makeListeningSession({ model, signal, phase, log, beforeHold, starts }) {
  return new ListeningSession({
    model,
    signal,
    deps: {
      startServer: signal => {
        const start = (async () => {
          await untilAborted(Promise.all([...perceptionWrites]), signal);
          await untilAborted(estimateJobs.idle(), signal);
          const launch = await perceptionLaunch();
          if (!launch) throw new Error(NOT_READY_TEXT['no-runtime']);
          const installed = (await perceptionStore.installed()).find(entry => entry.id === model.id);
          if (!installed) throw new Error(LISTENING_NOT_READY_TEXT['audio-model-missing']);
          const paths = perceptionFilePaths(model, installed);
          const server = await PerceptionServer.start({
            launch, model: paths.model, mmproj: paths.mmproj, imageTokens: model.imageTokens,
            recordFile: serverRecordFile(PERCEPTION_SERVERS_DIR), onLog: line => log({ event: 'perception-server', line }),
          }, signal);
          if (signal.aborted) { await server.stop(); throw signal.reason; }
          return server;
        })();
        const settled = start.then(() => undefined, () => undefined);
        starts.add(settled);
        void settled.then(() => starts.delete(settled));
        return start;
      },
      extract: async (file, range, signal) => {
        const programs = await mediaPrograms();
        if (!programs) throw new Error(LISTENING_NOT_READY_TEXT['no-media-runtime']);
        return extractPcm(file, range, programs.ffmpeg, signal);
      },
      duration: async (file, signal) => {
        const programs = await mediaPrograms();
        if (!programs) throw new Error(LISTENING_NOT_READY_TEXT['no-media-runtime']);
        return probeDuration(file, programs.ffprobe, signal);
      },
      chatLoaded: () => warmModelPath() !== null,
      hold: async signal => {
        // Another session (the images') may hold the engine: it gives it back first (never two reservations at once).
        await beforeHold?.();
        estimateJobs.cancelAll();
        await untilAborted(estimateJobs.idle(), signal);
        return holdFreedEngine(signal);
      },
      phase,
      log: event => log({ event: 'listening', model: model.id, ...event }),
      now: () => Date.now(),
    },
  });
}

/** The microphone's recording (a 16 kHz mono 16-bit WAV from the page) as text. Nothing is written: the sound stays in memory,
 * no turn log is opened. A turn or a compaction running holds the engine, so the microphone waits for none and refuses
 * instead; the text goes into the page's input, never sent. */
const MIC_BUSY = 'Un message est en cours : attends sa fin avant d’utiliser le micro.';
let micRun = null;
async function transcribeMic(payload) {
  const bytes = payload?.wav;
  if (!(bytes instanceof Uint8Array)) throw new Error(BAD_WAV);
  const pcm = pcmFromWav(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  if (micRun) throw new Error('Une transcription du micro est déjà en cours.');
  if (active.size > 0 || pendingSends > 0) throw new Error(MIC_BUSY);
  const config = await settings.global().catch(fallbackWith('réglages illisibles (micro)', null));
  const hearing = await turnListening(String(payload.folder ?? ''), config, { needsMedia: false });
  if (!hearing.ready) throw new Error(LISTENING_NOT_READY_TEXT[hearing.reason] ?? hearing.reason);
  const controller = new AbortController();
  micRun = controller;
  const starts = new Set();
  const session = makeListeningSession({ model: hearing.model, signal: controller.signal, phase: () => {}, log: () => {}, starts });
  try {
    return { text: await session.transcribePcm(pcm, '') };
  } finally {
    micRun = null;
    await session.close();
    await Promise.all([...starts]);
  }
}

/** FFmpeg's and ffprobe's programs, as audio-extract.mts runs them: the installed ones, or under the test seam the fake
 * script run by this Node. null when FFmpeg is not installed. */
async function mediaPrograms() {
  const launch = await mediaRuntime.launch();
  const probe = await mediaRuntime.probePath();
  if (!launch || !probe) return null;
  const script = testPerception?.ffmpegScript;
  return script
    ? { ffmpeg: { command: process.execPath, prefixArgs: [script] }, ffprobe: { command: process.execPath, prefixArgs: [script] } }
    : { ffmpeg: { command: launch.command }, ffprobe: { command: probe } };
}

/** The sounds and videos of a conversation's user messages, newest last: what `listen_to_audio` may name. */
function conversationMedia(messages, name) {
  const found = messages.flatMap(message => (message.role === 'user' && Array.isArray(message.attachments)
    ? message.attachments.filter(file => file.content_type === 'media' && file.name === name).map(file => file.content)
    : []));
  return found.at(-1) ?? null;
}

/** The images of a conversation's user messages, oldest first: what `look_at_image` may name. */
function conversationImages(messages) {
  return messages.flatMap(message => (message.role === 'user' && Array.isArray(message.attachments)
    ? message.attachments.filter(file => file.content_type === 'image').map(file => imageFromDataUri(file.name, file.content))
    : []));
}

/** Runs one agent turn to completion, streaming events to the renderer via parentPort. */
async function runSend(runId, folder, branchId, text, keep, attachments, { provider, model, engine, cloud }) {
  const controller = new AbortController();
  const accumulated = [];
  // `seq` numbers the run's events: a page that re-attaches (op folder-runs) skips those its snapshot already holds.
  // `posted`: every message event sent to the page, in order (the agent's, then the closing ones of a stop or an error).
  // `liveTools`: the tools started and not answered yet ({ tool, category } by call id), as the page's cards show them.
  let seq = 0;
  const posted = [];
  const liveTools = new Map();
  const post = message => {
    if (message.kind === 'message') {
      posted.push(message.message);
      if (message.message.role === 'tool') liveTools.delete(message.message.tool_call_id);
    }
    parentPort.postMessage({ type: 'event', event: 'agent', runId, seq: ++seq, ...message });
  };
  const startedAt = Date.now();
  // The turn's figures (core/turn-clock.mts), joined to done, to stopped and to the saved reply.
  const clock = new TurnClock(startedAt);
  // The turn log (core/turn-log.mts). Its secrets and protected paths are known once registerTools has returned:
  // the lines before that wait in `pendingLog` (openLog writes them through the logger), and nothing is logged
  // after the `end` line.
  const pendingLog = [];
  let logger = null;
  let logClosed = false;
  const log = event => {
    if (logClosed) return;
    if (logger) logger.write(event); else pendingLog.push(event);
  };
  const openLog = (level, secrets, isProtected) => {
    logger = turnLog.begin({ runId, folder, level, secrets: secrets.filter(Boolean), isProtected });
    for (const event of pendingLog.splice(0)) logger.write(event);
  };
  // The level and hf_token, read once. Unreadable settings log nothing (`off`): the token to mask is not known.
  let logLevel = 'off';
  let hfToken = '';
  log({ event: 'turn-start', model: model?.name ?? null, text, attachments: attachments.length, ...(keep === undefined ? {} : { keep }) });
  // The phase the page shows while the turn runs. A post equal to the last one (same phase, progress and tool) is
  // skipped, and after « stopping » none is posted: the stop op posts it through the run's entry (ruling M7), so its
  // line is logged here too.
  let lastPhase = '';
  let stopping = false;
  // The phase shown now and since when, for each phase line's `previous` and `previousMs`.
  let shownPhase = null;
  let shownSince = 0;
  // The last phase posted, as the page shows it (with its progress, tool and attempt): what a re-attach redraws.
  let postedPhase = null;
  // The last load progress logged, as [attempt, tens of percent]: the page gets every percent, the turn log one line
  // per 10 % (about 100 lines per load before).
  let loggedProgress = null;
  const phase = (name, extra = {}) => {
    if (stopping) return;
    const key = JSON.stringify([name, extra.progress ?? null, extra.tool ?? null, extra.attempt ?? null, extra.index ?? null, extra.count ?? null]);
    if (key === lastPhase) return;
    lastPhase = key;
    if (name === 'stopping') stopping = true;
    post({ kind: 'phase', phase: name, ...extra });
    postedPhase = { phase: name, ...extra };
    // A new phase closes the one shown (previousMs, its duration); a progress or another tool in the same phase does not.
    const now = Date.now();
    const changed = name !== shownPhase;
    if ((name === 'loading' || name === 'chat-reloading') && extra.progress !== undefined) {
      const step = JSON.stringify([extra.attempt ?? null, Math.floor(extra.progress / 10)]);
      if (!changed && step === loggedProgress) return;
      loggedProgress = step;
      extra = { ...extra, progress: Math.floor(extra.progress / 10) * 10 };
    }
    log({ event: 'phase', phase: name, previous: shownPhase, previousMs: changed && shownPhase !== null ? now - shownSince : null, ...extra });
    if (changed) { shownPhase = name; shownSince = now; }
  };
  // stopRequestedAt: when the user asked to stop (the stop op), for the stop latency. `engine`: the load this run holds
  // until it leaves `active` (engineTaken); reached with no await since the send's check.
  active.set(runId, { controller, folder, kind: 'send', post, phase, stopRequestedAt: null, engine });
  // Wraps a terminal post (done/stopped/error) with a longRunning flag once the turn has taken
  // at least LONG_RUN_MS — main.cjs raises a native notification only when this is set.
  const finish = (kind, extra = {}) => {
    const durationMs = Date.now() - startedAt;
    post({ kind, ...extra, ...(durationMs >= LONG_RUN_MS ? { longRunning: true, durationMs } : {}) });
  };
  let collected = [];
  // Crash safety: the file is also written while the turn runs (the user's message first, then after each message
  // of the agent), so an app crash loses at most the last step. Writes are chained (never two at once); a failed
  // checkpoint is ignored, the final save of the turn still reports its own failure. A call still waiting for its
  // result is closed in the checkpoint only, never in `accumulated`.
  let checkpointChain = Promise.resolve();
  const checkpoint = () => {
    if (!collected.length) return;
    checkpointChain = checkpointChain.then(() => {
      const { messages } = closeDanglingCalls(accumulated, 'Interrompu : l’application s’est arrêtée avant la fin de ce tour');
      return conversations.save(folder, branchId, [...collected, ...messages]);
    }).catch(() => { /* the end of the turn saves again */ });
  };
  // Tracks the assistant text currently streaming in, so a Stop mid-delta (before
  // agent.mts ever emits the completed 'message') still has something to persist and
  // show — cleared once that turn's real 'message' event lands. Declared here (not
  // inside the try block) so the catch block below can actually see it.
  let partialText = '';
  // The reasoning streamed beside it (thinking events), kept with the partial reply on a stop.
  let partialReasoning = '';
  // For the turn log: the model call in progress (agent `turn` step), each tool call's name and arguments (from the
  // assistant message that made it) and when it started (its tool-start; none for a refused or invalid call).
  let step = 0;
  const calls = new Map();
  const toolStarts = new Map();
  const logTool = (message, ok) => {
    const content = typeof message.content === 'string' ? message.content : '';
    const call = calls.get(message.tool_call_id);
    const startedAt = toolStarts.get(message.tool_call_id);
    log({
      event: 'tool', tool: message.name ?? call?.name ?? '', ...(message.category ? { category: message.category } : {}),
      arguments: call ? call.arguments : null, ...(startedAt === undefined ? {} : { durationMs: Date.now() - startedAt }),
      ok: ok ?? !content.startsWith('Erreur : '), result: content,
    });
  };
  // The `end` line closes the log, and the terminal event is posted only once it is on disk (flush never rejects).
  const endLog = async event => {
    log(event);
    logClosed = true;
    await logger?.flush();
  };
  // A real load (none for a warm engine) shows « loading », its progress in whole percents. Once the run is
  // aborted, the load going on natively behind the stop reports nothing more; a load that fails or is stopped never
  // calls 'end', so the turn has no loadMs, and its terminal event closes the phase (ruling T2-m5).
  // A second load of the same turn (fewer layers, or the processor: core/local-engine.mts) is labelled by its
  // `attempt`, so its progress never silently restarts at 0.
  let attempt;
  // The load's stages and the model's architecture, from its `end` (none for a warm engine): logged on model-ready.
  let loadFigures = null;
  // The turn's perception session (core/perception.mts), when perception is ready for this folder; closed in `finally`.
  let session = null;
  // The turn's listening session (core/listening.mts): the sound and video of the message, and `listen_to_audio`.
  let listening = null;
  // The perception servers being started for this turn: the turn ends only once each has settled (a stopped start has
  // killed its process by then).
  const perceptionStarts = new Set();
  // A load once the perception took the chat model's place in memory is the chat model coming back: « chat-reloading ».
  const loadPhase = () => (session?.swapped ? 'chat-reloading' : 'loading');
  // The perception server stopped, the engine given back and every start settled. Idempotent: called before the
  // terminal event (a Stop then finds no process and no server record left) and again in `finally`, whatever ended the
  // turn. Only once the turn's awaited work has ended: no two session calls ever run at once.
  const endPerception = async () => {
    for (const open of [session, listening]) {
      if (open) await open.close().catch(error => console.warn(`[perception] arrêt du serveur de perception : ${error instanceof Error ? error.message : error}`));
    }
    await Promise.all([...perceptionStarts]);
  };
  // The engine given back by whichever of the two sessions holds it: both may not hold it at once (the second would wait
  // for the first, which only gives it back when the chat model writes).
  const yieldEngine = async () => {
    if (session) await session.beforeChatWrites();
    if (listening) await listening.beforeChatWrites();
  };
  const onLoad = event => {
    if (controller.signal.aborted) return;
    if (event.kind === 'start') { attempt = undefined; clock.loadStart(); phase(loadPhase()); }
    if (event.kind === 'retry') { attempt = event.mode; phase(loadPhase(), { attempt, progress: 0 }); }
    if (event.kind === 'progress') phase(loadPhase(), { ...(attempt ? { attempt } : {}), progress: Math.min(100, Math.max(0, Math.floor(event.progress * 100))) });
    if (event.kind === 'end') { clock.loadEnd(); loadFigures = { stages: event.stages, architecture: event.architecture }; }
  };
  // What a page that lost this run (another folder opened meanwhile) needs to show it again (op folder-runs): the
  // conversation as the screen holds it (history, the user message, every message posted since, closing ones
  // included), the text and the reasoning streaming, the tools running, the phase, a stop in progress and the permission request waiting, with
  // the `seq` of the last event this covers. `messages` is null until the turn is assembled (« preparing »).
  active.get(runId).view = () => {
    const waiting = [...pendingPermissions.values()].find(pending => pending.runId === runId);
    return {
      kind: 'send', runId, branchId, keep, text, attachments, startedAt, seq,
      messages: collected.length ? [...collected, ...posted] : null,
      runStartIndex: collected.length || null,
      streamingText: partialText, streamingReasoning: partialReasoning,
      liveTools: [...liveTools].map(([id, tool]) => ({ id, ...tool })),
      phase: postedPhase, stopping,
      pendingPermission: waiting ? waiting.request : null,
      pendingQuestion: [...pendingQuestions.values()].find(pending => pending.runId === runId)?.request ?? null,
    };
  };
  // The project is in use: the retention (core/cleanup.mts) must not take it for abandoned (C2). Never awaited by
  // the turn; a failure is logged.
  touchFolder(folder);
  try {
    phase('preparing');
    const globalConfig = await settings.global().catch(fallbackWith('réglages illisibles (début de tour)', null));
    if (globalConfig) {
      logLevel = globalConfig.turn_log;
      hfToken = hfTokenInMemory || (typeof globalConfig.hf_token === 'string' ? globalConfig.hf_token : '');
    }
    // The page already shows the user message (send-started), so the turn is assembled FIRST: from here on, any
    // failure (tools, instructions, the model) saves history + this message, and the file stays aligned with the
    // screen — edit and regenerate cut both at the same index. Only an unreadable conversation file stops here,
    // with nothing to save.
    const saved = await untilAborted(conversations.messages(folder, branchId), controller.signal);
    const history = servedMessages(keep === undefined ? saved : saved.slice(0, keep));
    // The files are also saved in the project (core/attachment-files.mts), so the model can open or send them back:
    // each attachment gets its `path`, told to the model and kept in the saved message.
    attachments = await untilAborted(saveAttachments(folder, attachments), controller.signal);
    // What was typed stays in `content`; the files ride beside it and are expanded only when the model is called.
    collected = [...history, { role: 'user', content: text, ...(attachments.length ? { attachments } : {}) }];
    checkpoint();
    // A stop during « preparing » is not held up by the tools or the instructions (M-c): each wait is cut short.
    const registered = await untilAborted(registerTools(folder), controller.signal);
    const { effective, projectTrust } = registered;
    let { tools } = registered;
    // The turn log masks hf_token and the secrets of the MCP servers this turn runs, and never logs a file tool's
    // arguments and result on a sensitive or protected path — tested as the file tools test it, relative to the project.
    const protectedRel = protectedPathMatcher(effective.ignored_patterns);
    openLog(logLevel, [hfToken, hfToken.trim(), ...await mcpSecretsFor(folder, projectTrust)],
      path => isSensitiveFile(path) || protectedRel(relative(folder, resolve(folder, path))));
    // Perception (core/perception.mts). The message's images are analysed by the local perception model before the chat
    // model answers, and `look_at_image` lets it ask again. Ruling R1: while this turn's session holds the engine exclusive (the
    // chat model unloaded), nothing here may take the engine's shared gate before session.beforeChatWrites() — it is
    // awaited before windowFor, before every complete (`chatProvider`) and before a permission request waits for the user.
    const images = attachments.filter(file => file.content_type === 'image');
    const readiness = await untilAborted(turnPerception(folder, globalConfig), controller.signal);
    // Every image of the message, in attachment order: a report's source.index is its place among them. A report kept
    // from the message being regenerated (same text, same bytes, ok) is not made again — of the same perception model
    // when one runs this turn; of any model when none can (switched off, model removed): a regenerate never loses it.
    const allImages = images.map(file => imageFromDataUri(file.name, file.content));
    const previous = keep === undefined || saved[keep] === undefined ? undefined : servedMessages([saved[keep]])[0];
    const reusable = images.length ? reusableReports(previous, text, allImages, readiness?.ready ? readiness.model.id : null) : [];
    const kept = reusable.filter(Boolean);
    if (readiness && !readiness.ready && kept.length < images.length) {
      const reason = readiness.reason;
      post({ kind: 'perception-unavailable', reason, text: NOT_READY_TEXT[reason] });
      log({ event: 'perception-unavailable', reason, text: NOT_READY_TEXT[reason] });
    }
    if (readiness?.ready) {
      const perceptionModel = readiness.model;
      session = new PerceptionSession({
        model: perceptionModel,
        signal: controller.signal,
        deps: {
          startServer: signal => {
            const start = (async () => {
              // An uninstall or a model removal that began before this turn ends first; then both must still be there.
              await untilAborted(Promise.all([...perceptionWrites]), signal);
              // A cancelled estimate may still be inside the engine: the perception load waits for it.
              await untilAborted(estimateJobs.idle(), signal);
              const launch = await perceptionLaunch();
              if (!launch) throw new Error(NOT_READY_TEXT['no-runtime']);
              const installed = (await perceptionStore.installed()).find(entry => entry.id === perceptionModel.id);
              if (!installed) throw new Error(NOT_READY_TEXT['model-missing']);
              const paths = perceptionFilePaths(perceptionModel, installed);
              const server = await PerceptionServer.start({
                launch, model: paths.model, mmproj: paths.mmproj, imageTokens: perceptionModel.imageTokens,
                // Its own record file: another folder's server, running at the same time, keeps its own.
                recordFile: serverRecordFile(PERCEPTION_SERVERS_DIR), onLog: line => log({ event: 'perception-server', line }),
              }, signal);
              // Started just as the turn stopped: stopped here, so that this start settles with no process left.
              if (signal.aborted) { await server.stop(); throw signal.reason; }
              return server;
            })();
            const settled = start.then(() => undefined, () => undefined);
            perceptionStarts.add(settled);
            void settled.then(() => perceptionStarts.delete(settled));
            return start;
          },
          chatLoaded: () => warmModelPath() !== null,
          memory: async () => {
            const hardware = await readHardware();
            return { vramFree: hardware.vram?.free ?? null, ramFree: hardware.ram.free };
          },
          holdFreedEngine: async signal => {
            // The listening session may hold the engine: it gives it back first.
            if (listening) await listening.beforeChatWrites();
            // A cancelled estimate still running natively must end before the engine is freed for another model.
            estimateJobs.cancelAll();
            await untilAborted(estimateJobs.idle(), signal);
            return holdFreedEngine(signal);
          },
          convert: convertImage,
          phase: (name, extra) => phase(name, extra ?? {}),
          log: event => log({ event: 'perception', model: perceptionModel.id, ...event }),
          now: () => Date.now(),
        },
      });
      // The built-in `look_at_image` replaces any extension tool of that name (an MCP server's, a plugin's).
      for (const tool of tools) if (tool.name === 'look_at_image') console.warn('[perception] outil look_at_image de l’extension ignoré : la perception intégrée le remplace');
      tools = [...tools.filter(tool => tool.name !== 'look_at_image'), voirTool({
        session: () => session, folder, ignoredPatterns: effective.ignored_patterns,
        attachedImages: () => conversationImages(collected), context: () => contextExcerpt(collected, text),
      })];
      // `look_at_video` (core/video-frames.mts): a few pictures of a video, each looked at by the same perception session.
      for (const tool of tools) if (tool.name === 'look_at_video') console.warn('[perception] outil look_at_video de l’extension ignoré : la perception intégrée le remplace');
      tools = [...tools.filter(tool => tool.name !== 'look_at_video'), videoTool({
        session: () => session, folder, ignoredPatterns: effective.ignored_patterns,
        attachedMedia: name => conversationMedia(collected, name), context: () => contextExcerpt(collected, text),
        duration: async (file, signal) => {
          const programs = await mediaPrograms();
          if (!programs) throw new Error(LISTENING_NOT_READY_TEXT['no-media-runtime']);
          return probeDuration(file, programs.ffprobe, signal);
        },
        frame: async (file, at, signal) => {
          const programs = await mediaPrograms();
          if (!programs) throw new Error(LISTENING_NOT_READY_TEXT['no-media-runtime']);
          return extractFrame(file, at, programs.ffmpeg, signal);
        },
      })];
    }
    // Listening (core/listening.mts): the sound and video attached to the message are transcribed before the chat model
    // answers, and `listen_to_audio` lets it ask again. Same ruling R1 as the images: the engine is given back before the
    // chat model writes, a permission request waits, or the images' session starts.
    const medias = attachments.filter(file => file.content_type === 'media');
    const hearing = await untilAborted(turnListening(folder, globalConfig), controller.signal);
    const heardBefore = media => reportForMedia(previous?.perception, media.content);
    const regenerated = previous?.role === 'user' && previous.content === text;
    const keptListening = medias.map(file => (regenerated ? heardBefore(file) : null)).filter(report => report?.status === 'ok');
    if (!hearing.ready && medias.length && keptListening.length < medias.length) {
      const reason = hearing.reason;
      post({ kind: 'perception-unavailable', reason, text: LISTENING_NOT_READY_TEXT[reason] });
      log({ event: 'perception-unavailable', reason, text: LISTENING_NOT_READY_TEXT[reason] });
    }
    if (hearing.ready) {
      const listeningModel = hearing.model;
      listening = makeListeningSession({
        model: listeningModel, signal: controller.signal, log, starts: perceptionStarts,
        phase: (name, extra) => phase(name, extra ?? {}),
        beforeHold: () => (session ? session.beforeChatWrites() : undefined),
      });
      for (const tool of tools) if (tool.name === 'listen_to_audio') console.warn('[perception] outil listen_to_audio de l’extension ignoré : l’écoute intégrée le remplace');
      tools = [...tools.filter(tool => tool.name !== 'listen_to_audio'), listenTool({
        session: () => listening, folder, ignoredPatterns: effective.ignored_patterns,
        attachedMedia: name => conversationMedia(collected, name), context: () => contextExcerpt(collected, text),
      })];
    }
    // The agent can put questions to the user (choices and « Autre »); the page answers through op question-answer. The
    // run's tools are listed here, after the extensions: a plugin or an MCP tool of that name does not shadow it.
    tools = [...tools.filter(tool => tool.name !== 'ask_questions'), askQuestionsTool((questions, signal) => new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const requestId = randomUUID();
      const request = { requestId, questions };
      pendingQuestions.set(requestId, { resolve, folder, runId, request });
      signal.addEventListener('abort', () => { pendingQuestions.delete(requestId); reject(signal.reason); }, { once: true });
      post({ kind: 'question-request', folder, ...request });
    }))];
    // P-014 (idea 63): `run_agent` offers the sub-agents of the enabled Claude plugins. Its model context is set just before runAgent.
    let subAgentContext = null;
    const pluginAgents = await enabledAgents(claudeHome, globalConfig?.claude_plugins ?? []).catch(() => []);
    // The built-in `general` agent is always there (Claude's Task/Agent); `todo_write` is the task list (Claude's TodoWrite).
    tools = [...tools.filter(tool => tool.name !== 'run_agent' && tool.name !== 'todo_write'), ...agentTools([GENERIC_AGENT, ...pluginAgents], () => subAgentContext), ...todoTools()];
    const toolCategory = new Map(tools.map(tool => [tool.name, tool.category]));
    const agentSettings = agentSettingsOf(effective);
    // The prompt names exactly the tools offered this turn, adds the mode's instruction and, under
    // Windows, how run_command's shell behaves (core/system-prompt.mts).
    const offered = offeredTools(tools, agentSettings).map(tool => tool.name);
    controller.signal.throwIfAborted();
    const { instructions, warnings: contextWarnings } = await untilAborted(buildInstructions({ folder, home: dataHome, base: basePrompt({ tools: offered, mode: agentSettings.mode, platform: process.platform }) }), controller.signal);
    // What the persistent context could not take (a file not loaded, an invalid learnings line, a truncation): said in
    // the turn (C9), the reply would otherwise ignore it without a word.
    for (const warning of contextWarnings) {
      const notice = `Contexte persistant : ${warning}.`;
      log({ event: 'notice', text: notice });
      post({ kind: 'notice', text: notice });
    }
    const emit = event => {
      const { type: kind, ...rest } = event;
      // A generation's figures feed the clock only, and never end anything: pieces may still follow (ruling T2-m4).
      if (kind === 'stats') {
        clock.stats(rest);
        log({
          event: 'generation', step, inputTokens: rest.inputTokens, outputTokens: rest.outputTokens, generationMs: rest.generationMs,
          ...(rest.promptMs === undefined ? {} : { promptMs: rest.promptMs }), ...(rest.reuse ? { reuse: rest.reuse } : {}),
          ...(rest.generationId ? { generationId: rest.generationId } : {}),
        });
        return;
      }
      if (kind === 'turn') { step = rest.step; phase('reading'); clock.readStart(); }
      if (kind === 'thinking' && rest.movedBack) {
        // `movedBack`: the template opened <think> but no </think> came — what was streamed as reasoning was the
        // answer (core/reasoning-split.mts, startInThought).
        clock.chunk('movedBack');
        partialReasoning = '';
        partialText += rest.text;
        phase('writing');
      } else if (kind === 'thinking') {
        // `moved`: what was streamed as the answer was reasoning (a bare </think>, core/reasoning-split.mts).
        clock.chunk(rest.moved ? 'moved' : 'thought');
        if (rest.moved) partialText = '';
        partialReasoning += rest.text;
        phase('thinking');
      }
      // An empty delta (a provider's empty content) is no word of the answer yet.
      if (kind === 'delta' && rest.text) {
        clock.chunk('text');
        partialText += rest.text;
        phase('writing');
      }
      if (kind === 'tool-start') {
        toolStarts.set(rest.id, Date.now());
        liveTools.set(rest.id, { tool: rest.tool, ...(toolCategory.has(rest.tool) ? { category: toolCategory.get(rest.tool) } : {}) });
        phase('tool', { tool: rest.tool });
      }
      if (kind === 'message') {
        accumulated.push(rest.message);
        checkpoint();
        if (rest.message.role === 'assistant') {
          partialText = ''; partialReasoning = '';
          const { content, reasoning, tool_calls: toolCalls = [] } = rest.message;
          for (const call of toolCalls) {
            let args = call.function?.arguments;
            try { args = JSON.parse(args); } catch { /* kept as the model wrote it */ }
            calls.set(call.id, { name: call.function?.name, arguments: args });
          }
          log({ event: 'reply', step, ...(reasoning ? { reasoning } : {}), text: typeof content === 'string' ? content : '', toolCalls: toolCalls.length });
        }
        if (rest.message.role === 'tool') logTool(rest.message);
      }
      const enriched = { kind, ...rest };
      if (kind === 'tool-start') enriched.category = toolCategory.get(rest.tool);
      post(enriched);
    };
    const confirm = async (request, signal) => {
      if (sessionAllowed.has(allowKey(folder, request.tool))) return true;
      // The user may take a while: a `voir` of this step must not keep other folders' generations waiting meanwhile.
      await yieldEngine();
      return askUser(request, signal);
    };
    const askUser = (request, signal) => new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const requestId = randomUUID();
      // `request`: what the page's banner shows, kept for a page that re-attaches to this run (op folder-runs).
      const shown = { requestId, tool: request.tool, category: toolCategory.get(request.tool), arguments: request.arguments };
      pendingPermissions.set(requestId, { resolve, folder, tool: request.tool, runId, request: shown });
      signal.addEventListener('abort', () => { pendingPermissions.delete(requestId); reject(signal.reason); }, { once: true });
      // `folder`: a page showing another folder says which one waits (Sidebar, state/waiting-permissions.ts).
      post({ kind: 'permission-request', folder, ...shown });
    });
    // P-010 idea 35: the user's hooks (core/hooks.mts), read at the first tool call of the turn. A project's own hooks file runs
    // only once the user approved that exact file (the permission banner shows every command); a refusal skips it for this turn.
    let hookList = null;
    const loadHooks = async signal => {
      const global = await settings.global().catch(() => ({}));
      if (global.hooks_enabled === false) return [];
      const hooks = [];
      for (const file of await loadHookFiles(dataHome, folder)) {
        if (file.error || !file.hooks.length) continue;
        if (file.scope === 'projet' && !(await isHooksFileApproved(dataHome, folder, file.fingerprint))) {
          let approved = false;
          // askUser, not confirm: « Toujours (cette session) » must never approve a hooks file that changed afterwards.
          try { approved = await askUser({ tool: 'crochets-du-projet', arguments: { fichier: file.file, commandes: file.hooks.map(hook => `${hook.tool} → ${hook.command}`) } }, signal); }
          catch (error) { if (signal.aborted) throw error; }
          if (!approved) continue;
          await approveHooksFile(dataHome, folder, file.fingerprint).catch(() => {});
        }
        hooks.push(...file.hooks);
      }
      return hooks;
    };
    // P-014 (idea 64): a Claude plugin's hooks, for the plugins the user turned on and accepted. The banner shows every command of a
    // plugin that is not accepted yet; a refusal skips it for this turn. It can only restrict or add context, never grant.
    let pluginHooks = null;
    const loadPluginHost = async signal => {
      const global = await settings.global().catch(() => ({}));
      if (global.hooks_enabled === false) return null;
      const loaded = await loadPluginHooks(dataHome, claudeHome, Array.isArray(global.claude_plugins) ? global.claude_plugins : []);
      for (const error of loaded.errors) console.error(`[crochets de plugin] ${error}`);
      for (const plugin of loaded.untrusted) {
        let approved = false;
        try { approved = await askUser({ tool: 'crochets-du-projet', arguments: { fichier: `plugin ${plugin.id}`, commandes: plugin.commands } }, signal); }
        catch (error) { if (signal.aborted) throw error; }
        if (!approved) continue;
        await trustPlugin(dataHome, plugin.id, plugin.fingerprint).catch(() => {});
      }
      // Accepted just now: read again so the new plugins are part of the host.
      return pluginHookHost(loaded.untrusted.length ? await loadPluginHooks(dataHome, claudeHome, loaded.plugins.map(p => p.id).concat(loaded.untrusted.map(p => p.id))) : loaded, folder, dataHome);
    };
    const pluginHost = async signal => (pluginHooks ??= { host: await loadPluginHost(signal) }).host;
    const offeredNames = () => tools.map(tool => tool.name);
    const beforeTool = async (call, signal) => {
      hookList ??= await loadHooks(signal);
      const own = hookList.length ? await runBeforeToolHooks(hookList, { folder, ...call }, signal) : { warnings: [] };
      if (own.block) return own;
      const host = await pluginHost(signal);
      if (!host) return own;
      const theirs = await host.before(call, offeredNames(), signal);
      return { ...(theirs.block ? { block: theirs.block } : {}), warnings: [...own.warnings, ...theirs.warnings] };
    };
    const afterTool = async (call, signal) => {
      const host = await pluginHost(signal);
      return host ? host.after(call, offeredNames(), signal) : { context: [], warnings: [] };
    };
    let messageReports = [];
    if (session && images.length) {
      // Awaited as it is, never cut short: the session is closed (finally) only once the analysis has ended.
      messageReports = await session.analyzeAll(allImages, perceptionQuestion(text), contextExcerpt(history, text), reusable);
    } else if (kept.length) {
      // No session: the saved reports stay on the message (each by its index), an image without one goes as before.
      messageReports = kept;
    }
    // The images' session gives the engine back before the listening one takes it (never two reservations at once).
    if (listening && medias.length) {
      if (session) await session.beforeChatWrites();
      for (const file of medias) {
        const again = regenerated ? heardBefore(file) : null;
        if (again?.status === 'ok') { messageReports = [...messageReports, again]; continue; }
        const report = await listening.transcribeFile({ file: file.content, start: 0, context: contextExcerpt(history, text) });
        messageReports = [...messageReports, report];
      }
    } else if (keptListening.length) {
      messageReports = [...messageReports, ...keptListening];
    }
    if (messageReports.length) {
      collected[collected.length - 1] = { ...collected.at(-1), perception: messageReports };
      post({ kind: 'perception', index: collected.length - 1, reports: messageReports });
    }
    // The perception servers stopped and the engine given back, when the chat model had to make room (Ruling R1).
    await yieldEngine();
    const contextTokens = await windowFor(provider, effective.max_tokens, { signal: controller.signal, onLoad });
    postModelStatus(model, folder, runId, cloud);
    logModelReady(model, contextTokens, clock.timing().loadMs, log, loadFigures);
    // Before every answer of the chat model: the perception server a `look_at_image` started gives the engine back first; a
    // reload of the chat model then shows as « chat-reloading » (the session swapped it out), counts in the turn's
    // loadMs, and once loaded leaves the phase for « reading »: the step's `turn` event came before the reload, and the
    // model now reads the whole conversation again.
    const chatProvider = !session && !listening ? provider : {
      ...provider,
      complete: async options => {
        await yieldEngine();
        return provider.complete({
          ...options,
          onLoad: event => {
            onLoad(event);
            if (event.kind === 'end' && !controller.signal.aborted) phase('reading');
          },
        });
      },
    };
    // P-014 (idea 62): what the plugins' SessionStart / UserPromptSubmit hooks answer is added to the instructions of THIS turn only
    // (never saved in the conversation). A hook that refuses the prompt (exit 2) ends the turn with its message.
    let pluginContext = '';
    {
      const host = await pluginHost(controller.signal);
      if (host) {
        const started = await host.start(text, controller.signal);
        if (started.block) throw new Error(`Refusé par un crochet de plugin : ${started.block}`);
        for (const warning of started.warnings) { log({ event: 'notice', text: warning }); post({ kind: 'notice', text: warning }); }
        if (started.context.length) pluginContext = `\n\n## Contexte ajouté par les plugins\n${started.context.join('\n\n')}`;
      }
    }
    subAgentContext = { provider: chatProvider, contextWindow: contextTokens, settings: agentSettings, parentTools: tools, confirm, beforeTool, afterTool };
    const result = await runAgent({
      provider: chatProvider, messages: collected, instructions: instructions + pluginContext, tools, contextWindow: contextTokens,
      settings: agentSettings, maxSteps: Number.isInteger(effective.max_steps) ? effective.max_steps : undefined,
      signal: controller.signal, confirm, emit, beforeTool, afterTool,
    });
    const timing = clock.timing();
    withTiming(result, collected.length, timing);
    await checkpointChain;
    await conversations.save(folder, branchId, result);
    // P-014: SessionEnd hooks, after the conversation is saved. They cannot change the reply; a failure is only a notice.
    await (async () => {
      const host = await pluginHost(controller.signal);
      if (!host) return;
      for (const warning of (await host.end(controller.signal)).warnings) { log({ event: 'notice', text: warning }); post({ kind: 'notice', text: warning }); }
    })().catch(() => {});
    await endPerception();
    await endLog({ event: 'end', kind: 'done', timing });
    finish('done', { summary: lastAssistantSummary(result), timing });
  } catch (error) {
    const aborted = error?.name === 'AbortError';
    const message = error instanceof Error ? error.message : 'Erreur interne';
    // H4: a tool call of THIS run left without its result (Stop during a permission prompt or a running tool,
    // an error) gets one, in call order, so the saved transcript stays valid for every provider. Only this
    // run's messages: an older turn's dangling call is never sent again (H3), and closing it would insert a
    // message mid-list in the file but at the end on screen. Posted too: the screen must hold the same
    // messages as the file, at the same indices (edit/regenerate cut both at the same index).
    // A turn that failed before registerTools returned still logs what it queued, masked with hf_token, the global MCP
    // servers' secrets (read on their own: a failure there masks nothing more, never the turn's end) and the token
    // patterns (ruling M5). The project's servers are not read: whether it is trusted is not known. No file tool has run.
    if (!logger) {
      let globalMcpSecrets = [];
      try { globalMcpSecrets = mcpSecretValues(await mcpConfig.list()); }
      catch { /* an unreadable mcp.json: hf_token and the patterns only */ }
      openLog(logLevel, [hfToken, hfToken.trim(), ...globalMcpSecrets], path => isSensitiveFile(path) || protectedPathMatcher('')(path));
    }
    const { messages: produced, added } = closeDanglingCalls(accumulated, aborted ? "Interrompu par l'utilisateur" : `Interrompu : ${message}`);
    for (const closing of added) { post({ kind: 'message', message: closing }); logTool(closing, false); }
    // Text already streamed is kept whatever ended the turn — a Stop, a provider gone silent (idle
    // timeout), a cut stream — exactly like a completed message, so the screen and the saved
    // transcript agree.
    if (partialText.trim() || partialReasoning.trim()) {
      // A stopped reply keeps its reasoning's duration too (M-b), measured by the turn's clock.
      const reasoningMs = partialReasoning.trim() ? clock.reasoningMs() : undefined;
      const partial = { role: 'assistant', content: partialText, ...(partialReasoning.trim() ? { reasoning: partialReasoning, ...(reasoningMs === undefined ? {} : { reasoningMs }) } : {}) };
      produced.push(partial);
      post({ kind: 'message', message: partial });
      log({ event: 'reply', step, ...(partial.reasoning ? { reasoning: partial.reasoning } : {}), text: partialText, toolCalls: 0 });
      // Now a message on screen: a re-attach must not also show it as streaming (the page clears it the same way).
      partialText = ''; partialReasoning = '';
    }
    // A stop's figures go on the last reply this run produced; a run stopped before any reply saves none.
    const timing = aborted ? clock.timing() : null;
    if (timing) withTiming(produced, 0, timing);
    // Persist whatever the model/tools actually produced even on Stop/error — losing an
    // in-flight tool-call's already-emitted messages would silently discard real work. A failure after
    // `collected` is assembled (tools, instructions, the model) saves history + the user message, as the
    // screen shows them. Only a conversation file that could not be read leaves `collected` empty: saving []
    // would empty the branch, or overwrite a file deliberately kept because it could not be read.
    // A save that fails is logged and said in the turn (C3): a notice before the end, and in an error's message — the
    // screen shows these messages, the file does not hold them.
    let saveFailure = null;
    await checkpointChain;
    if (collected.length) {
      try { await conversations.save(folder, branchId, [...collected, ...produced]); }
      catch (error) {
        saveFailure = `La conversation n’a pas pu être enregistrée : ${error instanceof Error ? error.message : String(error)}. Les derniers messages affichés ne sont pas dans l’historique du projet.`;
        console.error(`[tour] ${folder} : ${saveFailure}`);
        log({ event: 'notice', text: saveFailure });
        post({ kind: 'notice', text: saveFailure });
      }
    }
    // A Stop during the perception ends with no perception process and no server record left, before it is said.
    await endPerception();
    // The stop latency: from the user's stop to here (a stop by the app closing has none). An error logs the turn's
    // figures too (ruling T3-m1); its event carries none.
    const stopRequestedAt = active.get(runId)?.stopRequestedAt;
    await endLog(aborted
      ? { event: 'end', kind: 'stopped', timing, ...(typeof stopRequestedAt === 'number' ? { stopLatencyMs: Date.now() - stopRequestedAt } : {}) }
      : { event: 'end', kind: 'error', timing: clock.timing(), message });
    // A Stop is the user's own action, taken while they're already looking at the app — never
    // worth an OS notification, unlike a completion or a failure reached while they stepped away.
    if (aborted) post({ kind: 'stopped', timing });
    else finish('error', { message: saveFailure ? `${message}\n${saveFailure}` : message });
  } finally {
    // Whatever ended the turn (an exception in the closing steps included), before the run leaves `active`.
    await endPerception();
    active.delete(runId);
    // Between turns only, and never awaited by the turn: it is over for the page. The shutdown op waits for it.
    track(maybeReplace(model, folder), 'réallocation entre deux tours');
  }
}

// The engine's first start (final fix wave, item 3). Creating the Llama can take more than main's 30 s IPC cap on a
// first start with the CUDA pack (node-llama-cpp's binary test in a child process, then the CUDA context). No op the
// page calls at start waits for it beyond HARDWARE_WAIT_MS: hardware-info then answers { initializing: true } and the
// worker posts one 'engine' event when the Llama is ready (or failed), which the Matériel tab reads again on.
// Chosen over a longer cap for that op: a longer cap still leaves the tab blank for the whole start, and every other op
// that needs the Llama (estimate-model's hardware key) would need its own cap too. The bounded wait keeps the common
// case (a Llama ready in a second or two) a single answer, with no « initialisation » flash.
const HARDWARE_WAIT_MS = 5000;
let engineStart = null;
function startEngine() {
  if (!engineStart) {
    const attempt = runtimeLlama();
    engineStart = attempt;
    attempt.then(
      () => parentPort.postMessage({ type: 'event', event: 'engine', state: 'ready' }),
      error => {
        if (engineStart === attempt) engineStart = null;
        parentPort.postMessage({ type: 'event', event: 'engine', state: 'error', message: error instanceof Error ? error.message : String(error) });
      },
    );
  }
  return engineStart;
}
/** True once the Llama exists, waiting for it at most `ms`; false while it is still being created. A creation that
 * fails rejects with its error. */
async function engineWithin(ms) {
  if (llamaCreated()) return true;
  let timer;
  try {
    return await Promise.race([startEngine().then(() => true), new Promise(resolve => { timer = setTimeout(() => resolve(false), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

// Re-placement between turns (item 4): after a turn, one cheap VRAM read decides (core/local-engine.mts::
// replacementDecision) whether the model, loaded on the processor or with fewer layers, now has clearly more room on
// the card; it is then reloaded in the background. Never during a turn or a compaction: a send or a compaction
// cancels it (cancelReplacement) before anything else, and the turn then runs on the model still loaded — or, if the
// native reload had already begun, loads it itself, placed for the VRAM free then. The page shows it through the
// 'model' event and model-status (`replacing: true`), and the app log says why it started and how it ended.
// TEST SEAM: workerData.testReplacement = { force, delayMs } (never passed by main.cjs): `force` takes the reload
// whatever the decision says (the decision itself is tested pure, tests/replacement.test.mts), `delayMs` holds it
// before the reload, standing for a long native load a send can land in. `sendDelayMs` holds a send between its checks
// and its run; `migrateDelayMs` holds a data home move once it has started.
const testReplacement = workerData?.testReplacement && typeof workerData.testReplacement === 'object' ? workerData.testReplacement : null;
let replacement = null;
// Sends past their checks but not yet registered in `active` (the await on turnProvider): maybeReplace treats them like
// a running turn, or a re-placement whose VRAM read ends in that window would start a reload nothing cancels.
let pendingSends = 0;
// Set by the shutdown op: no re-placement starts once the app is closing; it waits for the last maybeReplace (tracked
// with the other work) before freeing the engine, so no native call of it is left running under the dispose.
let shuttingDown = false;
function cancelReplacement() {
  replacement?.controller.abort();
}
// P-002 idea 4: the model is freed after « Libérer le modèle après » minutes without a turn, a compaction or a send in
// preparation. Polled once a minute (unref'd: it never keeps the worker alive); 0 = never, the default.
const idleUnloader = new IdleUnloader({
  minutes: async () => Number((await settings.global().catch(fallbackWith('réglages illisibles (libération à l’inactivité)', { idle_unload_minutes: 0 }))).idle_unload_minutes) || 0,
  busy: () => active.size > 0 || pendingSends > 0 || replacement !== null || migrating || shuttingDown,
  loaded: isEngineLoaded,
  unload: async () => { const release = await holdFreedEngine(); release(); },
});
setInterval(() => { void idleUnloader.tick(); }, testReplacement?.idleTickMs ?? 60_000).unref();
// `folder`: the turn's, as on its own 'model' event. The fallback notice is the turn's to say, once (T6 review M4): a
// re-placement event never repeats it.
function postReplacing(model, replacing, folder) {
  try {
    const { fallback: _fallback, unreadable: _unreadable, notice: _notice, ...status } = turnModelStatus(model);
    parentPort.postMessage({ type: 'event', event: 'model', ...status, folder, ...(replacing ? { replacing: true } : {}) });
  } catch { /* the page keeps its last status */ }
}
async function maybeReplace(model, folder) {
  if (!model || active.size > 0 || pendingSends > 0 || replacement || shuttingDown || migrating) return;
  let decision;
  try {
    decision = await replacementCheck(model.path);
  } catch (error) {
    console.warn(`[placement] réallocation : VRAM illisible : ${error instanceof Error ? error.message : error}`);
    return;
  }
  if (!decision) return;
  if (testReplacement?.force) decision = { ...decision, replace: true, reason: `forcée par le test (${decision.reason})` };
  // Test seam: holds the decision, standing for a VRAM read that ends while a send is between its checks and its run.
  if (testReplacement?.checkDelayMs > 0) await new Promise(resolve => setTimeout(resolve, testReplacement.checkDelayMs));
  // `migrating`: the data home move has unloaded the engine (migrate-data-dir); a reload now would reopen the file.
  if (!decision.replace || active.size > 0 || pendingSends > 0 || replacement || shuttingDown || migrating) return;
  const controller = new AbortController();
  const job = { controller };
  replacement = job;
  console.info(`[placement] réallocation sur la carte : ${decision.reason}`);
  postReplacing(model, true, folder);
  try {
    // The machine to itself, like a turn's load: a background estimate would compete for the same memory.
    estimateJobs.cancelAll();
    await untilAborted(estimateJobs.idle(), controller.signal);
    const delay = Number(testReplacement?.delayMs) || 0;
    if (delay > 0) await untilAborted(new Promise(resolve => setTimeout(resolve, delay)), controller.signal);
    const placement = await replaceLoaded(model.path, { signal: controller.signal });
    console.info(placement
      ? `[placement] réallocation terminée : ${placement.gpuLayers}/${placement.totalLayers} couches sur la carte`
      : '[placement] réallocation abandonnée : ce modèle n’est plus chargé');
  } catch (error) {
    console.info(controller.signal.aborted
      ? '[placement] réallocation annulée : un message, une compaction ou la fermeture de l’app passe avant'
      : `[placement] réallocation échouée : ${error instanceof Error ? error.message : error}`);
  } finally {
    if (replacement === job) replacement = null;
    postReplacing(model, false, folder);
  }
}

/** Whether what is saved now (the pack, gpu_backend) would start another backend than this worker's (D-CUDA-4). */
async function restartNeeded() {
  const [dir, saved] = await Promise.all([cudaPack.installedDir().catch(() => null), savedBackend()]);
  return restartRequired(dir, GPU_BACKEND_CHOICES.includes(saved) ? saved : 'auto');
}
// `install`: the running install's id and last progress, so that a view opened mid-install (the settings tab was left
// and reopened) follows it and can cancel it; null when none runs.
async function cudaPackView() {
  const job = cudaInstall;
  const install = job ? { installId: job.id, receivedBytes: job.received, totalBytes: job.total } : null;
  return { ...await cudaPack.status(), restartRequired: await restartNeeded(), notice: runtimeNotice(), install };
}
// The one CUDA pack install of this worker, if any: { id, controller, received, total }.
let cudaInstall = null;
/** Op cuda-pack-install, up to its answer: reserved before the first await, so two requests cannot both start one. */
async function reserveCudaPackInstall() {
  if (cudaInstall) throw new Error(CUDA_PACK_BUSY);
  // A turn has the machine to itself, and the pack may be the backend it runs on.
  if (active.size > 0) throw new Error(CUDA_PACK_TURN_BUSY);
  const job = { id: randomUUID(), controller: new AbortController(), received: 0, total: 0 };
  cudaInstall = job;
  try {
    if ((await cudaPack.status()).state === 'unavailable') throw new Error(CUDA_PACK_UNAVAILABLE);
  } catch (error) {
    cudaInstall = null;
    throw error;
  }
  return job;
}
/** The install itself, in the background: progress at most every 250 ms, then one done / cancelled / error event. */
async function runCudaPackInstall(job) {
  const post = patch => parentPort.postMessage({ type: 'event', event: 'cuda-pack', installId: job.id, ...patch });
  let last = -Infinity;
  const onProgress = (receivedBytes, totalBytes) => {
    job.received = receivedBytes;
    job.total = totalBytes;
    const now = Date.now();
    if (now - last < 250) return;
    last = now;
    post({ state: 'progress', receivedBytes, totalBytes });
  };
  let outcome;
  try {
    await cudaPack.install({ signal: job.controller.signal, onProgress });
    outcome = { state: 'done' };
  } catch (error) {
    outcome = job.controller.signal.aborted ? { state: 'cancelled' } : { state: 'error', message: error instanceof Error ? error.message : 'Erreur interne' };
  }
  if (cudaInstall === job) cudaInstall = null;
  post(outcome);
}

// ── Perception: the program, the models, each project's choice ─────────────────────────────────────────────────────
const PERCEPTION_TURN_BUSY = 'Un message est en cours : attends sa fin avant de désinstaller le programme ou de supprimer un modèle de perception.';
const PERCEPTION_REINSTALL_BUSY = 'Un message est en cours : attends sa fin avant de réinstaller le programme de perception.';
const PERCEPTION_HOME_MOVED = 'le dossier de données a été déplacé, redémarre openagent pour retrouver la perception';
const UNKNOWN_PERCEPTION_MODEL = 'Modèle de perception inconnu';
const isPendingJob = job => job.state === 'queued' || job.state === 'downloading' || job.state === 'verifying';
// The one program install of this worker, if any: { id, controller, received, total }.
let perceptionInstall = null;
// The one FFmpeg install of this worker, if any (same shape).
let mediaInstall = null;
// The perception writes into the data home past their op's checks (an uninstall, a model removal, a project's choice):
// a data-home move waits for them (none can start once it has: HOME_WRITE_OPS).
const perceptionWrites = new Set();
function perceptionWrite(promise) {
  const settled = promise.then(() => undefined, () => undefined);
  perceptionWrites.add(settled);
  void settled.then(() => perceptionWrites.delete(settled));
  return promise;
}
// The program's uninstalls run one after the other, and an install starts only after the last one: PerceptionRuntime
// allows one operation at a time, and its own refusal (RUNTIME_BUSY) would call an uninstall « une installation ».
let runtimeRemoval = Promise.resolve();
function uninstallPerceptionRuntime() {
  const run = runtimeRemoval.then(async () => {
    // A server still running would hold the program's files: stopped first (none outside a turn, which is refused).
    await stopAllPerceptionServers();
    return perceptionRuntime.uninstall();
  });
  runtimeRemoval = run.then(() => undefined, () => undefined);
  return run;
}
/** FFmpeg's uninstall: no server holds its files, but it shares the removal queue so an install waits for it. */
function uninstallMediaRuntime() {
  const run = runtimeRemoval.then(() => mediaRuntime.uninstall());
  runtimeRemoval = run.then(() => undefined, () => undefined);
  return run;
}
async function mediaRuntimeView() {
  const job = mediaInstall;
  return { ...await mediaRuntime.status(), install: job ? { installId: job.id, receivedBytes: job.received, totalBytes: job.total } : null };
}
function reserveMediaInstall() {
  if (mediaInstall) throw new Error(RUNTIME_BUSY);
  mediaInstall = { id: randomUUID(), controller: new AbortController(), received: 0, total: 0 };
  return mediaInstall;
}
async function perceptionRuntimeView() {
  const job = perceptionInstall;
  return { ...await perceptionRuntime.status(), install: job ? { installId: job.id, receivedBytes: job.received, totalBytes: job.total } : null };
}
/** Op perception-runtime-install, up to its answer: reserved with no await, so two requests cannot both start one. */
function reservePerceptionInstall() {
  if (perceptionInstall) throw new Error(RUNTIME_BUSY);
  perceptionInstall = { id: randomUUID(), controller: new AbortController(), received: 0, total: 0 };
  return perceptionInstall;
}
/** The install itself, in the background: progress at most every 250 ms, then one done / cancelled / error event. */
async function runPerceptionInstall(job, media = false) {
  const runtime = media ? mediaRuntime : perceptionRuntime;
  const post = patch => parentPort.postMessage({ type: 'event', event: media ? 'media-runtime' : 'perception-runtime', installId: job.id, ...patch });
  const { signal } = job.controller;
  let last = -Infinity;
  const onProgress = (receivedBytes, totalBytes) => {
    job.received = receivedBytes;
    job.total = totalBytes;
    const now = Date.now();
    if (now - last < 250) return;
    last = now;
    post({ state: 'progress', receivedBytes, totalBytes });
  };
  let outcome;
  try {
    await untilAborted(runtimeRemoval, signal);
    await runtime.install({ signal, onProgress });
    outcome = { state: 'done' };
  } catch (error) {
    outcome = signal.aborted ? { state: 'cancelled' } : { state: 'error', message: error instanceof Error ? error.message : 'Erreur interne' };
  }
  if (perceptionInstall === job) perceptionInstall = null;
  if (mediaInstall === job) mediaInstall = null;
  post(outcome);
}
/** Op perception-status: the program, the switch, the five models (with their fit to this machine once the engine has
 * started, null while it still starts), the project's choice when `folder` is given, and whether perception is ready. */
async function perceptionStatus(folder) {
  const [runtime, media, config, installed, project] = await Promise.all([
    perceptionRuntimeView(), mediaRuntimeView(), settings.global(), perceptionStore.installed(), folder ? perceptionStore.project(folder) : null,
  ]);
  let hardware = null;
  try {
    if (await engineWithin(CATALOGUE_ENGINE_WAIT_MS)) hardware = await readHardware();
  } catch (error) {
    console.warn(`[perception] adéquation des modèles inconnue : ${error instanceof Error ? error.message : error}`);
  }
  // After a data-home move, a download stopped by it is said suspended until the restart, as in the catalogue.
  const jobs = dataHomeMoved ? suspendedDownloads('perception') : catalogueInstalls.list('perception');
  const models = PERCEPTION_MODELS.map(model => ({
    ...model,
    memory: perceptionMemory(model),
    fit: hardware ? perceptionFit(model, hardware) : null,
    installed: installed.some(entry => entry.id === model.id),
    download: jobs.findLast(job => job.variantName === model.id && job.repo === model.repo) ?? null,
  }));
  const readiness = perceptionReadiness({
    enabled: config.perception_enabled === true, globalModel: config.perception_model ?? '', project, runtime: runtime.state, installed,
  });
  // A stored project model this build does not know makes readiness say the model is missing; the page, which can only
  // offer catalogue models and would refuse to save that id again, is given none (its next choice replaces it).
  const projectView = project && !perceptionModel(project.modelId ?? '') ? { ...project, modelId: null } : project;
  // Hearing: the same conditions plus FFmpeg and a downloaded model that can listen (core/perception-store.mts).
  const listening = listeningReadiness({
    enabled: config.perception_enabled === true, globalModel: config.perception_model ?? '', globalAudioModel: config.perception_audio_model ?? '',
    project, runtime: runtime.state, media: media.state, installed,
  });
  return {
    runtime, media, enabled: config.perception_enabled === true, globalModel: config.perception_model ?? '', models,
    globalAudioModel: config.perception_audio_model ?? '',
    listening: dataHomeMoved ? { ready: false, text: PERCEPTION_HOME_MOVED }
      : listening.ready ? { ready: true } : { ready: false, text: LISTENING_NOT_READY_TEXT[listening.reason] },
    recommended: hardware ? recommendPerception(hardware) : null, project: projectView,
    // After a data-home move, everything above was read in the folder left behind: said instead of what it would claim.
    readiness: dataHomeMoved ? { ready: false, reason: 'unreadable', text: PERCEPTION_HOME_MOVED }
      : readiness.ready ? { ready: true } : { ready: false, reason: readiness.reason, text: NOT_READY_TEXT[readiness.reason] },
  };
}

function reply(id, ok, result, error) { parentPort.postMessage({ type: 'response', id, ok, ...(ok ? { result } : { error }) }); }
async function handle(message) {
  const { id, op, payload = {} } = message || {};
  if (!id || !ops.has(op)) { reply(id, false, null, 'Opération IPC inconnue'); return; }
  // Main re-sends the token with every op: absent means there is none (cleared), so the memory follows it.
  hfTokenInMemory = typeof payload.hfToken === 'string' ? payload.hfToken : '';
  try {
    let result;
    const writeRefusal = HOME_WRITE_OPS.has(op) ? homeWriteRefusal() : null;
    if (writeRefusal) throw new Error(writeRefusal);
    if (op === 'gguf-list') result = await ggufLibrary.list();
    if (op === 'gguf-add') { await assertGgufHeader(payload.path); result = await ggufLibrary.add(payload.path); }
    if (op === 'gguf-remove') result = await ggufLibrary.remove(payload.id);
    // The catalogue (core/catalogue-service.mts). An install takes the files Hugging Face lists now for that variant,
    // never a list from the page, into the models folder of this moment; it answers the queued job at once, and its
    // progress follows as 'catalogue-download' events.
    if (op === 'catalogue-list') result = await catalogue.list({ query: payload.query, sort: payload.sort });
    if (op === 'catalogue-variants') result = await catalogue.variants(payload.repo);
    if (op === 'catalogue-install') {
      const variant = await catalogue.variant(payload.repo, payload.variantName);
      result = await catalogueInstalls.install(payload.repo, variant, modelsDirOf(await settings.global(), dataHome), payload.activate === true);
    }
    // Each kind cancels its own jobs only: the chat catalogue never cancels a perception download, nor the reverse.
    if (op === 'catalogue-cancel') {
      const jobId = String(payload.id ?? '');
      if (catalogueInstalls.list('chat').some(job => job.id === jobId)) await catalogueInstalls.cancel(jobId);
      result = catalogueInstalls.list();
    }
    if (op === 'catalogue-downloads') result = dataHomeMoved ? suspendedDownloads() : catalogueInstalls.list();
    // The model of a project (core/project-models.mts): « Par défaut » (null) or a model of the library, kept in the
    // user's data, never in the project. Read at the next send: a turn running keeps its model.
    if (op === 'project-model-get') result = await projectModels.get(payload.folder);
    if (op === 'project-model-set') {
      const modelId = payload.modelId || null;
      if (modelId !== null && !(await ggufLibrary.list()).some(entry => entry.id === modelId)) throw new Error(LOCAL_MODEL_MISSING);
      await projectModels.set(payload.folder, modelId);
      // Picking a local model for a project means this project answers locally.
      if (modelId) await chatChoices.set(payload.folder, { provider: 'local' });
      result = await projectModels.get(payload.folder);
    }
    // With a folder, the model a send there would run on (its project's model, else the default one).
    if (op === 'model-status') {
      const chosen = await chatChoiceFor(settings, chatChoices, payload?.folder ?? null);
      result = chosen.provider === 'anthropic' ? claudeStatus(chosen.model)
        : { ...await modelStatus(settings, ggufLibrary, estimateCache, payload?.folder ?? null), ...(replacement ? { replacing: true } : {}) };
    }
    // payload.refresh is accepted and ignored for now: every call re-reads free memory. While the engine is still
    // starting, what needs no Llama answers at once, flagged `initializing`, and an 'engine' event follows (item 3).
    if (op === 'hardware-info') {
      const extra = { backendChoice: backendChoice(), restartRequired: await restartNeeded() };
      result = await engineWithin(HARDWARE_WAIT_MS) ? { ...await readHardware(), ...extra } : { initializing: true, ...extra };
    }
    if (op === 'index-gpu-status') result = await indexGpuView();
    if (op === 'index-gpu-install') {
      if (!gpuAvailable()) throw new Error(GPU_UNSUPPORTED);
      if (!indexGpuJob || indexGpuJob.error || indexGpuJob.finished) {
        const job = { controller: new AbortController(), done: 0, total: 0, error: null, finished: false };
        indexGpuJob = job;
        track(installGpuModel(dataHome, (done, total) => { job.done = done; job.total = total; }, job.controller.signal)
          .catch(error => { job.error = error instanceof Error ? error.message : 'Erreur interne'; })
          .finally(() => { job.finished = true; }), 'téléchargement du modèle de la carte graphique');
      }
      result = await indexGpuView();
    }
    if (op === 'index-gpu-remove') {
      indexGpuJob?.controller.abort();
      indexGpuJob = null;
      await removeGpuModel(dataHome);
      result = await indexGpuView();
    }
    if (op === 'cuda-pack-status') result = await cudaPackView();
    if (op === 'cuda-pack-install') {
      const job = await reserveCudaPackInstall();
      reply(id, true, { installId: job.id });
      track(runCudaPackInstall(job), 'installation du pack CUDA');
      return;
    }
    if (op === 'cuda-pack-cancel') {
      const job = cudaInstall && cudaInstall.id === String(payload.installId ?? '') ? cudaInstall : null;
      job?.controller.abort();
      result = { cancelled: Boolean(job) };
    }
    if (op === 'cuda-pack-uninstall') {
      if (active.size > 0) throw new Error(CUDA_PACK_TURN_BUSY);
      await cudaPack.uninstall();
      result = await cudaPackView();
    }
    // Perception (Réglages › Perception). The program installs in the background like the CUDA pack ('perception-runtime'
    // events); a model downloads through the catalogue's queue at the catalogue's pinned revision, into
    // <models folder>/perception/<owner>/<name> ('perception-download' events). Removing the program or a model is
    // refused while a message runs (its perception server may use them).
    if (op === 'perception-status') result = await perceptionStatus(payload.folder ?? null);
    if (op === 'perception-runtime-install') {
      // Installing over the installed program replaces what a running message may be using; a first install, or the
      // update of an outdated program (which no message uses), goes on beside it.
      if ((active.size > 0 || pendingSends > 0) && (await perceptionRuntime.status()).state === 'installed') throw new Error(PERCEPTION_REINSTALL_BUSY);
      const job = reservePerceptionInstall();
      reply(id, true, { installId: job.id });
      track(runPerceptionInstall(job), 'installation du programme de perception');
      return;
    }
    if (op === 'perception-runtime-cancel') {
      const job = perceptionInstall && perceptionInstall.id === String(payload.installId ?? '') ? perceptionInstall : null;
      job?.controller.abort();
      result = { cancelled: Boolean(job) };
    }
    if (op === 'perception-runtime-uninstall') {
      if (active.size > 0 || pendingSends > 0) throw new Error(PERCEPTION_TURN_BUSY);
      if (perceptionInstall) throw new Error(RUNTIME_BUSY);
      await perceptionWrite(uninstallPerceptionRuntime());
      result = await perceptionRuntimeView();
    }
    // FFmpeg (Réglages › Perception › Écoute): same life as the program above, events 'media-runtime'.
    // « Tester les modèles »: a one-line ping to each model of the order, one after the other, results as 'cloud-test' events.
    if (op === 'cloud-test') {
      if (active.size > 0 || pendingSends > 0) throw new Error('Un message est en cours : attends sa fin avant de tester les modèles.');
      if (cloudTest) throw new Error('Un test des modèles est déjà en cours.');
      cloudTest = { id: randomUUID(), controller: new AbortController() };
      reply(id, true, { testId: cloudTest.id });
      track(runCloudTest(cloudTest, payload), 'test des modèles');
      return;
    }
    if (op === 'media-runtime-install') {
      if ((active.size > 0 || pendingSends > 0) && (await mediaRuntime.status()).state === 'installed') throw new Error(PERCEPTION_REINSTALL_BUSY);
      const job = reserveMediaInstall();
      reply(id, true, { installId: job.id });
      track(runPerceptionInstall(job, true), 'installation de FFmpeg');
      return;
    }
    if (op === 'media-runtime-cancel') {
      const job = mediaInstall && mediaInstall.id === String(payload.installId ?? '') ? mediaInstall : null;
      job?.controller.abort();
      result = { cancelled: Boolean(job) };
    }
    if (op === 'media-runtime-uninstall') {
      if (active.size > 0 || pendingSends > 0) throw new Error(PERCEPTION_TURN_BUSY);
      if (mediaInstall) throw new Error(RUNTIME_BUSY);
      await perceptionWrite(uninstallMediaRuntime());
      result = await mediaRuntimeView();
    }
    if (op === 'perception-model-download') {
      const model = perceptionModel(String(payload.modelId ?? ''));
      if (!model) throw new Error(UNKNOWN_PERCEPTION_MODEL);
      result = await catalogueInstalls.installPerception(model, modelsDirOf(await settings.global(), dataHome));
    }
    if (op === 'perception-model-cancel') {
      const jobId = String(payload.id ?? '');
      if (catalogueInstalls.list('perception').some(job => job.id === jobId)) await catalogueInstalls.cancel(jobId);
      result = catalogueInstalls.list('perception');
    }
    if (op === 'perception-model-remove') {
      if (active.size > 0 || pendingSends > 0) throw new Error(PERCEPTION_TURN_BUSY);
      const modelId = String(payload.modelId ?? '');
      await perceptionWrite((async () => {
        // A download of that model still running would record it again once done: it is cancelled first.
        for (const job of catalogueInstalls.list('perception')) {
          if (job.variantName !== modelId || !isPendingJob(job)) continue;
          await catalogueInstalls.cancel(job.id);
          // A cancel too late (the files taking their names) leaves the download to finish: waited for, then removed.
          await catalogueInstalls.settled(job.id);
        }
        // A server still running would hold the model's files: stopped first (none outside a turn, which is refused).
        await stopAllPerceptionServers();
        await perceptionStore.remove(modelId);
      })());
      result = await perceptionStatus(payload.folder ?? null);
    }
    if (op === 'perception-project-set') {
      // `audioModelId` absent: the project's listening model is left as it is (changing the image model must not reset it).
      result = await perceptionWrite((async () => {
        const audioModelId = payload.audioModelId !== undefined ? payload.audioModelId
          : (await perceptionStore.project(payload.folder).catch(() => null))?.audioModelId ?? null;
        return perceptionStore.setProject(payload.folder, { mode: payload.mode, modelId: payload.modelId ?? null, audioModelId });
      })());
    }
    if (op === 'estimate-model') result = await estimateModel(payload);
    if (op === 'estimate-cancel') result = { cancelled: estimateJobs.cancel(String(payload.estimateId ?? '')) };
    if (op === 'git-status') result = await gitStatus(payload.folder);
    // OPENAGENT_HF_ENDPOINT lets tests point this at a local fake server instead of the real
    // HuggingFace API. Ignored by the packaged app (perfLeversAllowed is false there): the token is sent as a Bearer
    // to this URL, so an environment variable must never be able to redirect it.
    if (op === 'anthropic-models') {
      if (!payload.anthropicKey) throw new Error(NO_ANTHROPIC_KEY);
      result = await listAnthropicModels({ apiKey: payload.anthropicKey, ...anthropicEndpoint() });
    }
    if (op === 'test-hf-token') result = await testHfToken(payload.token, perfLeversAllowed() && process.env.OPENAGENT_HF_ENDPOINT ? { baseUrl: process.env.OPENAGENT_HF_ENDPOINT } : undefined);
    if (op === 'migrate-data-dir') {
      // One migration at a time, and none once the data home has moved: `dataHome` stays the old folder until the
      // restart, so a second move would work on it (and a refused one would reopen the catalogue there).
      if (dataHomeMoved) throw new Error(DATA_HOME_MOVED);
      if (migrating) throw new Error(MIGRATION_RUNNING);
      // Pointed at the folder it already is, nothing moves: the catalogue, the log and the engine go on (M-g).
      const moving = !samePath(String(payload.newDir), dataHome);
      // A turn or a compaction (or a send past its checks) holds the engine, whose .gguf may lie in the data home, and
      // writes there: refused before anything moves, synchronously with the reservation below.
      if (moving && (active.size > 0 || pendingSends > 0)) throw new Error(MIGRATION_BUSY);
      if (moving && cudaInstall) throw new Error(MIGRATION_CUDA_BUSY);
      if (moving && perceptionInstall) throw new Error(MIGRATION_PERCEPTION_BUSY);
      if (moving && knowledge.busy > 0) throw new Error(MIGRATION_KNOWLEDGE_BUSY);
      migrating = true;
      try {
        // A perception write already past its checks ends first; none starts from here (HOME_WRITE_OPS).
        if (moving) await Promise.all([...perceptionWrites, ...folderTouches]);
        // Test seam (workerData.testReplacement, never passed by main.cjs): holds the move, standing for a long copy a
        // send or a compaction can land in.
        if (testReplacement?.migrateDelayMs > 0) await new Promise(resolve => setTimeout(resolve, testReplacement.migrateDelayMs));
        // The model left loaded by the last turn holds its file open: across drives, removing models/ would stop
        // partway. A re-placement gives way first (it would reload it), then the engine frees the model.
        // No generation may still be inside the engine when it is disposed (a native crash): none is expected here,
        // turns being refused above, but the invariant is kept as everywhere else (final review R5-B).
        if (moving) {
          cancelReplacement();
          await generationsIdle();
          await disposeEngine();
        }
        // The catalogue writes in the data home on its own (the queue resumed at startup, a download's .part and queue
        // lines, a wish): it stops first, its last write done, so nothing races the move — a running download keeps
        // its .part and its line, which move with the data and resume at the next start, in the new home.
        if (moving) await catalogueInstalls.close();
        // The folder history the page keeps showing after the move (activate_folder, list_folders): its file moves.
        const historyBefore = moving ? await folders.list().catch(() => []) : null;
        try {
          result = await migrateDataDir(dataHome, defaultHome, payload.newDir, testCrossDriveMove ? { place: (src, dst) => placeEntry(src, dst, { crossDrive: true }) } : {});
        } catch (error) {
          // Refused before anything moved (a relative path, a target that holds data…) in the usual case: this
          // request closed the catalogue, so it alone reopens it on the same home — never while the app closes.
          if (moving && !shuttingDown) catalogueInstalls = openCatalogueInstalls();
          throw error;
        }
        // The data home moved: a turn line or a catalogue write now would land in the old one. Nothing more until the
        // restart: the log is suspended, the catalogue stays closed, and any further migration is refused.
        if (moving) {
          dataHomeMoved = true;
          foldersAtMove = historyBefore;
          estimateCache.freeze();
          // A download stopped by the move would look stuck on the page: each pending one is said suspended until the
          // restart, where it resumes (its .part and its line moved with the data).
          for (const job of [...suspendedDownloads('chat'), ...suspendedDownloads('perception')]) {
            if (job.error === DOWNLOAD_SUSPENDED) parentPort.postMessage({ type: 'event', event: downloadEvent(job), job });
          }
          turnLog.suspend();
        }
      } finally {
        migrating = false;
      }
    }
    if (op === 'init-project') result = await initializeProject(payload.folder, Boolean(payload.overwrite));
    if (op === 'plugin-list') {
      const folder = payload.folder ?? null;
      if (!folder) {
        // No active project: no built-in tool set to collide with yet — the global plugins as loaded.
        const { tools, errors } = await loadPlugins(null, dataHome);
        result = { tools: tools.map(t => t.name), errors, untrusted: [] };
      } else {
        const projectTrust = await trust.evaluate(folder);
        const effective = await settings.effective(folder, { approvedRelaxations: projectTrust.approvedRelaxations });
        // Parity row 33: the Outils tab never starts an MCP server. Plugin names are checked against the built-in tools
        // and the MCP names a turn would offer from what it last discovered — a server not started has none yet.
        const builtIn = await builtInTools(folder, dataHome, effective.ignored_patterns);
        const remembered = rememberedMcpStatus(folder, await mcpServersFor(folder, projectTrust), builtIn).flatMap(status => status.tools ?? []);
        const { tools, errors } = await pluginToolsBeside(folder, [...builtIn, ...remembered.map(name => ({ name }))], projectTrust);
        // Parity row 32: a project awaiting a decision has its .py listed like its .mjs (not loaded, not reported); one with
        // nothing to approve has them reported (pluginToolsBeside), never listed « non approuvé ».
        const awaitingDecision = !projectTrust.contentTrusted && projectTrust.contentStatus !== 'none';
        const untrusted = awaitingDecision ? [...projectTrust.inventory.plugins, ...await projectPythonListing(folder)] : [];
        result = { tools: tools.map(t => t.name), errors, untrusted };
      }
    }
    if (op === 'project-trust') result = trustView(await trust.evaluate(payload.folder));
    if (op === 'trust-project') {
      result = trustView(payload.decision === 'revoke'
        ? await trust.revoke(payload.folder)
        : await trust.decide(payload.folder, payload.decision, payload.token));
      if (payload.decision === 'revoke' || payload.decision === 'ignored') forgetSessionAllowed(payload.folder);
      await closeMcpSessionsNoLongerConfigured();
    }
    // Every MCP op's reply goes through redactSecrets: env/header values never reach the renderer.
    if (op === 'mcp-list') result = redactSecrets(await mcpServersForDisplay(payload.folder ?? null));
    if (op === 'mcp-add') result = redactSecrets(await mcpConfig.add(payload.commandLine));
    if (op === 'mcp-add-remote') result = redactSecrets(await mcpConfig.addRemote(payload.url, payload.type, payload.headers));
    if (op === 'mcp-remove') {
      // What the turns learned of it goes with it: added again later, it is « non démarré » until a turn starts it.
      const removed = (await mcpConfig.list()).find(server => server.id === payload.id);
      result = redactSecrets(await mcpConfig.remove(payload.id));
      // Kept while another global entry runs that same server (same identity, same key).
      const key = removed && mcpDiscoveryKey(null, removed);
      if (key && !result.some(server => mcpDiscoveryKey(null, server) === key)) { mcpDiscoveries.delete(key); await mcpStatusCache.delete(key); }
      await closeMcpSessionsNoLongerConfigured();
    }
    if (op === 'list_folders') result = dataHomeMoved ? foldersAtMove : await folders.list();
    if (op === 'index-status') result = indexStatus.get(resolve(String(payload.folder))) ?? { state: 'idle' };
    // A move asked while an add runs is refused (MIGRATION_KNOWLEDGE_BUSY, see knowledge.busy).
    if (knowledge.handles(op)) result = await knowledge.run(op, payload);
    if (op === 'activate_folder') {
      // `folder`: the canonical path the history stores (core/folders.mts) — the Sidebar activates every opened folder
      // (dialog, history, typed path) under it. The index is keyed on it too: its 'index' events and index-status name
      // the folder the renderer activates, not `C:/X/PROJ` typed (or a junction picked) for `C:\x\proj`.
      // After a data-folder move, folders.json belongs to the new home: the folder opens without being recorded, and
      // the history is the one read when the move began (foldersAtMove). Nothing is written into the old home.
      const { folder: canonical, folders: list } = dataHomeMoved
        ? { folder: await folders.checked(payload.folder), folders: foldersAtMove }
        : await folders.open(payload.folder);
      // An unreadable history fails the opening with its reason (C5): served as empty, an edit counted on that view would
      // cut the real one.
      const history = await readHistory(payload.folder, 'main');
      // An empty OPENAGENT.md in the project when there is none, so that it is known to exist (never overwritten).
      await ensureInstructionFile(canonical);
      result = { history: servedMessages(history), folders: list, folder: canonical };
      track(triggerIndexing(canonical), 'indexation');
    }
    if (op === 'settings') result = payload.folder ? await settings.project(payload.folder) : await settings.publicGlobal();
    if (op === 'save_settings') {
      if (!payload.folder) { await settings.saveGlobal(payload.settings || {}); result = await settings.publicGlobal(); }
      else {
        const patch = { agent_mode: payload.settings?.agent_mode || 'inherit', custom_prompt: payload.settings?.custom_prompt || '' };
        result = await settings.saveProject(payload.folder, patch);
        await approveSavedFields(payload.folder, patch);
      }
    }
    if (op === 'compact') {
      const folder = payload.folder;
      const branchId = payload.branchId || 'main';
      const homeRefusal = dataHomeRefusal();
      if (homeRefusal) throw new Error(homeRefusal);
      if (compactingIn(folder)) throw new Error('Une compaction est déjà en cours dans ce dossier.');
      if (runningIn(folder) || sendReservedIn(folder)) throw new Error('Un message est en cours dans ce dossier : attends la fin avant de compresser.');
      // Reserve the folder BEFORE the first await: two requests must not both pass the checks above.
      cancelReplacement();
      const compactionId = randomUUID();
      active.set(compactionId, { controller: new AbortController(), folder, kind: 'compact' });
      let before;
      let turn;
      try {
        before = await conversations.messages(folder, branchId);
        planCompaction(before); // too short → refused right away, model never called
        turn = await turnProvider(payload);
        // Another load than a run in progress would dispose its engine (engineTaken): refused, else held from here,
        // with no await between, until the compaction leaves `active`.
        if (engineTaken(turn.engine)) throw new Error(OTHER_PROJECT_MODEL_RUNNING);
        active.get(compactionId).engine = turn.engine;
      } catch (error) {
        active.delete(compactionId);
        throw error;
      }
      // Listed by folder-runs only from here: a compaction still refusable must never be shown as running.
      const summarised = servedMessages(before);
      active.get(compactionId).view = () => ({ kind: 'compact', runId: compactionId, branchId, messages: summarised });
      reply(id, true, { compactionId });
      track(runCompaction(compactionId, folder, branchId, before, turn), 'compaction');
      return;
    }
    if (op === 'send') {
      // The page holds no true view of a history that could not be read (C5): its indices mean nothing.
      refuseUnreadHistory(payload.folder);
      // A run appends to the same transcript the summary is about to replace.
      if (compactingIn(payload.folder)) throw new Error('Une compaction est en cours dans ce dossier : attends la fin avant d’envoyer un message.');
      // `keep` (✏️ edit / 🔄 regenerate): cut the saved history to its first `keep` messages before the turn.
      // Checked here, before the reply, so a refusal reaches the page and nothing has been touched.
      const keep = payload.keep;
      if (keep !== undefined) {
        if (!Number.isInteger(keep) || keep < 0) throw new Error('Paramètre keep invalide : un entier positif ou nul est attendu.');
        const saved = await conversations.messages(payload.folder, payload.branchId || 'main');
        if (keep > saved.length) throw new Error('L’historique enregistré est plus court que la conversation affichée : recharge-la avant de réessayer.');
      }
      // The files of the message (📎 / paste / drop), checked before anything starts like `keep` above: the page is
      // not trusted to send only what its own upload code produced.
      const attachments = validateAttachments(payload.attachments);
      // From here to the reservation, no await: a move of the data home, a compaction or another send in this folder
      // that started during the reads above is seen, and two sends arriving together cannot both pass.
      const homeRefusal = dataHomeRefusal();
      if (homeRefusal) throw new Error(homeRefusal);
      if (compactingIn(payload.folder)) throw new Error('Une compaction est en cours dans ce dossier : attends la fin avant d’envoyer un message.');
      if (runningIn(payload.folder) || sendReservedIn(payload.folder)) throw new Error(SEND_RUNNING);
      // A re-placement between turns gives way to the turn at once (item 4).
      cancelReplacement();
      // The turn is reserved until runSend registers it in `active` (synchronously, its first statements): a
      // re-placement that finishes its VRAM read meanwhile sees it (maybeReplace) instead of starting a reload; a send
      // or a compaction in the same folder, and a move of the data home, are refused meanwhile.
      pendingSends++;
      reserveSend(payload.folder, 1);
      try {
        // Test seam: holds the send inside that window.
        if (testReplacement?.sendDelayMs > 0) await new Promise(resolve => setTimeout(resolve, testReplacement.sendDelayMs));
        // Same principle for the model: none active, or one whose file is gone, is reported synchronously, not as
        // a run that starts and immediately errors.
        const turn = await turnProvider(payload);
        // Another load than a run in progress (any folder) would dispose its engine under it (engineTaken): refused
        // before the reply, nothing touched. Else runSend registers this run's engine in `active` synchronously, with
        // no await between this check and that registration, and holds it until the run ends.
        if (engineTaken(turn.engine)) throw new Error(OTHER_PROJECT_MODEL_RUNNING);
        const runId = randomUUID();
        reply(id, true, { runId });
        // Fire-and-forget: the turn's real result streams back as 'event' messages, not
        // as this request's response (main.cjs's 30s IPC timeout could never cover a full
        // multi-step agent run).
        track(runSend(runId, payload.folder, payload.branchId || 'main', payload.text, keep, attachments, turn), 'tour');
      } finally {
        pendingSends--;
        reserveSend(payload.folder, -1);
      }
      return;
    }
    if (op === 'stop') {
      // A turn says « stopping » at once, then aborts: the stop takes effect at the next point that checks it (a
      // prompt being read by node-llama-cpp is not one: it ends first). A compaction is only aborted.
      const run = active.get(payload.runId);
      if (run?.kind === 'send') {
        run.stopRequestedAt ??= Date.now();
        run.phase('stopping');
      }
      run?.controller.abort();
      result = { stopped: true };
    }
    if (op === 'folder-runs') result = await folderRuns(payload.folder);
    if (op === 'permission-decision') {
      const pending = pendingPermissions.get(payload.requestId);
      if (pending) {
        pendingPermissions.delete(payload.requestId);
        if (payload.always && payload.allow) sessionAllowed.add(allowKey(pending.folder, pending.tool));
        pending.resolve(payload.allow);
      }
      result = { ok: true };
    }
    if (op === 'folder-access-get') result = await new FolderAccess(dataHome).read(payload.folder);
    if (op === 'folder-access-set') result = await new FolderAccess(dataHome).update(payload.folder, { folders: payload.folders, bypass: payload.bypass, exceptions: payload.exceptions });
    if (op === 'question-answer') {
      const pending = pendingQuestions.get(payload.requestId);
      if (pending) {
        pendingQuestions.delete(payload.requestId);
        pending.resolve(Array.isArray(payload.answers) ? payload.answers : null);
      }
      result = { ok: true };
    }
    if (op === 'global-settings') result = await settings.publicGlobal();
    if (op === 'project-settings') result = await settings.project(payload.folder);
    // Replies go through publicGlobal(): the HuggingFace token is written to disk but must
    // never travel back to the renderer (only hf_token_configured does).
    // Who answers in `folder` (without one: the global choice).
    if (op === 'chat-choice-get') result = await chatChoiceFor(settings, chatChoices, payload.folder);
    if (op === 'chat-choice-set') {
      const choice = validChoice(payload.choice);
      if (payload.folder) await chatChoices.set(payload.folder, choice);
      else await settings.saveGlobal({ chat_provider: choice.provider, ...(choice.provider === 'anthropic' ? { anthropic_model: choice.model, anthropic_effort: choice.effort } : {}), ...(choice.provider === 'cloud' ? { cloud_order: choice.order } : {}) });
      result = await chatChoiceFor(settings, chatChoices, payload.folder);
    }
    if (op === 'save-global-settings') {
      // Picking a default local model (without saying who answers) means the local model answers.
      const patch = payload.patch?.active_local_model && payload.patch.chat_provider === undefined ? { ...payload.patch, chat_provider: 'local' } : payload.patch;
      await settings.saveGlobal(patch); result = await settings.publicGlobal();
      if (patch && Object.hasOwn(patch, 'language')) applyLanguage(result);
    }
    if (op === 'save-project-settings') {
      result = await settings.saveProject(payload.folder, payload.patch);
      await approveSavedFields(payload.folder, payload.patch);
    }
    // Zone Danger: none of these delete project files — history and sidebar entries only.
    if (op === 'clear-history') {
      // An agent run or a compaction is about to write its transcript into this history: clearing it now
      // would be undone (or corrupted) a moment later. Same defence as `fork`.
      if (runningIn(payload.folder)) throw new Error('Un message est en cours dans ce dossier : attends la fin avant d’effacer l’historique.');
      result = await conversations.clear(payload.folder);
    }
    if (op === 'remove-folder') {
      indexAborts.get(resolve(String(payload.folder)))?.abort(); // closing a folder stops its indexing
      result = await folders.remove(payload.folder);
    }
    if (op === 'reset-global-settings') { result = await settings.resetGlobal(); applyLanguage(result); }
    if (op === 'list-prompts') result = await promptLibrary.list();
    if (op === 'read-project-memory') result = await readProjectMemory(payload.folder);
    if (op === 'export-conversation') result = await exportConversation(payload.folder, payload.branchId || 'main', payload.format);
    if (op === 'list-branches') result = await conversations.list(payload.folder);
    if (op === 'read-sent-file') {
      // The same refusals as send_file / read_file (core/sent-files.mts), judged against the project's own settings.
      const effective = await settings.effective(payload.folder, { approvedRelaxations: (await trust.evaluate(payload.folder)).approvedRelaxations });
      result = await readSentFile(payload.folder, dataHome, effective.ignored_patterns, payload.path);
    }
    if (op === 'transcribe-mic') result = await transcribeMic(payload);
    if (op === 'maintenance-status') result = await readMaintenance(dataHome);
    if (op === 'hooks-status') result = await hooksStatus(dataHome, typeof payload.folder === 'string' && payload.folder ? payload.folder : null);
    if (op === 'plugin-commands-list') result = (await enabledCommands(claudeHome, (await settings.global()).claude_plugins ?? [])).map(({ file, ...command }) => command);
    if (op === 'plugin-command-expand') {
      const text = await resolveCommand(claudeHome, (await settings.global()).claude_plugins ?? [], String(payload.name ?? ''), String(payload.arguments ?? '').slice(0, 20000));
      if (text === null) throw new Error('Commande inconnue ou plugin non activé.');
      result = { text };
    }
    if (op === 'claude-plugins-list') result = (await listClaudePlugins(claudeHome)).map(({ installPath, ...plugin }) => plugin);
    if (op === 'claude-plugins-mcp') result = (await pluginMcpPlan(claudeHome, (await settings.global()).claude_plugins ?? [])).map(({ commandLine, url, ...safe }) => safe);
    // One server at a time, only one a plugin that is turned on really declares, and never one that needs variables openagent does not resolve.
    if (op === 'claude-plugins-mcp-add') {
      const candidate = (await pluginMcpPlan(claudeHome, (await settings.global()).claude_plugins ?? [])).find(server => server.plugin === payload.plugin && server.name === payload.name);
      if (!candidate) throw new Error('Serveur introuvable dans les plugins activés.');
      if (candidate.needsPluginVariables) throw new Error('Ce serveur utilise des variables de plugin (${CLAUDE_PLUGIN_ROOT}…) qu’openagent ne sait pas remplacer : il ne peut pas être ajouté.');
      result = redactSecrets(candidate.kind === 'remote' ? await mcpConfig.addRemote(candidate.url, candidate.remoteType) : await mcpConfig.add(candidate.commandLine));
    }
    if (op === 'claude-plugins-sync') result = await syncPluginSkills(dataHome, claudeHome, (await settings.global()).claude_plugins ?? [], { dryRun: payload.dryRun !== false });
    if (op === 'skills-sync') result = await syncSkills(dataHome, claudeSkillsDir, { dryRun: payload.dryRun !== false });
    // P-011: the other categories. Each is read-only on Claude's side; `dryRun` (the default) writes nothing.
    if (op === 'claude-files-sync') {
      const current = await settings.global();
      result = await syncClaudeFiles(dataHome, claudeHome, { claudeMd: current.sync_claude_md === true, memory: current.sync_claude_memory === true, dryRun: payload.dryRun !== false });
    }
    if (op === 'claude-transcripts-backup') result = await backupTranscripts(dataHome, claudeHome, { dryRun: payload.dryRun !== false });
    if (op === 'claude-transcripts-list') result = await listTranscripts(dataHome, claudeHome);
    if (op === 'claude-import-plan') result = await claudeImportPlan(claudeHome, claudeJson);
    // One MCP server at a time, and only a candidate that Claude's file really declares: the renderer sends a NAME, never a command.
    if (op === 'claude-import-mcp') {
      const plan = await claudeImportPlan(claudeHome, claudeJson);
      const candidate = plan.mcp.find(server => server.name === payload.name);
      if (!candidate) throw new Error('Serveur introuvable dans la configuration de Claude.');
      result = redactSecrets(candidate.kind === 'remote' ? await mcpConfig.addRemote(candidate.url, candidate.remoteType) : await mcpConfig.add(candidate.commandLine));
    }
    if (op === 'performance-summary') result = await readPerformance(dataHome);
    if (op === 'messages') result = servedMessages(await readHistory(payload.folder, payload.branchId || 'main'));
    if (op === 'save-messages') {
      refuseUnreadHistory(payload.folder);
      result = await conversations.save(payload.folder, payload.branchId || 'main', payload.messages);
    }
    if (op === 'fork') {
      refuseUnreadHistory(payload.folder);
      // The transcript on disk is only complete once the run ended: forking mid-run would cut
      // at an index the renderer computed from a longer, not yet saved, view.
      if (runningIn(payload.folder)) throw new Error('Un message est en cours dans ce dossier : attends la fin avant de créer une branche.');
      result = await conversations.fork(payload.folder, payload.source || 'main', payload.count, payload.label);
    }
    reply(id, true, result);
  } catch (error) { reply(id, false, null, error instanceof Error ? error.message : 'Erreur interne'); }
}
// The app closing (main.cjs::stopWorker, final fix wave item 7). Measured with stories260K, each step takes
// milliseconds; what can take long is native work in flight: a decode batch node-llama-cpp finishes before
// context.dispose() returns (about 8 s of prompt reading for a 27B on the processor), a load holding the engine's lock,
// the Llama's creation on a first CUDA start (30 s and more), an ONNX run of the indexing. Ending the thread during any
// of them crashes the whole process (0xC0000409, reproduced 5 in 5 with stories260K: Worker.terminate() or
// process.exit() while a generation runs). So nothing here is cut by a timeout:
// 1. no new work is accepted, and everything running is told to stop (turns, compactions, re-placement, estimates,
//    CUDA pack install, perception program install, indexing);
// 2. at the same time, the dev servers, MCP processes and perception servers are killed (whole trees), and every
//    tracked job is waited for:
//    a stopped turn saves its conversation and closes its turn log, and the native calls end (generations, estimates,
//    ONNX runs) — repeated until nothing is left, since a job's end may start another;
// 3. the model and the Llama are freed (several gigabytes of RAM/VRAM, and nothing else is native any more);
// 4. the answer carries each step's duration, then the thread ends ITSELF (process.exit), once nothing native runs.
// main.cjs hides the window and the tray icon at once and waits for this thread's exit, bounded only for a native call
// that would never return (see main.cjs::QUIT_CAP_MS). So that such a quit says on what it hangs, every QUIT_REPORT_MS
// the worker posts what it still waits for ({ type: 'quit-wait', phase, waiting }: each tracked job by name and age,
// the idle waits, the servers, the engine's release), and the [quit] line main writes at its cap quotes the last one —
// or says the thread went silent: blocked in a synchronous native call, no JavaScript of it runs any more.
const APP_CLOSING = 'L’app se ferme.';
const QUIET_NOTICE_MS = 2000;
const QUIT_REPORT_MS = 2000;
let shutdownRun = null;
// The idle waits of quiet() still pending: label -> since.
const idleWaits = new Map();
function idleWait(label, promise) {
  if (!idleWaits.has(label)) idleWaits.set(label, Date.now());
  const done = () => { idleWaits.delete(label); };
  return promise.then(done, done);
}
async function quiet() {
  for (;;) {
    await Promise.all([...work.keys(), idleWait('estimations', estimateJobs.idle()), idleWait('générations', generationsIdle()), idleWait('calculs ONNX', embeddingsIdle())]);
    if (work.size === 0) return;
  }
}
const age = (since, now) => `depuis ${Math.round((now - since) / 1000)} s`;
const MCP_STOP_BOUND_MS = 5000;
/** Ends every MCP process and refuses new kept sessions (one kill per process: core/mcp-client.mts::killOnce); stops the
 * model download in progress as it is (its .part and its line stay for the next start) and the templates' check thread.
 * Bounded: a taskkill that never returns, or a disk that holds a write, does not hold the quit. */
function stopMcpAtQuit() {
  let timer;
  const bound = new Promise(done => { timer = setTimeout(done, MCP_STOP_BOUND_MS); });
  const stops = [stopAllMcpServers(), mcpPool?.closeAll(), catalogueInstalls.close(), toolChecks.close()].map(stop => Promise.resolve(stop).catch(() => {}));
  return Promise.race([Promise.all(stops), bound]).finally(() => clearTimeout(timer));
}
async function shutdownSteps() {
  for (const abort of indexAborts.values()) abort.abort(); // indexing stops with the app
  const started = Date.now();
  const steps = {};
  const timed = (name, promise) => promise.then(() => { steps[name] = Date.now() - started; });
  let phase = 'travail en cours';
  let disposeSince = 0;
  const waitingNow = () => {
    const now = Date.now();
    if (phase === 'libération du moteur') return [`libération du modèle et du moteur ${age(disposeSince, now)}`];
    return [
      ...[...work.values()].map(job => `${job.label} ${age(job.since, now)}`),
      ...[...idleWaits].map(([label, since]) => `${label} ${age(since, now)}`),
      ...(steps.servers === undefined ? [`arrêt des serveurs ${age(started, now)}`] : []),
    ];
  };
  const report = () => {
    const waiting = waitingNow();
    try { parentPort.postMessage({ type: 'quit-wait', phase, waiting }); } catch { /* main has gone: nothing to tell */ }
    return waiting;
  };
  shuttingDown = true;
  for (const run of active.values()) run.controller.abort();
  cancelReplacement();
  estimateJobs.cancelAll();
  catalogue.close(); // its requests to Hugging Face in flight: nobody waits for their answers any more
  cudaInstall?.controller.abort();
  perceptionInstall?.controller.abort();
  mediaInstall?.controller.abort();
  cloudTest?.controller.abort();
  stopEmbeddings();
  const settled = quiet();
  const notice = setTimeout(() => console.info(`[quit] fermeture : attente de la fin du travail en cours (appel natif, sauvegarde) : ${report().join(', ') || '…'}`), QUIET_NOTICE_MS);
  const reports = setInterval(report, QUIT_REPORT_MS);
  try {
    await Promise.all([
      // A discovery has no abort signal, and a call's MCP session only closes once it unwinds: killed here.
      // The perception servers too (each stop kills its process tree and clears its record).
      timed('servers', Promise.all([stopAllServers(), stopMcpAtQuit(), stopAllPerceptionServers().catch(() => {})])),
      timed('work', settled),
    ]);
    // Then the local model and the Llama: nothing else touches them any more. Its own creation, if still running (a
    // first CUDA start), is waited for first.
    phase = 'libération du moteur';
    disposeSince = Date.now();
    await timed('dispose', disposeLlama());
  } finally {
    clearTimeout(notice);
    clearInterval(reports);
  }
  steps.total = Date.now() - started;
  return { stopped: true, steps };
}
function shutdownWorker(id) {
  shutdownRun ??= shutdownSteps().catch(error => ({ stopped: true, error: error instanceof Error ? error.message : String(error) }));
  void shutdownRun.then(result => {
    reply(id, true, result);
    // The answer is on its way; nothing native is running: the thread can end. setImmediate lets the port send it.
    setImmediate(() => process.exit(0));
  });
}
parentPort?.on('message', message => {
  // The answer to a WebP conversion this worker asked for (convertImage): never an op.
  if (message?.type === 'image-converted') { pendingConversions.get(message.id)?.(message); return; }
  if (message?.type === 'hf-token') { hfTokenInMemory = typeof message.token === 'string' ? message.token : ''; return; }
  if (message?.op === 'shutdown' && message.id) { shutdownWorker(message.id); return; }
  if (shuttingDown) { if (message?.id) reply(message.id, false, null, APP_CLOSING); return; }
  track(handle(message), `op ${typeof message?.op === 'string' ? message.op : '?'}`);
});
