// P-014 idea 59: Claude's tool names and what they are in openagent. Used to read a plugin hook's `matcher`.
// A name with no equivalent maps to nothing: such a hook is listed as not applicable, never guessed.
export const CLAUDE_TO_OPENAGENT: Record<string, string[]> = {
  Read: ['read_file'],
  Write: ['create_file'],
  Edit: ['edit_file'],
  MultiEdit: ['edit_file'],
  Bash: ['run_command'],
  PowerShell: ['run_command'],
  Glob: ['glob_files'],
  Grep: ['grep_file', 'grep_codebase'],
  WebFetch: ['fetch_url'],
  WebSearch: ['internet_search'],
};

/** The openagent tools a Claude matcher (`Edit|Write`, `.*`, empty) selects among `available`. `*` means every tool. */
export function matchTools(matcher: string | undefined, available: readonly string[]): string[] {
  const text = (matcher ?? '').trim();
  if (text === '' || text === '*' || text === '.*') return [...available];
  let pattern: RegExp;
  try { pattern = new RegExp(`^(?:${text})$`); } catch { return []; }
  const found = new Set<string>();
  for (const [claude, mapped] of Object.entries(CLAUDE_TO_OPENAGENT)) {
    if (!pattern.test(claude)) continue;
    for (const name of mapped) if (available.includes(name)) found.add(name);
  }
  // A matcher may already use openagent's own names.
  for (const name of available) if (pattern.test(name)) found.add(name);
  return [...found];
}
