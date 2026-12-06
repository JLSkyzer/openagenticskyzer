import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  catalogueCancel,
  catalogueDownloads,
  catalogueInstall,
  catalogueList,
  catalogueVariants,
  onCatalogueDownload,
  type CatalogueVariant,
  type CatalogueView,
  type DownloadJob,
  type ModelScore,
  type RecommendationInput,
} from '../../ipc/bridge';
import { cleanIpcError } from '../../ipc/errors';
import { formatBytes } from '../../../../core/units.mts';
import {
  closeDropsJob, fitText, formatEta, formatScore, formatSpeed, GATED_TEXT, installErrorText, isActiveJob, isSuspendedJob, jobDoneText, NO_HASH_TEXT,
  progressOf, recommendationText, RELOOK_DELAY_MS, relookPlan, retryInstall, slowNote, SORT_OPTIONS, sortItems, starParts, TOO_LATE_TO_CANCEL, toolsCutText, TOKEN_REFUSED_TEXT, variantInstall, VARIANTS_TRUNCATED_TEXT,
  type CatalogueSortChoice,
} from './catalogue-view';

// Every name and text below that comes from Hugging Face (repository ids, file names, the score sentence built on
// them) is rendered as a text node: never as HTML (spec: « aucun rendu HTML de la fiche du modèle »).

const buttonClass = 'rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs text-gray-300 hover:border-purple-500 disabled:opacity-60';
const primaryClass = 'rounded-lg bg-purple-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-60';
const fieldStyle = { background: '#1a1a1a', border: '1px solid #2a2a2a' };

// Kept across openings of the dialog, for the app's session: the downloads the user closed. Whether a job was started
// with « Installer et utiliser » is said by the job itself (DownloadJob.activate), across a restart too.
const dismissedJobs = new Set<string>();

function Stars({ score }: { score: Pick<ModelScore, 'stars'> }) {
  return (
    <span className="inline-flex items-center gap-1" data-testid="oa-catalogue-stars">
      <span aria-hidden="true" className="tracking-tight">
        {starParts(score.stars).map((part, index) => (
          <span
            key={index}
            style={part === 'half'
              ? { background: 'linear-gradient(90deg, #facc15 50%, #4b5563 50%)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }
              : { color: part === 'full' ? '#facc15' : '#4b5563' }}
          >
            ★
          </span>
        ))}
      </span>
      <span data-testid="oa-catalogue-score" className="text-xs text-gray-400">{formatScore(score)}</span>
    </span>
  );
}

function variantSize(item: RecommendationInput): string {
  return item.variant ? formatBytes(item.variant.totalBytes) : 'taille inconnue';
}

/** The download's line: progress, speed, remaining time and Annuler; its end in words, with what to do. */
function DownloadRow({ job, note, projectHasModel, onCancel, onRetry, onDismiss }: {
  job: DownloadJob;
  note: string | null;
  projectHasModel: boolean;
  onCancel(): void;
  onRetry(): void;
  onDismiss(): void;
}) {
  const active = isActiveJob(job);
  const suspended = isSuspendedJob(job);
  const figures = job.state === 'downloading'
    ? [`${formatBytes(job.receivedBytes)} / ${formatBytes(job.totalBytes)}`, formatSpeed(job.bytesPerSecond), formatEta(job)].filter(Boolean).join(' · ')
    : formatEta(job);
  return (
    <div data-testid="oa-catalogue-download" data-state={job.state} data-job={job.id} className="flex flex-col gap-1.5 rounded-lg px-3 py-2" style={fieldStyle}>
      <div className="flex items-center gap-2">
        <span className="truncate font-mono text-xs text-gray-200">{job.repo}</span>
        <span className="truncate font-mono text-xs text-gray-500">{job.variantName}</span>
      </div>
      {active && !suspended && (
        <>
          <progress data-testid="oa-catalogue-progress" max={1} value={progressOf(job)} className="h-1.5 w-full" />
          <div className="flex items-center gap-2">
            <span data-testid="oa-catalogue-download-figures" className="text-xs text-gray-400">{figures}</span>
            <button type="button" data-testid="oa-catalogue-cancel-btn" onClick={onCancel} className={'ml-auto ' + buttonClass}>Annuler</button>
          </div>
        </>
      )}
      {suspended && (
        <>
          <progress max={1} value={progressOf(job)} className="h-1.5 w-full opacity-50" />
          <span data-testid="oa-catalogue-download-suspended" className="text-xs text-yellow-600">{job.error}</span>
        </>
      )}
      {note && <span data-testid="oa-catalogue-download-note" className="text-xs text-yellow-600">{note}</span>}
      {job.state === 'done' && (
        <div className="flex items-center gap-2">
          <span data-testid="oa-catalogue-download-done" className="text-xs text-green-500">
            {jobDoneText(job, projectHasModel)}
          </span>
          <button type="button" onClick={onDismiss} className={'ml-auto ' + buttonClass}>Fermer</button>
        </div>
      )}
      {job.state === 'error' && (
        <div className="flex flex-col gap-1.5">
          <span data-testid="oa-catalogue-download-error" className="text-xs text-red-400">
            {job.error ?? 'Le téléchargement a échoué.'} Rien n’a été activé.
          </span>
          <div className="flex items-center gap-2">
            <button type="button" data-testid="oa-catalogue-retry-btn" onClick={onRetry} className={buttonClass}>Réessayer</button>
            <button type="button" onClick={onDismiss} className={buttonClass}>Fermer</button>
          </div>
        </div>
      )}
      {job.state === 'cancelled' && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-500">Téléchargement annulé : rien n’a été installé.</span>
          <button type="button" onClick={onDismiss} className={'ml-auto ' + buttonClass}>Fermer</button>
        </div>
      )}
    </div>
  );
}

/**
 * A model's versions (one file or one split set each), the one an install takes marked « Choisie pour ta machine ».
 * Their buttons say what an install does for the model's tool support (variantInstall).
 */
function VariantList({ repo, tools, onInstall, busyKey }: {
  repo: string;
  tools: ModelScore['tools'];
  onInstall(repo: string, variant: string, activate: boolean): void;
  busyKey: string | null;
}) {
  const action = variantInstall(tools);
  const [answer, setAnswer] = useState<{ variants: CatalogueVariant[]; chosen: string | null; truncated?: true; tokenRefused?: true } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    catalogueVariants(repo)
      .then(value => { if (!cancelled) setAnswer(value); })
      .catch(error_ => { if (!cancelled) setError(cleanIpcError(error_)); });
    return () => { cancelled = true; };
  }, [repo]);
  if (error) return <div data-testid="oa-catalogue-variants-error" className="text-xs text-red-400">{error}</div>;
  if (!answer) return <div className="text-xs text-gray-600">Lecture des versions…</div>;
  const incomplete = (
    <>
      {answer.truncated && <span data-testid="oa-catalogue-variants-truncated" className="text-xs text-yellow-600">{VARIANTS_TRUNCATED_TEXT}</span>}
      {answer.tokenRefused && <span data-testid="oa-catalogue-variants-token-refused" className="text-xs text-yellow-600">{TOKEN_REFUSED_TEXT}</span>}
    </>
  );
  if (answer.variants.length === 0) {
    return (
      <div className="flex flex-col gap-1">
        <span className="text-xs text-gray-500">Aucun fichier .gguf installable dans ce dépôt.</span>
        {incomplete}
      </div>
    );
  }
  const ordered = [...answer.variants].sort((a, b) => b.totalBytes - a.totalBytes);
  return (
    <div data-testid="oa-catalogue-variants" className="flex flex-col gap-1">
      {incomplete}
      <span className="text-xs text-gray-500">
        Versions disponibles : plus une version est grosse, meilleures sont ses réponses, si ta machine peut la faire tourner.
      </span>
      {ordered.map(variant => {
        const chosen = variant.name === answer.chosen;
        const installable = variant.hashed && variant.fit !== 'none';
        const slow = slowNote(variant.fit);
        return (
          <div
            key={variant.name}
            data-testid="oa-catalogue-variant"
            data-variant={variant.name}
            data-chosen={chosen ? 'true' : undefined}
            className="flex flex-col gap-1 rounded px-2 py-1.5"
            style={{ background: chosen ? '#1a0f2e' : '#151515', border: chosen ? '1px solid #4c1d95' : '1px solid #222' }}
          >
            <div className="flex items-center gap-2">
              {chosen && <span className="text-purple-400">✓</span>}
              <span className="truncate font-mono text-xs text-gray-200">{variant.name}</span>
              <span className="text-xs text-gray-500">{formatBytes(variant.totalBytes)}</span>
              {chosen && <span data-testid="oa-catalogue-variant-chosen" className="text-xs text-purple-300">Choisie pour ta machine</span>}
              {installable && (
                <button
                  type="button"
                  data-testid="oa-catalogue-variant-install-btn"
                  disabled={busyKey !== null}
                  data-activate={action.activate ? 'true' : 'false'}
                  onClick={() => onInstall(repo, variant.name, action.activate)}
                  className={'ml-auto ' + (chosen && action.primary ? primaryClass : buttonClass)}
                >
                  {action.label}
                </button>
              )}
            </div>
            {installable && action.note && <span data-testid="oa-catalogue-variant-tools" className="text-xs text-yellow-600">{action.note}</span>}
            <span className={'text-xs ' + (variant.fit === 'none' ? 'text-red-400' : 'text-gray-500')}>{fitText(variant.fit)}</span>
            {installable && slow && <span data-testid="oa-catalogue-slow" className="text-xs text-yellow-600">{slow}</span>}
            {!variant.hashed && <span className="text-xs text-yellow-600">{NO_HASH_TEXT}</span>}
          </div>
        );
      })}
    </div>
  );
}

/**
 * « Catalogue »: the model recommended for this machine, with a note /5 and one button, then a list to search. Opened
 * by a click (it asks Hugging Face); the downloads are shown whether it is open or not, with Annuler. An install that
 * ends calls `onInstalled`, so the dialog reads the active model and the library again. `projectHasModel`: the open
 * folder has its own model, so an activated install becomes the default model but does not answer here.
 */
export function CatalogueSection({ onInstalled, projectHasModel }: { onInstalled(): void; projectHasModel: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [sort, setSort] = useState<CatalogueSortChoice>('score');
  const [view, setView] = useState<CatalogueView | null>(null);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  // Second looks at a listing whose tool checks were cut (final review I3), for the current search and sort: they keep
  // the list on screen while they read, and reset with a new search, a sort or « Réessayer ».
  const [relooks, setRelooks] = useState(0);
  const [answers, setAnswers] = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [jobs, setJobs] = useState<Map<string, DownloadJob>>(new Map());
  const [notes, setNotes] = useState<Map<string, string>>(new Map());
  const [installError, setInstallError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [, setDismissals] = useState(0);
  const onInstalledRef = useRef(onInstalled);
  onInstalledRef.current = onInstalled;

  const keep = useCallback((job: DownloadJob) => setJobs(previous => new Map(previous).set(job.id, job)), []);

  // The downloads: those running or failed when the dialog opens (a download resumed at start included), then their
  // events. A done one makes the dialog read the active model and the library again.
  useEffect(() => {
    let cancelled = false;
    const off = onCatalogueDownload(job => {
      keep(job);
      if (job.state === 'done') onInstalledRef.current();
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
      .catch(() => { /* no downloads shown: the catalogue itself still opens */ });
    return () => { cancelled = true; off(); };
  }, [keep]);

  // The listing, read again on a search, a sort or « Réessayer ». « Note » is sorted on the page (sortItems) from the
  // listing by downloads.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const quiet = relooks > 0;
    if (!quiet) setLoading(true);
    setListError(null);
    catalogueList(submitted || undefined, sort === 'score' ? 'downloads' : sort)
      .then(value => { if (!cancelled) setView(value); })
      .catch(error_ => { if (!cancelled && !quiet) { setView(null); setListError(cleanIpcError(error_)); } })
      .finally(() => { if (!cancelled) { setLoading(false); setAnswers(count => count + 1); } });
    return () => { cancelled = true; };
  }, [open, submitted, sort, reloads, relooks]);

  // Checks cut by the time budget go on in the worker and are kept: a few seconds later the listing is read again,
  // RELOOK_LIMIT times at most; then a button offers it. The next timer starts only once the previous listing has
  // answered (`answers`, counted on success and failure alike), never while it is still running (re-review NEW-m1).
  const relook = view && !loading ? relookPlan(view.toolChecksCut, relooks) : 'none';
  useEffect(() => {
    if (relook !== 'auto') return;
    const timer = setTimeout(() => setRelooks(count => count + 1), RELOOK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [relook, answers]);
  const freshListing = () => setRelooks(0);

  const install = async (repo: string, variantName: string, activate: boolean) => {
    setInstallError(null);
    setBusyKey(`${repo}\n${variantName}`);
    try {
      const job = await catalogueInstall(repo, variantName, activate);
      dismissedJobs.delete(job.id);
      // An event may already have brought a later state of the same job: it is kept.
      setJobs(previous => (previous.has(job.id) ? previous : new Map(previous).set(job.id, job)));
    } catch (error_) {
      setInstallError(installErrorText(cleanIpcError(error_)));
    } finally {
      setBusyKey(null);
    }
  };

  const cancel = async (job: DownloadJob) => {
    try {
      const list = await catalogueCancel(job.id);
      const now = list.find(other => other.id === job.id);
      if (now) keep(now);
      // Already verifying (or being renamed): it ends as it would have; said, so the screen does not look stuck.
      if (now && isActiveJob(now)) setNotes(previous => new Map(previous).set(job.id, TOO_LATE_TO_CANCEL));
    } catch (error_) {
      setNotes(previous => new Map(previous).set(job.id, installErrorText(cleanIpcError(error_))));
    }
  };

  const dismiss = (job: DownloadJob) => {
    dismissedJobs.add(job.id);
    setDismissals(count => count + 1);
  };

  // « Fermer »: a failed job is dropped for good (its .part deleted), so it does not come back at the next start; an
  // ended one is only hidden. Not on « Réessayer », whose new job resumes that .part (and replaces the failed line).
  const close = (job: DownloadJob) => {
    dismiss(job);
    if (closeDropsJob(job)) void catalogueCancel(job.id).catch(() => { /* refused (catalogue closed): hidden for this session */ });
  };

  const search = (event: FormEvent) => {
    event.preventDefault();
    setExpanded(null);
    freshListing();
    setSubmitted(query.trim());
  };

  const shownJobs = [...jobs.values()].filter(job => !dismissedJobs.has(job.id));
  // A suspended job is not running: its card does not say « en cours », and a new install says why it is refused.
  const runningFor = (repo: string, variant: string) => shownJobs.some(job => isActiveJob(job) && !isSuspendedJob(job) && job.repo === repo && job.variantName === variant);
  const rec = view?.recommendation ?? null;
  const said = rec ? recommendationText(rec) : null;
  const items = view ? sortItems(view.items, sort) : [];
  const recItem = rec && rec.kind !== 'none' ? rec.item : null;

  const showDetail = (repo: string) => {
    setExpanded(repo);
    // The detail opens in the list, below the card: brought into view.
    requestAnimationFrame(() => document.querySelector(`[data-testid="oa-catalogue-item"][data-repo="${CSS.escape(repo)}"]`)?.scrollIntoView({ block: 'nearest' }));
  };

  return (
    <div data-testid="oa-catalogue" data-open={open ? 'true' : undefined} className="mt-4">
      <div className="mb-2 text-xs uppercase tracking-widest text-gray-500">Catalogue Hugging Face</div>

      {shownJobs.length > 0 && (
        <div data-testid="oa-catalogue-downloads" className="mb-3 flex flex-col gap-1.5">
          {shownJobs.map(job => (
            <DownloadRow
              key={job.id}
              job={job}
              note={notes.get(job.id) ?? null}
              projectHasModel={projectHasModel}
              onCancel={() => void cancel(job)}
              onRetry={() => {
                const again = retryInstall(job);
                dismiss(job);
                void install(again.repo, again.variantName, again.activate);
              }}
              onDismiss={() => close(job)}
            />
          ))}
        </div>
      )}
      {installError && <div data-testid="oa-catalogue-install-error" className="mb-3 text-xs text-red-400">{installError}</div>}

      {!open && (
        <div className="flex flex-col gap-2 rounded-lg px-3 py-3" style={{ background: '#1a0f2e', border: '1px solid #4c1d95' }}>
          <span className="text-xs text-gray-300">
            Tu ne sais pas quel modèle choisir ? Le catalogue regarde ce que ta machine peut faire tourner et te recommande
            un modèle qui sait utiliser les outils. Un clic l’installe et l’active.
          </span>
          <button type="button" data-testid="oa-catalogue-open-btn" onClick={() => setOpen(true)} className={'self-start ' + primaryClass}>
            Trouver un modèle pour ma machine
          </button>
        </div>
      )}

      {open && (
        <>
          {loading && (
            <div data-testid="oa-catalogue-loading" className="mb-3 text-xs text-gray-500">
              Recherche des modèles adaptés à ta machine… (cela peut prendre quelques secondes)
            </div>
          )}
          {listError && !loading && (
            <div data-testid="oa-catalogue-list-error" className="mb-3 flex items-center gap-2">
              <span className="text-xs text-red-400">{listError}</span>
              <button type="button" onClick={() => { freshListing(); setReloads(count => count + 1); }} className={buttonClass}>Réessayer</button>
            </div>
          )}

          {view?.tokenRefused && !loading && (
            <div data-testid="oa-catalogue-token-refused" className="mb-3 text-xs text-yellow-600">{TOKEN_REFUSED_TEXT}</div>
          )}

          {toolsCutText(relook) && (
            <div data-testid="oa-catalogue-tools-cut" data-plan={relook} className="mb-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-yellow-600">{toolsCutText(relook)}</span>
              {relook === 'offer' && (
                <button type="button" data-testid="oa-catalogue-relook-btn" onClick={() => setRelooks(count => count + 1)} className={buttonClass}>
                  Vérifier à nouveau
                </button>
              )}
            </div>
          )}

          {rec && said && !loading && (
            <div
              data-testid="oa-catalogue-card"
              data-kind={rec.kind}
              data-reason={rec.kind === 'none' ? rec.reason : undefined}
              className="mb-3 flex flex-col gap-2 rounded-lg px-3 py-3"
              style={rec.kind === 'install'
                ? { background: '#1a0f2e', border: '1px solid #7c3aed' }
                : { background: '#1a1a1a', border: '1px solid #3f3f46' }}
            >
              <div className="flex items-center gap-2">
                <span data-testid="oa-catalogue-card-title" className={'text-xs font-semibold ' + (rec.kind === 'install' ? 'text-purple-300' : 'text-yellow-500')}>
                  {said.title}
                </span>
              </div>
              {recItem && (
                <>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span data-testid="oa-catalogue-card-name" className="truncate font-mono text-sm text-gray-100">{recItem.model.id}</span>
                    <Stars score={recItem.score} />
                    <span className="text-xs text-gray-500">{variantSize(recItem)}</span>
                  </div>
                  <span data-testid="oa-catalogue-card-sentence" className="text-xs text-gray-400">{recItem.score.sentence}</span>
                </>
              )}
              <span data-testid="oa-catalogue-card-text" className="text-xs text-gray-300">{said.text}</span>
              {rec.kind === 'install' && recItem?.variant && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="oa-catalogue-install-btn"
                    disabled={busyKey !== null || runningFor(recItem.model.id, recItem.variant.name)}
                    onClick={() => void install(recItem.model.id, recItem.variant!.name, true)}
                    className={primaryClass}
                  >
                    Installer et utiliser
                  </button>
                  {runningFor(recItem.model.id, recItem.variant.name) && <span className="text-xs text-gray-500">Téléchargement en cours, ci-dessus.</span>}
                  {slowNote(recItem.score.fit) && <span data-testid="oa-catalogue-slow" className="text-xs text-yellow-600">{slowNote(recItem.score.fit)}</span>}
                </div>
              )}
              {rec.kind === 'try' && recItem && (
                <button type="button" data-testid="oa-catalogue-try-btn" onClick={() => showDetail(recItem.model.id)} className={'self-start ' + buttonClass}>
                  Voir ses versions
                </button>
              )}
              {rec.kind === 'none' && (rec.reason === 'offline' || rec.reason === 'rate-limited') && (
                <button type="button" data-testid="oa-catalogue-retry-list-btn" onClick={() => { freshListing(); setReloads(count => count + 1); }} className={'self-start ' + buttonClass}>
                  Réessayer
                </button>
              )}
            </div>
          )}

          <form onSubmit={search} className="mb-2 flex items-center gap-2">
            <input
              data-testid="oa-catalogue-search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              maxLength={200}
              placeholder="Chercher un modèle (ex. qwen, coder, 7B)"
              className="min-w-0 flex-1 rounded px-2 py-1 text-xs text-gray-200 outline-none"
              style={fieldStyle}
            />
            <button type="submit" data-testid="oa-catalogue-search-btn" className={buttonClass}>Rechercher</button>
            <select
              data-testid="oa-catalogue-sort"
              aria-label="Trier par"
              value={sort}
              onChange={event => { freshListing(); setSort(event.target.value as CatalogueSortChoice); }}
              className="rounded px-2 py-1 text-xs text-gray-200 outline-none"
              style={fieldStyle}
            >
              {SORT_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </form>

          {view && !loading && items.length === 0 && view.error === null && (
            <div className="text-xs text-gray-600">Aucun modèle trouvé pour cette recherche.</div>
          )}
          <ul data-testid="oa-catalogue-list" className="flex flex-col gap-1">
            {!loading && items.map(item => {
              const repo = item.model.id;
              const isOpen = expanded === repo;
              return (
                <li
                  key={repo}
                  data-testid="oa-catalogue-item"
                  data-repo={repo}
                  data-gated={item.model.gated ? 'true' : undefined}
                  className="rounded-lg px-3 py-2"
                  style={{ background: '#1a1a1a', border: isOpen ? '1px solid #4c1d95' : '1px solid #2a2a2a' }}
                >
                  <button
                    type="button"
                    data-testid="oa-catalogue-item-btn"
                    aria-expanded={isOpen}
                    onClick={() => (isOpen ? setExpanded(null) : showDetail(repo))}
                    className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-left"
                  >
                    <span className="truncate font-mono text-xs text-gray-200">{repo}</span>
                    {item.model.gated
                      ? <span data-testid="oa-catalogue-gated" className="rounded bg-gray-800 px-1.5 py-0.5 text-xs text-yellow-500">Accès restreint</span>
                      : <Stars score={item.score} />}
                    <span className="ml-auto text-xs text-gray-500">{item.model.gated ? '' : variantSize(item)}</span>
                    <span className="text-xs text-gray-600">{item.model.downloads.toLocaleString('fr-FR')} téléchargements</span>
                  </button>
                  {isOpen && (
                    <div data-testid="oa-catalogue-detail" className="mt-2 flex flex-col gap-2">
                      {item.model.gated
                        ? <span className="text-xs text-yellow-600">{GATED_TEXT}</span>
                        : (
                          <>
                            <span className="text-xs text-gray-400">{item.score.sentence}</span>
                            <VariantList repo={repo} tools={item.score.tools} onInstall={(r, v, a) => void install(r, v, a)} busyKey={busyKey} />
                          </>
                        )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
