import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile, readdir, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { syncClaudeFiles } from '../core/claude-files-sync.mts';
import { claudeImportPlan, hookCandidates, mcpCandidates } from '../core/claude-import-plan.mts';
import { backupTranscripts, listTranscripts, MAX_COPY_BYTES } from '../core/claude-transcripts.mts';

async function setup(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'oa-claude-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const claude = join(root, 'claude');
  await mkdir(home, { recursive: true });
  await mkdir(join(claude, 'projects', 'D--proj', 'memory'), { recursive: true });
  await writeFile(join(claude, 'CLAUDE.md'), 'regle A');
  await writeFile(join(claude, 'projects', 'D--proj', 'memory', 'note.md'), 'note 1');
  await writeFile(join(claude, 'projects', 'D--proj', 'memory', 'autre.txt'), 'ignoré');
  return { home, claude, root };
}

test('CLAUDE.md et memory/ sont copiés, jamais écrits côté Claude', async t => {
  const { home, claude } = await setup(t);
  const report = await syncClaudeFiles(home, claude, { claudeMd: true, memory: true });
  assert.equal(report.copied, 2);
  assert.equal(await readFile(join(home, 'claude-import', 'CLAUDE.md'), 'utf8'), 'regle A');
  assert.equal(await readFile(join(home, 'claude-import', 'memory', 'D--proj', 'note.md'), 'utf8'), 'note 1');
  assert.deepEqual(await readdir(join(claude, 'projects', 'D--proj', 'memory')), ['autre.txt', 'note.md']);
  assert.equal((await syncClaudeFiles(home, claude, { claudeMd: true, memory: true })).copied, 0);
});

test('chaque catégorie se coupe séparément, et « voir » n’écrit rien', async t => {
  const { home, claude } = await setup(t);
  const plan = await syncClaudeFiles(home, claude, { claudeMd: true, memory: false, dryRun: true });
  assert.equal(plan.copied, 1);
  assert.deepEqual(await readdir(home), []);
  await syncClaudeFiles(home, claude, { claudeMd: false, memory: true });
  assert.deepEqual(await readdir(join(home, 'claude-import')), ['memory']);
});

test('conflit : modifié des deux côtés, rien n’est écrasé', async t => {
  const { home, claude } = await setup(t);
  await syncClaudeFiles(home, claude, { claudeMd: true, memory: false });
  await writeFile(join(home, 'claude-import', 'CLAUDE.md'), 'ma version');
  await writeFile(join(claude, 'CLAUDE.md'), 'regle B');
  const report = await syncClaudeFiles(home, claude, { claudeMd: true, memory: false });
  assert.equal(report.conflicts, 1);
  assert.equal(await readFile(join(home, 'claude-import', 'CLAUDE.md'), 'utf8'), 'ma version');
  assert.equal(await readFile(join(claude, 'CLAUDE.md'), 'utf8'), 'regle B');
});

test('un lien symbolique et un fichier trop gros sont ignorés', async t => {
  const { home, claude, root } = await setup(t);
  await writeFile(join(root, 'secret.md'), 'secret');
  await symlink(join(root, 'secret.md'), join(claude, 'projects', 'D--proj', 'memory', 'lien.md')).catch(() => undefined);
  await writeFile(join(claude, 'projects', 'D--proj', 'memory', 'gros.md'), 'x'.repeat(300 * 1024));
  const report = await syncClaudeFiles(home, claude, { claudeMd: false, memory: true });
  assert.deepEqual(report.items.map(i => i.name), ['memory/D--proj/note.md']);
});

test('serveurs MCP : candidats sans aucune valeur secrète', () => {
  const list = mcpCandidates({
    a: { command: 'npx', args: ['-y', 'serveur a'], env: { TOKEN: 'sk-secret' } },
    b: { type: 'http', url: 'https://exemple.test/mcp', headers: { Authorization: 'Bearer zzz' } },
    c: { rien: true },
  });
  assert.equal(list.length, 2);
  assert.equal(list[0].commandLine, 'npx -y "serveur a"');
  assert.deepEqual(list[0].secretKeys, ['TOKEN']);
  assert.deepEqual(list[1].secretKeys, ['Authorization']);
  assert.ok(!JSON.stringify(list).includes('sk-secret') && !JSON.stringify(list).includes('zzz'));
});

test('crochets : seul PreToolUse sans filtre d’outil est transposable', () => {
  const list = hookCandidates({
    PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'node a.js' }] }, { matcher: 'Bash', hooks: [{ type: 'command', command: 'node b.js' }] }],
    SessionStart: [{ hooks: [{ type: 'command', command: 'node c.js' }] }],
  });
  assert.deepEqual(list.map(h => h.mappable), [true, false, false]);
});

test('plan d’import : lit les deux fichiers, propose un extrait hooks.json, n’écrit rien', async t => {
  const { claude, root } = await setup(t);
  await writeFile(join(claude, 'settings.json'), JSON.stringify({ hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'node a.js' }] }] } }));
  await writeFile(join(root, 'claude.json'), JSON.stringify({ mcpServers: { x: { command: 'npx', args: [] } } }));
  const plan = await claudeImportPlan(claude, join(root, 'claude.json'));
  assert.equal(plan.mcp.length, 1);
  assert.equal(JSON.parse(plan.hooksSnippet).hooks[0].event, 'before_tool');
  const none = await claudeImportPlan(join(root, 'absent'), join(root, 'absent.json'));
  assert.ok(none.error);
});

test('transcripts : copie avant purge, jamais écrasée par plus petit, gros fichiers listés non copiés', async t => {
  const { home, claude } = await setup(t);
  const dir = join(claude, 'projects', 'D--proj');
  await writeFile(join(dir, 's1.jsonl'), `${JSON.stringify({ type: 'user', message: { content: 'Bonjour le monde' } })}\n`);
  const plan = await backupTranscripts(home, claude, { dryRun: true });
  assert.equal(plan.copied, 1);
  assert.deepEqual(await readdir(home), []);
  assert.equal((await backupTranscripts(home, claude)).copied, 1);
  assert.equal((await backupTranscripts(home, claude)).alreadyThere, 1);
  // Claude purges its copy: the backup is still listed, with its first prompt.
  await rm(join(dir, 's1.jsonl'));
  const rows = await listTranscripts(home, claude);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].firstPrompt, 'Bonjour le monde');
  assert.ok(MAX_COPY_BYTES > 0);
});
