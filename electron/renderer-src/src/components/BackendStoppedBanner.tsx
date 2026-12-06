import { useEffect, useState } from 'react';
import { onBackendStopped } from '../ipc/bridge';

/** The engine stopped on its own (main.cjs::afterWorkerDeath): said until the user closes it, wherever they are. */
export function BackendStoppedBanner() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => onBackendStopped(stopped => setMessage(stopped.message)), []);
  if (!message) return null;
  return (
    <div role="alert" data-testid="oa-backend-stopped" className="fixed bottom-3 left-1/2 z-[90] flex -translate-x-1/2 items-center gap-3 rounded bg-red-700 px-3 py-2 text-xs text-white shadow-lg">
      <span>{message}</span>
      <button type="button" onClick={() => setMessage(null)} className="rounded bg-red-900 px-2 py-1">Fermer</button>
    </div>
  );
}
