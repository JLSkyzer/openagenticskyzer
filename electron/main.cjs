const { app, BrowserWindow, ipcMain, shell, dialog, session, protocol, Notification, Tray, Menu, nativeImage } = require('electron');
const path = require('node:path');
const { homedir } = require('node:os');
const { writeFileSync, readFileSync, existsSync } = require('node:fs');
const { mkdir } = require('node:fs/promises');
const { Worker } = require('node:worker_threads');
const artifactProtocol = require('./artifact-protocol.cjs');
const mediaProtocol = require('./media-protocol.cjs');
const { buildDiamondIconPng, trayMenuTemplate } = require('./tray-icon.cjs');
const { createUpdater, createInstallNow, canInstallNow, NOT_READY } = require('./updater.cjs');
const { appendUpdateLog, noteInstalledVersion } = require('./core/update-log.cjs');
const { installProcessGuards } = require('./core/process-guard.cjs');
const { resolveHomes } = require('./core/data-home.cjs');
const { realLogDir } = require('./core/log-dir.cjs');
const { killRecordedServers } = require('./core/perception-orphans.cjs');
const anthropicKey = require('./core/anthropic-key.cjs');
const cloudKeys = require('./core/cloud-keys.cjs');
const hfTokenVault = require('./core/hf-token-vault.cjs');
const { safeStorage } = require('electron');
const { handleImageConvert, convertWebpToPng, closeImageConversions, ConvertError } = require('./image-convert.cjs');

// What "artifact-put" (below) fills and the oa-artifact: protocol serves — see artifact-protocol.cjs.
const artifacts = artifactProtocol.createArtifactStore();
// What "media-url" fills and the oa-media: protocol serves — see media-protocol.cjs.
const mediaFiles = mediaProtocol.createMediaStore();

let mainWindow;
let tray;
let backend;
let updater;
let installUpdateNow;
// The data home resolved by prepareDataHome at startup (both processes resolve it only then): « Ouvrir le dossier des
// journaux » opens its logs/turns.
let startupDataHome;
// Set by 'before-quit' (see the app lifecycle below) and by a Windows session end: from then on, closing the window
// really closes it.
let appQuitting = false;
const pending = new Map();
const allowed = new Set(['global-settings','project-settings','save-global-settings','save-project-settings','list-branches','messages','save-messages','fork','list_folders','activate_folder','settings','save_settings','send','stop','permission-decision','question-answer','folder-access-get','folder-access-set','clear-history','remove-folder','reset-global-settings','compact','list-prompts','read-project-memory','export-conversation','gguf-list','gguf-add','gguf-remove','model-status','hardware-info','estimate-model','estimate-cancel','index-gpu-status','index-gpu-install','index-gpu-remove','cuda-pack-status','cuda-pack-install','cuda-pack-cancel','cuda-pack-uninstall','git-status','test-hf-token','migrate-data-dir','init-project','mcp-list','mcp-add','mcp-add-remote','mcp-remove','index-status','knowledge-list','knowledge-add','knowledge-remove','plugin-list','project-trust','trust-project','catalogue-list','catalogue-variants','catalogue-install','catalogue-cancel','catalogue-downloads','project-model-get','project-model-set','folder-runs','perception-status','perception-runtime-install','perception-runtime-cancel','perception-runtime-uninstall','media-runtime-install','media-runtime-cancel','media-runtime-uninstall','cloud-test','perception-model-download','perception-model-cancel','perception-model-remove','perception-project-set','anthropic-models','chat-choice-get','chat-choice-set','read-sent-file','transcribe-mic','hooks-status', 'skills-sync', 'claude-plugins-list','plugin-commands-list','plugin-command-expand', 'claude-plugins-sync', 'claude-plugins-mcp', 'claude-plugins-mcp-add', 'claude-files-sync', 'claude-transcripts-backup', 'claude-transcripts-list', 'claude-import-plan', 'claude-import-mcp', 'maintenance-status','performance-summary']);

// Exactly the pattern core/export.mts::exportFilename generates — never a filename supplied as-is
// by the renderer. Constrains what "open-export" (below) is allowed to open, whatever the folder.
const EXPORT_FILENAME = /^conversation_\d{8}_\d{6}\.(md|html|json)$/;
const isExportFilename = name => typeof name === 'string' && EXPORT_FILENAME.test(name);
// The exports this session's worker wrote (folder + filename, as the page asked for them). "open-export" opens only
// those: the folder comes from the page, so a name matching the pattern is not enough to open a file elsewhere.
const writtenExports = new Set();
const exportKey = (folder, filename) => path.resolve(folder, filename).toLowerCase();
const rememberExport = (folder, filename) => {
  if (typeof folder === 'string' && path.isAbsolute(folder) && isExportFilename(filename)) writtenExports.add(exportKey(folder, filename));
};
const wasExported = (folder, filename) => writtenExports.has(exportKey(folder, filename));

// The worker reads the active model itself (core/active-model.mts): main.cjs forwards every allowed op as the
// page sent it, and folds nothing into a payload.
const isBackendOp = op => allowed.has(op);

/**
 * Content-Security-Policy for the renderer. Strict in a packaged build (no eval, and no remote origin at all: the page
 * makes no request of its own — the model and the web tools run in the worker). Relaxed ONLY for the Vite dev server (HMR needs
 * 'unsafe-eval' and a ws:// connection) — and only when the app is NOT packaged, so a
 * packaged build can never end up with the relaxed policy regardless of stray env vars.
 */
function buildCsp(isPackaged) {
  const scriptSrc = isPackaged ? "'self'" : "'self' 'unsafe-eval'";
  const connectSrc = isPackaged ? "'self'" : "'self' ws://localhost:5173 http://localhost:5173";
  // frame-src: only the artifact preview may be framed (its own document carries its own, stricter policy).
  return `default-src 'self'; script-src ${scriptSrc}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src data: ${mediaProtocol.SCHEME}:; connect-src ${connectSrc}; frame-src ${artifactProtocol.SCHEME}:; object-src 'none'`;
}

/**
 * Where the renderer loads from: the Vite dev server only when explicitly requested via
 * OPENAGENT_RENDERER_DEV and the app is not packaged; the built output otherwise. A
 * packaged app can never load from the dev server, whatever the env var says.
 */
function chooseLoadTarget({ isPackaged, devFlag }) {
  if (!isPackaged && devFlag === '1') return { mode: 'url', target: 'http://localhost:5173' };
  return { mode: 'file', target: path.join(__dirname, 'renderer-dist', 'index.html') };
}

/**
 * Permissions of a session. By default Electron grants every request (camera, location, notifications…): here only the
 * microphone — audio alone, never the camera — is granted, and only to the app's own page (`appOrigin`: the built page's
 * folder URL, or the dev server's origin). Anything else, and any other page, is refused.
 */
function installPermissionHandlers(sess, appOrigin) {
  const home = new URL(appOrigin);
  const fromApp = url => {
    try {
      const asked = new URL(url);
      // The built page is a local file (its origin is opaque): any file: page is the app's, as navigation is blocked.
      return home.protocol === 'file:' ? asked.protocol === 'file:' : asked.origin === home.origin;
    } catch { return false; }
  };
  const audioOnly = types => Array.isArray(types) && types.length === 1 && types[0] === 'audio';
  sess.setPermissionRequestHandler((_contents, permission, callback, details) => {
    // `fullscreen`: the full-screen button of a video player in the chat, for the app's own page only.
    if (permission === 'fullscreen') return callback(fromApp(details && details.requestingUrl));
    callback(permission === 'media' && audioOnly(details && details.mediaTypes) && fromApp(details && details.requestingUrl));
  });
  sess.setPermissionCheckHandler((_contents, permission, requestingOrigin, details) => {
    if (permission === 'fullscreen') return fromApp(requestingOrigin);
    if (permission !== 'media') return false;
    const type = details && details.mediaType;
    return type === 'audio' && fromApp(requestingOrigin);
  });
}

function appOriginFor(isPackaged, devFlag) {
  const target = chooseLoadTarget({ isPackaged, devFlag });
  if (target.mode === 'url') return target.target;
  return require('node:url').pathToFileURL(path.dirname(target.target)).href;
}

function installCsp() {
  installPermissionHandlers(session.defaultSession, appOriginFor(app.isPackaged, process.env.OPENAGENT_RENDERER_DEV));
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    // An artifact document keeps the policy its own protocol handler set: overwriting it with the app's would
    // silently kill the inline script of an HTML preview (and is the one place a looser rule is intended).
    if (details.url.startsWith(`${artifactProtocol.SCHEME}:`)) { callback({}); return; }
    callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [buildCsp(app.isPackaged)] } });
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 680,
    backgroundColor: '#090c12',
    title: 'openagent',
    webPreferences: {
      // The chat keeps following the agent's work while the window is behind another one or minimized (timers and
      // rendering are not throttled): otherwise it is found stopped above the bottom when the user comes back.
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  const target = chooseLoadTarget({ isPackaged: app.isPackaged, devFlag: process.env.OPENAGENT_RENDERER_DEV });
  if (target.mode === 'url') mainWindow.loadURL(target.target); else mainWindow.loadFile(target.target);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', event => event.preventDefault());
  // The cross hides the window instead of quitting, as the NiceGUI app did: the app, its worker (a running turn goes
  // on) and the tray icon keep running. Only a real quit closes it — the tray's « Quitter » (app.quit), « Redémarrer
  // maintenant » (electron-updater's quitAndInstall calls app.quit; after a data-folder migration, restartApp below)
  // and CDP Browser.close (Electron's Browser::Quit) all emit 'before-quit' first, which sets appQuitting. A Windows session end never emits 'close' (Electron emits
  // 'session-end', then ends the process itself); the flag is set there too, so nothing could ever hold it back.
  const win = mainWindow;
  win.on('session-end', () => { appQuitting = true; });
  win.on('close', event => {
    if (appQuitting) return;
    event.preventDefault();
    win.hide();
  });
}

function showMainWindow() {
  // Quitting: the window is hidden for good, even while the worker finishes (a relaunch lands here).
  if (appQuitting || !mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

// The system-tray icon. The window's cross only hides the window (createWindow): the app, its worker and this icon
// keep running, like the previous NiceGUI app's pystray-based tray. « Ouvrir openagent » or a click on the icon
// shows the window again; « Quitter » is the real quit. Kept alive on the module-level `tray` variable — Electron
// garbage-collects (and silently hides) a Tray with no other reference.
function createTray() {
  tray = new Tray(nativeImage.createFromBuffer(buildDiamondIconPng(32)));
  tray.setToolTip('◈ openagent');
  tray.setContextMenu(Menu.buildFromTemplate(trayMenuTemplate({ open: showMainWindow, quit: () => app.quit() })));
  tray.on('click', showMainWindow);
}

// A send turn the worker flagged 'longRunning' (see worker.mjs's LONG_RUN_MS) gets a native OS
// notification — the user may well have stepped away by the time a slow turn finishes. Split out
// as a pure function so the body/title logic is unit-testable without ever touching Electron's
// real Notification API (main-routing.test.mts imports it directly from this file).
function notificationBodyFor(message) {
  const body = message.kind === 'error' ? `Erreur : ${message.message}` : (message.summary || 'Tâche terminée');
  return String(body).slice(0, 200);
}
function notifyLongRun(message) {
  if (!Notification.isSupported()) return;
  new Notification({ title: 'OpenAgentic Skyzer', body: notificationBodyFor(message) }).show();
}

/**
 * The options main.cjs builds the worker with, packaged or not. The worker's test seams (workerData.testProviderModule,
 * workerData.cudaPackBaseUrl and workerData.hfBaseUrl, see worker.mjs) are never among them, whatever the environment:
 * tests/test-seam.test.mts proves it, and that startBackend uses this function. Its data: where the bundled embedding
 * model and the CUDA pack's shipped manifest live (build.extraResources puts them under <resources>, real files outside
 * app.asar; unpackaged, the repository's own resources/), and what prepareGpuBackend decided before the worker
 * starts: the gpu_backend choice, and the pack runtime folder it put on PATH (null if none), so that the worker
 * activates the pack only when it is that same one. `perfLeversAllowed`: the bench's lever switchboard
 * (OPENAGENT_PERF_LEVERS, core/perf-levers.mts) is honoured only outside the packaged app (ruling F6).
 */
function workerOptions({ isPackaged, resourcesPath, appDir, gpuBackend = 'auto', cudaRuntimeDir = null }) {
  const resources = isPackaged ? resourcesPath : path.join(appDir, 'resources');
  return { type: 'module', workerData: { modelsDir: path.join(resources, 'models'), cudaPackManifest: path.join(resources, 'cuda-pack', 'manifest.json'), gpuBackend, cudaRuntimeDir, perfLeversAllowed: !isPackaged } };
}

// What prepareGpuBackend decided at app start, for every worker this process starts.
let gpuStart = { gpuBackend: 'auto', runtimeDir: null };

/**
 * Before the first worker (hardware and offload, D-CUDA-2): reads gpu_backend, and when it may use CUDA and this
 * engine's pack is installed (reached through real folders only, core/cuda-pack.mts::installedPackDir), puts the
 * pack's cuda-runtime/ first on PATH, where the Windows loader finds cuBLAS. Only possible at start: the backend is
 * decided once per process (D-CUDA-4). Never stops the start: on any error, auto without the pack.
 */
async function prepareGpuBackend(dataHome, env = process.env) {
  let gpuBackend = 'auto';
  try {
    const { SettingsService } = await import('./core/settings.mts');
    const saved = (await new SettingsService(dataHome).global()).gpu_backend;
    if (['auto', 'cuda', 'vulkan', 'cpu'].includes(saved)) gpuBackend = saved;
  } catch (error) {
    console.error(`[cuda-pack] réglage gpu_backend illisible : ${error instanceof Error ? error.message : String(error)}`);
  }
  let runtimeDir = null;
  if (gpuBackend === 'auto' || gpuBackend === 'cuda') {
    try {
      const engineVersion = JSON.parse(readFileSync(path.join(__dirname, 'node_modules', 'node-llama-cpp', 'package.json'), 'utf8')).version;
      const dir = await (await import('./core/cuda-pack.mts')).installedPackDir(dataHome, engineVersion);
      if (dir) {
        runtimeDir = path.join(dir, 'cuda-runtime');
        env.PATH = env.PATH ? `${runtimeDir}${path.delimiter}${env.PATH}` : runtimeDir;
      }
    } catch (error) {
      console.error(`[cuda-pack] ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { gpuBackend, runtimeDir };
}

/**
 * A worker's { type: 'image-convert' } request (worker.mjs::convertImage: a WebP for perception) is main's own: handled
 * and answered to the worker that asked, never relayed to the page. null for any other message. While the app quits,
 * it is refused without opening a window. `convert` and `quitting` are parameters for tests only.
 */
function interceptImageConvert(message, worker, { convert = convertWebpToPng, quitting = appQuitting } = {}) {
  if (message?.type !== 'image-convert') return null;
  const run = quitting ? () => Promise.reject(new ConvertError('conversion de l’image WebP impossible : l’app se ferme')) : convert;
  return handleImageConvert(message, run, answer => worker.postMessage(answer));
}

/**
 * Kills the perception servers the worker recorded in <dataHome>/perception/servers/ and could not stop itself, only
 * those still ours (core/perception-orphans.cjs). `dataHome` may be a promise. Logged, never rejects. Asynchronous:
 * each identity check may take up to 10 s. `options` (describe, kill) is for tests only.
 */
async function killPerceptionServers(dataHome, options) {
  try {
    const home = await dataHome;
    if (typeof home !== 'string' || !home) throw new Error('dossier de données inconnu');
    for (const { result } of await killRecordedServers(path.join(home, 'perception', 'servers'), options)) {
      console.info(`[perception] serveur de perception laissé par le moteur arrêté : ${result}`);
    }
  } catch (error) {
    console.error(`[perception] serveurs de perception non vérifiés : ${error instanceof Error ? error.message : error}`);
  }
}

/** A worker's thread has ended. Unless a newer worker owns what is pending (and the servers recorded since): its pending
 * requests are refused, and the perception servers it left are killed, behind — nothing waits for it. */
function handleWorkerExit({ superseded, dataHome, options, reason = 'Moteur Node arrêté' }) {
  if (superseded) return undefined;
  for (const item of pending.values()) item.reject(new Error(reason));
  pending.clear();
  return killPerceptionServers(dataHome, options);
}

// The worker's thread ending on its own (an uncaught error, a native crash of the thread): the requests in flight are
// refused with this, and any later one with WORKER_GONE until a worker runs again.
const WORKER_DIED = 'Le moteur de l’app s’est arrêté de façon inattendue : cette action n’a pas abouti. Réessaie dans un instant.';
const WORKER_GONE = 'Le moteur de l’app ne répond plus : redémarre openagent pour continuer.';
// Restarts with a growing delay, at most WORKER_RESTART_DELAYS.length per app session (never an endless loop): past that
// the worker stays down and the page says to restart the app.
const WORKER_RESTART_DELAYS = [1000, 5000, 15000, 60000, 60000];
const workerRestart = { restarts: 0 };

/**
 * After the worker's thread died on its own (C4): logs its exit code and cause, tells the page (a 'backend-stopped'
 * event on the channel of the worker's events), then — once, never while the app quits — starts a new worker, after
 * the clean-up of the perception servers the dead one left (`cleanUp`). Every dependency is a parameter for tests.
 */
async function afterWorkerDeath({ code, error, cleanUp, quitting = appQuitting, state = workerRestart, delays = WORKER_RESTART_DELAYS, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), restart = startBackend, notify = sendToPage, log = line => console.error(line) }) {
  const cause = error ? (error instanceof Error ? (error.stack || error.message) : String(error)) : 'aucune erreur transmise par le fil';
  const willRestart = !quitting && state.restarts < delays.length;
  const delay = willRestart ? delays[state.restarts] : 0;
  const outcome = quitting ? 'l’app se ferme' : willRestart ? `relance du moteur dans ${delay} ms (tentative ${state.restarts + 1}/${delays.length})` : `${delays.length} relances déjà faites, pas de nouvelle relance`;
  log(`[moteur] le fil du moteur s’est arrêté de lui-même (code ${code}) — ${outcome} : ${cause}`);
  if (!quitting) {
    notify({
      type: 'event', event: 'backend-stopped', restarting: willRestart,
      message: willRestart
        ? 'Le moteur de l’app s’est arrêté de façon inattendue : il redémarre. Une action en cours a pu échouer : réessaie-la.'
        : 'Le moteur de l’app s’est de nouveau arrêté de façon inattendue : redémarre openagent pour continuer.',
    });
  }
  if (!willRestart) return;
  state.restarts += 1;
  await cleanUp;
  await sleep(delay);
  if (!appQuitting && !backend) restart();
}

function sendToPage(message) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('backend-message', message);
}

// The data folder of the running worker (a promise), read when it starts as worker.mjs reads it: a later move of the
// data folder only applies to the next worker, and this one's perception servers stay recorded in this folder.
let workerDataHome;

function startBackend() {
  noteWorkerStarted(); // a worker that is running again has no stuck predecessor: the next quit takes the normal path
  const dataHome = resolveMainDataHome();
  dataHome.catch(() => {}); // reported by killPerceptionServers when it is needed
  workerDataHome = dataHome;
  backend = new Worker(path.join(__dirname, 'worker.mjs'), workerOptions({ isPackaged: app.isPackaged, resourcesPath: process.resourcesPath, appDir: __dirname, gpuBackend: gpuStart.gpuBackend, cudaRuntimeDir: gpuStart.runtimeDir }));
  // An op with no cap (migrate-data-dir) must not wait for a worker that is gone: see 'exit' below.
  const started = backend;
  backend.on('message', message => {
    // First: the image bytes of a conversion request never go to the page.
    if (interceptImageConvert(message, started)) return;
    const done = pending.get(message.id);
    if (done) { pending.delete(message.id); message.ok ? done.resolve(message.result) : done.reject(new Error(message.error)); }
    if (message.type === 'event' && message.event === 'agent' && message.longRunning) notifyLongRun(message);
    // The window may already be gone while the worker is still shutting down.
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('backend-message', message);
  });
  // An uncaught error ends the thread: kept for the exit line below, and logged at once.
  let fatal = null;
  backend.on('error', error => {
    fatal = error;
    console.error(`[moteur] erreur non rattrapée dans le fil du moteur : ${error instanceof Error ? (error.stack || error.message) : error}`);
    for (const item of pending.values()) item.reject(new Error(WORKER_DIED));
    pending.clear();
  });
  backend.on('exit', code => {
    // Still the running worker: nobody asked it to stop (stopBackend clears `backend` first) — it died (C4). Gone from
    // `backend` at once, so no request waits for it until « Délai IPC dépassé ».
    const unexpected = backend === started;
    if (unexpected) backend = undefined;
    const cleanUp = handleWorkerExit({ superseded: Boolean(backend && backend !== started), dataHome, ...(unexpected ? { reason: WORKER_DIED } : {}) });
    if (unexpected) void afterWorkerDeath({ code, error: fatal, cleanUp });
  });
}

// The longest main waits for the worker to end on quit. The worker never ends while a native call runs (that crashed
// the process, 0xC0000409), and every native call it waits for ends on its own: a decode batch (seconds), a load being
// cancelled, the Llama's creation on a first CUDA start (30 s and more). The cap is only for a native call that would
// never return; the window and the tray icon are gone long before (hideForQuit).
const QUIT_CAP_MS = 60_000;
// While it shuts down, the worker reports what it still waits for every 2 s (worker.mjs::QUIT_REPORT_MS, message
// type 'quit-wait'). Silent longer than this, its thread is taken as blocked in a synchronous native call (a driver
// call, say): no JavaScript of it runs any more, so it can neither report nor end.
const QUIT_SILENT_MS = 6_000;

/** Why the worker has not ended at the cap, for the [quit] line: its last report, or the silence of its thread. */
function quitWaitDetail(last, now, silentMs) {
  if (!last) return 'aucune nouvelle du moteur depuis la demande d’arrêt : son fil est probablement bloqué dans un appel natif synchrone';
  const waiting = last.waiting.length ? last.waiting.join(', ') : 'rien de suivi';
  if (now - last.at > silentMs) {
    const seconds = ((now - last.at) / 1000).toFixed(1).replace('.', ',');
    return `aucune nouvelle du moteur depuis ${seconds} s : son fil est probablement bloqué dans un appel natif synchrone (dernier état : ${waiting})`;
  }
  return `étape « ${last.phase} », il attend encore : ${waiting}`;
}

/**
 * Asks the worker to shut down and waits for its thread to END ITSELF (worker.mjs::shutdownWorker): it stops every
 * turn (each saves its conversation and closes its turn log), the dev servers and MCP processes that run_command and
 * the turns started, whole process trees included, waits for the native calls in flight, frees the model, answers
 * with each step's duration, then exits. Resolves 'exited', or 'timeout' after `capMs` — the thread is then LEFT
 * running, never terminated: Worker.terminate() (or a process exit that ends the thread) during a native call of
 * node-llama-cpp or onnxruntime crashes the whole process (0xC0000409, reproduced 5 in 5 with stories260K). The
 * [quit] line written at the cap says on what it hangs (quitWaitDetail): the worker's last 'quit-wait' report, or that
 * its thread has been silent for more than `silentMs` (a synchronous native call).
 */
async function stopWorker(worker, capMs = QUIT_CAP_MS, silentMs = QUIT_SILENT_MS) {
  if (!worker || worker.threadId === -1) return 'exited';
  const id = `shutdown-${Date.now()}`;
  const started = Date.now();
  let onExit;
  let onMessage;
  let timer;
  let lastReport = null;
  const exited = new Promise(resolve => { onExit = () => resolve('exited'); worker.once('exit', onExit); });
  onMessage = message => {
    if (message?.type === 'quit-wait') {
      lastReport = { at: Date.now(), phase: String(message.phase ?? ''), waiting: Array.isArray(message.waiting) ? message.waiting.map(String) : [] };
      return;
    }
    if (message?.id !== id) return;
    // A step of the shutdown that failed: said in the log (C11), the stop still waits for the thread to end.
    if (!message.ok) console.error(`[quit] le moteur a signalé une erreur pendant son arrêt : ${message.error ?? 'erreur inconnue'}`);
    const steps = message.ok ? message.result?.steps : null;
    if (steps) console.info(`[quit] moteur arrêté en ${steps.total} ms (serveurs ${steps.servers} ms, travail en cours ${steps.work} ms, modèle libéré ${steps.dispose} ms)`);
  };
  worker.on('message', onMessage);
  try {
    worker.postMessage({ op: 'shutdown', id });
    const outcome = await Promise.race([exited, new Promise(resolve => { timer = setTimeout(() => resolve('timeout'), capMs); })]);
    console.info(outcome === 'exited'
      ? `[quit] fil du moteur terminé en ${Date.now() - started} ms`
      : `[quit] le moteur n'a pas fini en ${capMs} ms : il est laissé tel quel (jamais arrêté pendant un appel natif) — ${quitWaitDetail(lastReport, Date.now(), silentMs)}`);
    return outcome;
  } finally {
    clearTimeout(timer);
    worker.off?.('exit', onExit);
    worker.off?.('message', onMessage);
  }
}
let stoppingBackend = null; // the shutdown in progress, so a quit during "Redémarrer maintenant" waits for it
// Set when the worker did not end within QUIT_CAP_MS: the quit then ends the process itself (lastResortExit).
let workerStuck = false;
/** The workerStuck flag's whole life: set by a stop that timed out, cleared by the next start. */
function noteWorkerStopped(outcome) { if (outcome === 'timeout') workerStuck = true; }
function noteWorkerStarted() { workerStuck = false; }
/** What a quit does with the worker in this state: 'normal' (quit goes on), 'wait' (stop it first) or 'last-resort'. */
function quitPath({ hasWorker, stopping }, stuck = workerStuck) {
  if (!hasWorker && !stopping) return stuck ? 'last-resort' : 'normal';
  return 'wait';
}
async function stopBackend() {
  if (!backend && stoppingBackend) return stoppingBackend; // a second caller waits for the shutdown already running
  const worker = backend;
  backend = undefined;
  stoppingBackend = stopWorker(worker);
  try {
    const outcome = await stoppingBackend;
    noteWorkerStopped(outcome);
    return outcome;
  } finally { stoppingBackend = null; }
}

/** The quit is instant for the user: the window and the tray icon go at once, while the worker ends behind. */
function hideForQuit(window = mainWindow, icon = tray) {
  if (window && !window.isDestroyed()) window.hide();
  if (icon && !icon.isDestroyed()) icon.destroy();
}

// The longest the forced exit waits for the perception servers' clean-up: one identity check (10 s at most,
// core/perception-orphans.cjs) and its kill. With no server recorded, it takes milliseconds. A server not reached in
// that time keeps its record, which the next start's worker handles.
const LAST_RESORT_CLEANUP_CAP_MS = 12_000;

/** The forced exit: `cleanUp`, bounded by `capMs` (it never holds the exit, hung or failed), then `end`. Run once. */
function createLastResort({ cleanUp, end, capMs = LAST_RESORT_CLEANUP_CAP_MS }) {
  let running = null;
  return {
    started: () => running !== null,
    run() {
      running ??= (async () => {
        let timer;
        const cap = new Promise(resolve => { timer = setTimeout(resolve, capMs); });
        try { await Promise.race([new Promise(resolve => resolve(cleanUp())), cap]); }
        catch (error) { console.error(`[quit] ${error instanceof Error ? error.message : error}`); }
        finally { clearTimeout(timer); }
        end();
      })();
      return running;
    },
  };
}

/**
 * Only after QUIT_CAP_MS with the worker still inside a native call: ending the process the normal way would end that
 * thread mid-call and crash (0xC0000409), so the process is ended by the system (TerminateProcess on Windows), which
 * runs no more code in any thread. The conversations and turn logs were saved before (the worker's first step). The
 * stuck worker can no longer be counted on to stop its perception servers: main does it first, bounded (the window and
 * the tray icon are already gone).
 */
const lastResort = createLastResort({
  cleanUp: () => killPerceptionServers(workerDataHome),
  end: () => {
    console.error(`[quit] fin forcée du processus : le moteur était encore dans un appel natif après ${QUIT_CAP_MS} ms`);
    process.kill(process.pid, 'SIGKILL');
  },
});

/**
 * The data home, resolved by core/data-home.cjs exactly as worker.mjs resolves it: ~/.openagent followed through its
 * redirect.json (Réglages › Général › Répertoire de données) — resolved at startup so a broken redirect is reported
 * before anything opens (R4). OPENAGENT_HOME (tests only) replaces ~/.openagent. `env` and `userHome` are parameters for tests only.
 */
async function resolveMainDataHome(env = process.env, userHome = homedir()) {
  return (await resolveHomes(env, userHome)).dataHome;
}

/**
 * The startup's data-home step: resolves the home (an unresolvable home throws, into the startup-failure path), then
 * erases the online-provider secrets earlier versions left there (core/online-secrets.mts: the connections vault and
 * its copies, current_provider/current_model in config.json and its pre-Electron backup; hf_token is kept), and the
 * vault family alone in the default home when a redirect points elsewhere (defaultHomeErasure, null otherwise). Runs
 * before the worker starts, so no write is in flight. An erasure error is only logged, never a startup failure: the
 * files are still there, so the next launch retries. `env` and `userHome` are parameters for tests only.
 */
async function prepareDataHome({ env = process.env, userHome = homedir() } = {}) {
  // A data-home move cut short (the app killed mid-copy) is finished first, before anything reads the home: undone
  // while its redirect was not written (the old home is whole again), its sources removed once it was
  // (core/data-dir.mts::finishInterruptedMove). An undo that cannot complete throws, into the startup-failure path.
  const recovery = await (await import('./core/data-dir.mts')).finishInterruptedMove((await resolveHomes(env, userHome)).defaultHome);
  if (recovery.action !== 'none') console.warn(`[données] déplacement interrompu ${recovery.action === 'finished' ? 'terminé' : 'annulé'}${recovery.errors.length ? ` : ${recovery.errors.join(' ; ')}` : ''}`);
  const { defaultHome, dataHome } = await resolveHomes(env, userHome);
  const failed = error => ({ removed: [], cleaned: [], errors: [`core/online-secrets.mts : ${error instanceof Error ? error.message : String(error)}`] });
  // An ES module (like everything under core/ but data-home.cjs): imported, as worker.mjs imports core/. Its functions
  // never throw; the catches only cover the module failing to load, which must not stop the start either.
  let erasure;
  try { erasure = await (await import('./core/online-secrets.mts')).eraseOnlineSecrets(dataHome); }
  catch (error) { erasure = failed(error); }
  for (const line of erasure.errors) console.error('[effacement] ' + line);
  // With a redirect, a vault can also be left in the default home (~/.openagent): written there before the main
  // process followed the redirect, or by a partly failed migration. Only the vault family goes; that folder's
  // config.json and redirect.json are not touched.
  let defaultHomeErasure = null;
  if (!sameDataHome(defaultHome, dataHome)) {
    try { defaultHomeErasure = await (await import('./core/online-secrets.mts')).eraseVaultFiles(defaultHome); }
    catch (error) { defaultHomeErasure = failed(error); }
    for (const line of defaultHomeErasure.errors) console.error(`[effacement] ${defaultHome} › ${line}`);
  }
  return { dataHome, erasure, defaultHomeErasure };
}

/** Two data-home paths name the same folder: resolved, and case-insensitively on Windows. */
function sameDataHome(a, b) {
  return process.platform === 'win32' ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);
}

/** What the user is told when the startup fails before anything opened: the redirect file to fix when the data home
 * cannot be resolved (core/data-home.cjs sets `redirectFile`), the bare reason otherwise. */
function startupFailure(error) {
  const reason = error instanceof Error ? error.message : String(error);
  if (error && typeof error.redirectFile === 'string') {
    return { title: 'openagent — dossier de données illisible', message: `${reason}\n\nCorrige ou supprime ${error.redirectFile}, puis relance openagent.` };
  }
  return { title: 'openagent — démarrage impossible', message: reason };
}

/**
 * « Redémarrer maintenant » (Réglages › Général, after a data-folder migration): both processes resolve the data home
 * only at startup, and the window's cross now only hides the app (createWindow), so a real restart is the one way to
 * use the new folder. app.quit() takes the normal quit path — 'before-quit' sets appQuitting and stops the worker
 * first — and app.relaunch() starts the new instance once this one has exited (the single-instance lock is free by
 * then). Deferred by a tick so the answer reaches the page before the quit starts. Proven headless, through
 * handleBackendRequest, by tests/restart-app.cjs.
 */
function restartApp() {
  setImmediate(() => { app.relaunch(); app.quit(); });
  return { restarting: true };
}

/**
 * « Ouvrir le dossier des journaux » (Réglages › Général): `<dataHome>/logs/turns`, created when missing, then handed to
 * the opener (shell.openPath; a parameter for tests, which must never open Explorer). Like core/turn-log.mts, never
 * through a link: logs/ and logs/turns/ are made one level at a time and must be real folders, or nothing is opened.
 * The opener's error text (shell.openPath answers '' on success) is thrown as is.
 * `currentHome` resolves the data home anew (resolveMainDataHome): after a migration not yet followed by a restart, it
 * differs from the start-up one, whose folder must keep only redirect.json — so nothing is created, nothing opened.
 */
async function openTurnLogs(dataHome, openPath, currentHome) {
  if (typeof dataHome !== 'string' || !dataHome) throw new Error('Dossier de données indisponible');
  if (!sameDataHome(await currentHome(), dataHome)) throw new Error('Le dossier de données a été déplacé : redémarrez l\'app pour ouvrir ses journaux.');
  await mkdir(dataHome, { recursive: true });
  // The worker's own check (core/log-dir.cjs): `logs` and `logs/turns` real folders, never a link opened elsewhere.
  const dir = await realLogDir(dataHome, { create: true });
  const error = await openPath(dir);
  if (error) throw new Error(error);
  return { opened: true, dir };
}

// A worker op unanswered after IPC_CAP_MS is refused to the page (« Délai IPC dépassé »). The data-folder move alone
// has no cap (final review I2): across drives it copies then hashes the models, gigabytes, for minutes, and a false
// failure there would hide a move that succeeds. The worker answers it once, success or refusal; the page shows it
// running until then.
const IPC_CAP_MS = 30000;
const UNCAPPED_OPS = new Set(['migrate-data-dir']);
function ipcCapFor(op) {
  return UNCAPPED_OPS.has(op) ? null : IPC_CAP_MS;
}

async function handleBackendRequest(event, request) {
  if (event.sender !== mainWindow?.webContents || !request || typeof request.op !== 'string') throw new Error('Requête IPC invalide');
  if (request.op === 'open-folder') { const picked = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] }); return picked.canceled ? null : picked.filePaths[0]; }
  if (request.op === 'pick-data-dir') { const picked = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory', 'createDirectory'] }); return picked.canceled ? null : picked.filePaths[0]; }
  // The native picker only: adding the chosen path to the library (gguf-add) is a separate worker op,
  // the same two-step shape as open-folder + activate_folder.
  if (request.op === 'pick-gguf') {
    const picked = await dialog.showOpenDialog(mainWindow, { properties: ['openFile'], filters: [{ name: 'Modèles GGUF', extensions: ['gguf'] }] });
    return picked.canceled ? null : picked.filePaths[0];
  }
  // Same two-step shape as pick-gguf: the native picker only, adding the chosen file to the
  // knowledge base (knowledge-add) is a separate worker op that reads and embeds it for real.
  if (request.op === 'pick-knowledge-file') {
    const picked = await dialog.showOpenDialog(mainWindow, { properties: ['openFile'], filters: [{ name: 'Documents', extensions: ['txt', 'md'] }] });
    return picked.canceled ? null : picked.filePaths[0];
  }
  if (request.op === 'open-export') {
    const { folder, filename } = request.payload || {};
    if (!isExportFilename(filename)) throw new Error('Nom de fichier d’export invalide');
    if (typeof folder !== 'string' || !folder || !path.isAbsolute(folder)) throw new Error('Dossier invalide');
    if (!wasExported(folder, filename)) throw new Error('Cet export n’a pas été créé par l’application dans cette session');
    const error = await shell.openPath(path.join(folder, filename));
    if (error) throw new Error(error);
    return { opened: true };
  }
  // Hands the page's preview document to the protocol handler and answers the URL to frame. The store checks the
  // kind, the type and the size; nothing here reads or writes the disk.
  if (request.op === 'artifact-put') return artifacts.put(request.payload?.kind, request.payload?.html);
  // A sound or video the user attached by path: answers the oa-media: URL that plays it (media-protocol.cjs).
  if (request.op === 'media-url') return mediaFiles.register(request.payload?.path);
  // A file the model sent that is too big for the page: shown selected in Explorer (nothing is opened or run).
  if (request.op === 'reveal-file') {
    const target = request.payload?.path;
    if (typeof target !== 'string' || !path.isAbsolute(target) || !existsSync(target)) throw new Error('Fichier introuvable');
    shell.showItemInFolder(target);
    return { revealed: true };
  }
  // Updates live in the main process (electron-updater must run there); the worker never sees them.
  if (request.op === 'update-status') {
    return updater ? updater.status() : { enabled: false, packaged: app.isPackaged, currentVersion: app.getVersion(), status: 'idle', at: null };
  }
  if (request.op === 'update-check') {
    if (!updater) throw new Error('Mises à jour indisponibles');
    return updater.check();
  }
  // Worker shut down first (same path as before-quit), then the installer: see updater.cjs::createInstallNow.
  if (request.op === 'update-install-now') {
    if (!installUpdateNow) throw new Error(NOT_READY);
    return installUpdateNow();
  }
  if (request.op === 'restart-app') return restartApp();
  if (request.op === 'open-turn-logs') return openTurnLogs(startupDataHome, target => shell.openPath(target), () => resolveMainDataHome());
  // The Claude API key stays in this process: the page sets it, clears it or asks whether there is one.
  if (request.op.startsWith('anthropic-key-')) {
    if (!startupDataHome) throw new Error('Dossier de données indisponible');
    if (request.op === 'anthropic-key-set') anthropicKey.saveKey(startupDataHome, request.payload?.key, safeStorage);
    else if (request.op === 'anthropic-key-clear') anthropicKey.clearKey(startupDataHome);
    else if (request.op !== 'anthropic-key-status') throw new Error('Opération IPC inconnue');
    return { configured: anthropicKey.readKey(startupDataHome, safeStorage) !== null };
  }
  // The OpenRouter and Google AI Studio keys: same rule, one file each.
  if (request.op.startsWith('cloud-key-')) {
    if (!startupDataHome) throw new Error('Dossier de données indisponible');
    const provider = request.payload?.provider;
    if (request.op === 'cloud-key-set') cloudKeys.saveKey(startupDataHome, provider, request.payload?.key, safeStorage);
    else if (request.op === 'cloud-key-clear') cloudKeys.clearKey(startupDataHome, provider);
    else if (request.op !== 'cloud-key-status') throw new Error('Opération IPC inconnue');
    return { configured: cloudKeys.readKey(startupDataHome, provider, safeStorage) !== null };
  }
  if (!allowed.has(request.op)) throw new Error('Opération IPC inconnue');
  if (!backend) throw new Error(WORKER_GONE);
  request = anthropicKey.withKey(request, startupDataHome, safeStorage);
  request = cloudKeys.withCloudKeys(request, startupDataHome, safeStorage);
  // The Hugging Face token: taken out of a settings save and stored encrypted, then added to every op (replacing
  // anything the page put there). `test-hf-token` carries the token the user typed: it stays as the page sent it.
  if (startupDataHome) {
    request = hfTokenVault.takeFromPatch(request, startupDataHome, safeStorage);
    if (request.op !== 'test-hf-token') request = hfTokenVault.withToken(request, startupDataHome, safeStorage);
  }
  const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const cap = ipcCapFor(request.op);
  return new Promise((resolve, reject) => {
    const timer = cap === null ? null : setTimeout(() => { pending.delete(id); reject(new Error('Délai IPC dépassé')); }, cap);
    const isExport = request.op === 'export-conversation';
    const exportFolder = isExport ? request.payload?.folder : null;
    const settingsHome = startupDataHome;
    pending.set(id, { resolve: value => { clearTimeout(timer); if (isExport) rememberExport(exportFolder, value?.filename); resolve(hfTokenVault.fixAnswer(request.op, value, settingsHome)); }, reject: error => { clearTimeout(timer); reject(error); } });
    backend.postMessage({ ...request, id });
  });
}

// Real IPC registration and app lifecycle only run for the actual Electron entry point
// (package.json "main") — never when this module is required as a library by tests,
// which would otherwise crash: require('electron') resolves to a path string (not the
// API object) outside a real Electron process, so ipcMain/app are undefined there.
// Under Electron 44 the entry script can be loaded through the ES module loader, where `require.main` is not this module:
// the lifecycle then never started (no window, nothing in the console). Launched as Electron's own entry, the first
// argument names this file or its folder (`electron .`).
const launchedAsEntry = () => {
  if (require.main === module) return true;
  if (process.type !== 'browser' || !process.argv[1]) return false;
  const entry = path.resolve(process.argv[1]);
  return entry === __filename || entry === __dirname;
};
if (launchedAsEntry()) {
  // Test-only: isolates the single-instance lock (Electron keys it off the app's userData path)
  // so a test run never conflicts with a real running instance of this app. Never set outside tests.
  if (process.env.OPENAGENT_USERDATA_DIR) app.setPath('userData', process.env.OPENAGENT_USERDATA_DIR);
  // A second launch (double-click, a shortcut, "openagent" typed again) must not open a second
  // window onto the same on-disk data — it hands off to the already-running instance instead,
  // like the previous NiceGUI app's socket-based _acquire_lock did.
  if (!app.requestSingleInstanceLock()) {
    app.quit();
  } else {
    app.on('second-instance', showMainWindow);
    artifactProtocol.registerScheme(protocol); // before ready, or the scheme is not privileged
    mediaProtocol.registerScheme(protocol);
    ipcMain.handle('backend-request', handleBackendRequest);
    app.whenReady().then(async () => {
      artifactProtocol.installHandler(protocol, artifacts);
      mediaProtocol.installHandler(protocol, mediaFiles);
      installCsp();
      try {
        // The data home is resolved before anything opens: a broken redirect.json stops the start here, with the file to fix.
        // The online-provider secrets are erased there too, before the worker starts (an erasure error never stops it).
        const { dataHome } = await prepareDataHome();
        startupDataHome = dataHome;
        // P-003 idea 1: a Hugging Face token left in config.json moves into the encrypted vault (never lost: the
        // plain copy is removed only once the encrypted one is written).
        try { hfTokenVault.migrateFromConfig(dataHome, safeStorage); } catch (error) { console.error('[jeton HF] migration impossible :', error instanceof Error ? error.message : error); }
        gpuStart = await prepareGpuBackend(dataHome);
      } catch (error) {
        // Nothing has started yet (no window, no worker, no tray): say why, then exit at once with a non-zero code,
        // which also releases the single-instance lock — otherwise every relaunch would hand off to an invisible
        // process. Never fall back to the default home: the data would be written in the wrong folder.
        const { title, message } = startupFailure(error);
        // Test-only: the native box blocks until dismissed, so a packaged test reads the text from this file instead.
        // Never set outside tests.
        if (process.env.OPENAGENT_STARTUP_ERROR_FILE) writeFileSync(process.env.OPENAGENT_STARTUP_ERROR_FILE, `${title}\n${message}\n`);
        else dialog.showErrorBox(title, message);
        app.exit(1);
        return;
      }
      createWindow();
      // P-004 idea 16: an error nobody caught is written down and the page says so once, instead of vanishing.
      installProcessGuards({
        dataHome: () => startupDataHome,
        onFirst: () => sendToPage({
          type: 'event', event: 'backend-stopped', restarting: false,
          message: 'Une erreur inattendue a été enregistrée dans logs/process-errors.jsonl. Si l’app se comporte bizarrement, redémarre openagent.',
        }),
      });
      updater = createUpdater({
        app,
        send: status => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('update-status', status); },
        record: entry => appendUpdateLog(startupDataHome, entry),
      });
      // The version now running: an update recorded as « ready » that matches it went through (logged once).
      noteInstalledVersion(startupDataHome, app.getVersion()).catch(error => console.error('[updater] journal des mises à jour :', error instanceof Error ? error.message : error));
      updater.start();
      installUpdateNow = createInstallNow({
        canInstall: () => canInstallNow(updater.status()),
        // The window goes at once, like a quit: the worker may take up to QUIT_CAP_MS to end, and a visible, frozen
        // window for that long looks like a hang.
        stop: () => { hideForQuit(); return stopBackend(); },
        install: () => updater.installNow(),
        // The installer did not start: the app goes on, so the window and the tray icon come back with the worker.
        restart: () => { startBackend(); createTray(); showMainWindow(); },
      });
      startBackend();
      createTray();
    });
    // Whatever way the app quits, the worker is shut down properly first so no dev server outlives it.
    // After "Redémarrer maintenant" the worker is already stopped (backend undefined): the quit goes straight on.
    // appQuitting is set FIRST, before the early return: that quit path (no worker left) must close the window too.
    // A Windows session end does not come through here: Electron 44 emits 'session-end' on the window, then ends the
    // process itself (native_window_views_win.cc, WM_ENDSESSION) — no 'close' event, so the hide never holds it back.
    let quitting = false;
    // The window and the tray icon go at once (hideForQuit): the user sees the quit as done while the worker ends.
    app.on('before-quit', event => {
      appQuitting = true;
      hideForQuit();
      closeImageConversions(); // nobody waits for them any more, and their hidden windows must not outlive the quit
      // The forced exit is finishing its clean-up: a normal quit now would end the stuck thread mid-call (0xC0000409).
      if (lastResort.started()) { event.preventDefault(); return; }
      if (quitting) return;
      const path = quitPath({ hasWorker: Boolean(backend), stopping: Boolean(stoppingBackend) });
      if (path !== 'wait') {
        if (path === 'last-resort') { event.preventDefault(); void lastResort.run(); }
        return;
      }
      event.preventDefault();
      quitting = true;
      (backend ? stopBackend() : stoppingBackend).then(
        outcome => (outcome === 'timeout' ? lastResort.run() : app.quit()),
        () => app.quit(),
      );
    });
    // Only reached once a real quit closed the window: the cross alone never closes it any more.
    app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  }
}

module.exports = { installPermissionHandlers, restartApp, openTurnLogs, workerOptions, prepareGpuBackend, resolveMainDataHome, prepareDataHome, startupFailure, buildCsp, chooseLoadTarget, handleBackendRequest, stopWorker, hideForQuit, noteWorkerStopped, noteWorkerStarted, quitPath, QUIT_CAP_MS, IPC_CAP_MS, ipcCapFor, isBackendOp, isExportFilename, rememberExport, wasExported, notificationBodyFor, interceptImageConvert, killPerceptionServers, handleWorkerExit, afterWorkerDeath, createLastResort, LAST_RESORT_CLEANUP_CAP_MS };
