import { isAbsolute, join } from 'node:path';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { isInside, rebaseSavedPaths, samePath } from './home-paths.mts';
import { JsonStore } from './json-store.mts';
import { copyChecked, exists } from './safe-move.mts';
import { renameWithRetry } from './rename-retry.mts';
import { REDIRECT_FILE, resolveDataHome } from './data-home.cjs';

export interface MigrationResult {
  moved: number;
  errors: string[];
}

/** How an entry reached the new home: renamed (same drive, the source is gone) or copied and checked (the source is
 * still whole, removed only once the redirect is written). */
export type Placement = 'renamed' | 'copied';

/** Seams for the tests: how an entry is placed in the new home, how a source is removed once the move is live, and
 * the rewrite of saved paths. */
export interface MigrationSeams {
  place?: (src: string, dst: string) => Promise<Placement>;
  remove?: (path: string) => Promise<void>;
  rebase?: typeof rebaseSavedPaths;
}

/**
 * Resolves the real data home at startup. The fixed OS-default location (`~/.openagent`, never
 * itself relocated) always holds a tiny redirect.json once the user has moved their data
 * elsewhere — everything else (settings, conversations, folder history…) lives at whatever it
 * points to. No redirect on disk means the default location IS the real home, as always.
 * Defined once in core/data-home.cjs, which main.cjs (at startup) and worker.mjs both use.
 */
export { resolveDataHome };

/** The journal of a move in progress, beside redirect.json in the default home: it survives a move killed halfway, so
 * the next start (or the next try) finishes it cleanly (finishInterruptedMove). */
export const MOVE_JOURNAL = 'data-move.json';

/** The entries without which the app would start « as new »: the settings, the project history, the .gguf library,
 * the knowledge base and the archived conversations. The redirect is never written while one of them did not reach
 * the new home. */
export const ESSENTIAL_ENTRIES = ['config.json', 'folders.json', 'gguf-library.json', 'knowledge', 'retention-archive'];

interface MoveJournal {
  from: string;
  to: string;
  /** Every entry the move may have placed in `to`. */
  entries: string[];
  /** Written once every placed entry is in `to`, checked, just before the redirect: the sources to remove. */
  verified?: string[];
}

function redirectPath(defaultHome: string): string {
  return join(defaultHome, REDIRECT_FILE);
}

/** The default home's own files, which never move with the data. */
const POINTER_FILES = [REDIRECT_FILE, MOVE_JOURNAL];

const nameKey = (name: string) => (process.platform === 'win32' ? name.toLowerCase() : name);
const isEssential = (name: string) => ESSENTIAL_ENTRIES.some(essential => nameKey(essential) === nameKey(name));
const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** How many entries a refusal names before it only counts the rest. */
const NAMED_ENTRIES = 10;

/** Throws, naming them, when `newDir` holds any entry that is data: everything but the redirect pointer, the move's
 * journal and the current or default home itself (a new folder chosen as the parent of the home). */
async function refuseOccupiedTarget(newDir: string, currentHome: string, defaultHome: string): Promise<void> {
  const occupied = (await readdir(newDir)).filter(name => {
    if (POINTER_FILES.includes(name)) return false;
    const entry = join(newDir, name);
    return ![currentHome, defaultHome].some(home => samePath(entry, home) || isInside(home, entry));
  }).sort();
  if (occupied.length === 0) return;
  const named = occupied.slice(0, NAMED_ENTRIES).join(', ');
  const more = occupied.length > NAMED_ENTRIES ? ` et ${occupied.length - NAMED_ENTRIES} autre(s)` : '';
  throw new Error(`Le dossier ${newDir} contient déjà : ${named}${more}. Choisissez un dossier vide : rien n’a été déplacé.`);
}

/** Places one entry in the new home without removing anything: one rename on the same drive (atomic: the entry is in
 * exactly one of the two homes), or, across drives (EXDEV) or when `crossDrive` is set, a copy checked byte for byte
 * that leaves the source whole. Never over an existing entry. */
export async function placeEntry(src: string, dst: string, options: { crossDrive?: boolean } = {}): Promise<Placement> {
  if (await exists(dst)) throw new Error('la destination existe déjà');
  if (!options.crossDrive) {
    try {
      await renameWithRetry(src, dst);
      return 'renamed';
    } catch (error: any) {
      if (error?.code !== 'EXDEV') throw error;
    }
  }
  await copyChecked(src, dst);
  return 'copied';
}

async function readJournal(defaultHome: string): Promise<MoveJournal | null> {
  const journal = await new JsonStore().read<MoveJournal | null>(join(defaultHome, MOVE_JOURNAL), null);
  if (journal === null) return null;
  if (!journal || typeof journal !== 'object' || typeof journal.from !== 'string' || typeof journal.to !== 'string' || !Array.isArray(journal.entries)) {
    throw new Error(`Journal de déplacement illisible : ${join(defaultHome, MOVE_JOURNAL)}. Le fichier est conservé.`);
  }
  return journal;
}

function writeJournal(defaultHome: string, journal: MoveJournal): Promise<unknown> {
  return new JsonStore().update<unknown>(join(defaultHome, MOVE_JOURNAL), null, () => journal, { backup: false });
}

function dropJournal(defaultHome: string): Promise<void> {
  return rm(join(defaultHome, MOVE_JOURNAL), { force: true });
}

/** Undoes the first phase of a move whose redirect was never written: each renamed entry goes back (its saved paths
 * too), each copy — partial or whole — is removed from `to`; the sources were never touched. Returns the errors; an
 * entry that could not come back is fatal (the old home is live and would lack it) and keeps the journal. */
async function rollBack(defaultHome: string, journal: MoveJournal): Promise<{ errors: string[]; missing: string[] }> {
  const errors: string[] = [];
  const missing: string[] = [];
  const back: string[] = [];
  for (const name of journal.entries) {
    const src = join(journal.from, name);
    const dst = join(journal.to, name);
    try {
      const [inOld, inNew] = [await exists(src), await exists(dst)];
      if (!inNew) continue;
      if (inOld) await rm(dst, { recursive: true, force: true }); // a copy made by this move: the source is whole
      else { await renameWithRetry(dst, src); back.push(name); }
    } catch (error) {
      errors.push(`${name} : ${reasonOf(error)}`);
      if (!(await exists(src).catch(() => false))) missing.push(name);
    }
  }
  // An entry renamed back may already hold paths rewritten into `to`: they name the old home again.
  if (back.length > 0) {
    try { errors.push(...await rebaseSavedPaths(journal.to, journal.from, back)); }
    catch (error) { errors.push(`chemins enregistrés : ${reasonOf(error)}`); }
  }
  if (missing.length === 0) await dropJournal(defaultHome);
  return { errors, missing };
}

/** The last phase: the redirect names `to`, every source listed as verified has its checked copy there and is removed.
 * One that cannot be removed stays in the journal, for the next start. */
async function removeSources(defaultHome: string, journal: MoveJournal, remove: (path: string) => Promise<void>): Promise<string[]> {
  const errors: string[] = [];
  const left: string[] = [];
  for (const name of journal.verified ?? []) {
    const src = join(journal.from, name);
    try {
      if (await exists(src)) await remove(src);
    } catch (error) {
      left.push(name);
      errors.push(`${name} : copie complète dans ${join(journal.to, name)}, source non supprimée (nouvel essai au prochain démarrage) : ${reasonOf(error)}`);
    }
  }
  if (left.length === 0) await dropJournal(defaultHome);
  else await writeJournal(defaultHome, { ...journal, verified: left });
  return errors;
}

const removeTree = (path: string) => rm(path, { recursive: true });

/**
 * Finishes a data-home move cut short (the app killed, the power lost), from its journal in `defaultHome`. Called at
 * startup before anything reads the data home (main.cjs::prepareDataHome, worker.mjs), and before a new move.
 * - The redirect does not name the move's target yet: the move is undone (renamed entries come back, copies are
 *   removed); the old home, whose sources were never removed, is whole again. → 'rolled-back'
 * - The redirect names it: every copy was checked before; what is left of the sources is removed. → 'finished'
 * Throws when an entry could not come back to the old home: starting on it would look like lost data.
 */
export async function finishInterruptedMove(defaultHome: string, seams: { remove?: (path: string) => Promise<void> } = {}): Promise<{ action: 'none' | 'rolled-back' | 'finished'; errors: string[] }> {
  const journal = await readJournal(defaultHome);
  if (!journal) return { action: 'none', errors: [] };
  if (samePath(await resolveDataHome(defaultHome), journal.to)) {
    return { action: 'finished', errors: await removeSources(defaultHome, journal, seams.remove ?? removeTree) };
  }
  const { errors, missing } = await rollBack(defaultHome, journal);
  if (missing.length > 0) {
    throw new Error(`Un déplacement du dossier de données a été interrompu et n’a pas pu être annulé : ${missing.join(', ')} ${missing.length > 1 ? 'sont restés' : 'est resté'} dans ${journal.to} (${errors.join(' ; ')}). Rien n’a été supprimé : relance openagent pour réessayer.`);
  }
  return { action: 'rolled-back', errors };
}

/**
 * Moves EVERYTHING in `currentHome` — files and folders (knowledge/, tools/, caches, retention-archive/…) — into
 * `newDir` (created if needed), in two phases recorded in a journal (MOVE_JOURNAL, in `defaultHome`):
 * 1. each entry is placed in `newDir` without removing anything (placeEntry: one rename on the same drive, a copy
 *    checked byte for byte across drives), then the saved paths into the home are rewritten in the new home
 *    (core/home-paths.mts), and the redirect at `defaultHome` is pointed at `newDir`;
 * 2. only then are the sources of the copies removed.
 * Killed in phase 1, the next start undoes it (the redirect still names the old home, which is whole again); killed in
 * phase 2, it finishes the removal (finishInterruptedMove). A new try runs that first too, so the same folder is
 * accepted again.
 *
 * An essential entry (ESSENTIAL_ENTRIES) that cannot be placed stops the move: everything is undone, no redirect, and
 * the error names it. Any other entry that cannot move is listed in `errors`, named, with the reason (a folder held by
 * another program, a new folder chosen inside that entry), and stays in the old home. `moved` counts the top-level
 * entries now in the new home, a folder counting as one. A restart is required, as before.
 *
 * Refused as a whole, before anything moves and before the redirect is written, when `newDir` already holds anything
 * but redirect.json (and the current or default home itself, when `newDir` contains it): pointing the next start at a
 * folder that already holds data would make that copy — possibly a stale folders.json or config.json — the live one.
 */
export async function migrateDataDir(currentHome: string, defaultHome: string, newDir: string, seams: MigrationSeams = {}): Promise<MigrationResult> {
  const place = seams.place ?? placeEntry;
  const remove = seams.remove ?? removeTree;
  const rebase = seams.rebase ?? rebaseSavedPaths;
  if (!isAbsolute(newDir)) throw new Error('Chemin absolu requis');
  // A move cut short before this one (in this folder or another) is finished first: its copies would otherwise make
  // the target look occupied, and its renamed entries be missing from the home moved now.
  await finishInterruptedMove(defaultHome, { remove });
  await mkdir(newDir, { recursive: true });
  const placed: { name: string; how: Placement }[] = [];
  const errors: string[] = [];
  if (!samePath(newDir, currentHome)) {
    await refuseOccupiedTarget(newDir, currentHome, defaultHome);
    let entries: string[] = [];
    // Only a home that does not exist is empty. Any other failure (EPERM, EACCES, ENOTDIR…) stops here, BEFORE the
    // redirect is written: pointing at a new folder that received nothing would make the data look lost.
    try { entries = (await readdir(currentHome)).sort(); }
    catch (error: any) { if (error?.code !== 'ENOENT') throw error; }
    const candidates: string[] = [];
    for (const name of entries) {
      if (POINTER_FILES.includes(name)) continue; // the pointer and the journal never move with the data
      const src = join(currentHome, name);
      if (samePath(src, newDir)) continue; // the new folder, chosen inside the old one
      if (isInside(newDir, src)) {
        if (isEssential(name)) throw new Error(`Le dossier de données n’a pas été déplacé : ${name} contient le nouveau dossier. Choisis un dossier ailleurs : rien n’a changé.`);
        errors.push(`${name} : contient le nouveau dossier, non déplacé`);
        continue;
      }
      candidates.push(name);
    }
    const journal: MoveJournal = { from: currentHome, to: newDir, entries: candidates };
    if (candidates.length > 0) await writeJournal(defaultHome, journal);
    const failedEssential: string[] = [];
    for (const name of candidates) {
      try {
        placed.push({ name, how: await place(join(currentHome, name), join(newDir, name)) });
      } catch (error) {
        const line = `${name} : ${reasonOf(error)}`;
        errors.push(line);
        if (isEssential(name)) failedEssential.push(line);
      }
    }
    if (failedEssential.length > 0) {
      const undone = await rollBack(defaultHome, journal);
      const reasons = failedEssential;
      const tail = undone.missing.length > 0
        ? ` L’annulation n’a pas pu remettre ${undone.missing.join(', ')} en place : relance openagent pour la terminer.`
        : ` Rien n’a changé : tes données sont toujours dans ${currentHome}.`;
      throw new Error(`Le dossier de données n’a pas été déplacé : ${reasons.join(' ; ')}.${tail}`);
    }
    const live = placed.map(entry => entry.name);
    // Before the redirect: the new home is never live with paths into the old one. Should the app die between the two,
    // the next start undoes the move (and rewrites those paths back). Whatever the rewrite throws, the data is in the
    // new home: the redirect below is still written, and the failure listed.
    try { errors.push(...await rebase(currentHome, newDir, live)); }
    catch (error) { errors.push(`chemins enregistrés : ${reasonOf(error)}`); }
    const verified = placed.filter(entry => entry.how === 'copied').map(entry => entry.name);
    if (candidates.length > 0) await writeJournal(defaultHome, { ...journal, verified });
    await new JsonStore().update<Record<string, unknown>>(redirectPath(defaultHome), {}, () => ({ data_dir: newDir }));
    if (candidates.length > 0) errors.push(...await removeSources(defaultHome, { ...journal, verified }, remove));
    return { moved: live.length, errors };
  }
  await new JsonStore().update<Record<string, unknown>>(redirectPath(defaultHome), {}, () => ({ data_dir: newDir }));
  return { moved: 0, errors };
}
