import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, parse } from 'node:path';
import { FolderAccess } from '../core/folder-access.mts';
import { workspaceTools } from '../core/workspace.mts';
import { buildInstructions } from '../core/context.mts';

// `outside`: under the repository instead of the system temp folder, which sits in AppData — itself an exception of the wide access.
async function fixture(t: any, outside = false) {
  const root = await mkdtemp(outside ? join(process.cwd(), '.tmp-access-') : join(tmpdir(), 'openagent-access-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = join(root, 'home'), project = join(root, 'project'), bdc = join(root, 'bdc'), other = join(root, 'other');
  await Promise.all([home, project, bdc, other].map(dir => mkdir(dir)));
  await writeFile(join(bdc, 'note.md'), 'savoir');
  await writeFile(join(bdc, '.env'), 'SECRET=1');
  await writeFile(join(other, 'private.md'), 'non');
  return { home, project, bdc, other };
}
const run = async (tools: any[], name: string, args: Record<string, unknown>) => {
  const tool = tools.find(item => item.name === name);
  tool.validate(args);
  return String(await tool.execute(args, new AbortController().signal));
};

test('without a grant a path outside the project is refused; with it the folder is readable and writable, not the others', async t => {
  const { home, project, bdc, other } = await fixture(t);
  const refused = await workspaceTools(project, '');
  await assert.rejects(run(refused, 'read_file', { path: join(bdc, 'note.md') }), /hors projet/);
  const granted = await workspaceTools(project, '', [bdc]);
  assert.match(await run(granted, 'read_file', { path: join(bdc, 'note.md') }), /savoir/);
  await run(granted, 'create_file', { path: join(bdc, 'nouveau.md'), content: 'ajouté' });
  assert.match(await run(granted, 'read_file', { path: join(bdc, 'nouveau.md') }), /ajouté/);
  await assert.rejects(run(granted, 'read_file', { path: join(other, 'private.md') }), /hors projet/);
  await assert.rejects(run(granted, 'read_file', { path: join(bdc, '.env') }), /protégé|ignoré/);
  await assert.rejects(run(granted, 'read_file', { path: join(bdc, '..', 'other', 'private.md') }), /hors projet/);
  void home;
});

test('the grant is kept in the user data per project, checked, and named in the agent’s instructions', async t => {
  const { home, project, bdc } = await fixture(t);
  const access = new FolderAccess(home);
  assert.deepEqual(await access.get(project), []);
  const saved = await access.set(project, [bdc, bdc]);
  assert.equal(saved.length, 1, 'a duplicate is kept once');
  assert.deepEqual(await access.get(project), saved);
  await assert.rejects(access.set(project, [parse(bdc).root]), /racine d’un disque/);
  await assert.rejects(access.set(project, [join(bdc, 'absent')]), /introuvable/);
  await assert.rejects(access.set(project, ['relatif']), /absolu/);
  const { instructions } = await buildInstructions({ folder: project, home, base: 'base' });
  assert.ok(instructions.includes('[DOSSIERS AUTORISÉS EN PLUS DU PROJET]') && instructions.includes(saved[0]));
});

test('the wide access reaches the disk except the exception folders, the project’s own .env aside, and says so in the instructions', async t => {
  const { home, project, bdc, other } = await fixture(t, true);
  const secret = join(other, 'keys');
  await mkdir(secret);
  await writeFile(join(secret, 'id.txt'), 'clé');
  const access = new FolderAccess(home);
  await access.update(project, { bypass: true, exceptions: [secret] });
  const effective = await access.effective(project);
  assert.ok(effective.bypass && effective.bypass.exceptions.some(item => item.toLowerCase().includes('keys')), 'the added exception is applied');
  assert.ok(effective.bypass.exceptions.some(item => item === home || item.toLowerCase() === home.toLowerCase()), 'the app’s own data is always an exception');
  const tools = await workspaceTools(project, '', effective.folders, effective.bypass);
  assert.match(await run(tools, 'read_file', { path: join(bdc, 'note.md') }), /savoir/, 'a folder never named is reachable');
  assert.match(await run(tools, 'read_file', { path: join(other, 'private.md') }), /non/);
  await assert.rejects(run(tools, 'read_file', { path: join(secret, 'id.txt') }), /exclu de l’accès étendu/);
  await assert.rejects(run(tools, 'read_file', { path: join(bdc, '.env') }), /protégé|ignoré/, '.env stays protected everywhere');
  await assert.rejects(run(tools, 'read_file', { path: join(home, 'folder-access.json') }), /exclu de l’accès étendu|Fichier|introuvable|ENOENT/);
  const { instructions } = await buildInstructions({ folder: project, home, base: 'base' });
  assert.ok(instructions.includes('[ACCÈS ÉTENDU AU DISQUE]'));
  await access.update(project, { bypass: false });
  assert.equal((await access.effective(project)).bypass, null, 'turned off, nothing is reachable again');
  const closed = await workspaceTools(project, '', [], null);
  await assert.rejects(run(closed, 'read_file', { path: join(bdc, 'note.md') }), /hors projet/);
});

test('an older entry (a bare list of folders) still reads, and updating one part keeps the others', async t => {
  const { home, project, bdc } = await fixture(t, true);
  const access = new FolderAccess(home);
  await access.update(project, { folders: [bdc] });
  await access.update(project, { bypass: true });
  const view = await access.read(project);
  assert.equal(view.folders.length, 1);
  assert.equal(view.bypass, true);
  assert.ok(view.defaults.length > 0);
  await assert.rejects(access.update(project, { exceptions: ['relatif'] }), /absolu/);
  await assert.rejects(access.update(project, { bypass: 'oui' }), /vrai ou faux/);
});
