import { useEffect, useState } from 'react';
import { onCloudTest, startCloudTest, type CloudTestEvent } from '../../ipc/bridge';
import { cleanIpcError } from '../../ipc/errors';
import { useToast } from '../../state/ToastProvider';
import { useT } from '../../i18n/useT';
import { getLanguage } from '../../../../core/i18n/index.mts';

const field = 'rounded-lg border border-gray-700 bg-gray-900 px-2 py-1 text-xs text-gray-300';
interface Line { id: string; name: string; text: string; tone: 'run' | 'ok' | 'warn' | 'bad' }

const seconds = (ms?: number) => {
  if (ms === undefined) return '';
  const value = (ms / 1000).toFixed(1);
  return ` (${getLanguage() === 'fr' ? value.replace('.', ',') : value} s)`;
};

/** « Tester les modèles »: sends « ping, réponds : pong » to each model of the order, then to the local one, and lists the answers. */
export function CloudTest({ folder }: { folder: string | null }) {
  const { notify } = useToast();
  const t = useT();
  const [lines, setLines] = useState<Line[]>([]);
  const [running, setRunning] = useState(false);
  const [testId, setTestId] = useState<string | null>(null);

  useEffect(() => onCloudTest((event: CloudTestEvent) => {
    if (testId !== null && event.testId !== testId) return;
    if (event.state === 'done' || event.state === 'error') {
      setRunning(false);
      if (event.state === 'error') notify(event.message ?? t('ct.interrupted'), 'negative');
      return;
    }
    if (!event.id || !event.name) return;
    const id = event.id, name = event.name;
    let line: Line;
    if (event.state === 'running') line = { id, name, text: event.note ?? t('ct.running'), tone: 'run' };
    else if (event.skipped) line = { id, name, text: event.message ?? t('ct.skipped'), tone: 'warn' };
    else if (event.ok) line = { id, name, text: t('ct.answered', { pong: event.pong ? ` ${t('ct.pong')}` : '', time: seconds(event.ms), reply: event.reply ?? '' }), tone: event.pong ? 'ok' : 'warn' };
    else line = { id, name, text: `${event.quota ? t('ct.quota') : t('ct.fail')}${seconds(event.ms)}${event.message ? ` — ${event.message}` : ''}`, tone: event.quota ? 'warn' : 'bad' };
    setLines(current => current.some(l => l.id === id) ? current.map(l => l.id === id ? line : l) : [...current, line]);
  }), [testId, notify, t]);

  const start = async () => {
    setLines([]); setRunning(true);
    try { setTestId((await startCloudTest(folder)).testId); }
    catch (error) { setRunning(false); notify(cleanIpcError(error), 'negative'); }
  };
  const color = { run: 'text-gray-400', ok: 'text-green-400', warn: 'text-yellow-400', bad: 'text-red-400' };
  return (
    <div className="flex flex-col gap-1 px-3 py-2">
      <div className="flex items-center gap-2">
        <button type="button" data-testid="oa-cloud-test" className={field} disabled={running} onClick={() => void start()}>
          {running ? t('ct.starting') : t('ct.start')}
        </button>
        <span className="text-[11px] text-gray-500">{t('ct.hint')}</span>
      </div>
      <ul className="flex flex-col gap-0.5 text-xs">
        {lines.map(line => <li key={line.id} className={color[line.tone]}><b>{line.name}</b> : {line.text}</li>)}
      </ul>
    </div>
  );
}
