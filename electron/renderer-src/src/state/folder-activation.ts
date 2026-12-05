// Opening a folder (dialog, history entry, typed path, palette, start-up restore) is an activate_folder round trip.
// Two openings close together must not let the slower answer win: the next message would go to the folder asked
// first. Only the last opening asked applies; and the start-up restore never overrides a folder the user asked for.

export interface FolderActivation {
  /** Opens a folder the user asked for. True once applied, false when a later opening superseded it; rejects with
   * the worker's error only when this opening is still the last one asked (an older failure is moot). */
  open(folder: string): Promise<boolean>;
  /** The start-up restore: does nothing (false) once the user has asked for any folder, else behaves like open. */
  restore(folder: string): Promise<boolean>;
}

export function createFolderActivation<T>(deps: { activate(folder: string): Promise<T>; apply(result: T): void }): FolderActivation {
  let latest = 0;
  let userAsked = false;

  const run = async (folder: string): Promise<boolean> => {
    const id = ++latest;
    let result: T;
    try {
      result = await deps.activate(folder);
    } catch (error) {
      if (id !== latest) return false;
      throw error;
    }
    if (id !== latest) return false;
    deps.apply(result);
    return true;
  };

  return {
    open(folder) {
      userAsked = true;
      return run(folder);
    },
    async restore(folder) {
      if (userAsked) return false;
      return run(folder);
    },
  };
}
