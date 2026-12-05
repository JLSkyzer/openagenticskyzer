import { useEffect, useState } from 'react';
import {
  catalogueDownloads, getModelStatus, onCatalogueDownload, onEstimateEvent, onModelEvent, onSettingsChanged, type DownloadJob, type ModelStatus,
} from '../../ipc/bridge';
import { useRegisterAction } from '../../state/ActionRegistry';
import { downloadBadge, isActiveJob } from './catalogue-view';
import { ModelDialog } from './ModelDialog';
import { placementLabel } from './placement';

const badgeClass: Record<'running' | 'done' | 'error', string> = {
  running: 'text-gray-400 hover:text-purple-300',
  done: 'text-green-500 hover:text-green-400',
  error: 'text-red-400 hover:text-red-300',
};

/**
 * The catalogue's downloads, followed whether the model dialog is open or not (final review I1): one resumed at start
 * is read at mount, then every 'catalogue-download' event. A finished one calls `onDone` (the status is read again:
 * « Installer et utiliser » changed the active model without a settings event).
 */
function useCatalogueDownloads(onDone: () => void): DownloadJob[] {
  const [jobs, setJobs] = useState<Map<string, DownloadJob>>(new Map());
  useEffect(() => {
    let cancelled = false;
    const off = onCatalogueDownload(job => {
      setJobs(previous => new Map(previous).set(job.id, job));
      if (job.state === 'done') onDone();
    });
    catalogueDownloads()
      .then(list => {
        if (cancelled) return;
        setJobs(previous => {
          const next = new Map(previous);
          for (const job of list) if (!next.has(job.id) && (isActiveJob(job) || job.state === 'error')) next.set(job.id, job);
          return next;
        });
      })
      .catch(() => { /* no sign beside the button; the dialog still lists them */ });
    return () => { cancelled = true; off(); };
    // onDone only bumps a counter: the subscription is made once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return [...jobs.values()];
}

// input_bar.py::model_button — "● name (20 chars max…) ▾", full name as a tooltip. It opens the model selector and
// shows the .gguf the chat will actually use (model-status); none, or one whose file is gone: « Aucun modèle ».
export function ModelButton({ activeFolder }: { activeFolder: string | null }) {
  const [status, setStatus] = useState<ModelStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => onSettingsChanged(() => setVersion(v => v + 1)), []);
  // A turn's model event says an engine has (re)loaded: read the status again — the event names the model of THAT
  // turn, which the user may have changed since; model-status reads the current setting.
  useEffect(() => onModelEvent(() => setVersion(v => v + 1)), []);
  // The button never starts an estimate (ruling F3d: only the model dialog does, while it is open). A finished one
  // is cached by the worker, so reading the status again shows its placement.
  useEffect(() => onEstimateEvent(event => { if (event.state === 'done') setVersion(v => v + 1); }), []);
  const jobs = useCatalogueDownloads(() => setVersion(v => v + 1));
  // The ends (done, failed) the user has seen: in the dialog, opened from the sign or not.
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const badge = downloadBadge(jobs, seen);
  const markEndsSeen = () => setSeen(previous => {
    const next = new Set(previous);
    for (const job of jobs) if (job.state === 'done' || job.state === 'error') next.add(job.id);
    return next;
  });

  // The model a send in this folder would run on: its project's own model, else the default one.
  useEffect(() => {
    let cancelled = false;
    getModelStatus(activeFolder)
      .then(value => { if (!cancelled) setStatus(value); })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeFolder, version]);

  // "🔄 Changer de modèle" of the command palette opens the same selector as the button.
  useRegisterAction('switch-model', () => setOpen(true));

  const name = status?.name ?? null;
  const fullName = name ?? 'Aucun modèle';
  const label = `● ${fullName.slice(0, 20)}${fullName.length > 20 ? '…' : ''} ▾`;
  const showPlacement = !status?.replacing && Boolean(status?.placement);
  const hasNotes = Boolean(badge || status?.fallback || status?.replacing || showPlacement);

  return (
    <>
      <button
        id="oa-model-btn"
        // Set once model-status has answered: before that the label already reads « Aucun modèle » (status null).
        data-loaded={status ? 'true' : undefined}
        onClick={() => setOpen(true)}
        title={name ?? undefined}
        className="flex h-10 shrink-0 items-center rounded-lg border border-gray-700 bg-gray-900 px-2 text-xs text-gray-400 hover:border-purple-500"
      >
        {label}
      </button>
      {/* The notes beside the button, stacked in one small column with their own margin, so they never press against
          the button or the next one (catalogue leftovers item 5). */}
      {hasNotes && (
        <span data-testid="oa-model-notes" className="flex h-10 shrink-0 flex-col items-start justify-center gap-0.5 whitespace-nowrap px-1 text-[11px] leading-tight">
          {/* A catalogue download, its end or its failure, seen from the main screen: a click opens the dialog, where it
              can be followed, cancelled or tried again. */}
          {badge && (
            <button
              type="button"
              data-testid="oa-model-download"
              data-kind={badge.kind}
              data-job={badge.jobId}
              title={badge.title}
              onClick={() => setOpen(true)}
              className={badgeClass[badge.kind]}
            >
              {badge.text}
            </button>
          )}
          {/* The project's own model is gone: the default one answers, and the user is told how to choose again. With
              the file of the choices unreadable, no choice can be made: the notice alone. */}
          {status?.fallback && (
            <span
              data-testid="oa-model-fallback"
              title={status.unreadable ? status.notice : `${status.notice ?? ''} Choisis-en un autre dans Réglages › Dossier.`}
              className="text-yellow-600"
            >
              {status.unreadable ? '⚠ modèles par projet illisibles' : '⚠ modèle du projet introuvable'}
            </span>
          )}
          {/* Between turns, a model on the processor or with fewer layers is reloaded when the card has room again
              (worker.mjs::maybeReplace): said here, in place of its placement, until it ends. */}
          {status?.replacing && (
            <span data-testid="oa-model-replacing" className="text-gray-500">Réallocation sur la carte…</span>
          )}
          {/* Beside the button, never inside it: its text is asserted exactly. Shown only when the status carries a
              placement — the loaded truth, or an estimate cached by an earlier opening of the dialog. */}
          {showPlacement && status?.placement && (
            <span
              data-testid="oa-model-placement"
              data-source={status.placement.source}
              title={status.placement.source === 'estimate' ? 'Répartition estimée avant le chargement' : 'Répartition du modèle chargé'}
              className="text-gray-500"
            >
              {placementLabel(status.placement)}
            </span>
          )}
        </span>
      )}
      {/* Closing re-reads the status: a cached estimate answers the dialog at once, with no event. The ends of downloads
          were shown in the dialog: they leave the sign. */}
      {open && <ModelDialog activeFolder={activeFolder} onClose={() => { setOpen(false); markEndsSeen(); setVersion(v => v + 1); }} />}
    </>
  );
}
