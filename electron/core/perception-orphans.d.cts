// Type declarations for the plain-JS core/perception-orphans.cjs (shared by main.cjs, worker.mjs and
// core/perception-server.mts).
export interface ServerRecord { pid: number; exe: string; startedAt: number }

export const START_TOLERANCE_MS: number;

export function recordServer(file: string, record: ServerRecord): Promise<void>;
export function clearServerRecord(file: string, pid: number): Promise<void>;
export function parseCreationDate(value: unknown): number | null;
export function parseDescribeOutput(stdout: string): { path: string | null; createdAt: number | null } | null;
export function describeProcess(pid: number): Promise<{ path: string | null; createdAt: number | null } | null>;
export function killRecordedServer(
  file: string,
  options?: { describe?: typeof describeProcess; kill?: (pid: number) => Promise<void> },
): Promise<'none' | 'gone' | 'killed' | 'not-ours'>;
export function serverRecordFile(dir: string): string;
export function killRecordedServers(
  dir: string,
  options?: { describe?: typeof describeProcess; kill?: (pid: number) => Promise<void> },
): Promise<{ file: string; result: 'none' | 'gone' | 'killed' | 'not-ours' | 'error' }[]>;
