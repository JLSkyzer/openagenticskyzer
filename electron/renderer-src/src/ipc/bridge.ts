import type { PerformanceSummary } from '../../../core/perf-summary.mts';
import type { SyncReport as SyncReportView } from '../../../core/skills-sync.mts';
import type { FilesSyncReport } from '../../../core/claude-files-sync.mts';
import type { ImportPlan, McpCandidate } from '../../../core/claude-import-plan.mts';
import type { TranscriptsReport, TranscriptSummary } from '../../../core/claude-transcripts.mts';
import type {
  AgentEvent,
  Attachment,
  BranchInfo,
  CatalogueSort,
  CatalogueVariant,
  CatalogueView,
  ChatMessage,
  CudaPackProgress,
  CudaPackView,
  DownloadJob,
  EstimateEvent,
  FolderListItem,
  FolderRun,
  GpuBackendChoice,
  EngineEvent,
  EngineState,
  HardwareInfo,
  HardwareInitializing,
  HardwareReading,
  IndexEvent,
  IndexState,
  LoadAttempt,
  ModelStatus,
  PerceptionEvent,
  PerceptionRuntimeView,
  PerceptionStatusView,
  Placement,
  ProjectPerceptionMode,
  ProjectPerceptionView,
  ProjectSettings,
  PromptEntry,
  UpdateStatus,
} from './types';
// Explicit `.ts`: the unit tests load this file with Node itself (type stripping).
import { cleanIpcError } from './errors.ts';

// The only place in the renderer allowed to touch window.openagent directly — every
// component goes through these typed functions instead. A refusal is handed over in the worker's own words: Electron's
// « Error invoking remote method 'backend-request': Error: » is removed here, once, for every caller.
function request<T>(op: string, payload?: Record<string, unknown>): Promise<T> {
  return (window.openagent.request({ op, payload }) as Promise<T>).catch((error: unknown) => {
    throw new Error(cleanIpcError(error));
  });
}

export function sendMessage(
  folder: string | null,
  branchId: string,
  text: string,
  // ✏️ / 🔄: cut the saved history to its first `keep` messages before the turn. Omitted entirely (not
  // sent as undefined/null) for an ordinary send, which the worker reads as "keep everything".
  keep?: number,
  // The message's files, already processed by processUpload. Omitted when there are none.
  attachments?: Attachment[],
): Promise<{ runId: string }> {
  // No model in the payload: the worker reads the active .gguf (active_local_model) itself.
  return request('send', {
    folder, branchId, text,
    ...(keep === undefined ? {} : { keep }),
    ...(attachments?.length ? { attachments } : {}),
  });
}

export function stop(runId: string): Promise<{ stopped: boolean }> {
  return request('stop', { runId });
}

export function decidePermission(
  runId: string,
  requestId: string,
  allow: boolean,
  always: boolean,
): Promise<{ ok: boolean }> {
  return request('permission-decision', { runId, requestId, allow, always });
}

export function answerQuestions(runId: string, requestId: string, answers: Array<{ selected: string[]; other?: string }> | null): Promise<{ ok: boolean }> {
  return request('question-answer', { runId, requestId, answers });
}

// Folders outside the project that its agent may read and write (kept in the user's data, never in the project).
export interface FolderAccessView { folders: string[]; bypass: boolean; exceptions: string[]; defaults: string[] }
export function getFolderAccess(folder: string): Promise<FolderAccessView> {
  return request('folder-access-get', { folder });
}
// Only the parts given change.
export function setFolderAccess(folder: string, patch: { folders?: string[]; bypass?: boolean; exceptions?: string[] }): Promise<FolderAccessView> {
  return request('folder-access-set', { folder, ...patch });
}

// The turns and compactions still running in `folder` (worker.mjs::folderRuns): what the chat re-attaches to when the
// folder is opened again.
export function folderRuns(folder: string): Promise<FolderRun[]> {
  return request('folder-runs', { folder });
}

export function onAgentEvent(callback: (event: AgentEvent) => void): () => void {
  return window.openagent.onAgentEvent(callback);
}

export function onIndexEvent(callback: (event: IndexEvent) => void): () => void {
  return window.openagent.onIndexEvent(callback);
}

export function getUpdateStatus(): Promise<UpdateStatus> {
  return request('update-status');
}
export function checkForUpdates(): Promise<UpdateStatus> {
  return request('update-check');
}
export function installUpdateNow(): Promise<{ installing: boolean }> {
  return request('update-install-now');
}
export function onUpdateStatus(callback: (status: UpdateStatus) => void): () => void {
  return window.openagent.onUpdateStatus(callback);
}

export function getIndexStatus(folder: string): Promise<{ state: IndexState; current?: number; total?: number; message?: string }> {
  return request('index-status', { folder });
}

export interface GlobalSettings {
  theme: 'dark' | 'light';
  accent_color: string;
  /** « Moteur »: applied at the next app start. */
  gpu_backend?: GpuBackendChoice;
  /** « Dossier des modèles »: where the catalogue downloads; '' is <data home>/models. An absolute path otherwise. */
  models_dir?: string;
  [key: string]: unknown;
}

export function getGlobalSettings(): Promise<GlobalSettings> {
  return request('global-settings');
}

// Whatever reads settings or the active model (the context gauge, the model button) must follow a change made
// elsewhere, in the settings dialog or the model dialog. The bridge is the one place every save goes
// through, so it announces them — after success only: a refused save changed nothing.
const settingsListeners = new Set<() => void>();

export function onSettingsChanged(listener: () => void): () => void {
  settingsListeners.add(listener);
  return () => { settingsListeners.delete(listener); };
}

function announcing<T>(saved: Promise<T>): Promise<T> {
  return saved.then(value => {
    for (const listener of [...settingsListeners]) {
      try { listener(); } catch { /* one faulty listener must not hide the saved result from the caller */ }
    }
    return value;
  });
}

export function saveGlobalSettings(patch: Partial<GlobalSettings>): Promise<GlobalSettings> {
  return announcing(request<GlobalSettings>('save-global-settings', { patch }));
}

export function openFolderDialog(): Promise<string | null> {
  return request('open-folder');
}

// The user's own .gguf library ("j'importe mes fichiers .gguf dans ma librairie") — pickGguf opens the
// native file dialog (main.cjs, .gguf filtered), addGguf then records the chosen path in the library.
export interface GgufEntry { id: string; name: string; path: string; size_bytes: number; added_at: string }
export function pickGguf(): Promise<string | null> {
  return request('pick-gguf');
}
export function listGguf(): Promise<GgufEntry[]> {
  return request('gguf-list');
}
export function addGguf(path: string): Promise<GgufEntry> {
  return request('gguf-add', { path });
}
export function removeGguf(id: string): Promise<GgufEntry[]> {
  return request('gguf-remove', { id });
}

// Personal knowledge base ("📚 Base de connaissances") — a REAL, working counterpart to
// sidebar.py's "+ Ajouter un document" button, which only ever showed a hint and never actually
// read a file. Same two-step shape as the .gguf library: pickKnowledgeFile opens the native
// dialog (.txt/.md filtered), addKnowledgeFile then reads and embeds the chosen file for real.
export function pickKnowledgeFile(): Promise<string | null> {
  return request('pick-knowledge-file');
}
export function listKnowledge(): Promise<string[]> {
  return request('knowledge-list');
}
export function addKnowledgeFile(filePath: string): Promise<{ source: string; chunks: number }> {
  return request('knowledge-add', { filePath });
}
export function removeKnowledgeSource(source: string): Promise<void> {
  return request('knowledge-remove', { source });
}

// `folder` is the canonical path the history stores (worker.mjs): the Sidebar activates every opened folder under it.
export function activateFolder(folder: string): Promise<{ history: ChatMessage[]; folders: FolderListItem[]; folder: string }> {
  return request('activate_folder', { folder });
}

// Best-effort branch + dirty/clean for the sidebar's git widget — null when the active folder
// isn't a usable git repo right now (not a repo, git missing, timeout).
export interface GitStatus { branch: string; dirty: boolean }
export function gitStatus(folder: string): Promise<GitStatus | null> {
  return request('git-status', { folder });
}

// A real GET against HuggingFace's whoami-v2, rejects on an invalid/expired token.
export function testHfToken(token: string): Promise<{ name: string }> {
  return request('test-hf-token', { token });
}

// The Claude API key is set, cleared and queried; the page never reads it back (main keeps it, core/anthropic-key.cjs).
export function anthropicKey(action: 'status' | 'set' | 'clear', key?: string): Promise<{ configured: boolean }> {
  return request(`anthropic-key-${action}`, key === undefined ? {} : { key });
}

export function listAnthropicModels(): Promise<{ id: string; name: string }[]> {
  return request('anthropic-models');
}

// Who answers in a folder (without one: the global choice). Kept by the worker in the user's data.
export type ChatChoice = { provider: 'local' } | { provider: 'anthropic'; model: string; effort: string } | { provider: 'cloud'; order: string[] };

export function getChatChoice(folder: string | null): Promise<ChatChoice> {
  return request('chat-choice-get', { folder });
}

export function setChatChoice(folder: string | null, choice: ChatChoice): Promise<ChatChoice> {
  return announcing(request<ChatChoice>('chat-choice-set', { folder, choice }));
}

export function pickDataDir(): Promise<string | null> {
  return request('pick-data-dir');
}
// « Dossier des modèles » (Réglages › Matériel): the same native folder picker (a folder, which it may create).
export function pickModelsDir(): Promise<string | null> {
  return request('pick-data-dir');
}
export interface DataDirMigrationResult { moved: number; errors: string[] }
export function migrateDataDir(newDir: string): Promise<DataDirMigrationResult> {
  return request('migrate-data-dir', { newDir });
}
// Answered by the main process: the app quits (the worker is stopped first, as for any quit) and starts again, so both
// processes resolve the data home anew. The window's cross only hides the app, it cannot do this.
export function restartApp(): Promise<{ restarting: boolean }> {
  return request('restart-app');
}
// Answered by the main process: <data home>/logs/turns (the turn log, core/turn-log.mts), created when missing, opened
// in the system's file explorer.
export function openTurnLogs(): Promise<{ opened: boolean }> {
  return request('open-turn-logs');
}

export interface ProjectInitResult { success: boolean; message: string }
export function initProject(folder: string, overwrite: boolean): Promise<ProjectInitResult> {
  return request('init-project', { folder, overwrite });
}

export interface PluginListResult { tools: string[]; errors: string[]; untrusted: string[] }
export function listPlugins(folder: string | null): Promise<PluginListResult> {
  return request('plugin-list', { folder });
}

// `tools` / `error` (mcp-list only): what the last turn learned of this server — the tool names it offers, or why its
// discovery failed; both null when no turn has started it. The Outils tab never starts a server.
export interface StdioServerConfig { id: string; name?: string; scope: 'global' | 'project'; command: string; args: string[]; env?: Record<string, string>; added_at?: string; trusted?: boolean; tools?: string[] | null; error?: string | null }
export interface RemoteServerConfig { id: string; name?: string; scope: 'global' | 'project'; type: 'sse' | 'http'; url: string; headers?: Record<string, string>; added_at?: string; trusted?: boolean; tools?: string[] | null; error?: string | null }
export type McpServerConfig = StdioServerConfig | RemoteServerConfig;

export type TrustRelaxationStatus = 'approved' | 'ignored' | 'pending';
export interface ProjectTrustView {
  /** Aggregate only ("is anything waiting?"); what IS applied is in the per-part fields below. */
  state: 'none' | 'pending' | 'trusted' | 'ignored';
  /** The content was trusted, and changed since that approval. */
  changed: boolean;
  token: string;
  /** Plugins + .mcp.json servers, decided together. */
  contentStatus: 'none' | 'pending' | 'trusted' | 'ignored';
  /** The content could not be read: nothing of it is loaded, and it cannot be approved as it is. */
  unreadable: boolean;
  /** Per relaxation listed in `relaxations`. */
  relaxationStatus: Record<string, TrustRelaxationStatus>;
  plugins: string[];
  /** env/header values are always masked; only their names are real. */
  mcpServers: McpServerConfig[];
  relaxations: Record<string, { project: unknown; global: unknown }>;
}
export function getProjectTrust(folder: string): Promise<ProjectTrustView> {
  return request('project-trust', { folder });
}
// Announced after a decision is saved, so every view of a project's trust (the chat banner, the Outils
// tab) re-reads it: they are mounted at the same time and hold separate state.
export const TRUST_CHANGED_EVENT = 'openagent:trust-changed';
export function decideProjectTrust(folder: string, decision: 'trusted' | 'ignored' | 'revoke', token?: string): Promise<ProjectTrustView> {
  return request<ProjectTrustView>('trust-project', { folder, decision, token }).then(view => {
    window.dispatchEvent(new CustomEvent(TRUST_CHANGED_EVENT, { detail: { folder } }));
    return view;
  });
}

export function listMcpServers(folder: string | null): Promise<McpServerConfig[]> {
  return request('mcp-list', { folder });
}
export function addMcpServer(commandLine: string): Promise<McpServerConfig[]> {
  return request('mcp-add', { commandLine });
}
export function addMcpRemoteServer(url: string, type: 'sse' | 'http', headers?: Record<string, string>): Promise<McpServerConfig[]> {
  return request('mcp-add-remote', { url, type, headers });
}
export function removeMcpServer(id: string): Promise<McpServerConfig[]> {
  return request('mcp-remove', { id });
}

export function listFolders(): Promise<FolderListItem[]> {
  return request('list_folders');
}

export function getMessages(folder: string, branchId = 'main'): Promise<ChatMessage[]> {
  return request('messages', { folder, branchId });
}

// A file the model attached to its reply (send_file): read from the project with the same refusals as read_file, as a
// data URI the page shows or plays (core/sent-files.mts).
// `dataUrl` is null for a sound, a video or a file over 20 Mio: those are played (mediaUrl) or revealed (revealFile)
// from `diskPath`.
export function readSentFile(folder: string, path: string): Promise<{ path: string; name: string; kind: 'image' | 'video' | 'audio' | 'file'; mime: string; size: number; dataUrl: string | null; diskPath: string }> {
  return request('read-sent-file', { folder, path });
}

// Shows a file selected in Explorer (a sent file too big to be handed to the page).
export function revealFile(path: string): Promise<{ revealed: boolean }> {
  return request('reveal-file', { path });
}

// The microphone's recording (a 16 kHz mono 16-bit WAV, audio/mic-recorder.ts) as text: transcribed in memory, nothing is
// written. `folder` tells which project's listening model to use.
export function transcribeMic(folder: string, wav: Uint8Array): Promise<{ text: string }> {
  return request('transcribe-mic', { folder, wav });
}

// When the automatic purge last ran at start-up (archived histories, removed turn logs); lastCleanup is null before the first.
export interface MaintenanceStatus { lastCleanup: string | null; archived: number; failed: number; logsRemoved: number }
export function maintenanceStatus(): Promise<MaintenanceStatus> {
  return request('maintenance-status', {});
}

// The user's hooks files (core/hooks.mts): each with its commands, its validity and, for a project's, its approval. Read-only.
export interface HooksFileStatus {
  scope: 'global' | 'projet'; file: string; error: string | null; approved: boolean;
  hooks: Array<{ tool: string; command: string; timeout: number }>;
}
export function hooksStatus(folder: string | null): Promise<HooksFileStatus[]> {
  return request('hooks-status', { folder });
}

// P-011: copy of Claude's skills into openagent. dryRun true computes the plan and writes nothing.
export function skillsSync(dryRun: boolean): Promise<SyncReportView> {
  return request('skills-sync', { dryRun });
}

// P-014: the plugins Claude installed (read-only), and the copy of the skills of those the user turned on.
export interface ClaudePluginView {
  id: string; name: string; marketplace: string; version: string; scope: string; projectPath: string | null;
  description: string; license: string | null; blocked: string | null;
}
export type PluginSyncReportView = SyncReportView & { skipped: Array<{ id: string; reason: string }> };
export function claudePluginsList(): Promise<ClaudePluginView[]> {
  return request('claude-plugins-list', {});
}
export function claudePluginsSync(dryRun: boolean): Promise<PluginSyncReportView> {
  return request('claude-plugins-sync', { dryRun });
}
/** P-014 idea 62: a slash command of an enabled plugin. The file path never reaches the page. */
export interface PluginCommandView { name: string; plugin: string; description: string; argumentHint: string }
export function pluginCommandsList(): Promise<PluginCommandView[]> {
  return request('plugin-commands-list', {});
}
/** The command's text with the arguments filled in; the engine rejects a name that is not an enabled plugin's command. */
export function pluginCommandExpand(name: string, args: string): Promise<{ text: string }> {
  return request('plugin-command-expand', { name, arguments: args });
}
/** What the engine sends for a plugin's MCP server: the summary (command or URL) but never `env` or header values. */
export interface PluginMcpView {
  name: string; label: string; plugin: string; kind: 'stdio' | 'remote'; summary: string; secretKeys: string[];
  needsPluginVariables: boolean; mayNeedOAuth: boolean;
}
export function claudePluginsMcp(): Promise<PluginMcpView[]> {
  return request('claude-plugins-mcp', {});
}
/** Adds ONE server by (plugin id, name): the engine re-reads the plugin's file, the command never comes from the page. */
export function claudePluginsMcpAdd(plugin: string, name: string): Promise<unknown> {
  return request('claude-plugins-mcp-add', { plugin, name });
}

// P-011: the other categories of the synchronisation with Claude. Read-only on Claude's side; dryRun true writes nothing.
export type { ImportPlan, McpCandidate };
export type { FilesSyncReport, TranscriptsReport, TranscriptSummary };
export function claudeFilesSync(dryRun: boolean): Promise<FilesSyncReport> {
  return request('claude-files-sync', { dryRun });
}
export function claudeTranscriptsBackup(dryRun: boolean): Promise<TranscriptsReport> {
  return request('claude-transcripts-backup', { dryRun });
}
export function claudeTranscriptsList(): Promise<TranscriptSummary[]> {
  return request('claude-transcripts-list', {});
}
export function claudeImportPlan(): Promise<ImportPlan> {
  return request('claude-import-plan', {});
}
/** Adds ONE server of Claude's file to openagent's MCP list, by its name. The command itself never leaves the engine. */
export function claudeImportMcp(name: string): Promise<unknown> {
  return request('claude-import-mcp', { name });
}

// The speed board (core/perf-summary.mts): figures read back from the turn log, the last 14 days at most.
export type { PerformanceSummary };
export function performanceSummary(): Promise<PerformanceSummary> {
  return request('performance-summary', {});
}

export function listBranches(folder: string): Promise<BranchInfo[]> {
  return request('list-branches', { folder });
}

// `count` is how many messages of `source` the new branch keeps: index of the clicked message + 1.
export function forkBranch(folder: string, source: string, count: number, label: string): Promise<{ id: string; label: string }> {
  return request('fork', { folder, source, count, label });
}

// exporter.py, ported: writes a Markdown/HTML/JSON export of the branch to the project folder. The worker names
// the active .gguf in the header itself: the page sends no model.
export function exportConversation(folder: string, branchId: string, format: 'md' | 'html' | 'json'): Promise<{ filename: string }> {
  return request('export-conversation', { folder, branchId, format });
}

// Opens the just-exported file with the OS's associated application (os.startfile on Windows,
// shell.openPath cross-platform here). Only main.cjs may do this, and only for a folder + filename
// matching exactly what exportConversation itself just generated.
export function openExportedFile(folder: string, filename: string): Promise<{ opened: boolean }> {
  return request('open-export', { folder, filename });
}

// The side preview of what the model wrote (artifact panel): the document is handed to the main process, which
// serves it on the `oa-artifact:` protocol with its own Content-Security-Policy and answers the URL to frame.
// `kind` 'html' may run its inline script (still with no network at all); 'static' (svg, mermaid) runs nothing.
export function putArtifact(kind: 'html' | 'static', html: string): Promise<{ url: string }> {
  return request('artifact-put', { kind, html });
}

// A sound or video attached by its path: the main process answers the `oa-media:` URL a <video>/<audio> can play
// (with seeking). Rejects when the file moved or is not a sound/video.
export function mediaUrl(path: string): Promise<{ url: string; mime: string }> {
  return request('media-url', { path });
}

// The prompt library (✦): the defaults or the user's prompts.json, read again on every call so a hand
// edit is seen without restarting.
export function listPrompts(): Promise<PromptEntry[]> {
  return request('list-prompts');
}

// The project's persistent memory, read-only, for the "🧠 Mémoire projet" window. `truncated` means the
// beginning was left out (only the end is kept, where the recent facts are).
export function readProjectMemory(folder: string): Promise<{ content: string; truncated: boolean }> {
  return request('read-project-memory', { folder });
}

// Summarises the branch in the background: the answer is only the id to wait for, the result arrives
// as a 'compacted' / 'compact-failed' agent event. The worker reads the active .gguf itself.
export function compactConversation(folder: string, branchId: string): Promise<{ compactionId: string }> {
  return request('compact', { folder, branchId });
}

// The active .gguf and the window its engine runs with (core/active-model.mts::modelStatus): read when the page
// needs it, then kept live by onModelEvent, which every turn posts once its engine has loaded. With `folder`, the model
// a send there would run on: the project's own model (`project`), else the default one (`fallback` when the project's
// is gone); null asks for the default model.
export function getModelStatus(folder: string | null = null): Promise<ModelStatus> {
  return request('model-status', { folder });
}

export function onModelEvent(listener: (status: ModelStatus) => void): () => void {
  return window.openagent.onModelEvent(({ type: _type, event: _event, ...status }) => listener(status));
}

// What this machine offers a local model (core/hardware.mts); `refresh` re-reads it. While the engine is still starting,
// the answer is HardwareInitializing, and onEngineEvent says when to read again.
export function getHardwareInfo(refresh = false): Promise<HardwareReading> {
  return request('hardware-info', { refresh });
}

export function onEngineEvent(listener: (event: EngineState) => void): () => void {
  return window.openagent.onEngineEvent(({ type: _type, event: _event, ...rest }) => listener(rest as EngineState));
}

// Where a model's layers would go (the active one when no id): a cached estimate answers at once (estimateId null);
// otherwise a background job starts and its end arrives through onEstimateEvent. During a turn the worker answers
// { busy: true, message } (an expected refusal, not logged as an error by main): rejected here with that message,
// as before. Without an id, `folder` names whose model: that project's, else the default one.
export async function estimateModel(modelId?: string, folder: string | null = null): Promise<{ estimateId: string | null; estimate: Placement | null }> {
  const answer = await request<{ estimateId: string | null; estimate: Placement | null; busy?: true; message?: string }>('estimate-model', { modelId, folder });
  if (answer?.busy) throw new Error(answer.message);
  return answer;
}

export function cancelEstimate(estimateId: string): Promise<{ cancelled: boolean }> {
  return request('estimate-cancel', { estimateId });
}

export function onEstimateEvent(listener: (event: Omit<EstimateEvent, 'type' | 'event'>) => void): () => void {
  return window.openagent.onEstimateEvent(({ type: _type, event: _event, ...rest }) => listener(rest));
}

// The optional CUDA pack (core/cuda-pack.mts): its state, and whether an app restart is needed to apply what is saved.
export function getCudaPackStatus(): Promise<CudaPackView> {
  return request('cuda-pack-status');
}

// Answered at once with the install's id; its progress and end arrive through onCudaPackEvent.
/** The fp32 model the graphics card indexes with (core/embeddings-gpu.mts): `installing` is polled through status. */
export interface IndexGpuView { available: boolean; ready: boolean; installing: boolean; done: number; total: number; error: string | null }
export const indexGpuStatus = (): Promise<IndexGpuView> => request('index-gpu-status');
export const indexGpuInstall = (): Promise<IndexGpuView> => request('index-gpu-install');
export const indexGpuRemove = (): Promise<IndexGpuView> => request('index-gpu-remove');

export function installCudaPack(): Promise<{ installId: string }> {
  return request('cuda-pack-install');
}

export function cancelCudaPackInstall(installId: string): Promise<{ cancelled: boolean }> {
  return request('cuda-pack-cancel', { installId });
}

export function uninstallCudaPack(): Promise<CudaPackView> {
  return request('cuda-pack-uninstall');
}

export function onCudaPackEvent(listener: (event: CudaPackProgress) => void): () => void {
  return window.openagent.onCudaPackEvent(({ type: _type, event: _event, ...rest }) => listener(rest as CudaPackProgress));
}

// The Hugging Face catalogue (core/catalogue-service.mts). Without network the listing answers error 'offline' (never
// a rejection); the models already installed stay usable. An install answers its queued job at once; its progress and
// end arrive through onCatalogueDownload. `activate`: « Installer et utiliser », the model becomes the default one when
// it is verified (read at the next send: a turn running keeps its model).
export function catalogueList(query?: string, sort?: CatalogueSort): Promise<CatalogueView> {
  return request('catalogue-list', { query, sort });
}

export function catalogueVariants(repo: string): Promise<{ variants: CatalogueVariant[]; chosen: string | null; truncated?: true; tokenRefused?: true }> {
  return request('catalogue-variants', { repo });
}

export function catalogueInstall(repo: string, variantName: string, activate: boolean): Promise<DownloadJob> {
  return request('catalogue-install', { repo, variantName, activate });
}

export function catalogueCancel(id: string): Promise<DownloadJob[]> {
  return request('catalogue-cancel', { id });
}

export function catalogueDownloads(): Promise<DownloadJob[]> {
  return request('catalogue-downloads');
}

export function onCatalogueDownload(listener: (job: DownloadJob) => void): () => void {
  return window.openagent.onCatalogueDownloadEvent(event => listener(event.job));
}

// Perception (Réglages › Perception, worker.mjs perception-*). With `folder`, the status carries that project's choice
// and readiness. The program install answers its id at once; its progress and end arrive through onPerceptionEvent, as
// do a model download's. Uninstalling the program or removing a model is refused while a message runs.
export function perceptionStatus(folder?: string | null): Promise<PerceptionStatusView> {
  return request('perception-status', { folder: folder ?? null });
}

export function installPerceptionRuntime(): Promise<{ installId: string }> {
  return request('perception-runtime-install');
}

export function cancelPerceptionRuntime(installId: string): Promise<{ cancelled: boolean }> {
  return request('perception-runtime-cancel', { installId });
}

export function uninstallPerceptionRuntime(): Promise<PerceptionRuntimeView> {
  return request('perception-runtime-uninstall');
}

export function downloadPerceptionModel(modelId: string): Promise<DownloadJob> {
  return request('perception-model-download', { modelId });
}

export function cancelPerceptionDownload(id: string): Promise<DownloadJob[]> {
  return request('perception-model-cancel', { id });
}

/** Answers the status again; without `folder`, its project part is null. */
export function removePerceptionModel(modelId: string, folder: string | null = null): Promise<PerceptionStatusView> {
  return request('perception-model-remove', { modelId, folder });
}

/** `audioModelId` left out: the project's listening model stays as it is; null: « Modèle global ». */
export function setProjectPerception(folder: string, mode: ProjectPerceptionMode, modelId: string | null, audioModelId?: string | null): Promise<ProjectPerceptionView> {
  return request('perception-project-set', { folder, mode, modelId, ...(audioModelId !== undefined ? { audioModelId } : {}) });
}

// FFmpeg (reads sound and video): installed on a click, like the llama.cpp program. Its progress arrives through
// onPerceptionEvent with event 'media-runtime'.
export function installMediaRuntime(): Promise<{ installId: string }> {
  return request('media-runtime-install');
}

export function cancelMediaRuntime(installId: string): Promise<{ cancelled: boolean }> {
  return request('media-runtime-cancel', { installId });
}

export function uninstallMediaRuntime(): Promise<PerceptionRuntimeView> {
  return request('media-runtime-uninstall');
}

export function onPerceptionEvent(listener: (event: PerceptionEvent) => void): () => void {
  return window.openagent.onPerceptionEvent(({ type: _type, ...rest }) => listener(rest as PerceptionEvent));
}

/** The engine's thread died on its own: `message` says whether it is starting again. */
export function onBackendStopped(listener: (stopped: { restarting: boolean; message: string }) => void): () => void {
  return window.openagent.onBackendStoppedEvent(({ restarting, message }) => listener({ restarting, message }));
}

// Opens the settings dialog on a tab from anywhere in the page (App.tsx listens), e.g. « Ouvrir Perception ».
export const OPEN_SETTINGS_EVENT = 'openagent:open-settings';
export function openSettings(tab: string): void {
  window.dispatchEvent(new CustomEvent(OPEN_SETTINGS_EVENT, { detail: { tab } }));
}

// The model of a project: null is « Par défaut » (the global model), else a library model id. Kept in the user's data,
// never in the project; read at the next send. A turn whose model is gone runs on the default one, and its 'model'
// event says so (ModelStatus.fallback / notice).
export function projectModelGet(folder: string): Promise<string | null> {
  return request('project-model-get', { folder });
}

// Announced like a settings save: the model button and the context gauge of that folder read their model again.
export function projectModelSet(folder: string, modelId: string | null): Promise<string | null> {
  return announcing(request<string | null>('project-model-set', { folder, modelId }));
}

// Zone Danger: none of these delete project files, only history / sidebar entries / settings.
export function clearHistory(folder: string): Promise<{ removed_messages: number }> {
  return request('clear-history', { folder });
}

export function removeFolder(folder: string): Promise<FolderListItem[]> {
  return request('remove-folder', { folder });
}

export function resetGlobalSettings(): Promise<GlobalSettings> {
  return announcing(request<GlobalSettings>('reset-global-settings'));
}

export function getProjectSettings(folder: string): Promise<ProjectSettings> {
  return request('project-settings', { folder });
}

export function saveProjectSettings(folder: string, patch: Partial<ProjectSettings>): Promise<ProjectSettings> {
  return announcing(request<ProjectSettings>('save-project-settings', { folder, patch }));
}

export type {
  AgentEvent,
  Attachment,
  BranchInfo,
  CatalogueDownloadEvent,
  CatalogueModel,
  CatalogueSort,
  CatalogueVariant,
  CatalogueView,
  ChatMessage,
  CudaPackEvent,
  CudaPackProgress,
  CudaPackState,
  CudaPackView,
  DownloadJob,
  DownloadState,
  EstimateEvent,
  FolderListItem,
  FolderRun,
  GpuBackendChoice,
  EngineEvent,
  EngineState,
  HardwareInfo,
  HardwareInitializing,
  HardwareReading,
  IndexEvent,
  IndexState,
  LoadAttempt,
  ModelFit,
  ModelScore,
  ModelStatus,
  ModelVariant,
  PerceptionEvent,
  PerceptionLevel,
  PerceptionModelView,
  PerceptionNotReadyReason,
  PerceptionRuntimeProgress,
  PerceptionRuntimeState,
  PerceptionRuntimeView,
  PerceptionStatusView,
  Placement,
  ProjectPerceptionMode,
  ProjectPerceptionView,
  ProjectSettings,
  PromptEntry,
  Recommendation,
  RecommendationInput,
  TurnPhaseName,
  TurnTiming,
  UpdateStatus,
} from './types';

// The OpenRouter and Google AI Studio keys: set, cleared and queried; the page never reads them back (core/cloud-keys.cjs).
export function cloudKey(provider: 'openrouter' | 'google', action: 'status' | 'set' | 'clear', key?: string): Promise<{ configured: boolean }> {
  return request(`cloud-key-${action}`, key === undefined ? { provider } : { provider, key });
}

// A provider's free quota was spent: the turn went on with the next one of the order.
export function onCloudFallback(listener: (event: { from: string; to: string }) => void): () => void {
  return window.openagent.onCloudFallbackEvent(event => listener({ from: event.from, to: event.to }));
}

export interface CloudTestEvent { testId: string; state: 'start' | 'running' | 'result' | 'done' | 'error'; id?: string; name?: string; ok?: boolean; pong?: boolean; skipped?: boolean; quota?: boolean; ms?: number; reply?: string; message?: string; note?: string; total?: number }
// Starts a ping of every model of the order; the results arrive through onCloudTest.
export function startCloudTest(folder: string | null): Promise<{ testId: string }> {
  return request('cloud-test', { folder });
}
export function onCloudTest(listener: (event: CloudTestEvent) => void): () => void {
  return window.openagent.onCloudTestEvent(event => listener(event as unknown as CloudTestEvent));
}
