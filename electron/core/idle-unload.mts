// P-002 idea 4: free the model after a while without any turn. A local model holds gigabytes of RAM/VRAM that the
// player's games may need. The caller polls `tick()`; a poll that finds work in progress restarts the countdown, so the
// idle time is counted from the last moment something was seen running (precision: one poll).
export const IDLE_UNLOAD_CHOICES = [0, 5, 15, 30, 60] as const;
export type IdleUnloadMinutes = typeof IDLE_UNLOAD_CHOICES[number];

export interface IdleUnloaderDeps {
  /** Minutes of inactivity before the unload; 0 = never. Read at each tick, so a changed setting applies at once. */
  minutes(): Promise<number>;
  /** A turn, a compaction or a send about to start is in progress. */
  busy(): boolean;
  /** Whether a model is loaded at all (nothing to free otherwise). */
  loaded(): boolean;
  /** Frees the model; the next turn reloads it. */
  unload(): Promise<void>;
  now?(): number;
}

export class IdleUnloader {
  private lastBusy: number;
  private unloading = false;
  private readonly deps: IdleUnloaderDeps;
  constructor(deps: IdleUnloaderDeps) { this.deps = deps; this.lastBusy = (deps.now ?? Date.now)(); }

  /** Returns true when the model was unloaded by this tick. Never throws: a failed unload is retried at the next tick. */
  async tick(): Promise<boolean> {
    const now = (this.deps.now ?? Date.now)();
    if (this.deps.busy() || this.unloading) { this.lastBusy = now; return false; }
    const minutes = await this.deps.minutes();
    if (!(minutes > 0) || !this.deps.loaded()) return false;
    if (now - this.lastBusy < minutes * 60_000) return false;
    this.unloading = true;
    try {
      await this.deps.unload();
      this.lastBusy = (this.deps.now ?? Date.now)();
      return true;
    } catch {
      return false;
    } finally {
      this.unloading = false;
    }
  }
}
