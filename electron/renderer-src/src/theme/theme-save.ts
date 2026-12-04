// A theme or accent change: shown at once, then saved. A refused save (the worker refuses writes after a data-folder
// move until the restart) puts back the last value that was saved — not the one before this step, so several refused
// steps of the accent picker all end on it — and returns the worker's reason, cleaned, for the page to show. Never
// throws. Pure: tested from electron/tests (theme-save.test.mts).
import { cleanIpcError } from '../ipc/errors.ts';

export interface AppearanceSave<T> {
  apply(value: T): void;
  save(value: T): Promise<unknown>;
  /** The last value the worker accepted (or read at start). */
  saved(): T;
  onSaved(value: T): void;
}

export async function applyAndSave<T>(next: T, options: AppearanceSave<T>): Promise<string | null> {
  options.apply(next);
  try {
    await options.save(next);
    options.onSaved(next);
    return null;
  } catch (error) {
    options.apply(options.saved());
    return cleanIpcError(error);
  }
}
