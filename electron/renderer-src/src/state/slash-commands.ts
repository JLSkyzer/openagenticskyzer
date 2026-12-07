// P-014 idea 62: what the message box does with "/plugin:command arguments". Pure, so it is tested without a window.
import type { PluginCommandView } from '../ipc/bridge';

export const SLASH_MENU_MAX = 8;

/** `/name rest`: the command word (without "/") and what follows it. null when the text is not a slash command. */
export function parseSlash(text: string): { name: string; args: string } | null {
  const match = /^\/([A-Za-z0-9][\w:.-]*)(?:\s+([\s\S]*))?$/.exec(text);
  return match ? { name: match[1].toLowerCase(), args: match[2] ?? '' } : null;
}

/** The commands to suggest while the user is still typing the command word (no space yet): prefix first, then substring. */
export function slashSuggestions(text: string, commands: readonly PluginCommandView[]): PluginCommandView[] {
  if (/\s/.test(text)) return [];
  const parsed = parseSlash(text);
  if (!parsed) return [];
  const starts = commands.filter(command => command.name.startsWith(parsed.name));
  const contains = commands.filter(command => !command.name.startsWith(parsed.name) && command.name.includes(parsed.name));
  return [...starts, ...contains].slice(0, SLASH_MENU_MAX);
}

/** The known command a message names, with its arguments; null when it is not one (the message is then sent as typed). */
export function matchedCommand(text: string, commands: readonly PluginCommandView[]): { command: PluginCommandView; args: string } | null {
  const parsed = parseSlash(text.trim());
  if (!parsed) return null;
  const command = commands.find(candidate => candidate.name === parsed.name);
  return command ? { command, args: parsed.args } : null;
}
