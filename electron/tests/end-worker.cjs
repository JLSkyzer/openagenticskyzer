// For the window tests (run with Electron): ends the real worker.mjs the way main.cjs quits. Worker.terminate()
// during a native call (an estimate reading a .gguf, the Llama's creation) crashes the whole process (0xC0000409, the
// 2026-10-24 lesson); the shutdown op waits for those calls, then the worker exits itself. Same steps as
// local-model-visual.cjs::endWorker: 60 s for the worker to end by itself, then terminate() for at most 5 s. Resolves
// null once the thread is gone, or what it was still waiting for (its last 'quit-wait' report).
const { withTimeout } = require('./capture-helper.cjs');

async function endWorker(worker) {
  if (!worker || worker.threadId === -1) return null;
  let timer;
  let last = null;
  const onReport = message => { if (message?.type === 'quit-wait') last = { at: Date.now(), ...message }; };
  worker.on('message', onReport);
  const exited = new Promise(resolve => worker.once('exit', () => resolve('exited')));
  worker.postMessage({ op: 'shutdown', id: 'test-shutdown' });
  const outcome = await Promise.race([exited, new Promise(resolve => { timer = setTimeout(() => resolve('timeout'), 60000); })]);
  clearTimeout(timer);
  worker.off('message', onReport);
  if (outcome === 'exited') return null;
  const detail = last
    ? `last report ${Math.round((Date.now() - last.at) / 1000)} s ago, phase « ${last.phase} », waiting for: ${last.waiting.join(', ') || 'nothing tracked'}`
    : 'no report at all since the shutdown op: its thread is blocked in a synchronous native call';
  process.stderr.write(`note: the worker did not end within 60 s of shutdown (${detail}): terminate() for at most 5 s\n`);
  await withTimeout(worker.terminate(), 5000, 'Worker.terminate()').catch(error => process.stderr.write(`note: ${error.message}\n`));
  return detail;
}

module.exports = { endWorker };
