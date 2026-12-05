// What the settings dialog's footer does with its two drafts: the global one and the active folder's
// (« Dossier » tab). Kept apart from React so the rules are tested by node:test.

/** One draft as the footer sees it: whether it holds unsaved edits, and a save that resolves to an error text or null. */
export interface SavePart {
  dirty: boolean;
  save(): Promise<string | null>;
}

export interface SaveOutcome {
  status: string | null;
  error: string | null;
}

export const GLOBAL_SAVED = 'Paramètres sauvegardés.';
export const BOTH_SAVED = 'Paramètres sauvegardés, dossier compris.';
export const FOLDER_SAVED = 'Paramètres dossier sauvegardés.';

/**
 * « Enregistrer » at the bottom of the dialog: the global draft is always saved (as before, a save with nothing
 * changed still confirms), the folder draft too when it holds edits. Both are tried even when the first fails,
 * and the outcome names what was saved and what was not.
 */
export async function saveSettingsParts(global: SavePart, folder: SavePart | null): Promise<SaveOutcome> {
  const globalError = await global.save();
  const folderTried = folder !== null && folder.dirty;
  const folderError = folderTried ? await folder.save() : null;

  const errors: string[] = [];
  if (globalError !== null) errors.push(globalError);
  if (folderError !== null) errors.push(`Dossier : ${folderError}`);

  let status: string | null = null;
  if (globalError === null) status = folderTried && folderError === null ? BOTH_SAVED : GLOBAL_SAVED;
  else if (folderTried && folderError === null) status = FOLDER_SAVED;
  return { status, error: errors.length > 0 ? errors.join(' — ') : null };
}

/** Fermer or Échap: straight away when nothing is pending, else the dialog asks first. */
export function closeNeedsConfirm(parts: ReadonlyArray<{ dirty: boolean } | null>): boolean {
  return parts.some(part => part !== null && part.dirty);
}
