// The body of the indexing thread (core/index-runner.mts starts it): embeds a folder's files in a thread of its own, so
// the engine's worker keeps answering the window while the model runs. Messages out: {type:'progress',current,total},
// {type:'done'} or {type:'error',message}. Message in: {type:'abort'}. An abort never kills the thread in the middle of an
// ONNX run (a native addon: that crashes the process); it stops the loop and lets the run in flight end.
import { parentPort, workerData } from 'node:worker_threads';
import { indexFolder } from './semantic-index.mts';
import { setModelsDir, setEmbeddingThreads, setEmbeddingGpu, stopEmbeddings, embeddingsIdle } from './embeddings.mts';

const abort = new AbortController();
parentPort!.on('message', (message: any) => {
  if (message?.type === 'abort') { abort.abort(); stopEmbeddings(); }
});
setModelsDir(workerData.modelsDir);
setEmbeddingThreads(workerData.threads);
setEmbeddingGpu(workerData.gpuDir ?? null);
try {
  await indexFolder(workerData.folder, workerData.home, (current: number, total: number) => parentPort!.postMessage({ type: 'progress', current, total }), workerData.ignoredPatterns, abort.signal);
  await embeddingsIdle();
  parentPort!.postMessage({ type: 'done' });
} catch (error) {
  await embeddingsIdle();
  parentPort!.postMessage({ type: 'error', aborted: abort.signal.aborted, message: error instanceof Error ? error.message : 'Erreur interne' });
}
process.exit(0);
