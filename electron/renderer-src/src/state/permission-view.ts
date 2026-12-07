// What the permission banner shows of a call waiting for the user's decision. Approving what cannot be read is not
// consent: a shell command is shown in full (its own block), a path or an address in full on its own line, and every
// argument, uncut, in a detail the user can unfold. Only the one-line summary is short.

export const SUMMARY_MAX = 60;

// The arguments that name what the call touches: a file or folder, or an address.
const TARGET_ARGUMENTS = ['path', 'file_path', 'source', 'destination', 'from', 'to', 'url', 'uri'] as const;

export interface PermissionView {
  // The shell command, for a shell call; null otherwise.
  command: string | null;
  // The paths and addresses, each in full.
  targets: Array<{ name: string; value: string }>;
  // The arguments as one line, cut to SUMMARY_MAX characters.
  summary: string;
  truncated: boolean;
  // Every argument, uncut and indented.
  detail: string;
}

export function permissionView(pending: { tool: string; category?: string; arguments: Record<string, unknown> }): PermissionView {
  const args = pending.arguments ?? {};
  // The project's hooks (worker.mjs): every command it would run, in full, in the same block as a shell command.
  const hookLines = pending.tool === 'crochets-du-projet' && Array.isArray(args.commandes) ? args.commandes.filter(c => typeof c === 'string') : null;
  const command = hookLines ? `Ce projet veut lancer ces commandes avant ses outils :\n${hookLines.join('\n')}`
    : pending.category === 'shell' && typeof args.command === 'string' ? args.command : null;
  const targets: PermissionView['targets'] = [];
  for (const name of TARGET_ARGUMENTS) {
    const value = args[name];
    if (typeof value === 'string' && value.trim()) targets.push({ name, value });
  }
  const line = JSON.stringify(args) ?? '';
  const truncated = line.length > SUMMARY_MAX;
  return {
    command,
    targets,
    summary: truncated ? `${line.slice(0, SUMMARY_MAX)}…` : line,
    truncated,
    detail: JSON.stringify(args, null, 2) ?? '',
  };
}
