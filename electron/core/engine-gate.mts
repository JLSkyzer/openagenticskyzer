// The engine's reservation: generations (and the loads they cause) hold it shared, so turns in several folders on
// the same model still run together; a model swap (perception: free the card for a small model, then let the chat
// model reload) holds it exclusive, after every generation has ended and before any other may start.
// Rules: an exclusive waits until every shared holder has released; once an exclusive waits or holds, a new shared
// request waits behind it (the swap is never starved); exclusives pass one at a time, in call order. A stopped
// requester rejects at once with `signal.reason` and leaves no trace. A `Release` is idempotent.
// Never request the gate again from a call chain that already holds it: a shared holder asking for shared again
// while an exclusive waits would wait behind that exclusive, which waits for the holder — a deadlock.
import { untilAborted } from './abortable.mts';

export type Release = () => void;

interface Waiter {
  kind: 'shared' | 'exclusive';
  grant: () => void;
}

export class EngineGate {
  #shared = 0;
  #exclusive = false;
  readonly #queue: Waiter[] = [];

  acquireShared(signal?: AbortSignal): Promise<Release> {
    return this.#acquire('shared', signal);
  }

  acquireExclusive(signal?: AbortSignal): Promise<Release> {
    return this.#acquire('exclusive', signal);
  }

  /** `run` while holding the gate shared; released when `run` settles, whichever way. `signal` stops the wait only:
   * once `run` started, it is `run`'s own business to honour the stop. */
  async shared<T>(run: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const release = await this.acquireShared(signal);
    try {
      return await run();
    } finally {
      release();
    }
  }

  state(): { shared: number; exclusive: 'none' | 'waiting' | 'held' } {
    const exclusive = this.#exclusive ? 'held' : this.#queue.some(w => w.kind === 'exclusive') ? 'waiting' : 'none';
    return { shared: this.#shared, exclusive };
  }

  #acquire(kind: Waiter['kind'], signal?: AbortSignal): Promise<Release> {
    if (signal?.aborted) return Promise.reject(signal.reason);
    return new Promise<Release>((resolve, reject) => {
      const onAbort = () => {
        const index = this.#queue.indexOf(waiter);
        if (index < 0) return;
        this.#queue.splice(index, 1);
        reject(signal!.reason);
        // A stopped exclusive may have been all that held the shared requests behind it.
        this.#pump();
      };
      const waiter: Waiter = {
        kind,
        grant: () => {
          signal?.removeEventListener('abort', onAbort);
          if (kind === 'shared') this.#shared += 1;
          else this.#exclusive = true;
          resolve(this.#releaser(kind));
        },
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.#queue.push(waiter);
      this.#pump();
    });
  }

  #releaser(kind: Waiter['kind']): Release {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (kind === 'shared') this.#shared -= 1;
      else this.#exclusive = false;
      this.#pump();
    };
  }

  /** Grants from the head of the queue, in order, as long as the head may pass. */
  #pump(): void {
    while (this.#queue.length > 0 && !this.#exclusive) {
      const head = this.#queue[0];
      if (head.kind === 'exclusive' && this.#shared > 0) return;
      this.#queue.shift();
      head.grant();
    }
  }
}

/** Frees the engine for another model: takes `gate` exclusive, waits for every generation still unwinding (`idle`),
 * then unloads (`dispose`), and hands back the exclusive's `Release`; nothing may load or generate until it is called.
 * A failure or a stop during `idle`/`dispose` gives the exclusive back before rejecting. */
export async function holdEngineFreed(deps: { gate: EngineGate; idle(): Promise<void>; dispose(): Promise<void> }, signal?: AbortSignal): Promise<Release> {
  const release = await deps.gate.acquireExclusive(signal);
  try {
    await untilAborted(deps.idle(), signal);
    signal?.throwIfAborted();
    await untilAborted(deps.dispose(), signal);
    return release;
  } catch (error) {
    release();
    throw error;
  }
}
