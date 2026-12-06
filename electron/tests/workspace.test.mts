import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';

async function fixture(t: any) {
  const root = await mkdtemp(join(tmpdir(), 'openagent-workspace-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const a = join(root, 'a'); const b = join(root, 'b');
  await Promise.all([a, b].map(p => mkdir(p)));
  const { workspaceTools } = await import('../core/workspace.mts');
  const tools = await workspaceTools(a, 'node_modules/, dist/, ignored.txt');
  async function invoke(name: string, args: Record<string, unknown>) {
    const tool = tools.find(t => t.name === name)!;
    assert.ok(tool, `Missing ${name}`);
    tool.validate(args);
    return tool.execute(args, new AbortController().signal) as Promise<string>;
  }
  return { root, a, b, invoke };
}

test('workspace file tools use their captured project and preserve existing files on create/edit errors', async t => {
  const { a, b, invoke } = await fixture(t);
  await writeFile(join(b, 'file.txt'), 'other-project');
  await invoke('create_file', { path: 'file.txt', content: 'one\ntwo\nthree' });
  assert.match(await invoke('read_file', { path: 'file.txt', offset: 2, limit: 1 }), /2.*two/);
  await assert.rejects(invoke('create_file', { path: 'file.txt', content: 'overwrite' }));
  await assert.rejects(invoke('edit_file', { path: 'file.txt', old_string: 'absent', new_string: 'bad' }));
  await invoke('edit_file', { path: 'file.txt', old_string: 'two', new_string: 'TWO' });
  assert.equal(await readFile(join(a, 'file.txt'), 'utf8'), 'one\nTWO\nthree');
  assert.equal(await readFile(join(b, 'file.txt'), 'utf8'), 'other-project');
});

test('read_file with the offset and limit a local model is forced to write (0, 0) reads the file from the start', async t => {
  const { invoke } = await fixture(t);
  await invoke('create_file', { path: 'file.txt', content: 'one\ntwo\nthree' });
  assert.equal(await invoke('read_file', { path: 'file.txt', offset: 0, limit: 0 }), '1|one\n2|two\n3|three');
});

test('edit_file edits a file that starts with a UTF-8 BOM and keeps the BOM on disk', async t => {
  const { a, invoke } = await fixture(t);
  const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
  await writeFile(join(a, 'bom.txt'), Buffer.concat([BOM, Buffer.from('alpha\nbeta\n')]));
  assert.equal(await invoke('read_file', { path: 'bom.txt' }), '1|alpha\n2|beta', 'the BOM is never shown to the model');
  await invoke('edit_file', { path: 'bom.txt', old_string: 'beta', new_string: 'BETA' });
  assert.deepEqual(await readFile(join(a, 'bom.txt')), Buffer.concat([BOM, Buffer.from('alpha\nBETA\n')]));
  await invoke('edit_file', { path: 'bom.txt', old_string: 'alpha', new_string: 'ALPHA' });
  assert.deepEqual(await readFile(join(a, 'bom.txt')), Buffer.concat([BOM, Buffer.from('ALPHA\nBETA\n')]), 'the first line too, BOM kept once');
});

// read_file never shows a `\r`, so the model writes old_string and new_string with `\n` alone.
test('edit_file on a CRLF file: a multi-line old_string matches, and the file stays CRLF throughout', async t => {
  const { a, invoke } = await fixture(t);
  const file = join(a, 'crlf.txt');
  await writeFile(file, 'un\r\ndeux\r\ntrois\r\n');
  assert.equal(await invoke('read_file', { path: 'crlf.txt' }), '1|un\n2|deux\n3|trois');
  await invoke('edit_file', { path: 'crlf.txt', old_string: 'un\ndeux', new_string: 'UN\nDEUX\nDEUX-BIS' });
  assert.equal(await readFile(file, 'utf8'), 'UN\r\nDEUX\r\nDEUX-BIS\r\ntrois\r\n');
  await invoke('edit_file', { path: 'crlf.txt', old_string: 'trois', new_string: 'trois\nquatre' });
  assert.equal(await readFile(file, 'utf8'), 'UN\r\nDEUX\r\nDEUX-BIS\r\ntrois\r\nquatre\r\n', 'a single-line match gets the file\'s CRLF too');
  await writeFile(file, 'x\r\ny\r\nx\r\ny\r\n');
  await assert.rejects(invoke('edit_file', { path: 'crlf.txt', old_string: 'x\ny', new_string: 'z' }), { message: 'Texte présent 2 fois dans « crlf.txt » (lignes 1, 3) : ajoute des lignes voisines pour n’en viser qu’une.' });
  assert.equal(await readFile(file, 'utf8'), 'x\r\ny\r\nx\r\ny\r\n', 'two matches whatever the line endings: refused, nothing written');
});

test('edit_file keeps an LF file LF, and touches a mixed file only inside the replaced region', async t => {
  const { a, invoke } = await fixture(t);
  const lf = join(a, 'lf.txt');
  await writeFile(lf, 'a\nb\nc\n');
  await invoke('edit_file', { path: 'lf.txt', old_string: 'a\r\nb', new_string: 'A\r\nB' });
  assert.equal(await readFile(lf, 'utf8'), 'A\nB\nc\n');
  const mixed = join(a, 'mixed.txt');
  await writeFile(mixed, 'a\r\nb\nc\r\nd\ne\n');
  await invoke('edit_file', { path: 'mixed.txt', old_string: 'c\nd', new_string: 'C\nD\nD2' });
  // The new lines take the ending of the text they replace (CRLF here); every ending outside it is left as it was.
  assert.equal(await readFile(mixed, 'utf8'), 'a\r\nb\nC\r\nD\r\nD2\ne\n');
  // Two places the model sees as the same text (read_file shows 1|p 2|q 3|p 4|q) are ambiguous, whatever their endings.
  await writeFile(mixed, 'p\nq\r\np\r\nq\n');
  await assert.rejects(invoke('edit_file', { path: 'mixed.txt', old_string: 'p\nq', new_string: 'P\nQ' }), { message: 'Texte présent 2 fois dans « mixed.txt » (lignes 1, 3) : ajoute des lignes voisines pour n’en viser qu’une.' });
  assert.equal(await readFile(mixed, 'utf8'), 'p\nq\r\np\r\nq\n');
});

test('edit_file refuses overlapping occurrences: the model cannot tell them apart', async t => {
  const { a, invoke } = await fixture(t);
  for (const content of ['  }\n}\n}\n', 'x\nx\nx\n', 'x\r\nx\r\nx\r\n']) {
    await writeFile(join(a, 'o.txt'), content);
    const old = content.includes('}') ? '}\n}' : 'x\nx';
    await assert.rejects(invoke('edit_file', { path: 'o.txt', old_string: old, new_string: 'Z' }), { message: 'Texte présent 2 fois dans « o.txt » (lignes 1, 2) : ajoute des lignes voisines pour n’en viser qu’une.' }, JSON.stringify(content));
    assert.equal(await readFile(join(a, 'o.txt'), 'utf8'), content);
  }
});

test('edit_file: a match that starts or ends on a CRLF line break moves the whole pair, never a lone \\r', async t => {
  const { a, invoke } = await fixture(t);
  const file = join(a, 'pair.txt');
  for (const [old, next, expected] of [
    ['\nfoo', 'X', 'aX\r\nb\r\n'],
    ['\nfoo', '\nFOO\nBAR', 'a\r\nFOO\r\nBAR\r\nb\r\n'],
    ['foo\n', 'FOO\n', 'a\r\nFOO\r\nb\r\n'],
    ['a\nfoo\n', 'Z', 'Zb\r\n'],
  ] as const) {
    await writeFile(file, 'a\r\nfoo\r\nb\r\n');
    await invoke('edit_file', { path: 'pair.txt', old_string: old, new_string: next });
    assert.equal(await readFile(file, 'utf8'), expected, JSON.stringify([old, next]));
  }
});

test('edit_file: a long old_string on a large repetitive file is judged quickly, with the plain refusal', async t => {
  const { a, invoke } = await fixture(t);
  const line = 'const x = value;  \r\n';
  await writeFile(join(a, 'big.txt'), line.repeat(100000));
  const old = 'const x = value;  \n'.repeat(5000) + 'b';
  const started = Date.now();
  await assert.rejects(invoke('edit_file', { path: 'big.txt', old_string: old, new_string: 'Z' }), { message: 'Texte introuvable dans « big.txt » : relis le fichier (read_file) et copie le texte exact, espaces compris.' });
  assert.ok(Date.now() - started < 5000, `${Date.now() - started} ms`);
});

test('edit_file refuses to replace a file changed on disk while the edit was being written', async t => {
  const { a, invoke } = await fixture(t);
  const file = join(a, 'race.txt');
  await writeFile(file, 'one\ntwo\n');
  const { workspaceTools } = await import('../core/workspace.mts');
  const edit = (await workspaceTools(a, '')).find(tool => tool.name === 'edit_file')!;
  // The other writer strikes while edit_file writes its temporary file (the only moment a `.tmp` sits beside it).
  const signal = new AbortController().signal;
  let struck = false;
  Object.defineProperty(signal, 'aborted', { get() {
    if (!struck && readdirSync(a).some(name => name.endsWith('.tmp'))) { struck = true; writeFileSync(file, 'one\nTWO by someone else\n'); }
    return false;
  } });
  const args = { path: 'race.txt', old_string: 'two', new_string: 'deux' };
  edit.validate(args);
  await assert.rejects(edit.execute(args, signal), { message: 'Fichier modifié entre-temps : relire avant de réessayer' });
  assert.equal(struck, true, 'the other write did happen during the edit');
  assert.equal(await readFile(file, 'utf8'), 'one\nTWO by someone else\n', 'the other writer\'s content is kept');
  assert.deepEqual((await readdir(a)).filter(name => name.endsWith('.tmp')), [], 'no temporary file left');
  await invoke('edit_file', { path: 'race.txt', old_string: 'TWO by someone else', new_string: 'deux' });
  assert.equal(await readFile(file, 'utf8'), 'one\ndeux\n');
});

test('workspace rejects traversal, ignored files, secret files, metadata and Windows alternate streams', async t => {
  const { a, b, invoke } = await fixture(t);
  await writeFile(join(b, 'private.txt'), 'external');
  await writeFile(join(a, '.env'), 'fake-private');
  await writeFile(join(a, 'ignored.txt'), 'ignored');
  for (const path of ['../b/private.txt', '..\\b\\private.txt', '.env', '.env.local', '.git/config', '.openagent/config.json', 'ignored.txt', 'file.txt:stream', 'dist/output.txt']) {
    await assert.rejects(invoke('read_file', { path }), path);
    await assert.rejects(invoke('create_file', { path, content: 'no' }), path);
  }
  assert.equal(await readFile(join(b, 'private.txt'), 'utf8'), 'external');
  assert.equal(await readFile(join(a, '.env'), 'utf8'), 'fake-private');
});

test('directory junctions cannot bypass workspace confinement', async t => {
  const { a, b, invoke } = await fixture(t);
  await writeFile(join(b, 'private.txt'), 'outside');
  await symlink(b, join(a, 'redirect'), 'junction');
  await assert.rejects(invoke('read_file', { path: 'redirect/private.txt' }));
  await assert.rejects(invoke('create_file', { path: 'redirect/new.txt', content: 'bad' }));
  assert.deepEqual(await readdir(b), ['private.txt']);
});

test('file deletion is recoverable and directory listing excludes secrets and metadata', async t => {
  const { a, invoke } = await fixture(t);
  await writeFile(join(a, 'remove.txt'), 'recoverable');
  await writeFile(join(a, '.env'), 'fake-key');
  const result = JSON.parse(await invoke('delete_file', { path: 'remove.txt' }));
  assert.equal(await readFile(join(a, result.recovery_path), 'utf8'), 'recoverable');
  await assert.rejects(readFile(join(a, 'remove.txt')));
  const listing = await invoke('list_dir', {});
  assert.equal(listing.includes('.env'), false);
  assert.equal(listing.includes('.openagent'), false);
});

test('create_file creates missing parent folders, under the same guards as the file itself', async t => {
  const { a, b, invoke } = await fixture(t);
  assert.equal(await invoke('create_file', { path: 'src/components/Header.tsx', content: 'export {}' }), `Créé : ${join('src', 'components', 'Header.tsx')}`);
  assert.equal(await readFile(join(a, 'src', 'components', 'Header.tsx'), 'utf8'), 'export {}');
  await symlink(b, join(a, 'redirect'), 'junction');
  await assert.rejects(invoke('create_file', { path: 'redirect/deep/new.txt', content: 'bad' }), /Lien ou jonction refusé/);
  assert.deepEqual(await readdir(b), [], 'nothing created through the junction');
  await assert.rejects(invoke('create_file', { path: 'node_modules/pkg/index.js', content: 'bad' }), /ignoré ou protégé/);
  await assert.rejects(invoke('create_file', { path: 'dist/sub/out.js', content: 'bad' }), /ignoré ou protégé/);
  assert.deepEqual((await readdir(a)).sort(), ['redirect', 'src'], 'no ignored folder was created');
});

test('create_dir is recursive and accepts a folder that already exists', async t => {
  const { a, invoke } = await fixture(t);
  assert.equal(await invoke('create_dir', { path: 'x/y/z' }), `Créé : ${join('x', 'y', 'z')}`);
  assert.ok((await stat(join(a, 'x', 'y', 'z'))).isDirectory());
  assert.equal(await invoke('create_dir', { path: 'x/y' }), `Existe déjà : ${join('x', 'y')}`);
  await writeFile(join(a, 'plain.txt'), 'f');
  await assert.rejects(invoke('create_dir', { path: 'plain.txt/sub' }), /fichier, un lien ou une jonction/);
});

test('create_file never overwrites, and says what to do instead', async t => {
  const { a, invoke } = await fixture(t);
  await writeFile(join(a, 'api.ts'), 'old');
  await assert.rejects(invoke('create_file', { path: 'api.ts', content: 'new' }), { message: 'le fichier existe : utilise edit_file, ou delete_file puis create_file' });
  assert.equal(await readFile(join(a, 'api.ts'), 'utf8'), 'old');
});

test('read_file says which lines it shows and where to resume when it does not show the whole file', async t => {
  const { a, invoke } = await fixture(t);
  await writeFile(join(a, 'long.txt'), Array.from({ length: 2500 }, (_, i) => `ligne ${i + 1}`).join('\n'));
  const first = (await invoke('read_file', { path: 'long.txt' })).split('\n');
  assert.equal(first[0], '[Lignes 1–1000 sur 2500]');
  assert.equal(first[1], '1|ligne 1');
  assert.equal(first.at(-2), '1000|ligne 1000');
  assert.equal(first.at(-1), '[Tronqué : relis avec offset=1001]');
  const end = (await invoke('read_file', { path: 'long.txt', offset: 2001 })).split('\n');
  assert.equal(end[0], '[Lignes 2001–2500 sur 2500]');
  assert.equal(end.at(-1), '2500|ligne 2500', 'nothing left after it: no resume marker');
  assert.equal(await invoke('read_file', { path: 'long.txt', offset: 3000 }), '[Le fichier a 2500 lignes : rien à partir de la ligne 3000]');
  await writeFile(join(a, 'wide.txt'), Array.from({ length: 1000 }, () => 'x'.repeat(99)).join('\n'));
  const wide = await invoke('read_file', { path: 'wide.txt' });
  assert.ok(wide.length <= 50000, `header and marker fit in the 50 000 characters (${wide.length})`);
  const shown = /^\[Lignes 1–(\d+) sur 1000\]/.exec(wide);
  assert.ok(shown, wide.slice(0, 60));
  assert.ok(wide.endsWith(`[Tronqué : relis avec offset=${Number(shown[1]) + 1}]`), 'the character limit is reported too');
  await writeFile(join(a, 'short.txt'), 'un\ndeux\ntrois');
  assert.equal(await invoke('read_file', { path: 'short.txt' }), '1|un\n2|deux\n3|trois', 'a file shown whole is unchanged');
});

test('read_file never points back at the line it cut: the resume offset always moves forward, and a cut line is announced', async t => {
  const { a, invoke } = await fixture(t);
  await writeFile(join(a, 'over.txt'), ['court', 'y'.repeat(60000), 'fin'].join('\n'));
  const second = await invoke('read_file', { path: 'over.txt', offset: 2 });
  assert.ok(second.length <= 50000, `the over-long line is shown cut, inside the limit (${second.length})`);
  assert.ok(second.startsWith('[Lignes 2–2 sur 3]\n2|yyyy'), second.slice(0, 40));
  const rows = second.split('\n');
  const shownChars = rows[1].length - '2|'.length;
  assert.ok(shownChars > 0 && shownChars < 60000, String(shownChars));
  assert.equal(rows.at(-2), `[Ligne 2 coupée : ${shownChars} caractères affichés sur 60000 ; la suite de cette ligne n'est pas lisible avec read_file]`, 'the note comes just before the marker');
  assert.equal(rows.at(-1), '[Tronqué : relis avec offset=3]', 'moves past the cut line instead of looping on it');
  assert.equal(second.includes('grep_file'), false);
  const whole = await invoke('read_file', { path: 'over.txt' });
  assert.ok(whole.startsWith('[Lignes 1–1 sur 3]\n1|court\n[Tronqué'), whole.slice(0, 60));
  assert.ok(whole.endsWith('[Tronqué : relis avec offset=2]'), 'the line that did not fit at all is the next one to read');
  assert.equal(whole.includes('coupée'), false, 'a line that is not shown at all is not announced as cut');
  assert.ok(whole.length < 200, 'the over-long line is not shown when it is not the first');
  for (const [out, requested] of [[second, 2], [whole, 1]] as const) {
    assert.ok(Number(/offset=(\d+)\]$/.exec(out)![1]) > requested, 'the marker always moves forward');
  }
});

test('read_file: an over-long last line gets the note and no marker, since nothing follows it', async t => {
  const { a, invoke } = await fixture(t);
  await writeFile(join(a, 'tail.txt'), ['court', 'z'.repeat(60000)].join('\n'));
  const out = await invoke('read_file', { path: 'tail.txt', offset: 2 });
  const rows = out.split('\n');
  assert.equal(rows[0], '[Lignes 2–2 sur 2]');
  assert.match(rows.at(-1)!, /^\[Ligne 2 coupée : \d+ caractères affichés sur 60000 ; la suite de cette ligne n'est pas lisible avec read_file\]$/);
  assert.equal(out.includes('Tronqué'), false, 'no line after it: no resume marker');
  assert.ok(out.length <= 50000, String(out.length));
});

test('a final newline does not make a phantom last line, in read_file and view_file', async t => {
  const { a, invoke } = await fixture(t);
  const rows = (n: number) => Array.from({ length: n }, (_, i) => `l${i + 1}`).join('\n') + '\n';
  await writeFile(join(a, 'k1000.txt'), rows(1000));
  const whole = await invoke('read_file', { path: 'k1000.txt' });
  assert.ok(whole.startsWith('1|l1\n') && whole.endsWith('\n1000|l1000'), 'read whole: no header, no marker');
  assert.equal(whole.includes('Tronqué') || whole.includes('[Lignes'), false);
  await writeFile(join(a, 'k1001.txt'), rows(1001));
  const part = (await invoke('read_file', { path: 'k1001.txt' })).split('\n');
  assert.equal(part[0], '[Lignes 1–1000 sur 1001]');
  assert.equal(part.at(-1), '[Tronqué : relis avec offset=1001]');
  assert.equal(JSON.parse(await invoke('view_file', { path: 'k1000.txt' })).lines, 1000);
  await writeFile(join(a, 'one.txt'), 'seul');
  assert.equal(JSON.parse(await invoke('view_file', { path: 'one.txt' })).lines, 1);
  await writeFile(join(a, 'empty.txt'), '');
  assert.equal(await invoke('read_file', { path: 'empty.txt' }), '1|', 'an empty file keeps its single empty line, as before');
});

test('read_file, view_file, grep_file and edit_file refuse key material by name (core/file-filter.mts), content never returned nor changed; list_dir still names it', async t => {
  const { a, invoke } = await fixture(t);
  await mkdir(join(a, 'conf'));
  const secrets: Record<string, string> = {
    'secrets.json': '{"api_key": "SECRET-WS-1"}', 'conf/credentials.json': '{"token": "SECRET-WS-2"}',
    'id_rsa': 'SECRET-WS-3', 'cert.PEM': 'SECRET-WS-4', 'conf/server.key': 'SECRET-WS-5',
  };
  for (const [path, content] of Object.entries(secrets)) await writeFile(join(a, path), content);
  for (const [path, content] of Object.entries(secrets)) {
    for (const [name, args] of [['read_file', { path }], ['view_file', { path }], ['grep_file', { path, pattern: 'SECRET' }],
      ['edit_file', { path, old_string: 'SECRET', new_string: 'LEAKED' }]] as const) {
      await assert.rejects(invoke(name, args), (error: Error) => {
        assert.match(error.message, /^Fichier secret/, `${name} ${path}`);
        assert.equal(error.message.includes('SECRET-WS'), false, `${name} ${path}`);
        return true;
      });
    }
    assert.equal(await readFile(join(a, path), 'utf8'), content, `${path} is unchanged`);
  }
  // Only key material by name: a source file whose name merely resembles one is read as before.
  await writeFile(join(a, 'secrets.ts'), 'export const x = 1;');
  assert.equal(await invoke('read_file', { path: 'secrets.ts' }), '1|export const x = 1;');
  assert.match(await invoke('list_dir', {}), /^secrets\.json$/m, 'list_dir is unchanged: the name stays listed');
});

/** Windows' 8.3 short name of an existing file (cmd's %~sI), or null when the volume gives it none. */
function shortName(path: string): string | null {
  if (process.platform !== 'win32') return null;
  const result = spawnSync('cmd.exe', ['/d', '/s', '/c', `"for %I in ("${path}") do @echo %~sI"`], { encoding: 'utf8', windowsVerbatimArguments: true });
  const name = result.status === 0 ? basename(result.stdout.trim()) : '';
  return name && name !== basename(path) ? name : null;
}

test('the content tools check the name on disk, not only the typed one: an 8.3 short name never reaches a secret or protected file', async t => {
  const { a, invoke } = await fixture(t);
  const files: Record<string, string> = { 'secrets.json': '{"api_key": "SECRET-SHORT-1"}', '.env': 'TOKEN=SECRET-SHORT-2' };
  for (const [name, content] of Object.entries(files)) await writeFile(join(a, name), content);
  const aliases = Object.keys(files).map(name => [name, shortName(join(a, name))] as const);
  if (aliases.some(([, alias]) => !alias)) { t.skip('no 8.3 short names on this volume'); return; }
  for (const [name, alias] of aliases) {
    for (const [tool, args] of [['read_file', { path: alias! }], ['view_file', { path: alias! }], ['grep_file', { path: alias!, pattern: 'SECRET' }],
      ['edit_file', { path: alias!, old_string: 'SECRET', new_string: 'LEAKED' }]] as const) {
      await assert.rejects(invoke(tool, args), (error: Error) => {
        assert.match(error.message, /^(Fichier secret|Fichier ignoré ou protégé)/, `${tool} ${alias} (${name})`);
        assert.equal(error.message.includes('SECRET-SHORT'), false, `${tool} ${alias}`);
        return true;
      });
    }
    assert.equal(await readFile(join(a, name), 'utf8'), files[name], `${name} is unchanged`);
  }
});

test("the content tools match the project's ignored patterns against the on-disk case: PRIVATE/notes.md is private/notes.md", async t => {
  const { a } = await fixture(t);
  await mkdir(join(a, 'private'));
  await writeFile(join(a, 'private', 'notes.md'), 'SECRET-CASE');
  const { workspaceTools } = await import('../core/workspace.mts');
  const tools = await workspaceTools(a, 'private/**');
  const read = tools.find(tool => tool.name === 'read_file')!;
  await assert.rejects(read.execute({ path: 'private/notes.md' }, new AbortController().signal), /Fichier ignoré ou protégé/);
  await assert.rejects(read.execute({ path: 'PRIVATE/notes.md' }, new AbortController().signal), (error: Error) => {
    assert.match(error.message, /^Fichier ignoré ou protégé/);
    return true;
  });
});

test('every workspace tool checks its path on disk (safePath): a short name or another case never opens .git, .openagent or an ignored folder as a start folder or a target', async t => {
  const { a } = await fixture(t);
  await mkdir(join(a, '.git', 'hooks'), { recursive: true });
  await writeFile(join(a, '.git', 'config'), 'MARK-GIT');
  await mkdir(join(a, '.openagent', 'index'), { recursive: true });
  await writeFile(join(a, '.openagent', 'index', 'codebase.json.pre-electron.bak'), 'MARK-OPENAGENT');
  await mkdir(join(a, 'privatestuff', 'sub'), { recursive: true });
  await writeFile(join(a, 'privatestuff', 'notes.md'), 'MARK-PRIVATE');
  await mkdir(join(a, 'src'));
  await writeFile(join(a, 'src', 'app.ts'), 'MARK-OK');
  const [git, openagent, ignored] = ['.git', '.openagent', 'privatestuff'].map(name => shortName(join(a, name)));
  if (!git || !openagent || !ignored) { t.skip('no 8.3 short names on this volume'); return; }
  const { workspaceTools } = await import('../core/workspace.mts');
  const tools = await workspaceTools(a, 'privatestuff/');
  const invoke = (name: string, args: Record<string, unknown>) => tools.find(tool => tool.name === name)!.execute(args, new AbortController().signal);
  const refused = (error: Error) => {
    assert.equal(error.message, 'Fichier ignoré ou protégé');
    return true;
  };
  for (const path of [git, openagent, ignored, 'PRIVATESTUFF']) {
    await assert.rejects(invoke('grep_codebase', { pattern: 'MARK', path }), refused, `grep_codebase ${path}`);
    await assert.rejects(invoke('glob_files', { pattern: '*', path }), refused, `glob_files ${path}`);
    await assert.rejects(invoke('list_dir', { path }), refused, `list_dir ${path}`);
  }
  await assert.rejects(invoke('create_file', { path: `${git}\\hooks\\x`, content: 'MARK-WRITTEN' }), refused, 'create_file into .git/hooks');
  await assert.rejects(invoke('create_dir', { path: `${ignored}\\made` }), refused, 'create_dir into the ignored folder');
  await assert.rejects(invoke('delete_file', { path: `${git}\\config` }), refused, 'delete_file .git/config');
  await assert.rejects(invoke('delete_dir', { path: `PRIVATESTUFF\\sub` }), refused, 'delete_dir in the ignored folder');
  assert.deepEqual(await readdir(join(a, '.git', 'hooks')), [], 'nothing written into .git/hooks');
  assert.deepEqual((await readdir(join(a, 'privatestuff'))).sort(), ['notes.md', 'sub'], 'nothing created nor removed in the ignored folder');
  assert.equal(await readFile(join(a, '.git', 'config'), 'utf8'), 'MARK-GIT', '.git/config left in place');
  // An allowed folder typed in another case is searched as before, and the paths shown carry the names on disk.
  assert.equal(await invoke('grep_codebase', { pattern: 'MARK', path: 'SRC' }), 'src/app.ts:1: MARK-OK');
  assert.equal(await invoke('glob_files', { pattern: '*.ts', path: 'SRC' }), 'src/app.ts\n\n1 file(s) found.');
  assert.equal(await invoke('list_dir', { path: 'SRC' }), 'app.ts');
  assert.equal(await invoke('grep_codebase', { pattern: 'MARK' }), 'src/app.ts:1: MARK-OK', 'the root search never reaches the protected or ignored files');
});

test('edit_file answers its success line then a unified diff of the change, bounded with « [diff tronqué] »', async t => {
  const { a, invoke } = await fixture(t);
  await invoke('create_file', { path: 'src/app.txt', content: 'un\ndeux\ntrois\n' });
  const out = await invoke('edit_file', { path: 'src/app.txt', old_string: 'deux', new_string: 'DEUX\nDEUX-BIS' });
  assert.equal(out, [
    `Modifié : ${join('src', 'app.txt')}`, '--- a/src/app.txt', '+++ b/src/app.txt', '@@ -1,3 +1,4 @@', ' un', '-deux', '+DEUX', '+DEUX-BIS', ' trois',
  ].join('\n'));

  await invoke('create_file', { path: 'big.txt', content: 'DEBUT\nFIN\n' });
  const big = Array.from({ length: 100 }, (_, i) => `ligne ${i}`).join('\n');
  const lines = (await invoke('edit_file', { path: 'big.txt', old_string: 'DEBUT', new_string: big })).split('\n');
  assert.equal(lines[0], 'Modifié : big.txt');
  assert.equal(lines.at(-1), '[diff tronqué]');
  assert.equal(lines.length - 1, 60, 'the diff part, marker included, is 60 lines');
  assert.equal(await readFile(join(a, 'big.txt'), 'utf8'), big + '\nFIN\n', 'the whole edit is written: only the shown diff is cut');
});

// A5 (audit 2026-12-05): the file tools' errors must tell a small model what to do next.
test('edit_file: text not found says to read the file again, and spots read_file line prefixes and indentation', async t => {
  const { a, invoke } = await fixture(t);
  await writeFile(join(a, 'src.ts'), 'function f() {\n    return 1;\n}\n');
  const plain = 'Texte introuvable dans « src.ts » : relis le fichier (read_file) et copie le texte exact, espaces compris.';
  await assert.rejects(invoke('edit_file', { path: 'src.ts', old_string: 'absent', new_string: 'x' }), { message: plain });
  await assert.rejects(invoke('edit_file', { path: 'src.ts', old_string: '2|    return 1;', new_string: 'x' }),
    { message: `${plain} Les préfixes « N| » de read_file ne font pas partie du fichier : retire-les (ce texte est à la ligne 2).` });
  await assert.rejects(invoke('edit_file', { path: 'src.ts', old_string: 'function f() {\n  return 1;\n}', new_string: 'x' }),
    { message: `${plain} Ce texte existe avec une autre indentation à la ligne 1 : copie les espaces et tabulations exacts.` });
  assert.equal(await readFile(join(a, 'src.ts'), 'utf8'), 'function f() {\n    return 1;\n}\n', 'nothing written');
});

test('edit_file: several occurrences are refused with their line numbers', async t => {
  const { a, invoke } = await fixture(t);
  await writeFile(join(a, 'r.txt'), 'x = 1\ny = 2\r\nx = 1\nz\nx = 1\n');
  await assert.rejects(invoke('edit_file', { path: 'r.txt', old_string: 'x = 1', new_string: 'x = 2' }),
    { message: 'Texte présent 3 fois dans « r.txt » (lignes 1, 3, 5) : ajoute des lignes voisines pour n’en viser qu’une.' });
});

test('edit_file refuses an old_string equal to new_string: nothing to change', async t => {
  const { a, invoke } = await fixture(t);
  await writeFile(join(a, 's.txt'), 'abc\n');
  await assert.rejects(invoke('edit_file', { path: 's.txt', old_string: 'abc', new_string: 'abc' }), { message: 'old_string et new_string sont identiques : rien à modifier' });
});

test('a missing file or folder is named by its path in the project, never the absolute path nor ENOENT, with what to try', async t => {
  const { a, invoke } = await fixture(t);
  await mkdir(join(a, 'src'));
  const cases: Array<[string, Record<string, unknown>, string]> = [
    ['read_file', { path: 'src/absent.ts' }, 'Fichier introuvable : « src/absent.ts ». Vérifie le chemin avec list_dir ou glob_files.'],
    ['read_file', { path: 'nowhere/absent.ts' }, 'Fichier introuvable : « nowhere/absent.ts ». Vérifie le chemin avec list_dir ou glob_files.'],
    ['view_file', { path: 'src\\absent.ts' }, 'Fichier introuvable : « src/absent.ts ». Vérifie le chemin avec list_dir ou glob_files.'],
    ['grep_file', { path: 'absent.ts', pattern: 'x' }, 'Fichier introuvable : « absent.ts ». Vérifie le chemin avec list_dir ou glob_files.'],
    ['edit_file', { path: 'absent.ts', old_string: 'a', new_string: 'b' }, 'Fichier introuvable : « absent.ts ». Vérifie le chemin avec list_dir ou glob_files.'],
    ['delete_file', { path: 'absent.ts' }, 'Fichier introuvable : « absent.ts ». Vérifie le chemin avec list_dir ou glob_files.'],
    ['list_dir', { path: 'nowhere' }, 'Dossier introuvable : « nowhere ». Vérifie le chemin avec list_dir ou glob_files.'],
    ['glob_files', { pattern: '*.ts', path: 'nowhere' }, 'Dossier introuvable : « nowhere ». Vérifie le chemin avec list_dir ou glob_files.'],
    ['grep_codebase', { pattern: 'x', path: 'nowhere' }, 'Dossier introuvable : « nowhere ». Vérifie le chemin avec list_dir ou glob_files.'],
    ['delete_dir', { path: 'nowhere' }, 'Dossier introuvable : « nowhere ». Vérifie le chemin avec list_dir ou glob_files.'],
  ];
  for (const [tool, args, message] of cases) await assert.rejects(invoke(tool, args), { message }, `${tool} ${JSON.stringify(args)}`);
});

test('with the wide access, create_file and create_dir work outside the project, whose parents already exist', async t => {
  const { root, a, b } = await fixture(t);
  const { workspaceTools } = await import('../core/workspace.mts');
  const wide = await workspaceTools(a, '', [], { exceptions: [join(root, 'secret')] });
  const run = (name: string, args: Record<string, unknown>) => {
    const tool = wide.find(x => x.name === name)!;
    tool.validate(args);
    return tool.execute(args, new AbortController().signal) as Promise<string>;
  };
  await run('create_file', { path: join(b, 'nouveau', 'sous', 'note.md'), content: 'ok' });
  assert.equal(await readFile(join(b, 'nouveau', 'sous', 'note.md'), 'utf8'), 'ok');
  await run('create_file', { path: join(b, 'direct.md'), content: 'ok2' });
  assert.equal(await readFile(join(b, 'direct.md'), 'utf8'), 'ok2');
  assert.match(await run('create_dir', { path: join(b, 'd1', 'd2') }), /Créé/);
  assert.match(await run('create_dir', { path: join(b, 'd1', 'd2') }), /Existe déjà/);
  await assert.rejects(run('create_file', { path: join(root, 'secret', 'x.md'), content: 'x' }), /exclu/);
});

