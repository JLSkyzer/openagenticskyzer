import { lstat, mkdir, open, readFile, readdir, realpath, rename, rm } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, parse, posix, relative, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import type { AgentTool } from './agent.mts';
import { metadataDirectory } from './json-store.mts';
import { isSensitiveFile } from './file-filter.mts';
import { projectPathGuard } from './path-guard.mts';
import { recordVersion } from './file-history.mts';
import { boundedDiff, unifiedDiff } from './unified-diff.mts';
import { defineTool, type ParamRule } from './tool-kit.mts';

/** Only the agent's permission gate should call these capability implementations. */
export async function workspaceTools(folder: string, ignoredPatterns: string, extraRoots: readonly string[] = [], bypass: { exceptions: readonly string[] } | null = null): Promise<AgentTool[]> {
  if (!isAbsolute(folder)) throw new Error('Dossier projet absolu requis');
  const root = await realpath(folder);
  if (!(await lstat(root)).isDirectory()) throw new Error('Dossier projet invalide');
  // The one guard of every workspace tool, shared with the git read tools (core/path-guard.mts): blocked is .env*, .git,
  // .openagent and the project's ignored_patterns (core/file-filter.mts, shared with the semantic index); safePath checks
  // the typed name and the name on disk and returns the path on disk, so a search walks — and shows — the real names.
  const { blocked, typedPath, safePath } = projectPathGuard(root, ignoredPatterns, extraRoots, bypass);
  /** Opens a text file for read_file, view_file, grep_file and edit_file: key material by name (core/file-filter.mts)
   * is refused here, so none of them ever returns or rewrites its content. list_dir still names it. safePath() has
   * already checked the typed and the on-disk path against the protected and ignored ones; key material is checked on
   * the typed name (a missing secret file is refused by name) and on the name on disk (SECRET~1.JSO is secrets.json). */
  const textFile = async (path: string, signal: AbortSignal) => {
    const file = await safePath(path);
    const SECRET_REFUSED = 'Fichier secret (clé ou identifiants) : lecture et modification refusées';
    if (isSensitiveFile(typedPath(path))) throw new Error(SECRET_REFUSED);
    const onDisk = await realpath(file);
    if (blocked(relative(root, onDisk))) throw new Error('Fichier ignoré ou protégé');
    if (isSensitiveFile(onDisk)) throw new Error(SECRET_REFUSED);
    const info = await lstat(file);
    if (!info.isFile() || info.size > 2 * 1024 * 1024) throw new Error('Fichier non texte ou trop volumineux (2 Mio maximum)');
    const bytes = await readFile(file, { signal });
    if (bytes.includes(0)) throw new Error('Fichier binaire');
    // The decoder drops a leading UTF-8 BOM: the model never sees it, and edit_file writes it back (`bom`).
    // `raw` is the file as read, what edit_file compares the disk with before replacing it.
    const bom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
    return { file, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), bytes: info.size, raw: bytes, bom };
  };
  /** Lines of a text, without the empty element a final newline would add: "a\nb\n" has 2 lines, not 3. */
  const splitLines = (text: string) => {
    const lines = text.split(/\r?\n/);
    if (lines.length > 1 && lines.at(-1) === '') lines.pop();
    return lines;
  };
  /**
   * The one place `old` stands in `text`, for edit_file, judged on the text as read_file shows it: each `\r\n` folded to
   * `\n` (in the file and in `old`, since the model never sees a `\r`). Overlapping occurrences count: two places the
   * model cannot tell apart are ambiguous. The match is mapped back to the raw text, a CRLF pair always whole (a match
   * starting or ending on its `\n` takes the `\r` too). Linear: one pass to fold, two indexOf. Null when there is none
   * or more than one.
   */
  const onlyOccurrence = (text: string, old: string): { index: number; text: string } | null => {
    const wanted = old.replace(/\r\n/g, '\n');
    if (!wanted) return null;
    const visible = text.replace(/\r\n/g, '\n');
    const first = visible.indexOf(wanted);
    if (first < 0 || visible.indexOf(wanted, first + 1) >= 0) return null;
    // rawAt[i]: where the raw text of visible character i starts (a folded \n starts at its \r); rawAt[length] = end.
    const rawAt = new Int32Array(visible.length + 1);
    for (let raw = 0, shown = 0; raw < text.length; raw++, shown++) {
      rawAt[shown] = raw;
      if (text.charCodeAt(raw) === 13 && text.charCodeAt(raw + 1) === 10) raw++;
    }
    rawAt[visible.length] = text.length;
    const start = rawAt[first];
    const end = rawAt[first + wanted.length];
    return { index: start, text: text.slice(start, end) };
  };
  /** The 1-based line of each index of `text` (indexes in increasing order), in one pass. */
  const linesOf = (text: string, indexes: readonly number[]) => {
    const lines: number[] = [];
    let line = 1;
    let from = 0;
    for (const index of indexes) {
      for (let at = text.indexOf('\n', from); at >= 0 && at < index; at = text.indexOf('\n', at + 1)) { line++; from = at + 1; }
      lines.push(line);
    }
    return lines;
  };
  /** Where `wanted` stands in `visible`, overlapping places included: the first `cap` + 1 at most. */
  const occurrences = (visible: string, wanted: string, cap: number) => {
    const found: number[] = [];
    for (let at = visible.indexOf(wanted); at >= 0 && found.length <= cap; at = visible.indexOf(wanted, at + 1)) found.push(at);
    return found;
  };
  /** Each line without its leading and trailing blanks: two texts that differ only by indentation become equal. */
  const unindented = (text: string) => text.split('\n').map(line => line.trim()).join('\n');
  /**
   * Why `old` cannot be replaced in `text` (onlyOccurrence gave null), in words a model can act on (audit A5): found
   * several times, with their lines; or not found, with the read_file line prefixes it carries, or the line where it
   * stands with another indentation. Linear in the sizes, like onlyOccurrence.
   */
  const missReason = (text: string, old: string, shown: string) => {
    const visible = text.replace(/\r\n/g, '\n');
    const wanted = old.replace(/\r\n/g, '\n');
    const found = wanted ? occurrences(visible, wanted, 20) : [];
    if (found.length > 1) {
      const lines = linesOf(visible, found.slice(0, 20));
      const more = found.length > 20 ? '…' : '';
      return `Texte présent ${found.length > 20 ? 'plus de 20' : found.length} fois dans « ${shown} » (lignes ${lines.join(', ')}${more}) : ajoute des lignes voisines pour n’en viser qu’une.`;
    }
    let reason = `Texte introuvable dans « ${shown} » : relis le fichier (read_file) et copie le texte exact, espaces compris.`;
    const wantedLines = wanted.split('\n');
    const numbered = /^\s*\d+\|/.test(wantedLines[0]) && wantedLines.every(line => !line.trim() || /^\s*\d+\|/.test(line));
    if (numbered) {
      const bare = wantedLines.map(line => line.replace(/^\s*\d+\|/, '')).join('\n');
      const at = bare ? visible.indexOf(bare) : -1;
      return `${reason} Les préfixes « N| » de read_file ne font pas partie du fichier : retire-les${at >= 0 ? ` (ce texte est à la ligne ${linesOf(visible, [at])[0]})` : ''}.`;
    }
    const flat = unindented(wanted).replace(/^\n+|\n+$/g, '');
    if (flat) {
      const flatText = unindented(visible);
      const at = flatText.indexOf(flat);
      if (at >= 0) reason += ` Ce texte existe avec une autre indentation à la ligne ${linesOf(flatText, [at])[0]} : copie les espaces et tabulations exacts.`;
    }
    return reason;
  };
  /** CRLF when the text has more CRLF line breaks than LF ones, else LF. */
  const usualLineEnding = (text: string) => {
    const crlf = text.split('\r\n').length - 1;
    return crlf > text.split('\n').length - 1 - crlf ? '\r\n' : '\n';
  };
  const pathField: ParamRule = { type: 'string', description: 'Chemin dans le projet actif' };
  // read_file's cap, header and resume marker included: agent.mts's own 50 000-character cut must never
  // swallow the marker that tells the model where to resume.
  const READ_FILE_MAX_CHARS = 50000;
  /**
   * Creates each missing level of `dir` (inside the project) one at a time, and checks every level, new or
   * old, is a real directory: never a link, a junction or a file. safePath() already refused the levels
   * that existed; this closes the gap for the ones created here. Returns how many levels were created.
   */
  const ensureDirectories = async (dir: string): Promise<number> => {
    let created = 0;
    // Walked from the drive root, not from the project: with the wide access, `dir` can be outside the project, and a
    // path relative to the project would start with "..", making us mkdir an existing parent (EPERM on "D:\").
    let cursor = parse(dir).root;
    for (const segment of dir.slice(cursor.length).split(sep).filter(Boolean)) {
      cursor = join(cursor, segment);
      const exists = await lstat(cursor).then(() => true, (e: any) => { if (e.code !== 'ENOENT') throw e; return false; });
      if (!exists) {
        try { await mkdir(cursor); created++; }
        catch (e: any) { if (e.code !== 'EEXIST') throw e; }
      }
      const info = await lstat(cursor);
      if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('Dossier impossible : un élément du chemin est un fichier, un lien ou une jonction');
    }
    return created;
  };

  // ── Search helpers ──────────────────────────────────────────────────────────────
  // Build/vendor directories and dot-directories are never worth searching, and key
  // material is skipped on top of blocked() (.env*, .git, .openagent, ignored patterns) so
  // a broad search cannot hand it to the model.
  const SKIP_DIRS = new Set(['node_modules', '__pycache__', '.git', 'dist', '.next', 'build', 'venv', '.venv', 'env']);
  const MAX_WALKED = 20000;
  const MAX_FILE_BYTES = 2 * 1024 * 1024;
  /** Regular files under `start` (a safePath() result, so on-disk names), in name order. Symlinks and junctions are
   * never followed. */
  const walkFiles = async (start: string, signal: AbortSignal): Promise<Array<{ abs: string; rel: string }>> => {
    const found: Array<{ abs: string; rel: string }> = [];
    let visited = 0;
    const visit = async (dir: string) => {
      signal.throwIfAborted();
      const entries = (await readdir(dir, { withFileTypes: true })).sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
      for (const entry of entries) {
        if (++visited > MAX_WALKED) return;
        if (entry.isSymbolicLink()) continue;
        const abs = join(dir, entry.name);
        const rel = relative(root, abs).split(sep).join('/');
        if (blocked(rel)) continue;
        if (entry.isDirectory()) {
          if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
          await visit(abs);
        } else if (entry.isFile() && !isSensitiveFile(entry.name)) found.push({ abs, rel });
      }
    };
    await visit(start);
    return found;
  };
  const readSearchable = async (abs: string): Promise<string | null> => {
    const info = await lstat(abs);
    if (!info.isFile() || info.size > MAX_FILE_BYTES) return null;
    const bytes = await readFile(abs);
    return bytes.includes(0) ? null : bytes.toString('utf8');
  };
  const toTrash = async (target: string, original: string, signal: AbortSignal) => {
    const metadata = await metadataDirectory(root);
    const trash = join(metadata, 'trash');
    await mkdir(trash, { recursive: true });
    if ((await lstat(trash)).isSymbolicLink()) throw new Error('Corbeille redirigée');
    const recovery = join(trash, randomUUID() + '-' + basename(target));
    signal.throwIfAborted(); await safePath(original); await rename(target, recovery);
    return JSON.stringify({ removed: relative(root, target), recovery_path: relative(root, recovery) });
  };
  /** The tools whose `path` names a folder. */
  const FOLDER_TOOLS = new Set(['list_dir', 'glob_files', 'grep_codebase', 'delete_dir', 'create_dir']);
  /** A path that does not exist, said with its path in the project and what to try (audit A5): never Node's ENOENT,
   * which carries the absolute path. Any other error is returned as it is. */
  const missingPath = (error: unknown, tool: string, args: Record<string, unknown>) => {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code !== 'ENOENT' && code !== 'ENOTDIR') return error;
    const typed = typeof args.path === 'string' && args.path ? args.path : '.';
    const rel = relative(root, typedPath(typed));
    const shown = !rel ? '.' : rel.startsWith('..') || isAbsolute(rel) ? typed : rel.split(sep).join('/');
    return new Error(`${FOLDER_TOOLS.has(tool) ? 'Dossier' : 'Fichier'} introuvable : « ${shown} ». Vérifie le chemin avec list_dir ou glob_files.`);
  };
  const make = (name: string, description: string, category: AgentTool['category'], properties: Record<string, ParamRule>, required: string[], execute: AgentTool['execute']): AgentTool =>
    defineTool({ name, description, category, properties, required, execute: async (args, signal) => {
      try { return await execute(args, signal); } catch (error) { throw missingPath(error, name, args); }
    } });
  return [
    make('read_file', 'Lire un fichier texte avec numéros de lignes.', 'read', { path: pathField, offset: { type: 'integer' }, limit: { type: 'integer' } }, ['path'], async (args, signal) => {
      const { text } = await textFile(args.path as string, signal);
      const offset = Math.max(1, Number(args.offset ?? 1)); const limit = Math.max(1, Number(args.limit ?? 1000));
      const lines = splitLines(text);
      const total = lines.length;
      if (offset > total) return `[Le fichier a ${total} lignes : rien à partir de la ligne ${offset}]`;
      // Room for "[Lignes X–Y sur N]\n", the cut-line note and "\n[Tronqué : relis avec offset=Z]" inside the 50 000 characters.
      const room = READ_FILE_MAX_CHARS - 300;
      const shown: string[] = [];
      let size = 0;
      let cut = false;
      let cutLine = 0;
      for (let index = offset - 1; index < Math.min(total, offset - 1 + limit); index++) {
        const line = `${index + 1}|${lines[index]}`;
        const cost = line.length + (shown.length ? 1 : 0);
        if (size + cost > room) {
          // A single line longer than the whole budget is shown cut rather than not at all.
          if (!shown.length) { shown.push(line.slice(0, room)); cutLine = index + 1; }
          cut = true;
          break;
        }
        shown.push(line);
        size += cost;
      }
      const last = offset + shown.length - 1;
      if (offset === 1 && last >= total && !cut) return shown.join('\n');
      // The model must know it did not see everything, and where to go on (audit M3). The resume offset always
      // moves forward: pointing back at a cut line would return the same prefix, and the rest of an over-long
      // line is not reachable with the file tools, so the note says so.
      const note = cutLine
        ? `\n[Ligne ${cutLine} coupée : ${shown[0].length - `${cutLine}|`.length} caractères affichés sur ${lines[cutLine - 1].length} ; la suite de cette ligne n'est pas lisible avec read_file]`
        : '';
      const resume = last < total ? `\n[Tronqué : relis avec offset=${last + 1}]` : '';
      return `[Lignes ${offset}–${last} sur ${total}]\n${shown.join('\n')}${note}${resume}`;
    }),
    make('view_file', 'Voir la taille, le nombre de lignes et les dix premières lignes.', 'read', { path: pathField }, ['path'], async (args, signal) => {
      const { text, bytes } = await textFile(args.path as string, signal); const lines = splitLines(text);
      return JSON.stringify({ bytes, lines: lines.length, preview: lines.slice(0, 10).join('\n') });
    }),
    make('list_dir', 'Lister les entrées visibles d’un dossier du projet.', 'read', { path: pathField }, [], async args => {
      const dir = await safePath(args.path as string || '.', true);
      const entries = await readdir(dir, { withFileTypes: true });
      return entries.filter(e => !e.isSymbolicLink() && !blocked(relative(root, join(dir, e.name))))
        .map(e => e.name + (e.isDirectory() ? '/' : '')).sort().join('\n').slice(0, 50000);
    }),
    make('create_file', 'Créer un fichier (et ses dossiers parents) sans écraser un fichier existant.', 'write', { path: pathField, content: { type: 'string' } }, ['path'], async (args, signal) => {
      const file = await safePath(args.path as string);
      // Missing parents are created under the same guards as the file: safePath above (inside the project,
      // not ignored or protected, no existing link), each new level checked as it is made, and the full path
      // checked again just before the file is opened.
      await ensureDirectories(dirname(file));
      await safePath(args.path as string);
      const handle = await open(file, 'wx', 0o600).catch((e: NodeJS.ErrnoException) => {
        throw e.code === 'EEXIST' ? new Error('le fichier existe : utilise edit_file, ou delete_file puis create_file') : e;
      });
      try { await handle.writeFile(args.content as string || '', { encoding: 'utf8', signal }); await handle.sync(); }
      finally { await handle.close(); }
      return `Créé : ${relative(root, file)}`;
    }),
    make('edit_file', 'Remplacer une occurrence exacte et non ambiguë dans un fichier.', 'write', { path: pathField, old_string: { type: 'string' }, new_string: { type: 'string' } }, ['path', 'old_string', 'new_string'], async (args, signal) => {
      if (args.old_string === args.new_string) throw new Error('old_string et new_string sont identiques : rien à modifier');
      const { file, text, raw, bom } = await textFile(args.path as string, signal);
      const found = onlyOccurrence(text, args.old_string as string);
      if (!found) throw new Error(missReason(text, args.old_string as string, relative(root, file).split(sep).join('/')));
      // The new lines take the ending of the text they replace, else the file's own: a CRLF file stays CRLF, an LF
      // file LF, and the endings outside the replaced region are never touched.
      const eol = /\r?\n/.exec(found.text)?.[0] ?? usualLineEnding(text);
      const replacement = (args.new_string as string).replace(/\r?\n/g, eol);
      const next = text.slice(0, found.index) + replacement + text.slice(found.index + found.text.length);
      const temp = join(dirname(file), '.' + basename(file) + '.' + randomUUID() + '.tmp');
      try {
        const handle = await open(temp, 'wx', 0o600);
        try { await handle.writeFile((bom ? String.fromCharCode(0xfeff) : '') + next, { encoding: 'utf8', signal }); await handle.sync(); } finally { await handle.close(); }
        await safePath(args.path as string);
        if (!(await readFile(file)).equals(raw)) throw new Error('Fichier modifié entre-temps : relire avant de réessayer');
        // P-010 idea 43: the file as it is now is kept (capped history) so the edit can be undone; never stops the edit.
        await recordVersion(root, relative(root, file), raw, await readFile(temp));
        signal.throwIfAborted(); await rename(temp, file);
      } finally { await rm(temp, { force: true }); }
      // The change as a bounded unified diff (core/unified-diff.mts): coloured on the tool card, read by the model too.
      const shown = relative(root, file);
      const diff = boundedDiff(unifiedDiff(shown.split(sep).join('/'), text, next));
      return diff ? `Modifié : ${shown}\n${diff}` : `Modifié : ${shown}`;
    }),
    make('create_dir', 'Créer un dossier du projet, dossiers parents compris.', 'write', { path: pathField }, ['path'], async args => {
      const dir = await safePath(args.path as string);
      const created = await ensureDirectories(dir);
      return created ? `Créé : ${relative(root, dir)}` : `Existe déjà : ${relative(root, dir)}`;
    }),
    make('delete_file', 'Retirer un fichier en le conservant dans la corbeille du projet.', 'write', { path: pathField }, ['path'], async (args, signal) => {
      const file = await safePath(args.path as string);
      if (!(await lstat(file)).isFile()) throw new Error('Fichier régulier requis');
      return toTrash(file, args.path as string, signal);
    }),
    make('delete_dir', 'Retirer un dossier du projet en le conservant dans la corbeille du projet.', 'write', { path: pathField }, ['path'], async (args, signal) => {
      // safePath refuses the project root, protected/ignored paths and anything reached
      // through a link; a link inside the directory is moved as a link, never followed.
      const dir = await safePath(args.path as string);
      if (!(await lstat(dir)).isDirectory()) throw new Error('Dossier régulier requis');
      return toTrash(dir, args.path as string, signal);
    }),
    make('grep_file', 'Chercher un texte exact (sensible à la casse) dans un fichier ; renvoie les lignes.', 'read', { path: pathField, pattern: { type: 'string', maxLength: 1000, description: 'Texte littéral à trouver' } }, ['path', 'pattern'], async (args, signal) => {
      const pattern = args.pattern as string;
      if (!pattern) throw new Error('Motif vide');
      const { text } = await textFile(args.path as string, signal);
      const hits: string[] = [];
      let total = 0;
      text.split(/\r?\n/).forEach((line, index) => {
        if (!line.includes(pattern)) return;
        total++;
        if (hits.length < 200) hits.push(`Line ${index + 1}: ${line.slice(0, 300)}`);
      });
      if (!total) return `No matches for '${pattern}'.`;
      return hits.join('\n') + (total > hits.length ? '\n... [capped at 200 matches]' : '');
    }),
    make('glob_files', 'Lister les fichiers du projet correspondant à un motif glob (ex. src/**/*.ts, *.md).', 'read', {
      pattern: { type: 'string', maxLength: 500, description: 'Motif glob ; sans « / » il s’applique au nom du fichier à toute profondeur' },
      path: pathField,
    }, ['pattern'], async (args, signal) => {
      const pattern = (args.pattern as string).replace(/\\/g, '/');
      if (!pattern) throw new Error('Motif vide');
      const start = await safePath((args.path as string) || '.', true);
      const matches = (await walkFiles(start, signal))
        .filter(({ abs }) => {
          const fromStart = relative(start, abs).split(sep).join('/');
          return posix.matchesGlob(fromStart, pattern) || (!pattern.includes('/') && posix.matchesGlob(basename(abs), pattern));
        })
        .map(({ rel }) => rel);
      const shown = matches.slice(0, 500);
      return `${shown.join('\n')}\n\n${matches.length} file(s) found.${matches.length > shown.length ? ' [capped at 500 shown]' : ''}`;
    }),
    make('grep_codebase', 'Chercher une expression régulière (insensible à la casse) dans les fichiers texte du projet.', 'read', {
      pattern: { type: 'string', maxLength: 500, description: 'Expression régulière' },
      path: pathField,
      file_glob: { type: 'string', maxLength: 200, description: 'Filtre sur le nom des fichiers, ex. *.ts' },
    }, ['pattern'], async (args, signal) => {
      const pattern = args.pattern as string;
      if (!pattern) throw new Error('Motif vide');
      try { new RegExp(pattern, 'i'); } catch (error) { return `Motif regex invalide : ${(error as Error).message}`; }
      const fileGlob = (args.file_glob as string) || '*';
      const start = await safePath((args.path as string) || '.', true);
      const out: string[] = [];
      let capped = false;
      const deadline = Date.now() + 30000;
      for (const { abs, rel } of await walkFiles(start, signal)) {
        signal.throwIfAborted();
        if (!posix.matchesGlob(basename(abs), fileGlob)) continue;
        if (Date.now() > deadline) { out.push('... [search stopped after 30 s]'); break; }
        const text = await readSearchable(abs);
        if (text === null) continue;
        let indexes: number[];
        try {
          // The regex runs in its own context with a hard time limit: a catastrophic
          // pattern (e.g. (a+)+$) is interrupted instead of freezing the whole engine.
          indexes = Array.from(runInNewContext(
            'const re = new RegExp(pattern, "i"); const hits = []; const lines = text.split(/\\r?\\n/);' +
            'for (let i = 0; i < lines.length && hits.length < limit; i++) if (re.test(lines[i].slice(0, 2000))) hits.push(i);' +
            'hits', { pattern, text, limit: 201 - out.length }, { timeout: 1500 },
          ) as number[]);
        } catch (error: any) {
          if (error?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw new Error('Motif trop coûteux (délai dépassé) : simplifiez l’expression régulière');
          throw error;
        }
        const lines = text.split(/\r?\n/);
        for (const index of indexes) {
          if (out.length >= 200) { capped = true; break; }
          out.push(`${rel}:${index + 1}: ${lines[index].slice(0, 300)}`);
        }
        if (capped) break;
      }
      if (!out.length) return `No matches for '${pattern}'.`;
      return out.join('\n') + (capped ? '\n... [capped at 200 matches]' : '');
    }),
  ];
}
