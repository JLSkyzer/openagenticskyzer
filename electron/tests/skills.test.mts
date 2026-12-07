import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildInstructions } from '../core/context.mts';
import { listSkills, loadSkill, parseSkill, skillsBlock } from '../core/skills.mts';
import { skillTools } from '../core/skills-tools.mts';

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'skills-'));
  const home = join(root, 'home');
  const folder = join(root, 'proj');
  await mkdir(home, { recursive: true });
  await mkdir(join(folder, '.openagent'), { recursive: true });
  return { root, home, folder, metadata: join(folder, '.openagent') };
}
async function skill(dir: string, name: string, description: string, body: string) {
  await mkdir(join(dir, 'skills', name), { recursive: true });
  await writeFile(join(dir, 'skills', name, 'SKILL.md'), `---\nname: ${name}\ndescription: "${description}"\nallowed-tools: x\n---\n${body}\n`);
}

test('parseSkill reads a flat frontmatter and ignores unknown keys', () => {
  const parsed = parseSkill('---\nname: a\ndescription: Faire A\nwhen_to_use: toujours\n---\nCorps\n');
  assert.equal(parsed.meta.description, 'Faire A');
  assert.equal(parsed.body.trim(), 'Corps');
  assert.deepEqual(parseSkill('sans en-tête').meta, {});
});

test('listSkills: project wins over global, invalid names and missing descriptions are skipped', async () => {
  const { root, home, metadata } = await setup();
  try {
    await skill(home, 'deploy', 'global', 'G');
    await skill(metadata, 'deploy', 'projet', 'P');
    await skill(home, 'autre', 'une autre', 'A');
    await skill(home, 'Mauvais_Nom', 'refusée', 'X');
    await mkdir(join(home, 'skills', 'vide'), { recursive: true });
    await writeFile(join(home, 'skills', 'vide', 'SKILL.md'), '---\nname: vide\n---\ncorps');
    const list = await listSkills(home, metadata);
    assert.deepEqual(list.map(item => `${item.name}:${item.scope}`), ['autre:global', 'deploy:projet']);
    assert.match(skillsBlock(list), /deploy : projet/);
    assert.doesNotMatch(skillsBlock(list), /Corps|G\n/);
    assert.equal(skillsBlock([]), '');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('use_skill returns the body, journals the run without content, and refuses unknown or traversal names', async () => {
  const { root, home, folder, metadata } = await setup();
  try {
    await skill(metadata, 'release', 'publier', 'ETAPE-SECRETE-1');
    const [tool] = skillTools(folder, home);
    assert.equal(tool.name, 'use_skill');
    assert.equal(tool.category, 'read');
    const ok = await tool.execute({ name: 'release' }, new AbortController().signal);
    assert.match(String(ok), /ETAPE-SECRETE-1/);
    assert.match(String(await tool.execute({ name: 'absent' }, new AbortController().signal)), /Aucune compétence/);
    assert.match(String(await tool.execute({ name: '../../etc' }, new AbortController().signal)), /invalide/);
    const journal = (await readFile(join(home, 'logs', 'skill-runs.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
    assert.deepEqual(journal.map(line => [line.name, line.ok]), [['release', true], ['absent', false], ['../../etc', false]]);
    assert.doesNotMatch(JSON.stringify(journal), /ETAPE-SECRETE/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a SKILL.md that is a symlink or too large is not listed', async () => {
  const { root, home, metadata } = await setup();
  try {
    await mkdir(join(home, 'skills', 'gros'), { recursive: true });
    await writeFile(join(home, 'skills', 'gros', 'SKILL.md'), `---\ndescription: gros\n---\n${'x'.repeat(70 * 1024)}`);
    await writeFile(join(root, 'cible.md'), '---\ndescription: lien\n---\nx');
    await mkdir(join(home, 'skills', 'lien'), { recursive: true });
    const linked = await symlink(join(root, 'cible.md'), join(home, 'skills', 'lien', 'SKILL.md')).then(() => true, () => false);
    const names = (await listSkills(home, metadata)).map(item => item.name);
    assert.ok(!names.includes('gros'));
    if (linked) assert.ok(!names.includes('lien'));
    assert.deepEqual((await loadSkill(home, metadata, 'gros')).ok, false);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('buildInstructions lists the skills (name and description only) in the persistent context', async () => {
  const { root, home, folder } = await setup();
  try {
    await skill(home, 'revue', 'relire un diff', 'CORPS-NON-INJECTE');
    const { instructions } = await buildInstructions({ folder, home, base: 'BASE' });
    assert.match(instructions, /\[COMPÉTENCES DISPONIBLES\][\s\S]*revue : relire un diff/);
    assert.doesNotMatch(instructions, /CORPS-NON-INJECTE/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
