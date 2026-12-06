import { useEffect, useState } from 'react';
import { getModelStatus, type ModelStatus } from '../../ipc/bridge';
import type { SettingsDraft } from './useSettingsDraft';
import { Group, Row, Section, Toggle } from './parts';
import { DEFAULT_LOCAL_CONTEXT, MIN_LOCAL_CONTEXT, type LocalContextSetting } from '../../../../core/context-budget.mts';
import { maxTokensSliderMax } from './hardware-view';

// Node's SettingsService rejects a context limit below 2048 (settings.py's slider started
// at 2000), so the smallest value the slider can produce is clamped to it.
const MIN_TOKENS = 2048;

const fmt = (n: number) => n.toLocaleString('en-US');

// Mirrors settings.py::_tab_context.
export function ContextTab({ draft, activeFolder }: { draft: SettingsDraft; activeFolder: string | null }) {
  // The slider's top follows the « Contexte des modèles locaux » setting (Matériel tab, same draft), never the engine's
  // window read back from model-status (ruling F6): max_tokens only caps the request window
  // (core/context-budget.mts::effectiveWindow). MIN_LOCAL_CONTEXT with no model at all.
  const [status, setStatus] = useState<ModelStatus>({ id: '', name: null, missing: false, contextWindow: MIN_LOCAL_CONTEXT, loaded: false });
  useEffect(() => {
    let cancelled = false;
    getModelStatus()
      .then(value => {
        if (!cancelled) setStatus(value);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeFolder]);

  const ctxMax = maxTokensSliderMax({ hasModel: Boolean(status.name), setting: draft.get<LocalContextSetting>('local_context', DEFAULT_LOCAL_CONTEXT) });
  const maxTokens = draft.get<number>('max_tokens', Math.floor(ctxMax / 2));
  const threshold = draft.get<number>('compact_threshold', 70);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Section title="Contexte & Mémoire" badge="GLOBAL" />
        <Group>
          <div className="flex flex-col gap-2 border-b border-gray-900 px-4 py-3">
            <span className="text-xs font-medium text-gray-300">Limite de contexte</span>
            <span data-testid="oa-ctx-caption" className="text-xs text-gray-500">
              {`Max du modèle actif (${status.name ?? 'aucun modèle'}) : ${fmt(ctxMax)} tokens`}
            </span>
            <input
              data-setting="max_tokens"
              type="range"
              min={2000}
              max={ctxMax}
              step={1000}
              value={maxTokens}
              onChange={event => draft.set('max_tokens', Math.max(MIN_TOKENS, Number(event.target.value)))}
              className="w-full accent-purple-500"
            />
            <span data-testid="oa-max-tokens-label" className="text-xs text-purple-400">
              {fmt(maxTokens)} tokens
            </span>
          </div>
          <Row label="Tokens réservés pour la réponse" hint="Espace toujours gardé libre pour la génération">
            <input
              data-setting="reserved_tokens"
              type="number"
              min={512}
              max={8192}
              step={256}
              value={draft.get<number>('reserved_tokens', 2048)}
              onChange={event => draft.set('reserved_tokens', Number(event.target.value))}
              className="w-24 rounded px-2 py-1 text-xs text-gray-200 outline-none"
              style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
            />
          </Row>
          <Row label="Appels au modèle par réponse" hint="Garde-fou contre une boucle sans fin. Monte-le pour les longues tâches en autonomie (20 à 2000).">
            <input
              data-setting="max_steps"
              type="number"
              min={20}
              max={2000}
              step={20}
              value={draft.get<number>('max_steps', 400)}
              onChange={event => draft.set('max_steps', Number(event.target.value))}
              className="w-24 rounded px-2 py-1 text-xs text-gray-200 outline-none"
              style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
            />
          </Row>
          <Row label="Auto-compact" hint="Compresse l’historique avant d’atteindre la limite">
            <Toggle setting="auto_compact" checked={draft.get('auto_compact', true)} onChange={value => draft.set('auto_compact', value)} />
          </Row>
          <Row labelTestId="oa-threshold-label" label={`Seuil auto-compact : ${threshold}%`} hint="Déclenche la compression à ce % d’utilisation">
            <input
              data-setting="compact_threshold"
              type="range"
              min={40}
              max={95}
              step={5}
              value={threshold}
              onChange={event => draft.set('compact_threshold', Number(event.target.value))}
              className="w-32 accent-purple-500"
            />
          </Row>
          <Row label="Afficher la jauge de contexte">
            <Toggle setting="show_context_bar" checked={draft.get('show_context_bar', true)} onChange={value => draft.set('show_context_bar', value)} />
          </Row>
          <Row label="Rétention des sessions" hint="Durée de conservation de l’historique" last>
            <select
              data-setting="session_retention_days"
              value={draft.get<number>('session_retention_days', 30)}
              onChange={event => draft.set('session_retention_days', Number(event.target.value))}
              className="w-32 rounded px-2 py-1 text-xs text-gray-200 outline-none"
              style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
            >
              <option value={7}>7 jours</option>
              <option value={30}>30 jours</option>
              <option value={90}>90 jours</option>
              <option value={0}>Indéfiniment</option>
            </select>
          </Row>
          <p data-testid="oa-retention-note" className="px-4 pb-3 text-xs text-gray-600">
            L’historique d’un projet inutilisé au-delà de cette durée est archivé dans le dossier de données (retention-archive), jamais supprimé.
          </p>
        </Group>
      </div>
    </div>
  );
}
