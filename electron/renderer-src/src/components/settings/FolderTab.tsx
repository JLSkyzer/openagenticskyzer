import { useEffect, useState } from 'react';
import { getFolderAccess, pickDataDir, setFolderAccess, type FolderAccessView, getChatChoice, getModelStatus, listGguf, projectModelGet, projectModelSet, setChatChoice, type ChatChoice, type GgufEntry } from '../../ipc/bridge';
import { cleanIpcError } from '../../ipc/errors';
import { Modal } from './Modal';
import { Group, Row, Section } from './parts';
import type { SettingsDraft } from './useSettingsDraft';

function basename(path: string): string {
  return path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || path;
}

// Mirrors settings.py::_tab_folder: the settings that belong to the active project only. The draft belongs to the
// settings dialog, so a change of tab keeps the edits and the dialog's own « Enregistrer » saves them too.
export function FolderTab({ activeFolder, draft }: { activeFolder: string | null; draft: SettingsDraft }) {
  if (!activeFolder) return <div className="text-xs text-gray-600">Aucun dossier actif.</div>;
  return <FolderSettings key={activeFolder} folder={activeFolder} draft={draft} />;
}

function FolderSettings({ folder, draft }: { folder: string; draft: SettingsDraft }) {
  const [editing, setEditing] = useState(false);

  if (!draft.loaded) return null;
  return (
    <div className="flex flex-col gap-5">
      <div>
        <Section title={`Paramètres de ${basename(folder)}`} badge="DOSSIER" />
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-indigo-900 px-3 py-2" style={{ background: '#111' }}>
          <span className="text-sm">📁</span>
          <span data-testid="oa-folder-path" className="truncate font-mono text-xs text-blue-400">
            {folder}
          </span>
        </div>
        <Group>
          <Row label="Mode agent pour ce dossier">
            <select
              data-project-setting="agent_mode"
              value={draft.get<string>('agent_mode', 'inherit')}
              onChange={event => draft.set('agent_mode', event.target.value)}
              className="w-28 rounded px-2 py-1 text-xs text-gray-200 outline-none"
              style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
            >
              {['inherit', 'ask', 'auto', 'plan'].map(mode => (
                <option key={mode} value={mode}>
                  {mode}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Fichiers ignorés" hint="Patterns exclus de la lecture (style .gitignore)">
            <input
              data-project-setting="ignored_patterns"
              value={draft.get<string>('ignored_patterns', '')}
              onChange={event => draft.set('ignored_patterns', event.target.value)}
              className="w-56 rounded px-2 py-1 font-mono text-xs text-gray-200 outline-none"
              style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
            />
          </Row>
          <Row label="Contexte système personnalisé" hint="Instructions injectées au début de chaque session" last>
            <button
              id="oa-prompt-edit-btn"
              onClick={() => setEditing(true)}
              className="rounded bg-indigo-900 px-3 py-1.5 text-xs text-indigo-300 hover:bg-indigo-800"
            >
              ✏️ Éditer
            </button>
          </Row>
        </Group>
      </div>

      <ProjectModelGroup folder={folder} />

      <ProjectCloudGroup folder={folder} />

      <ProjectAccessGroup folder={folder} />

      <div className="flex items-center gap-3">
        <button
          id="oa-folder-save-btn"
          onClick={() => void draft.save()}
          disabled={draft.saving}
          className="rounded-lg bg-purple-700 px-4 py-2 text-xs text-white hover:bg-purple-800 disabled:opacity-60"
        >
          Enregistrer les paramètres du dossier
        </button>
        {draft.status && (
          <span data-testid="oa-folder-status" className="text-xs text-green-500">
            {draft.status}
          </span>
        )}
        {draft.error && (
          <span data-testid="oa-folder-error" className="text-xs text-red-400">
            {draft.error}
          </span>
        )}
      </div>

      {editing && <PromptEditor draft={draft} onClose={() => setEditing(false)} />}
    </div>
  );
}

// « Modèle de ce projet »: « Par défaut » (the default model of the app) or one model of the library, saved at once in
// the user's data — never in the project's .openagent/. Read at the next send: a turn running keeps its model.
function ProjectModelGroup({ folder }: { folder: string }) {
  const [entries, setEntries] = useState<GgufEntry[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The worker's own words for a gone project model: whether the default model answers, or none can (re-review m-c).
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    Promise.all([listGguf(), projectModelGet(folder), getModelStatus(folder).catch(() => null)])
      .then(([list, id, modelStatus]) => { if (!cancelled) { setEntries(list); setChosen(id); setNotice(modelStatus?.notice ?? null); } })
      .catch(error_ => { if (!cancelled) setError(cleanIpcError(error_)); });
    return () => { cancelled = true; };
  }, [folder]);

  const choose = async (value: string) => {
    setError(null);
    setStatus(null);
    setSaving(true);
    try {
      const saved = await projectModelSet(folder, value === '' ? null : value);
      setChosen(saved);
      setStatus(saved === null ? 'Ce projet utilise le modèle par défaut.' : 'Enregistré : utilisé à partir du prochain message.');
    } catch (error_) {
      setError(cleanIpcError(error_));
    } finally {
      setSaving(false);
    }
  };

  // A choice whose model left the library: the default model answers, and the selector says so.
  const gone = chosen !== null && entries !== null && !entries.some(entry => entry.id === chosen);
  return (
    <div>
      <Group>
        <Row
          label="Modèle de ce projet"
          hint="« Par défaut » suit le modèle choisi dans le bouton du modèle. Un modèle précis ne sert qu’à ce projet ; ce choix est gardé dans tes données, pas dans le projet."
          last
        >
          <select
            data-testid="oa-project-model"
            disabled={entries === null || saving}
            value={chosen ?? ''}
            onChange={event => void choose(event.target.value)}
            className="w-56 rounded px-2 py-1 text-xs text-gray-200 outline-none"
            style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
          >
            {/* The gone choice stays selected, so picking « Par défaut » is a change and clears it (T7 review I3). */}
            {gone && <option value={chosen!} disabled>Modèle introuvable</option>}
            <option value="">Par défaut</option>
            {(entries ?? []).map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </Row>
      </Group>
      {gone && (
        <span data-testid="oa-project-model-gone" className="mt-1 block text-xs text-yellow-600">
          {notice ?? 'Le modèle choisi pour ce projet est introuvable.'} Choisis-en un autre ou choisis « Par défaut ».
        </span>
      )}
      {status && <span data-testid="oa-project-model-status" className="mt-1 block text-xs text-green-500">{status}</span>}
      {error && <span data-testid="oa-project-model-error" className="mt-1 block text-xs text-red-400">{error}</span>}
    </div>
  );
}

// « Dossiers autorisés en plus »: folders outside the project that the agent may read and write for THIS project (a
// knowledge base, a shared library). Saved at once in the user's data, never in the project. Writing there still asks.
function ProjectAccessGroup({ folder }: { folder: string }) {
  const [access, setAccess] = useState<FolderAccessView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getFolderAccess(folder).then(value => { if (alive) setAccess(value); }).catch(reason => { if (alive) setError(cleanIpcError(reason)); });
    return () => { alive = false; };
  }, [folder]);
  const save = async (patch: { folders?: string[]; bypass?: boolean; exceptions?: string[] }) => {
    setError(null);
    try { setAccess(await setFolderAccess(folder, patch)); }
    catch (reason) { setError(cleanIpcError(reason)); }
  };
  const pick = async (key: 'folders' | 'exceptions') => {
    const picked = await pickDataDir().catch(() => null);
    if (picked && access) await save({ [key]: [...access[key], picked] });
  };
  const list = (key: 'folders' | 'exceptions') => (access?.[key] ?? []).map(dir => (
    <div key={dir} className="flex items-center gap-2 text-xs text-gray-300">
      <span className="font-mono">{dir}</span>
      <button type="button" aria-label="Retirer ce dossier" title="Retirer" onClick={() => void save({ [key]: access![key].filter(item => item !== dir) })} className="text-gray-500 hover:text-red-400">✕</button>
    </div>
  ));
  const addButton = 'rounded-lg border border-gray-700 bg-gray-900 px-3 py-1 text-xs text-gray-300 hover:border-purple-500 disabled:opacity-50';
  return (
    <div>
      <Group>
        <Row
          label="Dossiers autorisés en plus"
          hint="Dossiers hors du projet que l’agent peut lire et modifier pour CE projet (une base de connaissances, par exemple). Ses écritures demandent toujours ton accord. Les .env et .git y restent protégés."
          last={!access?.bypass}
        >
          <div data-testid="oa-project-access" className="flex flex-col items-start gap-1">
            {list('folders')}
            <button type="button" disabled={access === null} onClick={() => void pick('folders')} className={addButton}>+ Ajouter un dossier…</button>
          </div>
        </Row>
        <Row
          label="Accès étendu à tout le disque"
          hint="Mode bypass : l’agent peut lire et modifier n’importe où, sauf les dossiers d’exception ci-dessous. Ses écritures demandent toujours ton accord, mais il peut lire presque tout : n’active ça que pour un projet de confiance."
          last={!access?.bypass}
        >
          <input data-testid="oa-project-bypass" type="checkbox" checked={access?.bypass ?? false} disabled={access === null} onChange={event => void save({ bypass: event.target.checked })} />
        </Row>
        {access?.bypass && (
          <Row label="Dossiers d’exception" hint="Jamais accessibles en mode étendu. Les dossiers du système, des programmes, de tes clés et des données de l’app sont toujours exclus." last>
            <div data-testid="oa-project-exceptions" className="flex flex-col items-start gap-1">
              {access.defaults.map(dir => <div key={dir} className="font-mono text-xs text-gray-600">{dir} <span className="font-sans">(toujours exclu)</span></div>)}
              {list('exceptions')}
              <button type="button" onClick={() => void pick('exceptions')} className={addButton}>+ Ajouter une exception…</button>
            </div>
          </Row>
        )}
      </Group>
      {error && <span className="mt-1 block text-xs text-red-400">{error}</span>}
    </div>
  );
}

const CLOUD_NAMES: Record<string, string> = { anthropic: 'Claude', google: 'Google AI Studio', openrouter: 'OpenRouter' };
const DEFAULT_CLOUD_ORDER = ['anthropic', 'google', 'openrouter'];

// « Modèles en ligne » for this project: on, the providers answer in the order below and the next one takes over when one
// has no free quota left; the project's local model comes last. Off, the local model answers alone. Saved at once.
export function ProjectCloudGroup({ folder }: { folder: string | null }) {
  const [choice, setChoice] = useState<ChatChoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getChatChoice(folder).then(value => { if (alive) setChoice(value); }).catch(reason => { if (alive) setError(cleanIpcError(reason)); });
    return () => { alive = false; };
  }, [folder]);
  const apply = (next: ChatChoice) => {
    setError(null);
    setChatChoice(folder, next).then(setChoice).catch(reason => setError(cleanIpcError(reason)));
  };
  if (!choice) return error ? <span className="text-xs text-red-400">{error}</span> : null;
  const on = choice.provider === 'cloud';
  const order = choice.provider === 'cloud' ? choice.order : DEFAULT_CLOUD_ORDER;
  const move = (index: number, by: number) => {
    const next = [...order];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    apply({ provider: 'cloud', order: next } as ChatChoice);
  };
  return (
    <div>
      <Group>
        <Row
          label="Utiliser les modèles en ligne"
          hint={choice.provider === 'anthropic' ? 'Ce projet répond avec un modèle Claude précis (barre sous la zone de saisie) : l’activer le remplace par l’ordre ci-dessous.' : 'Active : l’ordre ci-dessous, puis le modèle local en dernier recours. Désactivé : le modèle local répond seul.'}
          last={!on}
        >
          <input
            data-testid="oa-project-cloud-toggle"
            type="checkbox"
            checked={on}
            onChange={event => apply(event.target.checked ? ({ provider: 'cloud', order } as ChatChoice) : { provider: 'local' })}
          />
        </Row>
        {on && (
          <Row label="Ordre de repli" hint="Un fournisseur sans clé enregistrée est ignoré. Quand son quota gratuit est épuisé, le suivant prend la suite." last>
            <ol data-testid="oa-project-cloud-order" className="flex flex-col gap-1">
              {order.map((id, index) => (
                <li key={id} className="flex items-center gap-2 text-xs text-gray-300">
                  <span className="w-36">{index + 1}. {CLOUD_NAMES[id] ?? id}</span>
                  <button type="button" aria-label="Monter" disabled={index === 0} onClick={() => move(index, -1)} className="rounded border border-gray-700 px-1.5 disabled:opacity-30">↑</button>
                  <button type="button" aria-label="Descendre" disabled={index === order.length - 1} onClick={() => move(index, 1)} className="rounded border border-gray-700 px-1.5 disabled:opacity-30">↓</button>
                </li>
              ))}
              <li className="text-xs text-gray-500">puis : modèle local</li>
            </ol>
          </Row>
        )}
      </Group>
      {error && <span className="mt-1 block text-xs text-red-400">{error}</span>}
    </div>
  );
}

// settings.py's 600px "Contexte système personnalisé" dialog: Enregistrer writes the
// prompt right away (it does not wait for the folder's own save button).
function PromptEditor({ draft, onClose }: { draft: SettingsDraft; onClose(): void }) {
  const [text, setText] = useState(draft.get<string>('custom_prompt', ''));
  return (
    <Modal width={600} onClose={onClose}>
      <div className="mb-2 text-sm font-bold">Contexte système personnalisé</div>
      <textarea
        id="oa-prompt-textarea"
        autoFocus
        value={text}
        onChange={event => setText(event.target.value)}
        className="h-48 w-full rounded p-2 font-mono text-xs text-gray-200 outline-none"
        style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
      />
      <div className="mt-2 flex justify-end gap-2">
        <button
          id="oa-prompt-save-btn"
          onClick={async () => {
            if (await draft.commit({ custom_prompt: text })) onClose();
          }}
          className="rounded bg-purple-600 px-3 py-1.5 text-xs text-white hover:bg-purple-700"
        >
          Enregistrer
        </button>
        <button id="oa-prompt-cancel-btn" onClick={onClose} className="rounded bg-gray-800 px-3 py-1.5 text-xs text-gray-300 hover:bg-gray-700">
          Annuler
        </button>
      </div>
    </Modal>
  );
}
