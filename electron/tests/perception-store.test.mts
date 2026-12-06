// Installed perception models, the per-project choice and readiness (core/perception-store.mts). The choice lives in the
// user's data (<home>/project-perception.json), never in the project: a cloned repository cannot enable running a
// program. Every home is a mkdtemp folder; the « model » files are a few bytes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DownloadJob } from '../core/model-download.mts';
import { perceptionModel, perceptionVariant } from '../core/perception-catalogue.mts';
import { LISTENING_NOT_READY_TEXT, NOT_READY_TEXT, listeningReadiness, perceptionFilePaths, perceptionReadiness, PerceptionStore, type InstalledPerceptionModel } from '../core/perception-store.mts';
import { SettingsService } from '../core/settings.mts';
import { removeAtEnd } from './teardown.mts';

const readJson = async (path: string) => JSON.parse(await readFile(path, 'utf8'));
const exists = (path: string) => stat(path).then(() => true, () => false);

async function fixture(t: any) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-perception-store-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const project = join(root, 'projet');
  await Promise.all([mkdir(home), mkdir(project)]);
  return { root, home, project, store: new PerceptionStore(home) };
}

/** A finished perception download of `id` into `<root>/models/<id>`, its two files really there (3 and 5 bytes). */
async function downloaded(root: string, id = 'gemma-4-e4b'): Promise<DownloadJob> {
  const model = perceptionModel(id)!;
  const dir = join(root, 'models', id);
  await mkdir(dir, { recursive: true });
  const files = perceptionVariant(model).files.map((file, index) => ({ ...file, size: index === 0 ? 3 : 5 }));
  for (const file of files) await writeFile(join(dir, file.path), 'x'.repeat(file.size));
  return {
    id: 'job', kind: 'perception', repo: model.repo, revision: model.revision, variantName: id, dir, files,
    state: 'done', receivedBytes: 8, totalBytes: 8, bytesPerSecond: null, error: null, finalPath: join(dir, files[0].path),
    activate: false,
  };
}

test('record then installed lists the model; a missing or resized file hides it', async t => {
  const { root, home, store } = await fixture(t);
  assert.deepEqual(await store.installed(), []);
  const job = await downloaded(root);
  await store.record(job);
  await store.record(job); // replayed after a crash: still one entry
  const [entry, ...others] = await store.installed();
  assert.deepEqual(others, []);
  assert.equal(entry.id, 'gemma-4-e4b');
  assert.equal(entry.dir, job.dir);
  assert.deepEqual(entry.files, job.files.map(file => ({ name: file.path, size: file.size })));
  assert.ok(!Number.isNaN(Date.parse(entry.installedAt)));
  assert.equal((await readJson(join(home, 'perception-models.json'))).length, 1);

  const projector = join(job.dir, job.files[1].path);
  await writeFile(projector, 'trop long maintenant');
  assert.deepEqual(await store.installed(), [], 'a resized file hides the model');
  await rm(projector);
  assert.deepEqual(await store.installed(), [], 'a missing file hides it');
  await mkdir(projector);
  assert.deepEqual(await store.installed(), [], 'a folder in its place hides it');
  await rm(projector, { recursive: true });
  await writeFile(projector, 'xxxxx');
  assert.equal((await store.installed()).length, 1, 'the entry was kept: the files back, the model is back');
});

test('record refuses a chat job and a model the catalogue does not know', async t => {
  const { root, home, store } = await fixture(t);
  const job = await downloaded(root);
  await assert.rejects(store.record({ ...job, kind: 'chat' }), /Téléchargement de perception invalide/);
  await assert.rejects(store.record({ ...job, variantName: 'inconnu' }), /Modèle de perception inconnu/);
  assert.equal(await exists(join(home, 'perception-models.json')), false);
});

test('a stored entry whose file name leaves its folder is neither listed nor deleted from disk', async t => {
  const { root, home, store } = await fixture(t);
  const dir = join(root, 'models', 'piege');
  await mkdir(dir, { recursive: true });
  const victim = join(root, 'models', 'victime.gguf');
  await writeFile(victim, 'v');
  await writeFile(join(home, 'perception-models.json'), JSON.stringify([
    { id: 'gemma-4-e4b', dir, files: [{ name: '../victime.gguf', size: 1 }], installedAt: '2026-12-04T00:00:00.000Z' },
  ]));
  assert.deepEqual(await store.installed(), []);
  await store.remove('gemma-4-e4b');
  assert.equal(await exists(victim), true);
  assert.deepEqual(await readJson(join(home, 'perception-models.json')), []);
});

test('a catalogue model is listed only with the catalogue’s two file names, and the server paths come from them', async t => {
  const { root, home, store } = await fixture(t);
  const model = perceptionModel('gemma-4-e4b')!;
  const dir = join(root, 'models', 'renamed');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'autre.gguf'), 'xxx');
  await writeFile(join(dir, model.mmproj.path), 'xxxxx');
  await writeFile(join(home, 'perception-models.json'), JSON.stringify([
    { id: model.id, dir, files: [{ name: 'autre.gguf', size: 3 }, { name: model.mmproj.path, size: 5 }], installedAt: '2026-12-04T00:00:00.000Z' },
  ]));
  assert.deepEqual(await store.installed(), [], 'a model file under another name is not the catalogue model');

  const job = await downloaded(root);
  await store.record(job);
  const [entry] = await store.installed();
  assert.deepEqual(perceptionFilePaths(model, entry), { model: join(job.dir, model.model.path), mmproj: join(job.dir, model.mmproj.path) });
});

test('remove deletes both files and the entry', async t => {
  const { root, home, store } = await fixture(t);
  const job = await downloaded(root);
  const other = await downloaded(root, 'qwen3.5-4b');
  await store.record(job);
  await store.record(other);
  await writeFile(join(job.dir, 'note.txt'), 'à moi');
  // One file already gone: the removal still ends.
  await rm(join(job.dir, job.files[0].path));
  await store.remove('gemma-4-e4b');
  assert.deepEqual(await readdir(job.dir), ['note.txt'], 'only the model’s own files are deleted');
  assert.deepEqual((await store.installed()).map(entry => entry.id), ['qwen3.5-4b']);
  assert.equal((await readJson(join(home, 'perception-models.json'))).length, 1);
  assert.equal((await readdir(other.dir)).length, 2);
  await store.remove('gemma-4-e4b'); // nothing left: not an error
});

test('remove keeps the entry when a file cannot be deleted', async t => {
  const { root, home, store } = await fixture(t);
  const job = await downloaded(root);
  await store.record(job);
  const model = join(job.dir, job.files[0].path);
  await rm(model);
  await mkdir(model); // rm without `recursive` refuses a folder
  await assert.rejects(store.remove('gemma-4-e4b'));
  assert.equal((await readJson(join(home, 'perception-models.json'))).length, 1);
});

test('project choice is keyed like folders.json (two spellings, one entry) and defaults to inherit/null', async t => {
  const { home, project, store } = await fixture(t);
  assert.deepEqual(await store.project(project), { mode: 'inherit', modelId: null, audioModelId: null });
  assert.deepEqual(await store.project('relatif'), { mode: 'inherit', modelId: null, audioModelId: null });
  assert.deepEqual(await store.setProject(project, { mode: 'on', modelId: 'qwen3.5-4b' }), { mode: 'on', modelId: 'qwen3.5-4b', audioModelId: null });
  const spelled = `${project.replace(/\\/g, '/')}/`;
  const other = process.platform === 'win32' ? spelled.toUpperCase() : spelled;
  assert.deepEqual(await store.project(other), { mode: 'on', modelId: 'qwen3.5-4b', audioModelId: null });
  await store.setProject(other, { mode: 'off', modelId: null });
  assert.deepEqual(await store.project(project), { mode: 'off', modelId: null, audioModelId: null });
  assert.equal(Object.keys(await readJson(join(home, 'project-perception.json'))).length, 1);
  assert.deepEqual(await readdir(project), [], 'nothing is written in the project');
  await store.setProject(project, { mode: 'inherit', modelId: null });
  assert.deepEqual(await readJson(join(home, 'project-perception.json')), {}, 'the default is no entry');
});

test('a project cannot choose from inside its folder; a stored choice that cannot be read counts for nothing', async t => {
  const { home, project, store } = await fixture(t);
  await mkdir(join(project, '.openagent'));
  await writeFile(join(project, '.openagent', 'project-perception.json'), JSON.stringify({ mode: 'on', modelId: 'qwen3.5-4b' }));
  await writeFile(join(project, '.openagent', 'config.json'), JSON.stringify({ perception_enabled: true, perception_model: 'qwen3.5-4b' }));
  assert.deepEqual(await store.project(project), { mode: 'inherit', modelId: null, audioModelId: null });
  const settings = await new SettingsService(home).effective(project);
  assert.equal(settings.perception_enabled, false);
  assert.equal(settings.perception_model, '');

  await store.setProject(project, { mode: 'on', modelId: null });
  const file = join(home, 'project-perception.json');
  const [key] = Object.keys(await readJson(file));
  await writeFile(file, JSON.stringify({ [key]: { mode: 'toujours', modelId: 17 } }));
  assert.deepEqual(await store.project(project), { mode: 'inherit', modelId: null, audioModelId: null });
});

test('setProject refuses a mode outside inherit/on/off and an unknown model id', async t => {
  const { home, project, store } = await fixture(t);
  await assert.rejects(store.setProject(project, { mode: 'auto' as any, modelId: null }), /Choix de perception invalide/);
  await assert.rejects(store.setProject(project, { mode: 'on', modelId: 'inconnu' }), /Modèle de perception inconnu/);
  await assert.rejects(store.setProject(project, { mode: 'on', modelId: '' }), /Modèle de perception inconnu/);
  await assert.rejects(store.setProject(project, null as any), /Choix de perception invalide/);
  await assert.rejects(store.setProject('relatif', { mode: 'on', modelId: null }), /Dossier absolu requis/);
  assert.equal(await exists(join(home, 'project-perception.json')), false);
});

test('perceptionReadiness: every reason, and ready', () => {
  const installed = (id: string): InstalledPerceptionModel => ({ id, dir: join(tmpdir(), id), files: [], installedAt: '2026-12-04T00:00:00.000Z' });
  const base = { enabled: true, globalModel: 'gemma-4-e4b', project: null, runtime: 'installed' as const, installed: [installed('gemma-4-e4b'), installed('qwen3.5-4b')] };
  const cases: [string, Partial<Parameters<typeof perceptionReadiness>[0]>, string][] = [
    ['global on, no project choice', {}, 'ready:gemma-4-e4b'],
    ['project inherits an enabled global', { project: { mode: 'inherit', modelId: null } }, 'ready:gemma-4-e4b'],
    ['global off, no project choice', { enabled: false }, 'off'],
    ['global off, project inherits', { enabled: false, project: { mode: 'inherit', modelId: null } }, 'off'],
    ['project on, global off', { enabled: false, project: { mode: 'on', modelId: null } }, 'ready:gemma-4-e4b'],
    ['project off, global on', { project: { mode: 'off', modelId: null } }, 'off'],
    ['off is said before anything missing', { enabled: false, runtime: 'absent', globalModel: '', installed: [] }, 'off'],
    ['no program', { runtime: 'absent' }, 'no-runtime'],
    ['old program', { runtime: 'outdated' }, 'outdated-runtime'],
    ['the program is said before the model', { runtime: 'absent', globalModel: '', installed: [] }, 'no-runtime'],
    ['no model chosen', { globalModel: '' }, 'no-model'],
    ['chosen model not downloaded', { installed: [installed('qwen3.5-4b')] }, 'model-missing'],
    ['a model the catalogue does not know', { globalModel: 'inconnu', installed: [installed('inconnu')] }, 'model-missing'],
    ['the project model wins', { project: { mode: 'inherit', modelId: 'qwen3.5-4b' } }, 'ready:qwen3.5-4b'],
    ['the project model without a global one', { globalModel: '', project: { mode: 'on', modelId: 'qwen3.5-4b' } }, 'ready:qwen3.5-4b'],
    ['the project model missing, the global one there', { project: { mode: 'on', modelId: 'qwen3.6-27b' } }, 'model-missing'],
  ];
  for (const [name, change, expected] of cases) {
    const result = perceptionReadiness({ ...base, ...change });
    if (result.ready) {
      assert.equal(`ready:${result.model.id}`, expected, name);
      assert.equal(result.installed.id, result.model.id, name);
    } else assert.equal(result.reason, expected, name);
  }
  assert.deepEqual(NOT_READY_TEXT, {
    off: 'la perception est désactivée',
    'no-runtime': 'le programme de perception n\'est pas installé',
    'outdated-runtime': 'le programme de perception est à mettre à jour',
    'no-model': 'aucun modèle de perception n\'est choisi',
    'model-missing': 'le modèle de perception choisi n\'est pas téléchargé',
    unreadable: 'l’état de la perception est illisible (un de ses fichiers est corrompu ou inaccessible, et il est laissé tel quel)',
  });
});

test('settings: perception_enabled defaults to false, perception_model refuses an unknown id', async t => {
  const { home } = await fixture(t);
  const settings = new SettingsService(home);
  const defaults = await settings.publicGlobal();
  assert.equal(defaults.perception_enabled, false);
  assert.equal(defaults.perception_model, '');
  const saved = await settings.saveGlobal({ perception_enabled: true, perception_model: 'qwen3.6-27b' });
  assert.equal(saved.perception_enabled, true);
  assert.equal(saved.perception_model, 'qwen3.6-27b');
  await assert.rejects(settings.saveGlobal({ perception_model: 'inconnu' }), /Paramètre invalide : perception_model/);
  await assert.rejects(settings.saveGlobal({ perception_model: null }), /Paramètre invalide : perception_model/);
  await assert.rejects(settings.saveGlobal({ perception_enabled: 'true' }), /Paramètre invalide : perception_enabled/);
  assert.equal((await settings.saveGlobal({ perception_model: '' })).perception_model, '');
});

test('listeningReadiness reports the first thing missing, and prefers the project\'s listening model', () => {
  const entry = (id: string): InstalledPerceptionModel => ({ id, dir: join(tmpdir(), id), files: [], installedAt: '2026-12-04T00:00:00.000Z' });
  const base = { enabled: true, globalModel: 'qwen3.5-4b', globalAudioModel: 'gemma-4-e4b', project: null, runtime: 'installed' as const, media: 'installed' as const, installed: [entry('gemma-4-e4b')] };
  const say = (extra: object) => { const r = listeningReadiness({ ...base, ...extra }); return r.ready ? `ready:${r.model.id}` : r.reason; };
  assert.equal(say({}), 'ready:gemma-4-e4b');
  assert.equal(say({ enabled: false }), 'off');
  assert.equal(say({ runtime: 'absent' }), 'no-runtime');
  assert.equal(say({ runtime: 'outdated' }), 'outdated-runtime');
  assert.equal(say({ media: 'absent' }), 'no-media-runtime');
  assert.equal(say({ media: 'outdated' }), 'no-media-runtime');
  // The microphone makes its WAV in the page: FFmpeg is not needed for it, the rest still is.
  assert.equal(say({ media: 'absent', needsMedia: false }), 'ready:gemma-4-e4b');
  assert.equal(say({ media: 'absent', needsMedia: true }), 'no-media-runtime');
  assert.equal(say({ media: 'absent', needsMedia: false, runtime: 'absent' }), 'no-runtime');
  assert.equal(say({ media: 'absent', needsMedia: false, globalAudioModel: '' }), 'no-audio-model');
  assert.equal(say({ globalAudioModel: '' }), 'no-audio-model');
  assert.equal(say({ installed: [] }), 'audio-model-missing');
  assert.equal(say({ globalAudioModel: 'qwen3.5-4b', installed: [entry('qwen3.5-4b')] }), 'audio-model-missing', 'a model that cannot listen');
  assert.equal(say({ project: { mode: 'on', modelId: null, audioModelId: 'gemma-4-e4b' }, enabled: false }), 'ready:gemma-4-e4b');
  assert.equal(say({ project: { mode: 'off', modelId: null } }), 'off');
  assert.equal(say({ project: { mode: 'inherit', modelId: null, audioModelId: 'gemma-4-12b-qat' } }), 'audio-model-missing', 'the project choice wins over the global one');
  for (const reason of Object.keys(LISTENING_NOT_READY_TEXT)) assert.ok(LISTENING_NOT_READY_TEXT[reason as keyof typeof LISTENING_NOT_READY_TEXT].length > 10);
});

test('settings: perception_audio_model accepts only a model that listens, and an unknown saved one reads as none', async t => {
  const { home } = await fixture(t);
  const settings = new SettingsService(home);
  assert.equal((await settings.publicGlobal()).perception_audio_model, '');
  assert.equal((await settings.saveGlobal({ perception_audio_model: 'gemma-4-e4b' })).perception_audio_model, 'gemma-4-e4b');
  await assert.rejects(settings.saveGlobal({ perception_audio_model: 'qwen3.5-4b' }), /Paramètre invalide : perception_audio_model/);
  await assert.rejects(settings.saveGlobal({ perception_audio_model: 'inconnu' }), /Paramètre invalide : perception_audio_model/);
  assert.equal((await settings.saveGlobal({ perception_audio_model: '' })).perception_audio_model, '');
  await writeFile(join(home, 'config.json'), JSON.stringify({ perception_audio_model: 'qwen3.5-4b', theme: 'light' }));
  assert.equal((await settings.global()).perception_audio_model, '', 'a model without hearing reads as none');
  assert.equal((await settings.saveGlobal({ animations: false })).animations, false);
});

test('a project reads an old choice without audioModelId as null, and stores a listening model only if it listens', async t => {
  const { home, project, store } = await fixture(t);
  await store.setProject(project, { mode: 'on', modelId: null });
  assert.deepEqual(await store.project(project), { mode: 'on', modelId: null, audioModelId: null });
  const file = join(home, 'project-perception.json');
  const saved = await readJson(file);
  const [only] = Object.keys(saved);
  await writeFile(file, JSON.stringify({ [only]: { mode: 'on', modelId: 'qwen3.5-4b' } }));
  assert.deepEqual(await store.project(project), { mode: 'on', modelId: 'qwen3.5-4b', audioModelId: null }, 'an entry written before audio');
  assert.deepEqual(await store.setProject(project, { mode: 'inherit', modelId: null, audioModelId: 'gemma-4-e4b' }),
    { mode: 'inherit', modelId: null, audioModelId: 'gemma-4-e4b' });
  assert.equal((await store.project(project)).audioModelId, 'gemma-4-e4b');
  await assert.rejects(store.setProject(project, { mode: 'on', modelId: null, audioModelId: 'qwen3.5-4b' }), /Modèle de perception inconnu/);
  await store.setProject(project, { mode: 'inherit', modelId: null, audioModelId: null });
  assert.deepEqual(await readJson(file), {}, 'back to the default: the entry is removed');
});

test('settings: a saved perception_model this build does not know reads as none, and every read and save still works', async t => {
  const { home } = await fixture(t);
  // After a downgrade or a catalogue change: an id the catalogue no longer has.
  await writeFile(join(home, 'config.json'), JSON.stringify({ perception_enabled: true, perception_model: 'modele-retire', theme: 'light' }));
  const settings = new SettingsService(home);
  const global = await settings.global();
  assert.equal(global.perception_model, '');
  assert.equal(global.theme, 'light');
  assert.equal((await settings.publicGlobal()).perception_model, '');
  assert.equal((await settings.saveGlobal({ animations: false })).animations, false);
  // Writes stay strict, and a saved value of the wrong type still says the file is invalid.
  await assert.rejects(settings.saveGlobal({ perception_model: 'modele-retire' }), /Paramètre invalide : perception_model/);
  await writeFile(join(home, 'config.json'), JSON.stringify({ perception_model: 42 }));
  await assert.rejects(settings.global(), /Paramètre historique invalide : perception_model/);
});

test('a perception state file of the wrong shape is unreadable, said so, and never overwritten', async t => {
  const { root, home, project, store } = await fixture(t);
  const models = join(home, 'perception-models.json');
  const choices = join(home, 'project-perception.json');
  const unreadable = /^Error: État de la perception illisible : .*perception-models\.json\. Le fichier est conservé\.$/;
  for (const content of ['{"id":"gemma-4-e4b"}', '{ not json']) {
    await writeFile(models, content);
    await assert.rejects(store.installed(), content.startsWith('{ not') ? /JSON illisible/ : unreadable);
    await assert.rejects(store.record(await downloaded(root)), content.startsWith('{ not') ? /JSON illisible/ : unreadable);
    await assert.rejects(store.remove('gemma-4-e4b'), content.startsWith('{ not') ? /JSON illisible/ : unreadable);
    assert.equal(await readFile(models, 'utf8'), content, 'the file is left byte for byte');
  }
  for (const content of ['[{"mode":"on"}]', '"on"']) {
    await writeFile(choices, content);
    await assert.rejects(store.project(project), /^Error: État de la perception illisible : .*project-perception\.json\. Le fichier est conservé\.$/);
    await assert.rejects(store.setProject(project, { mode: 'on', modelId: null }), /État de la perception illisible/);
    assert.equal(await readFile(choices, 'utf8'), content, 'the file is left byte for byte');
  }
});

test('an unreadable perception state gives the reason « unreadable », with a sentence, instead of nothing', async () => {
  const { perceptionReadinessOf } = await import('../core/perception-store.mts');
  const failure = new Error('JSON illisible : x. Le fichier est conservé.');
  const given: unknown[] = [];
  const readiness = await perceptionReadinessOf(async () => { throw failure; }, error => given.push(error));
  assert.deepEqual(readiness, { ready: false, reason: 'unreadable' });
  assert.deepEqual(given, [failure], 'the error goes back to the caller, which logs it');
  assert.equal(NOT_READY_TEXT.unreadable, 'l’état de la perception est illisible (un de ses fichiers est corrompu ou inaccessible, et il est laissé tel quel)');
  const ready = await perceptionReadinessOf(async () => ({ enabled: false, globalModel: '', project: null, runtime: 'installed', installed: [] }), error => given.push(error));
  assert.deepEqual(ready, { ready: false, reason: 'off' });
  assert.equal(given.length, 1, 'nothing given back when the state reads');
});

test('a stored project model this build does not know reads as model-missing, never as the global model', async t => {
  const { home, project, store } = await fixture(t);
  await store.setProject(project, { mode: 'on', modelId: 'qwen3.5-4b' });
  const file = join(home, 'project-perception.json');
  const [key] = Object.keys(await readJson(file));
  await writeFile(file, JSON.stringify({ [key]: { mode: 'on', modelId: 'modele-retire' } }));
  const choice = await store.project(project);
  assert.deepEqual(choice, { mode: 'on', modelId: 'modele-retire', audioModelId: null });
  const installed: InstalledPerceptionModel[] = [{ id: 'gemma-4-e4b', dir: join(tmpdir(), 'gemma'), files: [], installedAt: '2026-12-04T00:00:00.000Z' }];
  const readiness = perceptionReadiness({ enabled: true, globalModel: 'gemma-4-e4b', project: choice, runtime: 'installed', installed });
  assert.deepEqual(readiness, { ready: false, reason: 'model-missing' });
  // Not a model id at all: no choice.
  await writeFile(file, JSON.stringify({ [key]: { mode: 'on', modelId: 42 } }));
  assert.deepEqual(await store.project(project), { mode: 'on', modelId: null, audioModelId: null });
});
