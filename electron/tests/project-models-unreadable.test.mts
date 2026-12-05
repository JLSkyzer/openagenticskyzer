// An unreadable <home>/project-models.json: sends go on with the default model, the user is told, and the file stays
// exactly as it is. No model is ever loaded here (the .gguf files are empty stand-ins, only resolved), so this file is
// apart from project-models.test.mts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ProjectModels } from '../core/project-models.mts';
import { activeModel, modelStatus, turnModelStatus } from '../core/active-model.mts';
import { SettingsService } from '../core/settings.mts';
import { GgufLibrary } from '../core/gguf-library.mts';
import { EstimateCache } from '../core/offload-estimate.mts';
import { readModelEvent } from '../renderer-src/src/state/model-event.ts';
import { callWorker } from './support/worker-events.mts';
import { removeAtEnd, terminateAtEnd } from './teardown.mts';

const WORKER = fileURLToPath(new URL('../worker.mjs', import.meta.url));
const NOTICE = 'Le fichier des modèles par projet est illisible : modèle par défaut utilisé.';
const NOTICE_NO_DEFAULT = 'Le fichier des modèles par projet est illisible, et aucun modèle par défaut n’est utilisable : aucun message ne peut partir.';
const REFUSED = 'Le fichier des modèles par projet (project-models.json) est illisible : aucun choix de modèle ne peut être enregistré. Le fichier est laissé intact.';
const BROKEN = ['{ "d:\\\\projet": ', '["a list"]', '"a string"', 'null'];

type T = Parameters<typeof removeAtEnd>[0];

async function setup(t: T, content = BROKEN[0]) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-project-models-unreadable-'));
  removeAtEnd(t, root);
  const home = join(root, 'home');
  const project = join(root, 'projet');
  await Promise.all([mkdir(home), mkdir(project)]);
  const gguf = join(root, 'defaut.gguf');
  await writeFile(gguf, '');
  const settings = new SettingsService(home);
  const library = new GgufLibrary(home);
  const entry = await library.add(gguf);
  const file = join(home, 'project-models.json');
  await writeFile(file, content);
  return { root, home, project, settings, library, entry, file };
}

const intact = async (s: { home: string; file: string }, content: string) => {
  assert.equal(await readFile(s.file, 'utf8'), content);
  assert.deepEqual((await readdir(s.home)).filter(name => name.startsWith('project-models')), ['project-models.json']);
};

for (const content of BROKEN) {
  test(`unreadable project-models.json (${content}): the default model answers, with a notice, and the file is untouched`, async t => {
    const s = await setup(t, content);
    await s.settings.saveGlobal({ active_local_model: s.entry.id });

    const model = await activeModel(s.settings, s.library, s.project);
    assert.equal(model?.id, s.entry.id);
    const event = turnModelStatus(model);
    assert.equal(event.fallback, true);
    assert.equal(event.unreadable, true);
    assert.equal(event.notice, NOTICE);
    assert.equal(readModelEvent({ ...event, folder: s.project, runId: 'r1' }, s.project, new Set()).notice, NOTICE);

    const status = await modelStatus(s.settings, s.library, new EstimateCache(s.home), s.project);
    assert.equal(status.id, s.entry.id);
    assert.equal(status.fallback, true);
    assert.equal(status.unreadable, true);
    assert.equal(status.notice, NOTICE);

    await assert.rejects(new ProjectModels(s.home).set(s.project, s.entry.id), { message: REFUSED });
    await assert.rejects(new ProjectModels(s.home).set(s.project, null), { message: REFUSED });
    await assert.rejects(new ProjectModels(s.home).get(s.project), { message: REFUSED });
    await intact(s, content);
  });
}

test('unreadable project-models.json and no default model: nothing to send with, and the status says why', async t => {
  const s = await setup(t);
  assert.equal(await activeModel(s.settings, s.library, s.project), null);
  const status = await modelStatus(s.settings, s.library, new EstimateCache(s.home), s.project);
  assert.equal(status.fallback, true);
  assert.equal(status.notice, NOTICE_NO_DEFAULT);
  await intact(s, BROKEN[0]);
});

test('worker: choosing a project model while the file is unreadable is refused, without the profile path', { timeout: 60_000 }, async t => {
  const s = await setup(t);
  const worker = terminateAtEnd(t, new Worker(WORKER, { env: { ...process.env, OPENAGENT_HOME: s.home } }));
  await assert.rejects(callWorker(worker, 'project-model-set', { folder: s.project, modelId: s.entry.id }), { message: REFUSED });
  await assert.rejects(callWorker(worker, 'project-model-get', { folder: s.project }), { message: REFUSED });
  await intact(s, BROKEN[0]);
});
