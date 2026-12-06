import { useCallback, useEffect, useState } from 'react';
import { anthropicKey, getChatChoice, listAnthropicModels, onSettingsChanged, setChatChoice, type ChatChoice } from '../../ipc/bridge';
import { cleanIpcError } from '../../ipc/errors';
import { useToast } from '../../state/ToastProvider';

const field = 'rounded border border-gray-800 bg-transparent px-1 py-0.5 text-[11px] text-gray-400 hover:border-purple-500';
const EFFORTS: [string, string][] = [['low', 'Faible'], ['medium', 'Moyen'], ['high', 'Élevé'], ['xhigh', 'Très élevé'], ['max', 'Maximum']];
const FALLBACK = [
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5' },
];

/** The bar under the input: who answers in this project (the local model or a Claude model) and Claude's effort.
 * Which local .gguf answers is chosen with the model button. A change applies from the next message. */
export function ChatChoiceBar({ activeFolder }: { activeFolder: string | null }) {
  const { notify } = useToast();
  const [choice, setChoice] = useState<ChatChoice | null>(null);
  const [models, setModels] = useState(FALLBACK);
  const [version, setVersion] = useState(0);
  useEffect(() => onSettingsChanged(() => setVersion(v => v + 1)), []);

  useEffect(() => {
    let alive = true;
    setChoice(null);
    getChatChoice(activeFolder).then(value => { if (alive) setChoice(value); }).catch(error => notify(cleanIpcError(error), 'negative'));
    return () => { alive = false; };
  }, [activeFolder, version, notify]);

  // The account's own list once a key is saved; a short built-in one meanwhile or if the API cannot be reached.
  useEffect(() => {
    let alive = true;
    anthropicKey('status').then(async status => {
      if (!status.configured) return;
      const listed = await listAnthropicModels();
      if (alive && listed.length) setModels(listed);
    }).catch(() => {});
    return () => { alive = false; };
  }, [version]);

  const apply = useCallback((next: ChatChoice) => {
    setChatChoice(activeFolder, next).then(setChoice).catch(error => notify(cleanIpcError(error), 'negative'));
  }, [activeFolder, notify]);

  if (!choice) return null;
  const effort = choice.provider === 'anthropic' ? choice.effort : 'medium';
  const options = choice.provider === 'anthropic' && !models.some(m => m.id === choice.model) ? [{ id: choice.model, name: choice.model }, ...models] : models;
  return (
    <div className="flex items-center gap-1">
      <select data-testid="oa-chat-choice" aria-label="Qui répond dans ce projet" className={field}
        title={activeFolder ? 'Mémorisé pour ce projet' : 'Choix par défaut'}
        value={choice.provider === 'local' ? 'local' : choice.model}
        onChange={event => apply(event.target.value === 'local' ? { provider: 'local' } : { provider: 'anthropic', model: event.target.value, effort })}>
        <option value="local" className="bg-gray-900">Modèle local</option>
        {options.map(m => <option key={m.id} value={m.id} className="bg-gray-900">{m.name}</option>)}
      </select>
      {choice.provider === 'anthropic' && (
        <select data-testid="oa-chat-effort" aria-label="Effort de Claude" className={field} value={choice.effort}
          onChange={event => apply({ ...choice, effort: event.target.value })}>
          {EFFORTS.map(([value, label]) => <option key={value} value={value} className="bg-gray-900">{label}</option>)}
        </select>
      )}
    </div>
  );
}
