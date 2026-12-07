// Upkeep of the data home (P-010, ideas 41 and 42): the obsolete keys of config.json are removed once, and every start
// records when the automatic purge last ran (maintenance.json) so the settings can show it. Nothing here deletes user
// data: only two keys the app no longer reads, and an app-written diagnostic file of its own.
import { join } from 'node:path';
import { JsonStore, object } from './json-store.mts';

/** Keys the Python app wrote and no code reads any more (`provider` even named an online host that was refused). */
export const OBSOLETE_CONFIG_KEYS: readonly string[] = ['provider', 'use_jina_reader'];
export const MAINTENANCE_FILE = 'maintenance.json';

export interface MaintenanceRecord {
  /** ISO date of the last start-up purge (archive of old histories, turn-log pruning). */
  lastCleanup: string | null;
  /** Projects whose history was archived by that purge, and those whose archiving failed. */
  archived: number;
  failed: number;
  /** Turn-log day files removed by that purge (age or size). */
  logsRemoved: number;
}

const EMPTY: MaintenanceRecord = { lastCleanup: null, archived: 0, failed: 0, logsRemoved: 0 };

/** Removes the obsolete keys from `<home>/config.json`. Returns the keys removed; writes nothing when none is there. */
export async function removeObsoleteSettings(home: string): Promise<string[]> {
  const file = join(home, 'config.json');
  const store = new JsonStore();
  const saved = await store.read<unknown>(file, {});
  object(saved);
  const present = OBSOLETE_CONFIG_KEYS.filter(key => Object.hasOwn(saved, key));
  if (!present.length) return [];
  await store.update<Record<string, unknown>>(file, {}, current => {
    object(current);
    return Object.fromEntries(Object.entries(current).filter(([key]) => !OBSOLETE_CONFIG_KEYS.includes(key)));
  });
  return present;
}

/** The record of the last purge; a missing, unreadable or malformed file reads as "never". */
export async function readMaintenance(home: string): Promise<MaintenanceRecord> {
  try {
    const saved = await new JsonStore().read<unknown>(join(home, MAINTENANCE_FILE), {});
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return { ...EMPTY };
    const raw = saved as Record<string, unknown>;
    const count = (value: unknown) => (Number.isInteger(value) && Number(value) >= 0 ? Number(value) : 0);
    const when = typeof raw.lastCleanup === 'string' && !Number.isNaN(Date.parse(raw.lastCleanup)) ? raw.lastCleanup : null;
    return { lastCleanup: when, archived: count(raw.archived), failed: count(raw.failed), logsRemoved: count(raw.logsRemoved) };
  } catch { return { ...EMPTY }; }
}

export async function recordMaintenance(home: string, record: Omit<MaintenanceRecord, 'lastCleanup'>, now: Date = new Date()): Promise<void> {
  await new JsonStore().update<unknown>(join(home, MAINTENANCE_FILE), {}, () => ({ lastCleanup: now.toISOString(), ...record }), { backup: false });
}
