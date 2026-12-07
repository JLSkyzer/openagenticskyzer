import { useState, type ReactNode } from 'react';
import { clearHistory, removeFolder, resetGlobalSettings } from '../../ipc/bridge';
import { cleanIpcError as cleanMessage } from '../../ipc/errors';
import { Modal } from './Modal';
import { useT } from '../../i18n/useT';

interface DangerTabProps {
  activeFolder: string | null;
  onHistoryCleared(): void;
  onFolderRemoved(): void;
  onGlobalReset(): void;
}

const dangerButton = 'rounded border border-red-900 bg-red-950 px-3 py-1.5 text-xs text-red-400 hover:bg-red-900';

function DangerRow({ label, hint, last, children }: { label: string; hint?: string; last?: boolean; children: ReactNode }) {
  return (
    <div className={'flex items-center gap-3 px-4 py-3 ' + (last ? '' : 'border-b border-red-950')}>
      <div className="flex flex-1 flex-col">
        <span className="text-xs font-medium text-red-300">{label}</span>
        {hint && <span className="text-xs text-red-900">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

// Mirrors settings.py::_tab_danger. None of these actions deletes project files.
export function DangerTab({ activeFolder, onHistoryCleared, onFolderRemoved, onGlobalReset }: DangerTabProps) {
  const t = useT();
  const [confirm, setConfirm] = useState<'clear' | 'reset' | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  const run = async (action: () => Promise<string>) => {
    try {
      setMessage({ text: await action(), ok: true });
    } catch (error) {
      setMessage({ text: cleanMessage(error), ok: false });
    }
  };
  const needFolder = () => setMessage({ text: t('danger.noFolder'), ok: false });

  const doClear = () =>
    run(async () => {
      const { removed_messages } = await clearHistory(activeFolder!);
      onHistoryCleared();
      return t('danger.cleared', { n: removed_messages });
    });
  const doRemove = () =>
    run(async () => {
      await removeFolder(activeFolder!);
      onFolderRemoved();
      return t('danger.removed');
    });
  const doReset = () =>
    run(async () => {
      await resetGlobalSettings();
      onGlobalReset();
      return t('danger.resetDone');
    });

  return (
    <div className="flex flex-col gap-5">
      <span className="text-sm font-bold text-red-400">{t('danger.title')}</span>
      <div className="overflow-hidden rounded-xl border border-red-900" style={{ background: '#120a0a' }}>
        <DangerRow label={t('danger.clear')} hint={t('danger.clearHint')}>
          <button id="oa-danger-clear-btn" onClick={() => (activeFolder ? setConfirm('clear') : needFolder())} className={dangerButton}>
            {t('danger.clearBtn')}
          </button>
        </DangerRow>
        <DangerRow label={t('danger.remove')} hint={t('danger.removeHint')}>
          <button id="oa-danger-remove-btn" onClick={() => (activeFolder ? void doRemove() : needFolder())} className={dangerButton}>
            {t('danger.removeBtn')}
          </button>
        </DangerRow>
        <DangerRow label={t('danger.reset')} last>
          <button id="oa-danger-reset-btn" onClick={() => setConfirm('reset')} className={dangerButton}>
            {t('danger.resetBtn')}
          </button>
        </DangerRow>
      </div>
      {message && (
        <span data-testid="oa-danger-status" className={'text-xs ' + (message.ok ? 'text-green-500' : 'text-yellow-600')}>
          {message.text}
        </span>
      )}

      {confirm === 'clear' && activeFolder && (
        <Modal tone="danger" onClose={() => setConfirm(null)}>
          <div className="mb-2 text-sm font-bold text-red-400">{t('danger.confirmDelete')}</div>
          <div className="mb-3 font-mono text-xs text-gray-400">{activeFolder}</div>
          <ConfirmButtons
            okLabel={t('danger.delete')}
            onOk={() => {
              setConfirm(null);
              void doClear();
            }}
            onCancel={() => setConfirm(null)}
          />
        </Modal>
      )}
      {confirm === 'reset' && (
        <Modal tone="danger" onClose={() => setConfirm(null)}>
          <div className="mb-2 text-sm font-bold text-red-400">{t('danger.resetQuestion')}</div>
          <div className="mb-3 text-xs text-gray-400">{t('danger.resetBody')}</div>
          <ConfirmButtons
            okLabel={t('danger.resetOk')}
            onOk={() => {
              setConfirm(null);
              void doReset();
            }}
            onCancel={() => setConfirm(null)}
          />
        </Modal>
      )}
    </div>
  );
}

function ConfirmButtons({ okLabel, onOk, onCancel }: { okLabel: string; onOk(): void; onCancel(): void }) {
  const t = useT();
  return (
    <div className="flex gap-2">
      <button id="oa-confirm-ok-btn" onClick={onOk} className="rounded bg-red-900 px-3 py-1.5 text-xs text-red-300 hover:bg-red-800">
        {okLabel}
      </button>
      <button id="oa-confirm-cancel-btn" onClick={onCancel} className="rounded bg-gray-800 px-3 py-1.5 text-xs text-gray-300 hover:bg-gray-700">
        {t('danger.cancel')}
      </button>
    </div>
  );
}
