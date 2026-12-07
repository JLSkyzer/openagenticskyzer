import { useEffect, useState } from 'react';
import { getModelStatus, type ModelStatus } from '../../ipc/bridge';
import { useT } from '../../i18n/useT';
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
  const t = useT();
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
        <Section title={t('ctx.title')} badge="GLOBAL" />
        <Group>
          <div className="flex flex-col gap-2 border-b border-gray-900 px-4 py-3">
            <span className="text-xs font-medium text-gray-300">{t('ctx.limit')}</span>
            <span data-testid="oa-ctx-caption" className="text-xs text-gray-500">
              {t('ctx.caption', { name: status.name ?? t('ctx.noModel'), max: fmt(ctxMax) })}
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
              {t('ctx.tokens', { n: fmt(maxTokens) })}
            </span>
          </div>
          <Row label={t('ctx.reserved')} hint={t('ctx.reservedHint')}>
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
          <Row label={t('ctx.steps')} hint={t('ctx.stepsHint')}>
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
          <Row label={t('ctx.autoCompact')} hint={t('ctx.autoCompactHint')}>
            <Toggle setting="auto_compact" checked={draft.get('auto_compact', true)} onChange={value => draft.set('auto_compact', value)} />
          </Row>
          <Row labelTestId="oa-threshold-label" label={t('ctx.threshold', { n: threshold })} hint={t('ctx.thresholdHint')}>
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
          <Row label={t('ctx.gauge')}>
            <Toggle setting="show_context_bar" checked={draft.get('show_context_bar', true)} onChange={value => draft.set('show_context_bar', value)} />
          </Row>
          <Row label={t('ctx.retention')} hint={t('ctx.retentionHint')} last>
            <select
              data-setting="session_retention_days"
              value={draft.get<number>('session_retention_days', 30)}
              onChange={event => draft.set('session_retention_days', Number(event.target.value))}
              className="w-32 rounded px-2 py-1 text-xs text-gray-200 outline-none"
              style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
            >
              <option value={7}>{t('ctx.days', { n: 7 })}</option>
              <option value={30}>{t('ctx.days', { n: 30 })}</option>
              <option value={90}>{t('ctx.days', { n: 90 })}</option>
              <option value={0}>{t('ctx.forever')}</option>
            </select>
          </Row>
          <p data-testid="oa-retention-note" className="px-4 pb-3 text-xs text-gray-600">
            {t('ctx.retentionNote')}
          </p>
        </Group>
      </div>
    </div>
  );
}
