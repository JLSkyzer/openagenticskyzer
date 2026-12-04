// A message the worker refused to start (review finding I1): the input box was emptied when it left, so its text and
// files must come back — in the folder it was typed in, never over what the user typed since. Pure, so the unit tests
// load it with Node itself.
import type { Attachment } from '../ipc/bridge';

export interface Unsent { text: string; attachments: Attachment[] }

/** What the box holds once `unsent` comes back into it: alone in a box with no text, else first, then a blank line and
 * what was typed since. Its files come before the ones added since. Nothing already there is dropped. */
export function withUnsent(current: Unsent, unsent: Unsent): Unsent {
  return {
    text: current.text.trim() ? `${unsent.text}\n\n${current.text}` : unsent.text,
    attachments: [...unsent.attachments, ...current.attachments],
  };
}

/** The refused messages waiting for their folder to be on screen, and the refusal not shown yet of a folder that was
 * left before the answer came. A second refusal in the same folder joins the first (oldest first). */
export class UnsentMessages {
  private readonly messages = new Map<string, Unsent>();
  private readonly errors = new Map<string, string>();

  /** `error`: only for a folder no longer on screen; one on screen shows its refusal at once. */
  refused(folder: string, message: Unsent, error?: string): void {
    const earlier = this.messages.get(folder);
    this.messages.set(folder, earlier ? withUnsent(message, earlier) : message);
    if (error !== undefined) this.errors.set(folder, error);
  }

  /** The refused message of `folder`, handed back once. */
  take(folder: string): Unsent | null {
    const message = this.messages.get(folder) ?? null;
    this.messages.delete(folder);
    return message;
  }

  /** The refusal of `folder` still to show, once. */
  takeError(folder: string): string | null {
    const error = this.errors.get(folder) ?? null;
    this.errors.delete(folder);
    return error;
  }
}
