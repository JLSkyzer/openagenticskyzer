import { useCallback, useEffect, useState } from 'react';
import { micChoices, saveMic, savedMic, type MicChoice } from '../../audio/mic-device';
import { micErrorMessage } from '../../audio/mic-recorder';
import { useT } from '../../i18n/useT';

const selectStyle = { background: '#1a1a1a', border: '1px solid #2a2a2a' };
const buttonClass = 'rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs text-gray-300 hover:border-purple-500 disabled:cursor-not-allowed disabled:opacity-60';

/**
 * The microphone used by the 🎙️ button. « Micro par défaut » follows Windows. The names of the devices are only given by
 * the browser once the microphone was allowed: « Afficher les noms » asks for it once and lets go right away.
 */
export function MicDevicePicker() {
  const t = useT();
  const [choices, setChoices] = useState<MicChoice[]>([]);
  const [named, setNamed] = useState(true);
  const [chosen, setChosen] = useState<string | null>(() => savedMic(window.localStorage));
  const [message, setMessage] = useState('');

  const refresh = useCallback(async () => {
    try {
      const list = micChoices(await navigator.mediaDevices.enumerateDevices());
      setChoices(list.choices);
      setNamed(list.named);
    } catch (error) { setMessage(micErrorMessage(error)); }
  }, []);

  useEffect(() => {
    void refresh();
    navigator.mediaDevices?.addEventListener?.('devicechange', refresh);
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', refresh);
  }, [refresh]);

  const unlockNames = async () => {
    setMessage('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      for (const track of stream.getTracks()) track.stop();
      await refresh();
    } catch (error) { setMessage(micErrorMessage(error)); }
  };

  const choose = (id: string) => { const value = id === '' ? null : id; saveMic(window.localStorage, value); setChosen(value); };
  const missing = chosen !== null && choices.length > 0 && !choices.some(c => c.id === chosen);

  return (
    <div data-testid="oa-mic-device" className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-gray-300">{t('mic.title')}</span>
      <div className="flex flex-wrap items-center gap-2">
        <select
          data-testid="oa-mic-device-select"
          value={chosen ?? ''}
          onChange={event => choose(event.target.value)}
          className="rounded-lg px-2 py-1.5 text-xs text-gray-200"
          style={selectStyle}
        >
          <option value="">{t('mic.default')}</option>
          {missing && <option value={chosen!}>{t('mic.missingOption')}</option>}
          {choices.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        {!named && <button type="button" data-testid="oa-mic-device-names-btn" onClick={() => void unlockNames()} className={buttonClass}>{t('mic.showNames')}</button>}
        <button type="button" onClick={() => void refresh()} className={buttonClass}>{t('mic.refresh')}</button>
      </div>
      {missing && <span className="text-xs text-yellow-600">{t('mic.missingWarn')}</span>}
      {message && <span data-testid="oa-mic-device-error" className="text-xs text-red-400">{message}</span>}
      <span className="text-xs text-gray-600">{t('mic.note')}</span>
    </div>
  );
}
