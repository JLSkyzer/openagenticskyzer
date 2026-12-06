// The catalogue screen's words (renderer-src/src/components/model/catalogue-view.ts), pure: the note /5, a download's
// remaining time, and what each recommendation says to someone who knows nothing of models.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOGUE_CLOSED_TEXT, closeDropsJob, doneText, downloadBadge, fitText, relookPlan, RELOOK_LIMIT, toolsCutText, formatEta, formatScore, formatSpeed, installErrorText, isActiveJob, isSuspendedJob,
  jobDoneText, progressOf, recommendationText, retryInstall, slowNote, sortItems, starParts, variantInstall,
} from '../renderer-src/src/components/model/catalogue-view.ts';
import { readModelEvent } from '../renderer-src/src/state/model-event.ts';
import { DOWNLOADS_CLOSED } from '../core/model-download.mts';
import { scoreModel } from '../core/model-score.mts';
import type { DownloadJob, ModelScore, Recommendation, RecommendationInput } from '../renderer-src/src/ipc/types.ts';

const score = (stars: number, extra: Partial<ModelScore> = {}): ModelScore => ({ stars, fit: 'full', tools: 'yes', code: 'strong', estimated: true, sentence: 'Phrase.', ...extra });

function job(extra: Partial<DownloadJob> = {}): DownloadJob {
  return {
    id: 'j', kind: 'chat', repo: 'owner/model-GGUF', revision: 'main', variantName: 'model-Q4_K_M', dir: '/models', files: [], state: 'downloading',
    receivedBytes: 0, totalBytes: 1000, bytesPerSecond: 100, error: null, finalPath: null, activate: false, ...extra,
  };
}

function item(id: string, stars: number, downloads: number): RecommendationInput {
  return {
    model: { id, downloads, likes: 0, gated: false, lastModified: '', architecture: null, contextLength: null, chatTemplate: null, tags: [] },
    variant: null,
    score: score(stars),
  };
}

test('formatScore: French decimal comma, out of 5, always « estimée »', () => {
  assert.equal(formatScore(score(4.5)), '4,5/5 (estimée)');
  assert.equal(formatScore(score(5)), '5/5 (estimée)');
  assert.equal(formatScore(score(3)), '3/5 (estimée)');
  assert.equal(formatScore(score(0, { fit: 'none' })), '0/5 (estimée)');
});

test('starParts: five stars, full, half or empty', () => {
  assert.deepEqual(starParts(3.5), ['full', 'full', 'full', 'half', 'empty']);
  assert.deepEqual(starParts(5), ['full', 'full', 'full', 'full', 'full']);
  assert.deepEqual(starParts(0), ['empty', 'empty', 'empty', 'empty', 'empty']);
});

test('formatEta: the remaining time in words, or what the download is doing', () => {
  assert.equal(formatEta(job({ receivedBytes: 0, totalBytes: 6000, bytesPerSecond: 100 })), 'Environ 1 min restante');
  assert.equal(formatEta(job({ receivedBytes: 500, totalBytes: 1000, bytesPerSecond: 100 })), 'Moins d’une minute restante');
  assert.equal(formatEta(job({ receivedBytes: 0, totalBytes: 100 * 60 * 25, bytesPerSecond: 100 })), 'Environ 25 min restantes');
  assert.equal(formatEta(job({ receivedBytes: 0, totalBytes: 100 * 3600 * 2, bytesPerSecond: 100 })), 'Environ 2 h restantes');
  assert.equal(formatEta(job({ receivedBytes: 0, totalBytes: 100 * (3600 + 20 * 60), bytesPerSecond: 100 })), 'Environ 1 h 20 min restantes');
  assert.equal(formatEta(job({ bytesPerSecond: null })), 'Temps restant inconnu');
  assert.equal(formatEta(job({ bytesPerSecond: 0 })), 'Temps restant inconnu');
  assert.equal(formatEta(job({ state: 'queued' })), 'En attente : un autre téléchargement passe avant');
  assert.equal(formatEta(job({ state: 'verifying' })), 'Vérification du fichier…');
  for (const state of ['done', 'error', 'cancelled'] as const) assert.equal(formatEta(job({ state })), '');
});

test('formatSpeed and progressOf', () => {
  assert.equal(formatSpeed(5 * 2 ** 20), '5 Mio/s');
  assert.equal(formatSpeed(null), '');
  assert.equal(progressOf(job({ receivedBytes: 250, totalBytes: 1000 })), 0.25);
  assert.equal(progressOf(job({ receivedBytes: 2000, totalBytes: 1000 })), 1);
  assert.equal(progressOf(job({ totalBytes: 0 })), 0);
  assert.equal(isActiveJob(job({ state: 'verifying' })), true);
  assert.equal(isActiveJob(job({ state: 'error' })), false);
});

test('recommendationText: every kind and reason says what it means and what to do, in French', () => {
  const sure: Recommendation = { kind: 'install', item: item('a/b', 5, 1) };
  const maybe: Recommendation = { kind: 'try', item: item('a/b', 3, 1) };
  const install = recommendationText(sure);
  assert.equal(install.title, 'Recommandé pour ta machine');
  assert.match(install.text, /Installer et utiliser/);
  const attempt = recommendationText(maybe);
  assert.equal(attempt.title, 'À essayer');
  assert.match(attempt.text, /on ne sait pas encore s’il sait appeler des outils/);
  const texts = new Set([install.text, attempt.text]);
  for (const reason of ['no-fit', 'offline', 'gated-only'] as const) {
    const said = recommendationText({ kind: 'none', reason });
    assert.ok(said.title.length > 0 && said.text.length > 0);
    texts.add(said.text);
  }
  assert.equal(texts.size, 5, 'each kind and reason has its own words');
  assert.match(recommendationText({ kind: 'none', reason: 'offline' }).text, /Hugging Face est injoignable/);
  assert.match(recommendationText({ kind: 'none', reason: 'offline' }).text, /déjà installés restent utilisables/);
  assert.match(recommendationText({ kind: 'none', reason: 'no-fit' }).text, /ne tient sur ta machine/);
  assert.match(recommendationText({ kind: 'none', reason: 'gated-only' }).text, /accès restreint/);
  for (const text of texts) assert.doesNotMatch(text, /tok\/s|VRAM|quantif/i, 'no jargon the user must understand');
});

test('fitText and slowNote: what « runs here » means, and a slow model says so next to its button', () => {
  assert.match(fitText('full'), /carte graphique/);
  assert.match(fitText('none'), /Trop gros/);
  assert.equal(slowNote('full'), null);
  assert.equal(slowNote('partial'), null);
  assert.match(slowNote('slow')!, /lent/);
});

test('installErrorText: a closed catalogue says a restart is needed; other reasons are kept', () => {
  assert.equal(installErrorText(DOWNLOADS_CLOSED), CATALOGUE_CLOSED_TEXT);
  assert.equal(installErrorText(`Error: ${DOWNLOADS_CLOSED}`), CATALOGUE_CLOSED_TEXT);
  assert.match(CATALOGUE_CLOSED_TEXT, /redémarre openagent/);
  assert.equal(installErrorText('Accès refusé'), 'Accès refusé');
});

test('sortItems: « Note » sorts by stars then downloads, on the page; the other sorts keep Hugging Face\'s order', () => {
  const items = [item('a/low', 2, 900), item('a/high', 4.5, 10), item('a/tie-popular', 3, 500), item('a/tie', 3, 50)];
  assert.deepEqual(sortItems(items, 'score').map(i => i.model.id), ['a/high', 'a/tie-popular', 'a/tie', 'a/low']);
  assert.deepEqual(sortItems(items, 'downloads').map(i => i.model.id), items.map(i => i.model.id));
  assert.deepEqual(items.map(i => i.model.id), ['a/low', 'a/high', 'a/tie-popular', 'a/tie'], 'the input is not reordered');
});

test('readModelEvent: another folder\'s model event changes nothing here; a fallback notice is said once per turn, never by a re-placement', () => {
  const noticed = new Set<string>();
  const base = { id: 'm', name: 'm.gguf', missing: false, contextWindow: 8192, loaded: true };
  assert.deepEqual(readModelEvent({ ...base, folder: 'B', runId: 'r1' }, 'A', noticed), { contextWindow: null, notice: null });
  assert.deepEqual(readModelEvent({ ...base, folder: 'A', runId: 'r1' }, 'A', noticed), { contextWindow: 8192, notice: null });
  const fallback = { ...base, folder: 'A', runId: 'r2', fallback: true as const, notice: 'Le modèle de ce projet est introuvable : modèle par défaut utilisé.' };
  assert.equal(readModelEvent(fallback, 'A', noticed).notice, fallback.notice);
  assert.equal(readModelEvent(fallback, 'A', noticed).notice, null, 'the same turn says it once');
  assert.equal(readModelEvent({ ...fallback, runId: undefined, replacing: true }, 'A', noticed).notice, null, 'a re-placement never says it');
  assert.equal(readModelEvent({ ...fallback, runId: 'r3' }, 'B', noticed).notice, null, 'not on another folder\'s chat');
  assert.equal(readModelEvent({ ...fallback, runId: 'r3' }, 'A', noticed).notice, fallback.notice, 'the next turn says it again');
});

test('model-score: a code reputation that rests on the publisher\'s claim says « annoncé »', () => {
  assert.match(scoreModel({ fit: 'full', tools: 'yes', code: 'strong' }).sentence, /Annoncé fort en code par son éditeur\./);
  assert.doesNotMatch(scoreModel({ fit: 'full', tools: 'yes', code: 'strong' }).sentence, /Réputé/);
});

test('variantInstall: a version\'s button says what it does for its tool support; one that cannot use tools is not activated', () => {
  assert.deepEqual(variantInstall('yes'), { label: 'Installer et utiliser', activate: true, primary: true, note: null });
  assert.deepEqual(variantInstall('unknown'), {
    label: 'Installer et essayer',
    activate: true,
    primary: true,
    note: 'On ne sait pas encore s’il sait utiliser les outils : essaie-le ; s’il ne convient pas, choisis un autre modèle dans la liste ci-dessous.',
  });
  assert.deepEqual(variantInstall('no'), {
    label: 'Installer sans l’activer',
    activate: false,
    primary: false,
    note: 'Ce modèle ne sait pas utiliser les outils : il pourra discuter mais pas travailler dans ton projet. Il sera installé sans être activé.',
  });
});

test('doneText: the end of an install says which model answers next, true in a project with its own model', () => {
  assert.equal(doneText(true, false), 'Installé et activé : c’est lui qui répondra à ton prochain message.');
  assert.equal(doneText(true, true), 'Installé et choisi comme modèle par défaut : ce projet garde son propre modèle (Réglages › Dossier).');
  assert.equal(doneText(false, false), 'Installé : il est dans tes modèles locaux, ci-dessous.');
  assert.equal(doneText(false, true), 'Installé : il est dans tes modèles locaux, ci-dessous.');
});

test('T7-M9: the done text and « Réessayer » read the wish from the job itself, so a restart does not lose it', () => {
  const asked = job({ state: 'done', activate: true });
  assert.equal(jobDoneText(asked, false), doneText(true, false));
  assert.equal(jobDoneText(asked, true), doneText(true, true));
  assert.equal(jobDoneText(job({ state: 'done' }), false), doneText(false, false));
  assert.deepEqual(retryInstall(job({ state: 'error', error: 'Coupure.', activate: true })), { repo: 'owner/model-GGUF', variantName: 'model-Q4_K_M', activate: true });
  assert.deepEqual(retryInstall(job({ state: 'error', error: 'Coupure.' })), { repo: 'owner/model-GGUF', variantName: 'model-Q4_K_M', activate: false });
});

test('isSuspendedJob: an active job with a reason waits for the restart and is not « en cours »', () => {
  assert.equal(isSuspendedJob(job({ error: 'Redémarre openagent pour reprendre ce téléchargement.' })), true);
  assert.equal(isSuspendedJob(job()), false);
  assert.equal(isSuspendedJob(job({ state: 'error', error: 'Coupure.' })), false, 'a failed job is not suspended');
});

test('downloadBadge (final review I1): the model button shows a running download, its end and its failure, until seen', () => {
  const none = new Set<string>();
  assert.equal(downloadBadge([], none), null);
  assert.equal(downloadBadge([job({ state: 'cancelled' })], none), null, 'a cancelled download says nothing');
  const running = downloadBadge([job({ receivedBytes: 420 })], none)!;
  assert.equal(running.kind, 'running');
  assert.equal(running.text, '⬇ 42 %');
  assert.equal(running.jobId, 'j');
  assert.match(running.title, /owner\/model-GGUF/);
  assert.match(running.title, /Clique pour le suivre ou l’annuler/);
  assert.equal(downloadBadge([job({ state: 'queued', receivedBytes: 0 })], none)!.text, '⬇ en attente');
  assert.equal(downloadBadge([job({ state: 'verifying', receivedBytes: 1000 })], none)!.text, '⬇ vérification');
  const suspended = downloadBadge([job({ error: 'Redémarre openagent pour reprendre ce téléchargement.' })], none)!;
  assert.equal(suspended.kind, 'running');
  assert.equal(suspended.text, '⬇ en pause');
  assert.match(suspended.title, /Redémarre openagent/);
  const done = downloadBadge([job({ state: 'done', receivedBytes: 1000 })], none)!;
  assert.deepEqual([done.kind, done.text], ['done', '✓ Modèle prêt']);
  assert.match(done.title, /vérifié et installé/);
  assert.equal(downloadBadge([job({ state: 'done' })], new Set(['j'])), null, 'seen once: no longer shown');
  const failed = downloadBadge([job({ state: 'error', error: 'Plus assez de place sur le disque.' })], none)!;
  assert.deepEqual([failed.kind, failed.text], ['error', '⚠ Téléchargement échoué']);
  assert.match(failed.title, /Plus assez de place sur le disque\. Clique pour voir et réessayer\./);
  assert.equal(downloadBadge([job({ state: 'error', error: 'x' })], new Set(['j'])), null);
  // A failure needs the user: it is shown before another download's progress; a running one before an older end.
  const two = [job({ id: 'a', receivedBytes: 100 }), job({ id: 'b', state: 'error', error: 'Coupure.' })];
  assert.equal(downloadBadge(two, none)!.jobId, 'b');
  assert.equal(downloadBadge([job({ id: 'c', state: 'done' }), job({ id: 'd' })], none)!.jobId, 'd');
});

test('closeDropsJob (re-review NEW-I1): « Fermer » on a failed download removes it for good; on an ended one it only hides it', () => {
  assert.equal(closeDropsJob(job({ state: 'error', error: 'Coupure.' })), true);
  assert.equal(closeDropsJob(job({ state: 'done' })), false);
  assert.equal(closeDropsJob(job({ state: 'cancelled' })), false);
});

test('relookPlan (final review I3): a listing whose tool checks were cut is looked at again, twice at most, then offered', () => {
  assert.equal(relookPlan(false, 0), 'none');
  assert.equal(relookPlan(true, 0), 'auto');
  assert.equal(relookPlan(true, RELOOK_LIMIT - 1), 'auto');
  assert.equal(relookPlan(true, RELOOK_LIMIT), 'offer');
  assert.equal(relookPlan(true, RELOOK_LIMIT + 5), 'offer');
  assert.equal(RELOOK_LIMIT, 2);
  assert.match(toolsCutText('auto')!, /L’analyse n’est pas finie/);
  assert.match(toolsCutText('auto')!, /Nouvelle vérification dans quelques secondes/);
  assert.match(toolsCutText('offer')!, /manque de temps/);
  assert.equal(toolsCutText('none'), null);
});

// Leftovers item 5 (a look, checked on the sources: the window tests are run by the controller): the scrollbars follow
// the theme tokens, and the model button's notes sit in their own spaced column.
test('look: themed scrollbars, and the model button notes in one column beside it', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../renderer-src/src/index.css', import.meta.url), 'utf8');
  assert.match(css, /html\s*\{[^}]*scrollbar-color:\s*var\(--border[^;]*\)\s+transparent;/);
  const button = await readFile(new URL('../renderer-src/src/components/model/ModelButton.tsx', import.meta.url), 'utf8');
  const column = button.indexOf('data-testid="oa-model-notes"');
  assert.ok(column > 0, 'a notes column exists');
  for (const id of ['oa-model-download', 'oa-model-fallback', 'oa-model-replacing', 'oa-model-placement']) {
    assert.ok(button.indexOf(`data-testid="${id}"`) > column, `${id} is inside the notes column`);
  }
});

test('a request limit of Hugging Face has its own card, which never says offline, and offers « Réessayer »', async () => {
  const card = recommendationText({ kind: 'none', reason: 'rate-limited' });
  assert.equal(card.text, 'Hugging Face limite les requêtes pour le moment. Réessaie dans un instant.');
  assert.doesNotMatch(`${card.title} ${card.text}`, /injoignable|connexion|ligne/);
  const { readFile } = await import('node:fs/promises');
  const section = await readFile(new URL('../renderer-src/src/components/model/CatalogueSection.tsx', import.meta.url), 'utf8');
  assert.match(section, /rec\.reason === 'offline' \|\| rec\.reason === 'rate-limited'/);
});

test('the versions of a repository read only in part are said incomplete', async () => {
  const { readFile } = await import('node:fs/promises');
  const view = await import('../renderer-src/src/components/model/catalogue-view.ts');
  assert.equal(view.VARIANTS_TRUNCATED_TEXT, 'Liste incomplète : seules les premières pages de ce dépôt ont été lues.');
  const section = await readFile(new URL('../renderer-src/src/components/model/CatalogueSection.tsx', import.meta.url), 'utf8');
  assert.match(section, /answer\.truncated &&[\s\S]{0,200}VARIANTS_TRUNCATED_TEXT/);
});

test('a token Hugging Face refuses is said above the listing and above the versions, in the engine\'s words', async () => {
  const { readFile } = await import('node:fs/promises');
  const view = await import('../renderer-src/src/components/model/catalogue-view.ts');
  const { HF_TOKEN_REFUSED_NOTICE } = await import('../core/catalogue-service.mts');
  assert.equal(view.TOKEN_REFUSED_TEXT, HF_TOKEN_REFUSED_NOTICE);
  const section = await readFile(new URL('../renderer-src/src/components/model/CatalogueSection.tsx', import.meta.url), 'utf8');
  assert.match(section, /answer\.tokenRefused &&[\s\S]{0,200}TOKEN_REFUSED_TEXT/);
  assert.match(section, /view\?\.tokenRefused &&[\s\S]{0,200}TOKEN_REFUSED_TEXT/);
});

test('final review N2-N3: a version\'s note is true before the install, with or without a current model', () => {
  assert.doesNotMatch(variantInstall('unknown').note!, /ton modèle actuel/);
  assert.match(variantInstall('no').note!, /Il sera installé sans être activé\./);
});
