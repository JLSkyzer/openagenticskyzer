import { useCallback, useEffect, useState } from 'react';
import type { SettingsDraft } from './useSettingsDraft';
import { Group, Row, Section } from './parts';
import { anthropicKey, listAnthropicModels } from '../../ipc/bridge';
import { cleanIpcError } from '../../ipc/errors';
import { useToast } from '../../state/ToastProvider';
import { useT } from '../../i18n/useT';

const field = 'rounded-lg border border-gray-700 bg-gray-900 px-2 py-1 text-xs text-gray-300';
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

/** « Claude »: who answers, the user's API key (kept encrypted by the main process), the model and the effort. */
export function ClaudeSection({ draft }: { draft: SettingsDraft }) {
  const { notify } = useToast();
  const t = useT();
  const [configured, setConfigured] = useState(false);
  const [key, setKey] = useState('');
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  const provider = draft.get<string>('chat_provider', 'local');
  const model = draft.get<string>('anthropic_model', 'claude-opus-5-5');

  const loadModels = useCallback(async () => {
    try { setModels(await listAnthropicModels()); }
    catch (error) { notify(cleanIpcError(error), 'negative'); }
  }, [notify]);

  useEffect(() => {
    let alive = true;
    anthropicKey('status').then(status => {
      if (!alive) return;
      setConfigured(status.configured);
      if (status.configured) void loadModels();
    }).catch(() => {});
    return () => { alive = false; };
  }, [loadModels]);

  const saveKey = async () => {
    try {
      const status = await anthropicKey('set', key);
      setKey('');
      setConfigured(status.configured);
      notify(t('claude.keySaved'), 'positive');
      await loadModels();
    } catch (error) { notify(cleanIpcError(error), 'negative'); }
  };
  const clearKey = async () => {
    try { setConfigured((await anthropicKey('clear')).configured); setModels([]); }
    catch (error) { notify(cleanIpcError(error), 'negative'); }
  };

  const listed = models.some(m => m.id === model) ? models : [{ id: model, name: model }, ...models];
  return (
    <div>
      <Section title={t('claude.title')} badge="GLOBAL" />
      <Group>
        <Row label={t('claude.whoLabel')} hint={t('claude.whoHint')}>
          <select data-setting="chat_provider" className={field} value={provider} onChange={event => draft.set('chat_provider', event.target.value)}>
            <option value="local">{t('claude.optLocal')}</option>
            <option value="anthropic">{t('claude.optAnthropic')}</option>
            <option value="cloud">{t('claude.optCloud')}</option>
          </select>
        </Row>
        <Row label={t('claude.keyLabel')} hint={configured ? t('claude.keyStored') : t('claude.keyHint')}>
          <input type="password" data-testid="oa-anthropic-key" className={field} value={key} placeholder={configured ? '••••••••' : 'sk-ant-…'}
            onChange={event => setKey(event.target.value)} autoComplete="off" />
          <button type="button" className={field} disabled={!key.trim()} onClick={() => void saveKey()}>{t('claude.saveKey')}</button>
          {configured && <button type="button" className={field} onClick={() => void clearKey()}>{t('claude.remove')}</button>}
        </Row>
        <Row label={t('claude.modelLabel')} hint={models.length ? t('claude.modelHintListed') : t('claude.modelHintEmpty')}>
          <select data-setting="anthropic_model" className={field} value={model} onChange={event => draft.set('anthropic_model', event.target.value)}>
            {listed.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Row>
        <Row label={t('claude.effortLabel')} hint={t('claude.effortHint')} last>
          <select data-setting="anthropic_effort" className={field} value={draft.get<string>('anthropic_effort', 'medium')}
            onChange={event => draft.set('anthropic_effort', event.target.value)}>
            {EFFORTS.map(value => <option key={value} value={value}>{t(`claude.effort.${value}`)}</option>)}
          </select>
        </Row>
      </Group>
    </div>
  );
}
