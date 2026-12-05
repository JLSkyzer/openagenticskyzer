import { rename } from 'node:fs/promises';

// The waits between tries (5 tries, about 2 s in all): an antivirus often holds fresh files a moment.
const RENAME_DELAYS_MS = [150, 300, 600, 950];

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * rename(from, to), retried on EPERM, EACCES and EBUSY with growing waits (about 2 s in all): Windows refuses to
 * rename a folder while a file in it is open (an antivirus scan of freshly written DLLs), or over a file another
 * handle holds (a settings read in flight). The last error is rethrown unchanged.
 */
export async function renameWithRetry(from: string, to: string, delaysMs: readonly number[] = RENAME_DELAYS_MS): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code;
      if ((code !== 'EPERM' && code !== 'EACCES' && code !== 'EBUSY') || attempt >= delaysMs.length) throw error;
      await sleep(delaysMs[attempt]);
    }
  }
}
