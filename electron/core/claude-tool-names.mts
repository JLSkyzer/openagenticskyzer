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
  Skill: ['use_skill'],
  AskUserQuestion: ['ask_questions'],
  TodoWrite: ['todo_write'],
  Task: ['run_agent'],
  Agent: ['run_agent'],
};

const NAME_ALT = Object.keys(CLAUDE_TO_OPENAGENT).join('|');
const BACKTICKED = new RegExp('`(' + NAME_ALT + ')(\\([^`)]*\\))?`', 'g');
const TOOLS_HEADER = /^([ \t]*(?:allowed-tools|tools)[ \t]*:[ \t]*)(.*)$/gm;
const BARE_NAME = new RegExp('\\b(' + NAME_ALT + ')\\b', 'g');

/** Replace Claude's tool names by openagent's in a skill, command or agent document. Only unambiguous places change:
 * a name between backticks (`Read`, `Bash(git:*)`) and the values of `tools:` / `allowed-tools:` header lines. Plain prose
 * (« Read the file ») is left alone. A name with no equivalent (TodoWrite, Task) is left as it is. */
export function translateToolNames(text: string): string {
  const first = (claude: string) => CLAUDE_TO_OPENAGENT[claude]?.[0] ?? claude;
  return text
    .replace(BACKTICKED, (_m, name: string, args?: string) => '`' + first(name) + (args ?? '') + '`')
    .replace(TOOLS_HEADER, (_m, head: string, value: string) => {
      const mapped = value.replace(BARE_NAME, (name: string) => (CLAUDE_TO_OPENAGENT[name] ?? [name]).join(', '));
      const seen = new Set<string>();
      const parts = mapped.split(/\s*,\s*/).filter(part => part !== '' && !seen.has(part) && seen.add(part));
      return head + parts.join(', ');
    });
}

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
