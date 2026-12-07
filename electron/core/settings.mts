import { join, isAbsolute } from 'node:path';
import { JsonStore, metadataDirectory, object } from './json-store.mts';
import { perceptionModel } from './perception-catalogue.mts';
import type { TurnLogLevel } from './turn-log.mts';
import { validOrder } from './chat-choices.mts';
import { backupConfig } from './config-backup.mts';

export const globalDefaults = {
  agent_mode: 'auto', auto_compact: true, compact_threshold: 70,
  max_tokens: null as number | null, reserved_tokens: 2048, max_steps: 400, show_context_bar: true,
  session_retention_days: 30, animations: true, restore_last_folder: true,
  // Writes (files, git, memory) ask by default since 2026-10-03, as Python's "demander" did; web search does not.
  permission_mode: 'demander', shell_ask: true, files_ask: true, search_ask: false,
  data_dir: '', theme: 'dark', accent_color: '#3b82f6', onboarding_done: false,
  // Which entry of the .gguf library (gguf-library.mts) is the active model, if any — empty means none is
  // selected yet, and a turn is refused (core/active-model.mts). Not a secret: just an id.
  active_local_model: '',
  // « Dossier des modèles » (Matériel): where the catalogue downloads a model. '' is <data home>/models. Changing it moves
  // nothing: the library keeps the absolute paths of the models already there, and a started download keeps its folder.
  models_dir: '',
  // « Contexte des modèles locaux »: the engine context asked for, capped by the model (context-budget.mts::localContextSize).
  local_context: 32768 as number | 'max',
  // « Libérer le modèle après » (Matériel): minutes without any turn before the local model is unloaded (core/idle-unload.mts).
  // 0: never — the model stays loaded as before.
  idle_unload_minutes: 0,
  // « Crochets » (Réglages › Permissions, P-010 idea 35): the user's hooks.json files run before tool calls. false cuts them all.
  hooks_enabled: true,
  // « Langue » (P-013): auto follows the system language (core/i18n); fr | en forces it. Texts sent to the model follow it.
  language: 'auto' as 'auto' | 'fr' | 'en',
  // « Synchronisation » (P-011 ideas 45-47): copy the skills of ~/.claude/skills into the data home at each start. Off by default.
  sync_claude_skills: false,
  // P-011 ideas 46, 48, 53, 55: the same, per category (each off by default): CLAUDE.md, the `memory/` notes, and a copy of the
  // transcripts kept before Claude's own purge.
  sync_claude_md: false, sync_claude_memory: false, backup_claude_transcripts: false,
  // P-014: the Claude plugins the user turned on, by registry id (`name@marketplace`). Empty: none is read or copied.
  claude_plugins: [] as string[],
  // « Longueur maximale de la réflexion » (Matériel): the built-in engine's cap on thought tokens per reply. null: no
  // limit, and no `budgets` sent at all — the request is today's (local-engine.mts::thoughtBudget).
  max_thought_tokens: null as number | null,
  // « Moteur » (hardware and offload, Task 10): auto | cuda | vulkan | cpu, applied at the next app start
  // (core/llama-runtime.mts decides the backend once per worker; main.cjs reads it before creating the worker).
  gpu_backend: 'auto' as 'auto' | 'cuda' | 'vulkan' | 'cpu',
  // « Indexation sur la carte graphique » (Matériel, Windows): the code index is embedded by DirectML with the fp32 model
  // downloaded into <data home>/embeddings-gpu (core/embeddings-gpu.mts). Off by default: the card is also the player's.
  index_gpu: false,
  // « Journal des tours » (core/turn-log.mts): full (the default, the user's request) | metadata (no contents) | off.
  turn_log: 'full' as TurnLogLevel,
  // « Perception » (images read by a second local model): off until the user turns it on. The model is an id of
  // core/perception-catalogue.mts, '' when none is chosen. A project's own choice is core/perception-store.mts.
  perception_enabled: false, perception_model: '',
  // The model that listens (sound and video soundtracks): '' or the id of a catalogue model that can listen.
  perception_audio_model: '',
  // « Claude » : who answers. `local` is the active .gguf; `anthropic` is Claude through the user's own API key
  // (core/anthropic-provider.mts; the key itself is never a setting, see core/anthropic-key.cjs). Global only.
  chat_provider: 'local' as 'local' | 'anthropic' | 'cloud',
  anthropic_model: 'claude-opus-5-5', anthropic_effort: 'medium',
  // « Modèles en ligne » : with chat_provider 'cloud', these providers are tried in this order and the quota of one that
  // is spent passes the turn to the next (core/provider-chain.mts). Models are ids typed by the user; keys are never settings.
  cloud_order: ['anthropic', 'google', 'openrouter'] as string[],
  openrouter_model: 'openrouter/free', google_model: 'gemini-2.5-flash',
  // The chosen local model closes the order: it answers when every online provider is out of quota. Requests are then
  // sized for its context, so that the hand-over always fits.
  cloud_local_fallback: true,
};
export const projectDefaults = {
  agent_mode: 'inherit', ignored_patterns: 'node_modules/, .env, dist/',
  // The local model's context for this folder ('inherit': Réglages › Matériel), e.g. 32k here and 128k elsewhere.
  local_context: 'inherit' as 'inherit' | number | 'max',
  custom_prompt: '', override_permissions: false,
};
type Config = Record<string, any>;
type Rule = (v: unknown) => boolean;
const choice = (...values: unknown[]): Rule => v => values.includes(v);
const bool: Rule = v => typeof v === 'boolean';
const text = (max: number): Rule => v => typeof v === 'string' && v.length <= max && !v.includes('\0');
const integer = (min: number, max: number): Rule => v => Number.isInteger(v) && Number(v) >= min && Number(v) <= max;
const permissionRules = {
  permission_mode: choice('demander', 'auto', 'strict'), shell_ask: bool, files_ask: bool, search_ask: bool,
};
const globalRules: Record<string, Rule> = {
  agent_mode: choice('ask', 'auto', 'plan'), auto_compact: bool, compact_threshold: integer(40, 95),
  max_tokens: v => v === null || integer(2048, 2097152)(v), reserved_tokens: integer(1, 65536), max_steps: integer(20, 2000),
  local_context: choice(16384, 32768, 65536, 131072, 'max'),
  idle_unload_minutes: choice(0, 5, 15, 30, 60),
  hooks_enabled: bool, language: choice('auto', 'fr', 'en'),
  sync_claude_skills: bool, sync_claude_md: bool, sync_claude_memory: bool, backup_claude_transcripts: bool,
  claude_plugins: v => Array.isArray(v) && v.length <= 200 && v.every(id => typeof id === 'string' && /^[\w.-]{1,100}@[\w.-]{1,100}$/.test(id)),
  max_thought_tokens: v => v === null || choice(512, 1024, 2048, 4096, 8192)(v),
  gpu_backend: choice('auto', 'cuda', 'vulkan', 'cpu'),
  index_gpu: bool,
  turn_log: choice('full', 'metadata', 'off'),
  perception_enabled: bool,
  perception_model: v => v === '' || (typeof v === 'string' && perceptionModel(v) !== null),
  perception_audio_model: v => v === '' || (typeof v === 'string' && perceptionModel(v)?.audio === true),
  show_context_bar: bool, session_retention_days: choice(0, 7, 30, 90), animations: bool,
  restore_last_folder: bool, ...permissionRules,
  data_dir: text(1000), hf_token: text(1000),
  // Data directory changes have a separate, transactional migration operation.
  theme: choice('dark', 'light'), accent_color: v => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v),
  onboarding_done: bool,
  active_local_model: text(200),
  chat_provider: choice('local', 'anthropic', 'cloud'),
  cloud_order: v => validOrder(v), cloud_local_fallback: bool,
  openrouter_model: v => typeof v === 'string' && /^[A-Za-z0-9._:\/-]{1,200}$/.test(v),
  google_model: v => typeof v === 'string' && /^[A-Za-z0-9._:\/-]{1,200}$/.test(v),
  anthropic_model: v => typeof v === 'string' && /^claude-[a-z0-9.-]{1,80}$/.test(v),
  anthropic_effort: choice('low', 'medium', 'high', 'xhigh', 'max'),
  models_dir: v => v === '' || (text(1000)(v) && isAbsolute(v as string)),
};
const projectRules: Record<string, Rule> = {
  agent_mode: choice('inherit', 'ask', 'auto', 'plan'), ignored_patterns: text(10000),
  custom_prompt: text(50000), override_permissions: bool, ...permissionRules,
  local_context: choice('inherit', 16384, 32768, 65536, 131072, 'max'),
};

export type Relaxations = Record<string, { project: unknown; global: unknown }>;
/** Fields a project can use to make the agent MORE permissive than the global settings. */
export const RELAXABLE_KEYS: readonly string[] = [...Object.keys(permissionRules), 'agent_mode'];
const PERMISSION_MODE_RANK: Record<string, number> = { auto: 0, demander: 1, strict: 2 };
const READ_ONLY_MODES = new Set(['ask', 'plan']);

/** True when using `project` for `key` instead of `global` would make the agent more permissive. */
function isRelaxation(key: string, project: unknown, global: unknown): boolean {
  if (key === 'shell_ask' || key === 'files_ask' || key === 'search_ask') return project === false && global === true;
  if (key === 'permission_mode') return PERMISSION_MODE_RANK[String(project)] < PERMISSION_MODE_RANK[String(global)];
  if (key === 'agent_mode') return project === 'auto' && READ_ONLY_MODES.has(String(global));
  return false;
}

/** What a project's own config.json would relax, field by field — the part a repository could ship to
 * switch off confirmations. A stricter-or-equal value is not listed: it needs no approval. */
export function relaxationsOf(global: Config, project: Config): Relaxations {
  const result: Relaxations = {};
  if (project.override_permissions) {
    for (const key of Object.keys(permissionRules)) {
      if (Object.hasOwn(project, key) && isRelaxation(key, project[key], global[key])) {
        result[key] = { project: project[key], global: global[key] };
      }
    }
  }
  if (project.agent_mode !== 'inherit' && isRelaxation('agent_mode', project.agent_mode, global.agent_mode)) {
    result.agent_mode = { project: project.agent_mode, global: global.agent_mode };
  }
  return result;
}

function validatePatch(patch: unknown, rules: Record<string, Rule>) {
  object(patch);
  for (const [key, value] of Object.entries(patch)) {
    if (!Object.hasOwn(rules, key) || !rules[key](value)) throw new Error(`Paramètre invalide : ${key}`);
  }
}
function validateContext(config: Config) {
  if (config.max_tokens !== null && config.reserved_tokens >= config.max_tokens) {
    throw new Error('Les tokens réservés doivent être inférieurs à la limite de contexte');
  }
}
function validateSaved(saved: Config, rules: Record<string, Rule>) {
  for (const [key, value] of Object.entries(saved)) {
    if (Object.hasOwn(rules, key) && !rules[key](value)) throw new Error(`Paramètre historique invalide : ${key}`);
  }
}
export class SettingsService {
  readonly home: string;
  private store = new JsonStore();
  constructor(home: string) {
    if (!isAbsolute(home)) throw new Error('Répertoire de données absolu requis');
    this.home = home;
  }
  async global(): Promise<Config> {
    const saved = await this.store.read(join(this.home, 'config.json'), {});
    object(saved);
    // A perception model id this build does not know (a downgrade, a catalogue change) reads as none: every read and
    // save of the settings goes on, and readiness says no model is chosen. Writes stay strict (validatePatch).
    const unknown = (key: string) => typeof saved[key] === 'string' && !globalRules[key](saved[key]);
    const read = { ...saved, ...(unknown('perception_model') ? { perception_model: '' } : {}), ...(unknown('perception_audio_model') ? { perception_audio_model: '' } : {}) };
    validateSaved(read, globalRules);
    return { ...globalDefaults, ...read };
  }
  async project(folder: string): Promise<Config> {
    const saved = await this.store.read(join(await metadataDirectory(folder), 'config.json'), {});
    object(saved);
    validateSaved(saved, projectRules);
    // The file is repo-shipped or hand-edited content: only the keys a project may set are kept (the file itself is
    // not rewritten). Any other key — max_tokens, reserved_tokens, an unknown one — would otherwise slip into
    // effective() and override the global value without any approval.
    const kept = Object.fromEntries(Object.entries(saved).filter(([key]) => Object.hasOwn(projectRules, key)));
    return { ...projectDefaults, ...kept };
  }
  async publicGlobal() {
    const saved = await this.global();
    const result: Config = {};
    for (const key of Object.keys(globalDefaults)) result[key] = saved[key];
    result.hf_token_configured = typeof saved.hf_token === 'string' && saved.hf_token.length > 0;
    // The real, currently-resolved absolute data directory — distinct from the `data_dir` setting
    // above (an inert display field the migration operation itself never needs to read or write).
    result.data_home = this.home;
    // OPENAGENT_SKIP_ONBOARDING=1 reports the first-launch wizard as already done WITHOUT writing anything: the
    // tests (which all start on an empty data directory) set it so the wizard does not cover the interface they
    // drive. Here, in the one place every reader of the global settings goes through — the worker AND the tests
    // that use this service directly. Only the exact value "1" counts, and it can only ever mean "done".
    if (process.env.OPENAGENT_SKIP_ONBOARDING === '1') result.onboarding_done = true;
    return result;
  }
  async saveGlobal(patch: Config) {
    validatePatch(patch, globalRules);
    await backupConfig(this.home).catch(() => {}); // P-010 idea 39: a backup that fails never stops the save
    await this.store.update<Config>(join(this.home, 'config.json'), {}, saved => {
      object(saved);
      const result = { ...saved, ...patch };
      validateContext({ ...globalDefaults, ...result });
      return result;
    });
    return this.global();
  }
  /** Drops every custom global value (secrets included) so all defaults apply again. */
  async resetGlobal() {
    await backupConfig(this.home).catch(() => {});
    await this.store.update<Config>(join(this.home, 'config.json'), {}, () => ({}));
    return this.publicGlobal();
  }
  async saveProject(folder: string, patch: Config) {
    validatePatch(patch, projectRules);
    await this.store.update<Config>(join(await metadataDirectory(folder), 'config.json'), {}, saved => {
      object(saved); return { ...saved, ...patch };
    });
    return this.project(folder);
  }
  /** A project value applies when it is stricter-or-equal to the global one, or when it is a
   * relaxation the user approved at exactly this value (core/project-trust.mts). Without
   * `approvedRelaxations`, no relaxation applies: a repository cannot ship its own permissions. */
  async effective(folder: string, { approvedRelaxations = {} }: { approvedRelaxations?: Record<string, unknown> } = {}) {
    const [global, project] = await Promise.all([this.global(), this.project(folder)]);
    const result = { ...global, ...project };
    const allowed = (key: string, value: unknown) => !isRelaxation(key, value, global[key]) || approvedRelaxations[key] === value;
    for (const key of Object.keys(permissionRules)) {
      const fromProject = project.override_permissions && Object.hasOwn(project, key) && allowed(key, project[key]);
      result[key] = fromProject ? project[key] : global[key];
    }
    const mode = project.agent_mode === 'inherit' ? global.agent_mode : project.agent_mode;
    result.agent_mode = allowed('agent_mode', mode) ? mode : global.agent_mode;
    result.local_context = project.local_context === undefined || project.local_context === 'inherit' ? global.local_context : project.local_context;
    return result;
  }
}
