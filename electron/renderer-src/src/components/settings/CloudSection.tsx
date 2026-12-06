import { useEffect, useState } from 'react';
import { CloudTest } from './CloudTest';
import type { SettingsDraft } from './useSettingsDraft';
import { Group, Row, Section } from './parts';
import { cloudKey } from '../../ipc/bridge';
import { cleanIpcError } from '../../ipc/errors';
import { useToast } from '../../state/ToastProvider';

const field = 'rounded-lg border border-gray-700 bg-gray-900 px-2 py-1 text-xs text-gray-300';
type CloudId = 'anthropic' | 'google' | 'openrouter';
const NAMES: Record<CloudId, string> = { anthropic: 'Claude', google: 'Google AI Studio', openrouter: 'OpenRouter' };
const ALL: CloudId[] = ['anthropic', 'google', 'openrouter'];

const HOW: Record<'google' | 'openrouter', { url: string; steps: string }> = {
  google: {
    url: 'https://aistudio.google.com/apikey',
    steps: '1. Ouvre aistudio.google.com/apikey et connecte-toi avec ton compte Google. 2. Clique « Create API key » (« Créer une clé API »). 3. Copie la clé (elle commence par AIza) et colle-la ici. Le palier gratuit a des limites par minute et par jour ; ses données peuvent servir à l’entraînement de Google.',
  },
  openrouter: {
    url: 'https://openrouter.ai/keys',
    steps: '1. Crée un compte sur openrouter.ai. 2. Ouvre « Keys » (openrouter.ai/keys) puis « Create Key ». 3. Copie la clé (elle commence par sk-or-) et colle-la ici. Les modèles dont l’identifiant finit par :free, ou « openrouter/free », sont gratuits avec des limites par minute et par jour.',
  },
};

function KeyRow({ provider, model, draft, last }: { provider: 'google' | 'openrouter'; model: string; draft: SettingsDraft; last?: boolean }) {
  const { notify } = useToast();
  const [configured, setConfigured] = useState(false);
  const [key, setKey] = useState('');
  useEffect(() => {
    let alive = true;
    cloudKey(provider, 'status').then(s => { if (alive) setConfigured(s.configured); }).catch(() => {});
    return () => { alive = false; };
  }, [provider]);
  const save = async () => {
    try { setConfigured((await cloudKey(provider, 'set', key)).configured); setKey(''); notify('Clé enregistrée, chiffrée par le système.', 'positive'); }
    catch (error) { notify(cleanIpcError(error), 'negative'); }
  };
  const clear = async () => {
    try { setConfigured((await cloudKey(provider, 'clear')).configured); }
    catch (error) { notify(cleanIpcError(error), 'negative'); }
  };
  const setting = provider === 'google' ? 'google_model' : 'openrouter_model';
  return (
    <>
      <Row label={`${NAMES[provider]} — clé API`} hint={configured ? 'Une clé est enregistrée' : HOW[provider].steps}>
        <input type="password" className={field} value={key} placeholder={configured ? '••••••••' : 'Colle ta clé'} autoComplete="off" onChange={e => setKey(e.target.value)} />
        <button type="button" className={field} disabled={!key.trim()} onClick={() => void save()}>Enregistrer la clé</button>
        {configured && <button type="button" className={field} onClick={() => void clear()}>Retirer</button>}
        <a className={field} href={HOW[provider].url} target="_blank" rel="noreferrer">Ouvrir la page des clés</a>
      </Row>
      <Row label={`${NAMES[provider]} — modèle`} hint={provider === 'openrouter' ? 'Identifiant exact, par exemple openrouter/free ou un modèle en :free' : 'Identifiant exact du modèle Gemini, par exemple gemini-2.5-flash'} last={last}>
        <input data-setting={setting} className={field} value={model} onChange={e => draft.set(setting, e.target.value.trim())} />
      </Row>
    </>
  );
}

/** « Modèles en ligne »: OpenRouter and Google AI Studio keys, their models, and the order tried when a quota is spent. */
export function CloudSection({ draft }: { draft: SettingsDraft }) {
  const order = draft.get<string[]>('cloud_order', ALL).filter((id): id is CloudId => ALL.includes(id as CloudId));
  const shown = [...order, ...ALL.filter(id => !order.includes(id))];
  const move = (index: number, by: number) => {
    const next = [...shown];
    const target = index + by;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    draft.set('cloud_order', next);
  };
  return (
    <div>
      <Section title="Modèles en ligne (OpenRouter, Google AI Studio)" badge="GLOBAL" />
      <Group>
        <Row label="Ordre d’essai" hint="Choisis « Modèles en ligne » dans « Qui répond » (Claude, ci-dessus). Quand un fournisseur refuse faute de quota gratuit, le message passe au suivant. Le modèle local choisi vient en dernier (case ci-dessous) ; tes messages partent chez le fournisseur en ligne en cours.">
          <ol className="flex flex-col gap-1">
            {shown.map((id, index) => (
              <li key={id} className="flex items-center gap-1 text-xs text-gray-300">
                <span>{index + 1}. {NAMES[id]}</span>
                <button type="button" className={field} aria-label={`Monter ${NAMES[id]}`} disabled={index === 0} onClick={() => move(index, -1)}>↑</button>
                <button type="button" className={field} aria-label={`Descendre ${NAMES[id]}`} disabled={index === shown.length - 1} onClick={() => move(index, 1)}>↓</button>
              </li>
            ))}
          </ol>
        </Row>
        <Row label="Modèle local en dernier recours" hint="Quand tous les fournisseurs en ligne sont à court de quota, le modèle local choisi répond. Les requêtes sont alors dimensionnées pour son contexte (plus court), même quand un fournisseur en ligne répond.">
          <input type="checkbox" data-setting="cloud_local_fallback" checked={draft.get<boolean>('cloud_local_fallback', true)} onChange={e => draft.set('cloud_local_fallback', e.target.checked)} />
        </Row>
        <KeyRow provider="google" model={draft.get<string>('google_model', 'gemini-2.5-flash')} draft={draft} />
        <KeyRow provider="openrouter" model={draft.get<string>('openrouter_model', 'openrouter/free')} draft={draft} />
        <CloudTest folder={null} />
      </Group>
    </div>
  );
}
