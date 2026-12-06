import { cpus } from 'node:os';
import { Worker } from 'node:worker_threads';

/** ONNX threads for the indexing: half of the processor (a live, a game, the app itself keep the rest). */
export function indexThreads(cores = cpus().length): number {
  return Math.max(2, Math.floor(cores / 2));
}

export interface IndexJob { folder: string; home: string; ignoredPatterns: string; modelsDir: string; threads?: number; /** The fp32 model folder when the graphics card is asked for (core/embeddings-gpu.mts). */ gpuDir?: string | null }

/**
 * Indexes `job.folder` (semantic-index.mts) in a thread of its own. Resolves when done, rejects with the thread's error;
 * on `signal` abort the thread is asked to stop and ends by itself (never terminated: an ONNX run in flight would crash).
 */
export function runIndexThread(job: IndexJob, onProgress: (current: number, total: number) => void, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const thread = new Worker(new URL('./index-thread.mts', import.meta.url), { workerData: { ...job, threads: job.threads ?? (job.gpuDir ? 2 : indexThreads()), gpuDir: job.gpuDir ?? null } });
    let settled = false;
    const finish = (error?: Error) => { if (settled) return; settled = true; signal?.removeEventListener('abort', stop); error ? reject(error) : resolve(); };
    const stop = () => thread.postMessage({ type: 'abort' });
    if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
    thread.on('message', (message: any) => {
      if (message.type === 'progress') onProgress(message.current, message.total);
      else if (message.type === 'done') finish();
      else if (message.type === 'error') finish(new Error(message.message));
    });
    thread.on('error', error => finish(error as Error));
    thread.on('exit', code => finish(new Error(`Fil d’indexation arrêté (code ${code})`)));
  });
}
