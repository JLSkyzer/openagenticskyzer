import { useEffect, useState } from 'react';
import { onCloudTest, startCloudTest, type CloudTestEvent } from '../../ipc/bridge';
import { cleanIpcError } from '../../ipc/errors';
import { useToast } from '../../state/ToastProvider';

const field = 'rounded-lg border border-gray-700 bg-gray-900 px-2 py-1 text-xs text-gray-300';
interface Line { id: string; name: string; text: string; tone: 'run' | 'ok' | 'warn' | 'bad' }

const seconds = (ms?: number) => (ms === undefined ? '' : ` (${(ms / 1000).toFixed(1).replace('.', ',')} s)`);

/** « Tester les modèles »: sends « ping, réponds : pong » to each model of the order, then to the local one, and lists the answers. */
export function CloudTest({ folder }: { folder: string | null }) {
  const { notify } = useToast();
  const [lines, setLines] = useState<Line[]>([]);
  const [running, setRunning] = useState(false);
  const [testId, setTestId] = useState<string | null>(null);

  useEffect(() => onCloudTest((event: CloudTestEvent) => {
    if (testId !== null && event.testId !== testId) return;
    if (event.state === 'done' || event.state === 'error') {
      setRunning(false);
      if (event.state === 'error') notify(event.message ?? 'Test interrompu.', 'negative');
      return;
    }
    if (!event.id || !event.name) return;
    const id = event.id, name = event.name;
    let line: Line;
    if (event.state === 'running') line = { id, name, text: event.note ?? 'en cours…', tone: 'run' };
    else if (event.skipped) line = { id, name, text: event.message ?? 'ignoré', tone: 'warn' };
    else if (event.ok) line = { id, name, text: `a répondu${event.pong ? ' « pong »' : ''}${seconds(event.ms)} : ${event.reply ?? ''}`, tone: event.pong ? 'ok' : 'warn' };
    else line = { id, name, text: `${event.quota ? 'quota gratuit épuisé' : 'échec'}${seconds(event.ms)}${event.message ? ` — ${event.message}` : ''}`, tone: event.quota ? 'warn' : 'bad' };
    setLines(current => current.some(l => l.id === id) ? current.map(l => l.id === id ? line : l) : [...current, line]);
  }), [testId, notify]);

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
          {running ? 'Test en cours…' : 'Tester les modèles'}
        </button>
        <span className="text-[11px] text-gray-500">Envoie « ping, réponds : pong » à chaque modèle de l’ordre, puis au modèle local (qui se charge, ce qui peut prendre du temps).</span>
      </div>
      <ul className="flex flex-col gap-0.5 text-xs">
        {lines.map(line => <li key={line.id} className={color[line.tone]}><b>{line.name}</b> : {line.text}</li>)}
      </ul>
    </div>
  );
}
