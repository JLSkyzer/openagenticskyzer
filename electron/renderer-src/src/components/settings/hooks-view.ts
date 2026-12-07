import type { HooksFileStatus } from '../../ipc/bridge';

// What Réglages › Permissions says of each hooks file (core/hooks.mts): its origin, its state, in French.
export interface HooksFileView { title: string; state: 'ok' | 'pending' | 'invalid'; stateLabel: string; hooks: HooksFileStatus['hooks'] }

export function hooksFileView(file: HooksFileStatus): HooksFileView {
  const title = file.scope === 'global' ? 'Crochets globaux' : 'Crochets de ce projet';
  if (file.error) return { title, state: 'invalid', stateLabel: `Fichier refusé : ${file.error}. Aucune de ses commandes ne tourne.`, hooks: [] };
  if (file.scope === 'projet' && !file.approved) {
    return { title, state: 'pending', stateLabel: 'Pas encore accepté : l’app te montrera ces commandes au premier outil utilisé, et ne les lance qu’après ton accord.', hooks: file.hooks };
  }
  return { title, state: 'ok', stateLabel: file.hooks.length ? 'Actif' : 'Aucun crochet', hooks: file.hooks };
}

export function hooksEmptyText(files: readonly HooksFileStatus[]): string | null {
  return files.length ? null : 'Aucun fichier de crochets. Crée hooks.json dans le dossier de données (global) ou .openagent/hooks.json dans un projet.';
}
