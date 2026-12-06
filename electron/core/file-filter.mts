import { posix } from 'node:path';

// The file tools' filter, shared (2026-10-05): the semantic index applies exactly what the file tools' searches apply,
// so a file the model cannot find with grep_codebase cannot reach it through semantic_search either. Moved here from
// core/workspace.mts unchanged — never copied. isSensitiveFile (added the same day) is the one test of a path against
// SENSITIVE_FILE: the searches, the index and the content tools of core/workspace.mts all go through it.

/** Key material, by file name: never listed by a search (glob_files, grep_codebase) nor indexed, and its content is
 * refused by the four content tools (read_file, view_file, grep_file, edit_file — checked on the typed name and on
 * the name on disk). list_dir still names it. */
export const SENSITIVE_FILE = /^id_(rsa|dsa|ecdsa|ed25519)$|\.(pem|key|p12|pfx)$|^(credentials|secrets)\.json$/i;

/** True when the file name of `path` (relative or absolute, either separator) is key material (SENSITIVE_FILE). The
 * file tools that open a file's content (read_file, view_file, grep_file, edit_file) refuse it; list_dir still names it. */
export function isSensitiveFile(path: string): boolean {
  return SENSITIVE_FILE.test(posix.basename(path.replace(/\\/g, '/')));
}

/** A file directly inside `<project>/.openagent/attachments/` (a project-relative path, forward slashes). */
const ATTACHMENT_FILE = /^\.openagent\/attachments\/[^/]+$/i;

/**
 * A matcher for a project-relative path (either separator): true for `.env*`, `.git` and `.openagent` at any depth, and
 * for a match of the project's `ignored_patterns` (comma-separated globs; a pattern without « / » matches a name at any
 * depth, `dir/` covers everything under it). Every file tool refuses such a path.
 */
export function protectedPathMatcher(ignoredPatterns: string): (rel: string) => boolean {
  const ignored = ignoredPatterns.split(',').map(v => v.trim().replace(/\\/g, '/').replace(/\/+$/, '')).filter(Boolean);
  return (rel: string) => {
    const normalized = rel.replace(/\\/g, '/');
    // The one door left in .openagent: the user's own attachments, saved there for the model (core/attachment-files.mts).
    const attachment = ATTACHMENT_FILE.test(normalized);
    const segments = (attachment ? normalized.split('/').slice(2) : normalized.split('/'));
    if (segments.some(s => /^\.env(?:\.|$)/i.test(s) || ['.git', '.openagent'].includes(s.toLowerCase()))) return true;
    return ignored.some(pattern => posix.matchesGlob(normalized, pattern) || posix.matchesGlob(normalized, pattern + '/**') ||
      (!pattern.includes('/') && segments.some(s => posix.matchesGlob(s, pattern))));
  };
}

/** What a search never shows the model: a protected or ignored path, or key material by name. Applied by the
 * semantic index when it indexes and again when semantic_search reads (core/semantic-index.mts). */
export function searchExclusion(ignoredPatterns: string): (rel: string) => boolean {
  const blocked = protectedPathMatcher(ignoredPatterns);
  // Searches and the index never show .openagent, attachments included (they are opened by name through send_file).
  return (rel: string) => blocked(rel) || isSensitiveFile(rel) || rel.replace(/\\/g, '/').split('/').some(s => s.toLowerCase() === '.openagent');
}
