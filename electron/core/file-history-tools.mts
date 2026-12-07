// `undo_edit`: puts back the file as it was before the agent's last edit_file (core/file-history.mts). Beside the built-in
// set pinned by tool-contracts.test.mts, like send_file. It writes, so it is a `write` tool: the permission gate asks first.
import { realpath } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import type { AgentTool } from './agent.mts';
import { FolderAccess } from './folder-access.mts';
import { undoLast, type UndoResult } from './file-history.mts';
import { projectPathGuard } from './path-guard.mts';
import { defineTool } from './tool-kit.mts';

const REFUSALS: Record<string, string> = {
  'no-history': 'Aucune modification à annuler (l’historique est vide ou plafonné).',
  'changed-since': 'Le fichier a été modifié depuis : l’annuler écraserait ce travail. Rien n’a été changé.',
  'missing-backup': 'La copie de l’ancienne version a disparu : annulation impossible.',
  'unreadable': 'Le fichier ne peut pas être lu ou son chemin n’est plus accepté : annulation impossible.',
};

/** The sentence an undo result is told in, to the model and to the user. */
export function undoMessage(result: UndoResult): string {
  return 'restored' in result ? `✓ « ${result.restored} » est revenu à sa version d’avant la dernière modification.` : REFUSALS[result.refused];
}

export function undoTools(folder: string, dataHome: string, ignoredPatterns: string): AgentTool[] {
  return [
    defineTool({
      name: 'undo_edit',
      description: 'Annuler le dernier edit_file.',
      category: 'write',
      properties: { path: { type: 'string', maxLength: 4096 } },
      required: [],
      execute: async args => {
        if (!isAbsolute(folder)) throw new Error('Dossier projet absolu requis');
        const root = await realpath(folder);
        const access = await new FolderAccess(dataHome).effective(folder).catch(() => ({ folders: [] as string[], bypass: null }));
        const { safePath } = projectPathGuard(root, ignoredPatterns, access.folders, access.bypass);
        const path = typeof args.path === 'string' && args.path ? args.path : undefined;
        return undoMessage(await undoLast(root, relative => safePath(relative), path));
      },
    }),
  ];
}
