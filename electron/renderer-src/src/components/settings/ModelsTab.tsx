import { useCallback, useEffect, useState } from 'react';
import { getGlobalSettings, getModelStatus, saveGlobalSettings } from '../../ipc/bridge';
import type { ModelStatus } from '../../ipc/types';
import { cleanIpcError } from '../../ipc/errors';
import { useT } from '../../i18n/useT';
import { CatalogueSection } from '../model/CatalogueSection';
import { LocalModelsSection } from '../model/ModelDialog';

// Réglages › Modèles : the library of the local .gguf models (list, import, remove, default), the Hugging Face catalogue
// to download from, and the folder they are installed in. The same two sections as the model selector of the input
// bar, here in a page of their own so that managing models does not happen inside a chat.
export function ModelsTab({ activeFolder }: { activeFolder: string | null }) {
  const t = useT();
  const [status, setStatus] = useState<ModelStatus | null>(null);
  const [version, setVersion] = useState(0);
  const [modelsDir, setModelsDir] = useState('');
  const [saved, setSaved] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(() => { getModelStatus(null).then(setStatus).catch(() => {}); }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    getGlobalSettings().then(settings => {
      const dir = typeof settings.models_dir === 'string' ? settings.models_dir : '';
      setModelsDir(dir);
      setSaved(dir);
    }).catch(() => {});
  }, []);
  const installed = useCallback(() => { setVersion(v => v + 1); refresh(); }, [refresh]);

  const saveDir = async () => {
    setMessage(null);
    try {
      await saveGlobalSettings({ models_dir: modelsDir.trim() });
      setSaved(modelsDir.trim());
      setMessage(t('models.dirSaved'));
    } catch (error) {
      setMessage(cleanIpcError(error));
    }
  };

  const defaultId = status && !status.missing ? status.id : '';
  return (
    <div data-testid="oa-models-tab" className="flex flex-col gap-4">
      <div>
        <div className="mb-1 text-xs uppercase tracking-widest text-gray-500">{t('models.dir')}</div>
        <div className="flex gap-2">
          <input
            value={modelsDir}
            onChange={event => setModelsDir(event.target.value)}
            placeholder={t('models.dirPlaceholder')}
            className="flex-1 rounded-lg px-3 py-1.5 text-xs text-gray-200"
            style={{ background: '#1a1a1a', border: '1px solid #2a2a2a' }}
          />
          <button
            type="button"
            disabled={modelsDir.trim() === saved}
            onClick={() => void saveDir()}
            className="rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs text-gray-300 hover:border-purple-500 disabled:opacity-50"
          >
            {t('models.save')}
          </button>
        </div>
        {message && <div className="mt-1 text-xs text-gray-500">{message}</div>}
      </div>
      <CatalogueSection onInstalled={installed} projectHasModel={false} />
      <LocalModelsSection activeId={defaultId} onActivate={refresh} version={version} manage />
      {activeFolder && <div className="text-xs text-gray-600">{t('models.folderHint')}</div>}
    </div>
  );
}
