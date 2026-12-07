import { useState } from 'react';
import { useChat } from '../state/ChatProvider';
import { cleanIpcError } from '../ipc/errors';
import { permissionView } from '../state/permission-view';
import type { PendingPermission } from '../state/reducer';
import { useT } from '../i18n/useT';

// chat.py::permission_banner: orange/yellow banner, the tool and its arguments, 3 buttons — Toujours (blue,
// always=true: this tool, this project, until the app closes), Autoriser (green), Refuser (red). What the call touches is
// readable in full before deciding (state/permission-view.ts).
const MAX_SHOWN_COMMAND = 4000;

export function PermissionBanner() {
  const { state } = useChat();
  const pending = state.pendingPermission;
  if (!pending) return null;
  // Keyed on the request: a new request starts with its buttons enabled and no error.
  return <PermissionRequest key={pending.requestId} pending={pending} />;
}

function PermissionRequest({ pending }: { pending: PendingPermission }) {
  const { decide } = useChat();
  const t = useT();
  const [deciding, setDeciding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const view = permissionView(pending);
  const command = view.command;

  // One decision at a time: the buttons wait for it; a refusal gives them back with its reason.
  const choose = async (allow: boolean, always: boolean) => {
    if (deciding) return;
    setDeciding(true);
    setError(null);
    try {
      await decide(allow, always);
    } catch (reason) {
      setError(t('permission.sendFailed', { reason: cleanIpcError(reason) }));
      setDeciding(false);
    }
  };

  return (
    <div
      data-testid="oa-permission-banner"
      className="mx-6 my-1 rounded-lg border border-yellow-800 px-3 py-2 text-xs"
      style={{ background: '#1a120a' }}
    >
      <div className="mb-2 text-gray-300">
        {command !== null ? (
          // A shell command is shown IN FULL: truncating it (fine for a file path) would let the
          // user approve something whose ending they cannot read.
          <>
            <span className="font-mono">{pending.tool}</span>
            <pre
              data-testid="oa-permission-command"
              className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-black/40 p-2 font-mono text-[11px] text-gray-200"
            >
              {command.slice(0, MAX_SHOWN_COMMAND)}
            </pre>
            {command.length > MAX_SHOWN_COMMAND && <span className="text-yellow-600">{t('permission.truncated', { count: command.length })}</span>}
          </>
        ) : (
          <>
            <span className="font-mono">
              {pending.tool}({view.summary})
            </span>
            {/* The path or the address in full: its end is what says where the call writes or goes. */}
            {view.targets.map(target => (
              <div key={target.name} data-testid="oa-permission-target" data-name={target.name} className="mt-1 break-all font-mono text-[11px] text-gray-200">
                <span className="text-gray-500">{target.name} : </span>
                {target.value}
              </div>
            ))}
            {view.truncated && (
              <details data-testid="oa-permission-detail" className="mt-1">
                <summary className="cursor-pointer text-gray-500 hover:text-gray-300">{t('permission.allArgs')}</summary>
                <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-all rounded bg-black/40 p-2 font-mono text-[11px] text-gray-200">
                  {view.detail}
                </pre>
              </details>
            )}
          </>
        )}
      </div>
      <div className="flex gap-2">
        <button
          onClick={() => void choose(true, true)}
          disabled={deciding}
          className="rounded bg-blue-700 px-3 py-1 font-bold text-white hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60"
        >
          {t('permission.always')}
        </button>
        <button
          onClick={() => void choose(true, false)}
          disabled={deciding}
          className="rounded bg-green-700 px-3 py-1 font-bold text-white hover:bg-green-800 disabled:cursor-wait disabled:opacity-60"
        >
          {t('permission.allow')}
        </button>
        <button
          onClick={() => void choose(false, false)}
          disabled={deciding}
          className="rounded bg-red-700 px-3 py-1 font-bold text-white hover:bg-red-800 disabled:cursor-wait disabled:opacity-60"
        >
          {t('permission.deny')}
        </button>
      </div>
      {error && (
        <div data-testid="oa-permission-error" role="alert" className="mt-2 text-red-400">
          {error}
        </div>
      )}
    </div>
  );
}
