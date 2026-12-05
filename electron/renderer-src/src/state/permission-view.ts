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
  const command = pending.category === 'shell' && typeof args.command === 'string' ? args.command : null;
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
