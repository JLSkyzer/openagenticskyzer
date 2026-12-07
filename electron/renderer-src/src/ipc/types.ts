import type { Attachment } from '../../../core/attachments.mts';
import type { PerceptionReport } from '../../../core/perception-report.mts';
export type { Attachment, PerceptionReport };

export interface ChatMessage {
  role: 'user' | 'assistant' | 'tool' | 'system';
  content: string;
  // A user message's files (📎 / paste / drop), kept beside what was typed.
  attachments?: Attachment[];
  tool_call_id?: string;
  // An assistant reply's reasoning, kept apart from its answer, and how long it took (core/reasoning-split.mts).
  reasoning?: string;
  reasoningMs?: number;
  // The turn's figures, on the last reply of the turn (worker.mjs::withTiming).
  timing?: TurnTiming;
  [key: string]: unknown;
}

// Mirrors core/prompts.mts::Prompt — the prompt library entries, icon and description always filled in.
export interface PromptEntry {
  id: string;
  name: string;
  icon: string;
  description: string;
  template: string;
}

// Mirrors core/conversations.mts::Conversations.list() — 'main' is always the first entry.
export interface BranchInfo {
  id: string;
  label: string;
  created_at: string;
  message_count: number;
}

// Mirrors core/folders.mts::FolderListItem exactly.
export interface FolderListItem {
  path: string;
  name: string;
  last_used: string;
}

// Mirrors core/active-model.mts::ModelStatus: the active .gguf (name null when none, or when its file is gone —
// missing then says so) and the window its engine runs with (MIN_LOCAL_CONTEXT until it has loaded).
export interface ModelStatus {
  id: string;
  name: string | null;
  missing: boolean;
  contextWindow: number;
  loaded: boolean;
  /** Omitted when unknown: the loaded truth once the model is loaded, else the cached estimate, if any. */
  placement?: Placement;
  /** The model is being reloaded between turns to put more layers on the card (worker.mjs::maybeReplace). */
  replacing?: boolean;
  /** The project's model is gone and the default one answers (a turn's 'model' event, or model-status with a folder);
   * `notice` says so. A re-placement event never carries it: a turn says it once. */
  fallback?: true;
  /** With `fallback`: it is the file of the projects' choices that cannot be read, so no choice can be saved either. */
  unreadable?: true;
  notice?: string;
  /** model-status with a folder: the model is the one chosen for that project. */
  project?: true;
  /** On a 'model' event: the folder of the turn (or compaction) that posted it, and its id (none on a re-placement). */
  folder?: string;
  runId?: string;
}

// Mirrors core/placement.mts.
export type Backend = 'cuda' | 'vulkan' | 'metal' | 'cpu';
export type Fit = 'gpu' | 'split' | 'cpu' | 'none';
export interface Placement {
  source: 'estimate' | 'loaded';
  backend: Backend;
  gpuLayers: number;
  totalLayers: number;
  contextSize: number;
  vramBytes: number;
  ramBytes: number;
  /** The byte figures are node-llama-cpp's own estimates, never a measurement. */
  memoryMeasured: false;
  fit: Fit;
}

// Mirrors core/llama-runtime.mts::GpuBackendChoice (the gpu_backend setting).
export type GpuBackendChoice = 'auto' | 'cuda' | 'vulkan' | 'cpu';

// Mirrors core/hardware.mts::HardwareInfo, plus what worker.mjs adds to op hardware-info.
export interface HardwareInfo {
  backend: Backend;
  gpuNames: string[];
  vram: { total: number; free: number } | null;
  ram: { total: number; free: number };
  cpu: { model: string; mathCores: number; logicalCores: number };
  nvidia: boolean;
  /** Why the engine is not on the expected backend (a CUDA pack that failed or is stale), else null. */
  notice: string | null;
  /** The gpu_backend this worker started with (the backend is decided once per app start). */
  backendChoice: GpuBackendChoice;
  /** What is saved now (pack, gpu_backend) needs an app restart to apply. */
  restartRequired: boolean;
  initializing?: undefined;
}
/** hardware-info while the engine is still starting (worker.mjs, HARDWARE_WAIT_MS): only what needs no engine; an
 * 'engine' event (EngineEvent) follows once it is ready. */
export interface HardwareInitializing { initializing: true; backendChoice: GpuBackendChoice; restartRequired: boolean }
export type HardwareReading = HardwareInfo | HardwareInitializing;
export type EngineState = { state: 'ready' } | { state: 'error'; message: string };
export type EngineEvent = { type: 'event'; event: 'engine' } & EngineState;

// Mirrors core/cuda-pack.mts::CudaPackStatus, plus what worker.mjs adds (CudaPackView).
export type CudaPackState = 'unavailable' | 'absent' | 'installing' | 'installed' | 'mismatch';
export interface CudaPackView {
  state: CudaPackState;
  downloadBytes: number | null;
  installedBytes: number | null;
  installedVersion: string | null;
  expectedVersion: string;
  restartRequired: boolean;
  notice: string | null;
  /** The running install (its id and last progress), so a view opened mid-install can follow and cancel it; else null. */
  install: { installId: string; receivedBytes: number; totalBytes: number } | null;
}

// A CUDA pack install's progress and end (worker.mjs, op cuda-pack-install).
export type CudaPackProgress = { installId: string } & (
  | { state: 'progress'; receivedBytes: number; totalBytes: number }
  | { state: 'done' }
  | { state: 'cancelled' }
  | { state: 'error'; message: string }
);
export type CudaPackEvent = { type: 'event'; event: 'cuda-pack' } & CudaPackProgress;

// The Hugging Face catalogue. Mirrors core/hf-catalogue.mts (CatalogueSort, CatalogueModel, ModelVariant),
// core/model-score.mts (Fit, CodeQuality, ModelScore, RecommendationInput, Recommendation), core/catalogue-service.mts
// (CatalogueView, CatalogueVariant) and core/model-download.mts (DownloadState, DownloadJob). Every text in them comes
// from a repository: rendered as text only.
export type CatalogueSort = 'downloads' | 'likes' | 'lastModified';
export interface CatalogueModel {
  id: string;
  downloads: number;
  likes: number;
  gated: boolean;
  lastModified: string;
  architecture: string | null;
  contextLength: number | null;
  chatTemplate: string | null;
  tags: string[];
}
export interface ModelVariant {
  name: string;
  files: { path: string; size: number; sha256: string | null }[];
  totalBytes: number;
}
export type ModelFit = 'full' | 'partial' | 'slow' | 'none';
export interface ModelScore {
  stars: number;
  fit: ModelFit;
  tools: 'yes' | 'no' | 'unknown';
  code: 'strong' | 'good' | 'unknown';
  estimated: true;
  sentence: string;
}
export interface RecommendationInput { model: CatalogueModel; variant: ModelVariant | null; score: ModelScore }
export type Recommendation =
  | { kind: 'install'; item: RecommendationInput }
  | { kind: 'try'; item: RecommendationInput }
  | { kind: 'none'; reason: 'no-fit' | 'offline' | 'rate-limited' | 'gated-only' };
/** `toolChecksCut`: some tool checks were cut by the listing's time budget; looked at again (catalogue-view relookPlan). */
export interface CatalogueView { recommendation: Recommendation; items: RecommendationInput[]; error: 'offline' | 'rate-limited' | null; toolChecksCut: boolean; tokenRefused?: true }
export interface CatalogueVariant extends ModelVariant { fit: ModelFit; hashed: boolean }
export type DownloadState = 'queued' | 'downloading' | 'verifying' | 'done' | 'error' | 'cancelled';
export interface DownloadJob {
  id: string;
  /** What the job fetches: a chat model (the catalogue) or a perception model (Réglages › Perception). */
  kind: 'chat' | 'perception';
  repo: string;
  /** The repository revision the files are fetched at: 'main', or a pinned commit. */
  revision: string;
  variantName: string;
  dir: string;
  files: ModelVariant['files'];
  state: DownloadState;
  receivedBytes: number;
  totalBytes: number;
  bytesPerSecond: number | null;
  /**
   * Why it failed (state 'error'). On an active job (queued, downloading, verifying), the worker's reason it is
   * suspended until the restart after a data-folder move (worker.mjs suspendedDownloads; catalogue-view isSuspendedJob).
   */
  error: string | null;
  finalPath: string | null;
  /** Asked with « Installer et utiliser »: kept by the worker with the job, across a restart too (T7-M9). */
  activate: boolean;
}
export interface CatalogueDownloadEvent { type: 'event'; event: 'catalogue-download'; job: DownloadJob }

// Perception (Réglages › Perception). Mirrors what worker.mjs answers: perceptionStatus (op perception-status), the
// program's view (core/perception-runtime.mts::RuntimeStatus plus the running install), the catalogue's models
// (core/perception-catalogue.mts) with their memory estimate, fit and download, and a project's choice
// (core/perception-store.mts). The models' texts come from the app's pinned list; a job's error may come from a
// repository: everything is rendered as text only.
export type PerceptionRuntimeState = 'absent' | 'installed' | 'outdated';
export interface PerceptionRuntimeView {
  state: PerceptionRuntimeState;
  installedBuild: string | null;
  expectedBuild: string;
  downloadBytes: number;
  /** The full text of the llama.cpp licence (MIT). */
  licence: string;
  /** The running install (its id and last progress), so a view opened mid-install can follow and cancel it; else null. */
  install: { installId: string; receivedBytes: number; totalBytes: number } | null;
}
export type PerceptionLevel = 'light' | 'medium' | 'strong' | 'very-strong';
export interface PerceptionFileView { path: string; size: number; sha256: string }
export interface PerceptionModelView {
  id: string;
  name: string;
  level: PerceptionLevel;
  repo: string;
  revision: string;
  model: PerceptionFileView;
  mmproj: PerceptionFileView;
  /** A short label (« Apache 2.0 »); the licence itself is on the repository page, licenceUrl. */
  licence: string;
  licenceUrl: string;
  tried: boolean;
  /** Whether this model can also listen to sound (the « Écoute » choice offers only these). */
  audio: boolean;
  imageTokens: number;
  strengths: string;
  weaknesses: string;
  /** Never measured: the files' size, and what the card and the RAM would hold, estimated. */
  memory: { downloadBytes: number; vramBytes: number; ramBytes: number; estimated: true };
  /** How it would run on this machine; null while the engine still starts. */
  fit: ModelFit | null;
  installed: boolean;
  /** Its last download of this run (or resumed), if any. */
  download: DownloadJob | null;
}
export type ProjectPerceptionMode = 'inherit' | 'on' | 'off';
export interface ProjectPerceptionView { mode: ProjectPerceptionMode; modelId: string | null; audioModelId: string | null }
export interface PerceptionStatusView {
  runtime: PerceptionRuntimeView;
  /** FFmpeg (reads sound and video): same shape as the llama.cpp program, its own install. */
  media: PerceptionRuntimeView;
  /** The global listening model, perception_audio_model: '' when none is chosen. */
  globalAudioModel: string;
  /** Whether sound and video would be listened to for the asked folder; `text` says what is missing. */
  listening: { ready: true } | { ready: false; text: string };
  /** The global switch, perception_enabled. */
  enabled: boolean;
  /** The global model, perception_model: '' when none is chosen. */
  globalModel: string;
  models: PerceptionModelView[];
  /** The model recommended for this machine; null while the engine still starts (or when none runs here). */
  recommended: string | null;
  /** The asked folder's choice; null without a folder. */
  project: ProjectPerceptionView | null;
  readiness: { ready: true } | { ready: false; reason: PerceptionNotReadyReason; text: string };
}
// The program install's progress and end (worker.mjs, op perception-runtime-install).
export type PerceptionRuntimeProgress = { installId: string } & (
  | { state: 'progress'; receivedBytes: number; totalBytes: number }
  | { state: 'done' }
  | { state: 'cancelled' }
  | { state: 'error'; message: string }
);
export type PerceptionEvent =
  | ({ event: 'perception-runtime' } & PerceptionRuntimeProgress)
  | ({ event: 'media-runtime' } & PerceptionRuntimeProgress)
  | { event: 'perception-download'; job: DownloadJob };

// The end of a background offload estimate (worker.mjs, op estimate-model).
export interface EstimateEvent {
  type: 'event';
  event: 'estimate';
  estimateId: string;
  modelId: string;
  state: 'done' | 'cancelled' | 'error';
  estimate?: Placement;
  message?: string;
}

// Mirrors core/settings.mts::projectDefaults plus the optional per-project permission
// overrides that projectRules also accepts.
export interface ProjectSettings {
  agent_mode: 'inherit' | 'ask' | 'auto' | 'plan';
  ignored_patterns: string;
  custom_prompt: string;
  override_permissions: boolean;
  permission_mode?: 'demander' | 'auto' | 'strict';
  shell_ask?: boolean;
  files_ask?: boolean;
  search_ask?: boolean;
}

// A turn's phase as the worker posts it (worker.mjs::runSend's phase()), mirroring core/model-types.mts.
// The perception phases (core/perception.mts): preparing the images, loading the perception model, analysing image
// `index` of `count`, and the chat model loaded again after it made room (`progress` in whole percents).
export type TurnPhaseName = 'preparing' | 'loading' | 'reading' | 'thinking' | 'writing' | 'tool' | 'stopping'
  | 'perception-preparing' | 'perception-loading' | 'perception-analyzing' | 'chat-reloading';
// Mirrors core/perception-store.mts::NotReadyReason: why perception could not see a message's images.
export type PerceptionNotReadyReason = 'off' | 'no-runtime' | 'outdated-runtime' | 'no-model' | 'model-missing' | 'unreadable';
// Mirrors core/model-types.mts::LoadRetry: a second load of the turn, with fewer layers or on the processor.
export type LoadAttempt = 'fewer-layers' | 'cpu';
// A turn's figures, joined to its done / stopped (mirrors core/model-types.mts::TurnTiming).
export interface TurnTiming { loadMs?: number; readMs?: number; firstTextMs?: number; totalMs: number; outputTokens?: number; tokensPerSecond?: number }

// Mirrors the events worker.mjs posts on the existing `backend-message` channel for an
// agent run (agent.mts::runAgent's `emit` option, enriched with runId/category) — see
// the "Canal IPC streaming" section of the socle plan. A turn numbers its events (`seq`, from 1): a page that
// re-attached to it (FolderRun) skips those its snapshot already holds. A compaction's events carry none.
export type AgentEvent = { seq?: number } & (
  | { type: 'event'; event: 'agent'; runId: string; kind: 'turn'; step: number }
  | { type: 'event'; event: 'agent'; runId: string; kind: 'delta'; text: string }
  // The reasoning as it streams (core/model-types.mts::onReasoning): `moved` takes back the text streamed so far as
  // reasoning; `movedBack` is the reverse — the template opened <think>, no </think> came, and `text` (all the
  // reasoning streamed so far) was the answer.
  | { type: 'event'; event: 'agent'; runId: string; kind: 'thinking'; text: string; moved?: true; movedBack?: true }
  | { type: 'event'; event: 'agent'; runId: string; kind: 'message'; message: ChatMessage }
  | {
      // worker.mjs only enriches agent.mts's own emit({type:'tool-start', id, tool})
      // with `category` — no `arguments` here (unlike permission-request, which the
      // worker constructs itself and does include them).
      type: 'event';
      event: 'agent';
      runId: string;
      kind: 'tool-start';
      id: string;
      tool: string;
      category?: string;
    }
  | ({ type: 'event'; event: 'agent'; runId: string; kind: 'question-request'; folder?: string } & QuestionRequest)
  | {
      type: 'event';
      event: 'agent';
      runId: string;
      kind: 'permission-request';
      // The run's folder (worker.mjs, since the catalogue leftovers): optional, older tests post it bare.
      folder?: string;
      requestId: string;
      tool: string;
      category?: string;
      arguments: Record<string, unknown>;
    }
  // `loading` carries its progress in whole percents once the load reports one, `tool` the tool's name.
  | { type: 'event'; event: 'agent'; runId: string; kind: 'phase'; phase: TurnPhaseName; progress?: number; tool?: string; attempt?: LoadAttempt; index?: number; count?: number }
  // The perception reports of the user message at `index` in the conversation on screen (in the order of its images).
  | { type: 'event'; event: 'agent'; runId: string; kind: 'perception'; index: number; reports: PerceptionReport[] }
  // Something the user must know about this turn (a context file not loaded, a conversation not saved).
  | { type: 'event'; event: 'agent'; runId: string; kind: 'notice'; text: string }
  // The message has images and perception is not ready: they go to the chat model unseen; `text` says why.
  | { type: 'event'; event: 'agent'; runId: string; kind: 'perception-unavailable'; reason: PerceptionNotReadyReason; text: string }
  // `timing` is optional: older tests post them bare.
  | { type: 'event'; event: 'agent'; runId: string; kind: 'done'; timing?: TurnTiming }
  | { type: 'event'; event: 'agent'; runId: string; kind: 'stopped'; timing?: TurnTiming }
  | { type: 'event'; event: 'agent'; runId: string; kind: 'error'; message: string }
  // A compaction reuses the agent event channel with its own id in `runId`: `messages` is the whole
  // conversation as saved, summary first.
  | { type: 'event'; event: 'agent'; runId: string; kind: 'compacted'; messages: ChatMessage[] }
  | { type: 'event'; event: 'agent'; runId: string; kind: 'compact-failed'; message: string }
  | { type: 'event'; event: 'agent'; runId: string; kind: 'compact-progress'; pass: number; passes: number }
);

// Mirrors worker.mjs::folderRuns: a turn or a compaction still running in a folder, for the page that opened another
// folder meanwhile (and so lost its id) to show it again. A turn comes with the conversation as the screen must hold
// it (`messages`: history, its user message, what it produced so far; its own messages start at `runStartIndex`),
// the streams, the running tools, its phase, a stop in progress, its waiting permission request, and the `seq` of the
// last event this covers. A compaction comes with the branch it is summarising, as saved.
export type FolderRun =
  | {
      kind: 'send';
      runId: string;
      branchId: string;
      startedAt: number;
      seq: number;
      messages: ChatMessage[];
      runStartIndex: number;
      streamingText: string;
      streamingReasoning: string;
      liveTools: Array<{ id: string; tool: string; category?: string }>;
      phase: { phase: TurnPhaseName; progress?: number; tool?: string; attempt?: LoadAttempt; index?: number; count?: number } | null;
      stopping: boolean;
      pendingPermission: { requestId: string; tool: string; category?: string; arguments: Record<string, unknown> } | null;
      pendingQuestion?: QuestionRequest | null;
    }
  | { kind: 'compact'; runId: string; branchId: string; messages: ChatMessage[] };

// index_status (semantic search): mirrors worker.mjs::postIndexEvent, one per folder. 'error' is a
// real state the original NiceGUI app never had (it silently fell back to an empty string).
export type IndexState = 'idle' | 'indexing' | 'ready' | 'error';
export interface IndexEvent {
  type: 'event';
  event: 'index';
  folder: string;
  state: IndexState;
  current?: number;
  total?: number;
  message?: string;
}

export interface UpdateStatus {
  enabled: boolean;
  /** False only in development: a packaged app can still have updates switched off (OPENAGENT_DISABLE_UPDATES=1). */
  packaged: boolean;
  currentVersion: string;
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'up-to-date' | 'no-release' | 'error';
  version?: string;
  percent?: number;
  message?: string;
  at: string | null;
}

export interface OpenAgentBridge {
  request(request: { op: string; payload?: Record<string, unknown> }): Promise<unknown>;
  /** Absolute path of a picked or dropped file; '' when it has none (pasted). */
  pathForFile(file: File): string;
  onAgentEvent(callback: (event: AgentEvent) => void): () => void;
  onIndexEvent(callback: (event: IndexEvent) => void): () => void;
  onModelEvent(callback: (status: ModelStatus & { type: 'event'; event: 'model' }) => void): () => void;
  onEstimateEvent(callback: (event: EstimateEvent) => void): () => void;
  onCudaPackEvent(callback: (event: CudaPackEvent) => void): () => void;
  onCloudFallbackEvent(callback: (event: { from: string; to: string }) => void): () => void;
  onCloudTestEvent(callback: (event: Record<string, unknown>) => void): () => void;
  onCatalogueDownloadEvent(callback: (event: CatalogueDownloadEvent) => void): () => void;
  onPerceptionEvent(callback: (event: { type: 'event' } & PerceptionEvent) => void): () => void;
  onEngineEvent(callback: (event: EngineEvent) => void): () => void;
  onBackendStoppedEvent(callback: (event: { type: 'event'; event: 'backend-stopped'; restarting: boolean; message: string }) => void): () => void;
  onUpdateStatus(callback: (status: UpdateStatus) => void): () => void;
}

declare global {
  interface Window {
    openagent: OpenAgentBridge;
  }
}

/** The questions of ask_questions (worker.mjs question-request): each with its options, answered in the chat. */
export interface QuestionRequest {
  requestId: string;
  questions: Array<{ question: string; header?: string; multiple?: boolean; options: Array<{ label: string; description?: string }> }>;
}
export interface QuestionAnswer { selected: string[]; other?: string }
