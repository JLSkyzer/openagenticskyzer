import { useCallback, useEffect, useState } from 'react';
import type { SettingsDraft } from './useSettingsDraft';
import { Group, Row, Section } from './parts';
import { anthropicKey, listAnthropicModels } from '../../ipc/bridge';
import { cleanIpcError } from '../../ipc/errors';
import { useToast } from '../../state/ToastProvider';

const field = 'rounded-lg border border-gray-700 bg-gray-900 px-2 py-1 text-xs text-gray-300';
const EFFORTS: [string, string][] = [['low', 'Faible'], ['medium', 'Moyen'], ['high', 'Élevé'], ['xhigh', 'Très élevé'], ['max', 'Maximum']];

/** « Claude »: who answers, the user's API key (kept encrypted by the main process), the model and the effort. */
export function ClaudeSection({ draft }: { draft: SettingsDraft }) {
  const { notify } = useToast();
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
      notify('Clé enregistrée, chiffrée par le système.', 'positive');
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
      <Section title="Claude (API Anthropic)" badge="GLOBAL" />
      <Group>
        <Row label="Qui répond" hint="Avec Claude, tes messages et les fichiers lus partent chez Anthropic, et chaque message est facturé sur ta clé">
          <select data-setting="chat_provider" className={field} value={provider} onChange={event => draft.set('chat_provider', event.target.value)}>
            <option value="local">Modèle local (.gguf)</option>
            <option value="anthropic">Claude (clé API)</option>
            <option value="cloud">Modèles en ligne (ordre ci-dessous)</option>
          </select>
        </Row>
        <Row label="Clé API" hint={configured ? 'Une clé est enregistrée' : 'Créée sur la console Anthropic, facturée à part de l’abonnement Claude'}>
          <input type="password" data-testid="oa-anthropic-key" className={field} value={key} placeholder={configured ? '••••••••' : 'sk-ant-…'}
            onChange={event => setKey(event.target.value)} autoComplete="off" />
          <button type="button" className={field} disabled={!key.trim()} onClick={() => void saveKey()}>Enregistrer la clé</button>
          {configured && <button type="button" className={field} onClick={() => void clearKey()}>Retirer</button>}
        </Row>
        <Row label="Modèle" hint={models.length ? 'Liste fournie par l’API pour ta clé' : 'La liste apparaît une fois la clé enregistrée'}>
          <select data-setting="anthropic_model" className={field} value={model} onChange={event => draft.set('anthropic_model', event.target.value)}>
            {listed.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Row>
        <Row label="Effort" hint="Plus il est élevé, plus Claude réfléchit, et plus cela coûte" last>
          <select data-setting="anthropic_effort" className={field} value={draft.get<string>('anthropic_effort', 'medium')}
            onChange={event => draft.set('anthropic_effort', event.target.value)}>
            {EFFORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Row>
      </Group>
    </div>
  );
}
