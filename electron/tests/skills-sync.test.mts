import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decide, syncSkills } from '../core/skills-sync.mts';

const skill = (desc: string) => `---\nname: x\ndescription: ${desc}\n---\nCorps ${desc}\n`;

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'oa-sync-'));
  const home = join(root, 'home');
  const claude = join(root, 'claude-skills');
  await mkdir(home, { recursive: true });
  await mkdir(claude, { recursive: true });
  const put = async (dir: string, name: string, text: string) => { await mkdir(join(dir, name), { recursive: true }); await writeFile(join(dir, name, 'SKILL.md'), text); };
  return { root, home, claude, put, dest: (name: string) => readFile(join(home, 'skills', name, 'SKILL.md'), 'utf8') };
}

test('decide : les cas des trois empreintes', () => {
  assert.equal(decide('a', undefined, undefined).action, 'copier');
  assert.equal(decide('a', 'a', undefined).action, 'inchange');
  assert.equal(decide('b', 'a', undefined).action, 'conflit');
  assert.equal(decide('b', 'a', 'a').action, 'mettre-a-jour');
  assert.equal(decide('a', 'c', 'a').action, 'garder-la-copie');
  assert.equal(decide('b', 'c', 'a').action, 'conflit');
  assert.equal(decide('a', 'a', 'a').action, 'inchange');
});

test('première synchronisation : copie, puis rien à faire', async () => {
  const { root, home, claude, put, dest } = await setup();
  try {
    await put(claude, 'alpha', skill('un'));
    const first = await syncSkills(home, claude);
    assert.equal(first.copied, 1);
    assert.equal(await dest('alpha'), skill('un'));
    const second = await syncSkills(home, claude);
    assert.equal(second.copied, 0);
    assert.equal(second.items[0].action, 'inchange');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('la source change seule : mise à jour ; la copie change seule : conservée', async () => {
  const { root, home, claude, put, dest } = await setup();
  try {
    await put(claude, 'alpha', skill('un'));
    await syncSkills(home, claude);
    await put(claude, 'alpha', skill('deux'));
    assert.equal((await syncSkills(home, claude)).items[0].action, 'mettre-a-jour');
    assert.equal(await dest('alpha'), skill('deux'));
    await put(home + '/skills', 'alpha', skill('ma version'));
    const kept = await syncSkills(home, claude);
    assert.equal(kept.items[0].action, 'garder-la-copie');
    assert.equal(await dest('alpha'), skill('ma version'));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('modifiée des deux côtés : conflit, aucune des deux versions écrasée', async () => {
  const { root, home, claude, put, dest } = await setup();
  try {
    await put(claude, 'alpha', skill('un'));
    await syncSkills(home, claude);
    await put(claude, 'alpha', skill('claude'));
    await put(home + '/skills', 'alpha', skill('openagent'));
    const report = await syncSkills(home, claude);
    assert.equal(report.conflicts, 1);
    assert.equal(report.copied, 0);
    assert.equal(await dest('alpha'), skill('openagent'));
    assert.equal(await readFile(join(claude, 'alpha', 'SKILL.md'), 'utf8'), skill('claude'));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('une compétence du même nom jamais synchronisée : conflit, rien d’écrasé', async () => {
  const { root, home, claude, put, dest } = await setup();
  try {
    await put(home + '/skills', 'alpha', skill('à moi'));
    await put(claude, 'alpha', skill('claude'));
    const report = await syncSkills(home, claude);
    assert.equal(report.items[0].action, 'conflit');
    assert.equal(await dest('alpha'), skill('à moi'));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('« voir ce qui sera copié » n’écrit rien', async () => {
  const { root, home, claude, put } = await setup();
  try {
    await put(claude, 'alpha', skill('un'));
    const plan = await syncSkills(home, claude, { dryRun: true });
    assert.equal(plan.copied, 1);
    assert.equal(plan.dryRun, true);
    assert.deepEqual(await readdir(home), []);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('ignore les noms invalides, les dossiers sans SKILL.md et un dossier source absent', async () => {
  const { root, home, claude, put } = await setup();
  try {
    await put(claude, 'Mauvais Nom', skill('x'));
    await mkdir(join(claude, 'vide'));
    await put(claude, 'bon', skill('ok'));
    const report = await syncSkills(home, claude);
    assert.deepEqual(report.items.map(item => item.name), ['bon']);
    const missing = await syncSkills(home, join(root, 'absent'));
    assert.ok(missing.error);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('un lien symbolique côté source n’est pas copié', async () => {
  const { root, home, claude, put } = await setup();
  try {
    await put(root, 'cible', skill('secret'));
    await mkdir(join(claude, 'lien'));
    try { await symlink(join(root, 'cible', 'SKILL.md'), join(claude, 'lien', 'SKILL.md')); } catch { return; /* symlinks not allowed here */ }
    const report = await syncSkills(home, claude);
    assert.equal(report.items.length, 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});
