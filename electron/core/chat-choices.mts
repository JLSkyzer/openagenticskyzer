// Who answers in each project: the local model or Claude (with its model and effort). Kept in the user's data
// (<home>/chat-choices.json), never in the project: a downloaded repository cannot switch to Claude and spend the key.
// A project without a choice follows the global settings. Which local .gguf it uses stays in project-models.mts.
import { isAbsolute, join } from 'node:path';
import { canonicalFolderPath, folderKey } from './folders.mts';
import { JsonStore } from './json-store.mts';
import { ANTHROPIC_EFFORTS, type AnthropicEffort } from './anthropic-provider.mts';

/** The online providers an order can name; the chosen local model always comes last, after them. */
export const CLOUD_ORDER_IDS = ['anthropic', 'google', 'openrouter'] as const;
export type CloudOrderId = typeof CLOUD_ORDER_IDS[number];
export const validOrder = (value: unknown): value is CloudOrderId[] =>
  Array.isArray(value) && value.length > 0 && value.length <= CLOUD_ORDER_IDS.length
  && value.every(v => CLOUD_ORDER_IDS.includes(v as CloudOrderId)) && new Set(value).size === value.length;

export type ChatChoice = { provider: 'local' } | { provider: 'anthropic'; model: string; effort: AnthropicEffort } | { provider: 'cloud'; order: CloudOrderId[] };

// Unreadable is refused, never read as « no choice »: a project set to local would then leave for Anthropic.
export const CHAT_CHOICES_UNREADABLE = 'Le fichier des choix par projet (chat-choices.json) est illisible : il est laissé intact.';

export function validChoice(value: unknown): ChatChoice {
  const v = value as { provider?: unknown; model?: unknown; effort?: unknown; order?: unknown } | null;
  if (v?.provider === 'local') return { provider: 'local' };
  if (v?.provider === 'cloud' && validOrder(v.order)) return { provider: 'cloud', order: [...v.order] };
  if (v?.provider === 'anthropic' && typeof v.model === 'string' && /^claude-[a-z0-9.-]{1,80}$/.test(v.model)
    && ANTHROPIC_EFFORTS.includes(v.effort as AnthropicEffort)) {
    return { provider: 'anthropic', model: v.model, effort: v.effort as AnthropicEffort };
  }
  throw new Error('Choix de modèle invalide');
}

function objectOf(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(CHAT_CHOICES_UNREADABLE);
  return { ...raw as Record<string, unknown> };
}

export class ChatChoices {
  private readonly file: string;
  private readonly store = new JsonStore();
  constructor(home: string) {
    if (!isAbsolute(home)) throw new Error('Répertoire de données absolu requis');
    this.file = join(home, 'chat-choices.json');
  }

  private async all(): Promise<Record<string, unknown>> {
    let raw: unknown;
    try { raw = await this.store.read<unknown>(this.file, {}); } catch { throw new Error(CHAT_CHOICES_UNREADABLE); }
    return objectOf(raw);
  }

  /** The project's own choice, or null. */
  async get(folder: unknown): Promise<ChatChoice | null> {
    if (typeof folder !== 'string' || !isAbsolute(folder)) return null;
    const entry = (await this.all())[folderKey(await canonicalFolderPath(folder))];
    return entry === undefined ? null : validChoice(entry);
  }

  async set(folder: string, choice: ChatChoice): Promise<void> {
    if (typeof folder !== 'string' || !isAbsolute(folder)) throw new Error('Dossier absolu requis');
    const key = folderKey(await canonicalFolderPath(folder));
    const value = validChoice(choice);
    await this.all();
    await this.store.update<unknown>(this.file, {}, current => ({ ...objectOf(current), [key]: value }), { backup: false });
  }
}

/** What a send in `folder` runs on: the project's choice, else the global settings. */
export async function chatChoiceFor(settings: { global(): Promise<Record<string, any>> }, choices: ChatChoices, folder: unknown): Promise<ChatChoice> {
  const own = await choices.get(folder);
  if (own) return own;
  const global = await settings.global();
  if (global.chat_provider === 'cloud' && validOrder(global.cloud_order)) return { provider: 'cloud', order: [...global.cloud_order] };
  return global.chat_provider === 'anthropic'
    ? { provider: 'anthropic', model: global.anthropic_model, effort: global.anthropic_effort }
    : { provider: 'local' };
}
