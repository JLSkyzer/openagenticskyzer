// Réglages › Perception's French words (perception images, Task 14). Pure: the cards are built from the app's pinned
// catalogue as the worker answers it (op perception-status); the fits and jobs below are test inputs, not measurements.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  audioModelCards, FFMPEG_URL, listeningLine, listeningHonesty, projectAudioModelOptions,
  FIT_RETRIES, fitNotice, fitReading, inheritHint, isJobEnd, levelLabel, modelActionLabel, modelCard, projectModelOptions, readinessLine, recommendedBadge,
  runtimeLine, usedBadge, withInstallProgress, withJob,
} from '../renderer-src/src/components/settings/perception-view.ts';
import type { PerceptionLevel } from '../renderer-src/src/ipc/types.ts';

const LEVEL_LABELS = Object.fromEntries((['light', 'medium', 'strong', 'very-strong'] as PerceptionLevel[]).map(level => [level, levelLabel(level)]));
const RECOMMENDED_BADGE = recommendedBadge();
const USED_BADGE = usedBadge();
const LISTENING_HONESTY = listeningHonesty();
import type { DownloadJob, PerceptionModelView, PerceptionRuntimeView, PerceptionStatusView } from '../renderer-src/src/ipc/types.ts';
import { FFMPEG_RUNTIME, LEVEL_LABELS as CORE_LEVEL_LABELS, LLAMA_CPP_LICENSE, PERCEPTION_MODELS, PERCEPTION_RUNTIME, perceptionMemory } from '../core/perception-catalogue.mts';
import { formatBytes } from '../core/units.mts';

const runtime = (patch: Partial<PerceptionRuntimeView> = {}): PerceptionRuntimeView => ({
  state: 'absent', installedBuild: null, expectedBuild: PERCEPTION_RUNTIME.build, downloadBytes: PERCEPTION_RUNTIME.size,
  licence: LLAMA_CPP_LICENSE, install: null, ...patch,
});

const view = (index: number, patch: Partial<PerceptionModelView> = {}): PerceptionModelView => {
  const model = PERCEPTION_MODELS[index]!;
  return { ...model, memory: perceptionMemory(model), fit: 'full', installed: false, download: null, ...patch };
};

const job = (model: PerceptionModelView, patch: Partial<DownloadJob> = {}): DownloadJob => ({
  id: 'job-1', kind: 'perception', repo: model.repo, revision: model.revision, variantName: model.id, dir: 'C:\\models\\perception',
  files: [model.model, model.mmproj], state: 'downloading', receivedBytes: 0, totalBytes: model.memory.downloadBytes,
  bytesPerSecond: null, error: null, finalPath: null, activate: false, ...patch,
});

test('the level labels mirror core/perception-catalogue.mts', () => {
  assert.deepEqual(LEVEL_LABELS, CORE_LEVEL_LABELS);
});

test('runtimeLine: absent, installing with its percentage, installed, outdated', () => {
  const size = formatBytes(PERCEPTION_RUNTIME.size);
  assert.deepEqual(runtimeLine(runtime()), { text: `Non installé : environ ${size} à télécharger, depuis GitHub.`, actions: ['install'] });
  assert.deepEqual(
    runtimeLine(runtime({ install: { installId: 'i1', receivedBytes: 19_300_302, totalBytes: PERCEPTION_RUNTIME.size } })),
    { text: 'Téléchargement et installation… 50 %', actions: ['cancel'] },
  );
  assert.equal(runtimeLine(runtime({ install: { installId: 'i1', receivedBytes: 0, totalBytes: 0 } })).text, 'Téléchargement et installation… 0 %');
  assert.deepEqual(runtimeLine(runtime({ state: 'installed', installedBuild: 'b12988' })), { text: 'Installé (version b12988).', actions: ['remove'] });
  const outdated = runtimeLine(runtime({ state: 'outdated', installedBuild: 'b12000' }));
  assert.match(outdated.text, /à mettre à jour/);
  assert.match(outdated.text, /b12000.*b12988/);
  assert.deepEqual(outdated.actions, ['update', 'remove']);
});

test('withInstallProgress puts the followed install on the view; none leaves it as it is', () => {
  const base = runtime();
  assert.equal(withInstallProgress(base, null), base);
  assert.deepEqual(withInstallProgress(base, { installId: 'i2', received: 5, total: 10 }).install, { installId: 'i2', receivedBytes: 5, totalBytes: 10 });
});

test('modelCard: not downloaded offers the download, with every figure an estimate written by formatBytes', () => {
  const model = view(0);
  const card = modelCard(model, '');
  assert.equal(card.title, 'Qwen3.5 4B');
  assert.deepEqual(card.badges, ['Léger', 'essayé']);
  assert.deepEqual(card.actions, ['download']);
  assert.ok(card.lines.includes(`Taille à télécharger : environ ${formatBytes(model.memory.downloadBytes)}`));
  const memoryLines = card.lines.filter(line => /^Mémoire/.test(line));
  assert.equal(memoryLines.length, 2);
  for (const line of memoryLines) assert.match(line, /estimée/);
  assert.ok(memoryLines[0]!.includes(formatBytes(model.memory.vramBytes)));
  assert.ok(memoryLines[1]!.includes(formatBytes(model.memory.ramBytes)));
  assert.ok(card.lines.some(line => line.startsWith('Sur cette machine') && line.includes('(estimation)')));
  assert.ok(card.lines.includes(`Forces : ${model.strengths}`));
  assert.ok(card.lines.includes(`Faiblesses : ${model.weaknesses}`));
  assert.ok(card.lines.includes('Licence : Apache 2.0'));
});

test('modelCard: a download in progress offers to cancel it and shows its percentage', () => {
  const model = view(1);
  const running = { ...model, download: job(model, { receivedBytes: Math.floor(model.memory.downloadBytes / 4) }) };
  const card = modelCard(running, '');
  assert.deepEqual(card.actions, ['cancel']);
  assert.ok(card.lines.some(line => line.startsWith('Téléchargement… 25 %')), card.lines.join('\n'));
  // Queued and verifying are said, and still cancellable; a job suspended by a data-folder move offers nothing.
  assert.ok(modelCard({ ...model, download: job(model, { state: 'queued' }) }, '').lines.some(line => line.includes('en attente')));
  const suspended = modelCard({ ...model, download: job(model, { error: 'Redémarre openagent.' }) }, '');
  assert.deepEqual(suspended.actions, []);
  assert.ok(suspended.lines.includes('Téléchargement en pause : Redémarre openagent.'));
});

test('modelCard: a failed download says why and offers « Réessayer »', () => {
  const model = view(1);
  const failed = { ...model, download: job(model, { state: 'error', error: 'Empreinte différente' }) };
  const card = modelCard(failed, '');
  assert.deepEqual(card.actions, ['download']);
  assert.ok(card.lines.includes('Le téléchargement a échoué : Empreinte différente'));
  assert.equal(modelActionLabel(failed, 'download'), 'Réessayer');
  assert.equal(modelActionLabel(model, 'download'), 'Télécharger');
});

test('modelCard: downloaded and not chosen offers use and remove; chosen is marked « Utilisé »', () => {
  const model = view(0, { installed: true });
  assert.deepEqual(modelCard(model, 'gemma-4-e4b').actions, ['use', 'remove']);
  assert.ok(!modelCard(model, 'gemma-4-e4b').badges.includes(USED_BADGE));
  const chosen = modelCard(model, 'qwen3.5-4b');
  assert.ok(chosen.badges.includes(USED_BADGE));
  assert.deepEqual(chosen.actions, ['remove']);
  // Chosen but no longer downloaded: not « Utilisé », and it says so.
  const gone = modelCard(view(0), 'qwen3.5-4b');
  assert.ok(!gone.badges.includes(USED_BADGE));
  assert.deepEqual(gone.actions, ['download']);
  assert.ok(gone.lines.some(line => line.startsWith('Choisi, mais pas téléchargé')));
});

test('modelCard: the recommended badge, and « non essayé » kept on a recommended card', () => {
  // Every model of the catalogue was tried since 2026-12-06: the mark is checked on a model made untried here.
  const card = modelCard(view(3, { tried: false }), '', 'gemma-4-26b-a4b');
  assert.deepEqual(card.badges, ['Très fort', RECOMMENDED_BADGE, 'non essayé']);
  assert.deepEqual(modelCard(view(3), '', 'gemma-4-26b-a4b').badges, ['Très fort', RECOMMENDED_BADGE, 'essayé']);
  assert.ok(!modelCard(view(3), '', 'qwen3.5-4b').badges.includes(RECOMMENDED_BADGE));
  assert.ok(!modelCard(view(3), '').badges.includes(RECOMMENDED_BADGE));
});

test('modelCard: the fit unknown while the engine starts, and each fit in words', () => {
  assert.ok(modelCard(view(0, { fit: null }), '').lines.includes('Sur cette machine : lecture du matériel en cours…'));
  const texts = (['full', 'partial', 'slow', 'none'] as const).map(fit => modelCard(view(0, { fit }), '').lines[3]);
  assert.equal(new Set(texts).size, 4);
  for (const text of texts) assert.match(text!, /\(estimation\)\.$/);
});

test('fitReading: reading while retries remain, unknown once they are spent or the engine failed, known with real fits', () => {
  const starting = status({ models: PERCEPTION_MODELS.map((_, index) => view(index, { fit: null })) });
  assert.equal(fitReading(starting, { engineFailed: false, retries: 0 }), 'reading');
  assert.equal(fitReading(starting, { engineFailed: false, retries: FIT_RETRIES - 1 }), 'reading');
  // The engine failed before the tab opened, or the hardware read throws: the retries end, and the page says so.
  assert.equal(fitReading(starting, { engineFailed: false, retries: FIT_RETRIES }), 'unknown');
  assert.equal(fitReading(starting, { engineFailed: true, retries: 0 }), 'unknown');
  // A later status with real fits: known again, whatever happened before.
  assert.equal(fitReading(status(), { engineFailed: true, retries: FIT_RETRIES }), 'known');

  assert.equal(fitNotice('known', false), null);
  assert.equal(fitNotice('reading', false), null);
  assert.equal(fitNotice('unknown', true), 'Le moteur n’a pas démarré : l’adéquation des modèles à cette machine est inconnue.');
  assert.equal(fitNotice('unknown', false), 'Le matériel n’a pas pu être lu : l’adéquation des modèles à cette machine est inconnue.');

  const reading = modelCard(view(0, { fit: null }), '', null, 'reading');
  assert.ok(reading.lines.includes('Sur cette machine : lecture du matériel en cours…'));
  const unknown = modelCard(view(0, { fit: null }), '', null, 'unknown');
  assert.ok(unknown.lines.includes('Sur cette machine : inconnu, le matériel n’a pas pu être lu.'));
  assert.ok(!unknown.lines.some(line => line.includes('en cours')), 'no card claims a reading that stopped');
});

const status = (patch: Partial<PerceptionStatusView> = {}): PerceptionStatusView => ({
  runtime: runtime(), media: runtime({ downloadBytes: FFMPEG_RUNTIME.size, expectedBuild: FFMPEG_RUNTIME.build }), globalAudioModel: '',
  listening: { ready: false, text: 'aucun modèle d’écoute n’est choisi' }, enabled: false, globalModel: '', models: PERCEPTION_MODELS.map((_, index) => view(index)),
  recommended: null, project: null, readiness: { ready: false, reason: 'off', text: 'la perception est désactivée' }, ...patch,
});

test('withJob shows a perception job on its model only; isJobEnd for the end states', () => {
  const base = status();
  const running = job(base.models[1]!);
  const next = withJob(base, running);
  assert.equal(next.models[1]!.download, running);
  assert.equal(next.models[0]!.download, null);
  assert.equal(withJob(base, { ...running, kind: 'chat' }), base, 'a chat job is not a perception card');
  assert.equal(isJobEnd(running), false);
  for (const state of ['done', 'error', 'cancelled'] as const) assert.equal(isJobEnd({ ...running, state }), true);
});

test('readinessLine, the inherit hint and the project model options', () => {
  assert.deepEqual(readinessLine(status()), { ready: false, text: 'Perception pas prête : la perception est désactivée.' });
  assert.equal(readinessLine(status({ readiness: { ready: true } })).ready, true);
  assert.match(inheritHint(true), /actuellement activée/);
  assert.match(inheritHint(false), /actuellement désactivée/);

  const models = PERCEPTION_MODELS.map((_, index) => view(index, { installed: index < 2 }));
  assert.deepEqual(projectModelOptions(status({ models, globalModel: 'gemma-4-e4b' })), [
    { value: '', label: 'Modèle global (Gemma 4 E4B)' },
    { value: 'qwen3.5-4b', label: 'Qwen3.5 4B' },
    { value: 'gemma-4-e4b', label: 'Gemma 4 E4B' },
  ]);
  const kept = projectModelOptions(status({ models, project: { mode: 'on', modelId: 'qwen3.6-27b', audioModelId: null } }));
  assert.deepEqual(kept[0], { value: '', label: 'Modèle global' });
  assert.deepEqual(kept.at(-1), { value: 'qwen3.6-27b', label: 'Qwen3.6 27B (pas téléchargé)' });
});

test('FFmpeg: the same line as the program, with its own size shown before the click and its licence link', () => {
  const ffmpeg = runtime({ downloadBytes: FFMPEG_RUNTIME.size, expectedBuild: FFMPEG_RUNTIME.build });
  assert.match(runtimeLine(ffmpeg).text, new RegExp(formatBytes(FFMPEG_RUNTIME.size).replace('.', '\\.')));
  assert.deepEqual(runtimeLine(ffmpeg).actions, ['install']);
  assert.deepEqual(runtimeLine({ ...ffmpeg, state: 'installed', installedBuild: FFMPEG_RUNTIME.build }).actions, ['remove']);
  assert.equal(runtimeLine({ ...ffmpeg, install: { installId: 'm1', receivedBytes: 0, totalBytes: 1 } }).actions[0], 'cancel');
  assert.equal(FFMPEG_URL, 'https://ffmpeg.org/');
});

test('listeningLine says what is missing, or that sound and video will be transcribed', () => {
  assert.deepEqual(listeningLine(status()), { ready: false, text: 'Écoute pas prête : aucun modèle d’écoute n’est choisi.' });
  assert.equal(listeningLine(status({ listening: { ready: true } })).ready, true);
  assert.match(listeningLine(status({ listening: { ready: true } })).text, /transcrits/);
});

test('audioModelCards offers only models that listen, with size before the click and « non téléchargé »', () => {
  const cards = audioModelCards(status());
  const expected = PERCEPTION_MODELS.filter(model => model.audio);
  assert.ok(expected.length > 0);
  assert.deepEqual(cards.map(card => card.id), expected.map(model => model.id));
  for (const card of cards) {
    assert.match(card.sizeLine, /^Taille à télécharger : environ .+ — non téléchargé$/);
    assert.equal(card.chosen, false);
    assert.equal(card.note, null);
  }
  const id = expected[0]!.id;
  const models = PERCEPTION_MODELS.map((_, index) => view(index, { installed: PERCEPTION_MODELS[index]!.id === id }));
  const got = audioModelCards(status({ models, globalAudioModel: id })).find(card => card.id === id)!;
  assert.equal(got.chosen, true);
  assert.ok(!got.sizeLine.includes('non téléchargé'));
  assert.equal(got.note, null);
  // Chosen but gone: said, since the choice alone does not make listening work.
  const gone = audioModelCards(status({ globalAudioModel: id })).find(card => card.id === id)!;
  assert.match(gone.note!, /Choisi, mais pas téléchargé/);
  assert.match(LISTENING_HONESTY, /transcripteur : il se trompe, surtout sur les noms propres/);
});

test('projectAudioModelOptions: « Modèle global » first, downloaded listening models, a kept missing one flagged', () => {
  const audio = PERCEPTION_MODELS.filter(model => model.audio);
  const id = audio[0]!.id;
  const models = PERCEPTION_MODELS.map((_, index) => view(index, { installed: PERCEPTION_MODELS[index]!.id === id }));
  const options = projectAudioModelOptions(status({ models, globalAudioModel: id }));
  assert.deepEqual(options.map(option => option.value), ['', id]);
  assert.match(options[0]!.label, /^Modèle global \(/);
  assert.equal(projectAudioModelOptions(status({ models }))[0]!.label, 'Modèle global');
  const kept = projectAudioModelOptions(status({ project: { mode: 'on', modelId: null, audioModelId: id } }));
  assert.deepEqual(kept.at(-1), { value: id, label: `${audio[0]!.name} (pas téléchargé)` });
  assert.ok(!kept.some(option => !PERCEPTION_MODELS.find(model => model.id === option.value)?.audio && option.value !== ''), 'a model that cannot listen is never offered');
});
