// Run with Electron, not node (tests/run-catalogue-visual.cjs). Proves the catalogue screen end to end through the real
// built renderer and the REAL worker.mjs, against the local fake Hugging Face (tests/support/fake-hf.mts, reached through
// workerData.hfBaseUrl): no request leaves 127.0.0.1, the home is a mkdtemp folder. The model files served are copies of
// the stories260K fixture; nothing here loads a model (no message is sent).
// The path: the recommendation card appears with its note and « Installer et utiliser »; a model's detail lists its
// versions with the chosen one marked; a held download shows its progress and is cancelled; the recommended model is
// installed and ends active in the model dialog; the project selector saves a model for the folder; a « try » and a
// « none » state are each shown. Screenshots of each go to .superpowers/runs/catalogue-visual (git-ignored), or to
// OPENAGENT_CATALOGUE_SCREENSHOT_DIR; the temp paths are masked on screen before each capture.
// 'open-folder' is stubbed (a native dialog nothing can drive); everything after it is real.
const { app, BrowserWindow, ipcMain } = require('electron');
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});
const { Worker } = require('node:worker_threads');
const path = require('node:path');
const { mkdtemp, rm, mkdir, writeFile, readFile, stat } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const { capturePng } = require('./capture-helper.cjs');
const { endWorker } = require('./end-worker.cjs');

function flush() {
  return Promise.all([
    new Promise(resolve => process.stdout.write('', resolve)),
    new Promise(resolve => process.stderr.write('', resolve)),
  ]);
}
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(fn, { timeout = 15000, interval = 50, what = 'condition' } = {}) {
  const start = Date.now();
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error(`waitFor timed out: ${what}`);
    await new Promise(resolve => setTimeout(resolve, interval));
  }
}

app.whenReady().then(async () => {
  const root = await mkdtemp(join(tmpdir(), 'openagent-catalogue-'));
  const home = join(root, 'home');
  const project = join(root, 'projet');
  await Promise.all([mkdir(home), mkdir(project)]);
  const screenshotDir = process.env.OPENAGENT_CATALOGUE_SCREENSHOT_DIR || join(__dirname, '..', '..', '.superpowers', 'runs', 'catalogue-visual');
  await mkdir(screenshotDir, { recursive: true });
  let win;
  let worker;
  let workerStuck = null;
  let hf;
  try {
    const { startFakeHf } = await import(pathToFileURL(join(__dirname, 'support', 'fake-hf.mts')).href);
    hf = await startFakeHf();
    const stories = new Uint8Array(await readFile(join(__dirname, 'fixtures', 'stories260K.gguf')));
    const templates = JSON.parse(await readFile(join(__dirname, 'fixtures', 'chat-templates.json'), 'utf8'));
    // The shortest template the library gives a native tool syntax: quick to check.
    const toolsYes = templates.filter(t => t.expected === 'yes').sort((a, b) => a.template.length - b.template.length)[0].template;
    const entry = (id, template, extra = {}) => ({
      id, downloads: 1000, likes: 10, gated: false, lastModified: '2026-11-01T00:00:00.000Z', tags: ['gguf'],
      gguf: { total: 1, architecture: 'llama', context_length: 4096, ...(template === null ? {} : { chat_template: template }) },
      ...extra,
    });
    // « Outil »: knows tools, two versions — the larger one (the fixture itself) is the one chosen and installed.
    hf.setFile('owner/Outil-GGUF/outil-Q8.gguf', stories, { redirect: 'none' });
    hf.setFile('owner/Outil-GGUF/outil-Q4.gguf', stories.subarray(0, 4096), { redirect: 'none' });
    // « Lent »: knows tools too; its download sends a first part then holds, until it is cancelled.
    const held = Math.floor(stories.length / 3);
    hf.setFile('owner/Lent-GGUF/lent-Q4.gguf', stories, { redirect: 'none', holdAfter: held });
    // « Essai »: no chat template, so its tool support is unknown — « À essayer ».
    hf.setFile('owner/Essai-GGUF/essai-Q4.gguf', stories, { redirect: 'none' });
    // « Restreint »: gated, its tree refused.
    hf.setFile('owner/Restreint-GGUF/restreint-Q4.gguf', stories, { redirect: 'none', status: 403, treeStatus: 403 });
    hf.setModels([
      entry('owner/Outil-GGUF', toolsYes, { downloads: 5000 }),
      entry('owner/Lent-GGUF', toolsYes, { downloads: 2000 }),
      entry('owner/Essai-GGUF', null, { downloads: 900 }),
      entry('owner/Restreint-GGUF', toolsYes, { downloads: 800, gated: 'manual' }),
    ]);

    worker = new Worker(path.join(__dirname, '..', 'worker.mjs'), { env: { ...process.env, OPENAGENT_HOME: home }, workerData: { hfBaseUrl: hf.baseUrl } });
    const pending = new Map();
    worker.on('message', message => {
      const done = pending.get(message.id);
      if (done) { pending.delete(message.id); message.ok ? done.resolve(message.result) : done.reject(new Error(message.error)); }
      if (win && !win.isDestroyed()) win.webContents.send('backend-message', message);
    });
    const callWorker = (op, payload) => new Promise((resolve, reject) => {
      const id = `test-${Date.now()}-${Math.random()}`;
      pending.set(id, { resolve, reject });
      worker.postMessage({ id, op, payload });
    });
    // Same routing as main.cjs::handleBackendRequest, minus the window-sender check.
    ipcMain.handle('backend-request', (_event, request) => {
      if (request.op === 'open-folder') return project;
      const id = `${Date.now()}-${Math.random()}`;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ ...request, id });
      });
    });

    win = new BrowserWindow({
      show: true, opacity: 0, focusable: false, width: 1180, height: 820,
      webPreferences: { preload: path.join(__dirname, '..', 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    await win.loadFile(path.join(__dirname, '..', 'renderer-dist', 'index.html'));
    await pause(400);
    const js = async code => {
      try { return await win.webContents.executeJavaScript(code); }
      catch (error) { throw new Error(`page script failed: ${code.replace(/\s+/g, ' ').slice(0, 160)} — ${error.message.split('\n')[0]}`); }
    };
    const q = selector => JSON.stringify(selector);
    const click = selector => js(`document.querySelector(${q(selector)}).click()`);
    const text = selector => js(`document.querySelector(${q(selector)})?.textContent || ''`);
    const exists = selector => js(`!!document.querySelector(${q(selector)})`);
    const attr = (selector, name) => js(`document.querySelector(${q(selector)})?.getAttribute(${q(name)}) ?? ''`);
    const setField = (selector, value) => js(`(() => {
      const el = document.querySelector(${q(selector)});
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    })()`);
    // No personal path on a screenshot: every text that names the temp root is shortened before the capture.
    const maskPaths = () => js(`(() => {
      const roots = ${JSON.stringify([root, root.replace(/\\/g, '/')])};
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const r of roots) if (node.nodeValue.includes(r)) node.nodeValue = node.nodeValue.split(r).join('…');
      }
    })()`);
    const shot = async name => { await maskPaths(); await writeFile(join(screenshotDir, name), await capturePng(win)); };
    const cardKind = () => attr('[data-testid="oa-catalogue-card"]', 'data-kind');
    const openModelDialog = async () => {
      await click('#oa-model-btn');
      await waitFor(() => exists('[data-testid="oa-catalogue-open-btn"]'), { what: 'the model dialog shows the catalogue button' });
      await click('[data-testid="oa-catalogue-open-btn"]');
    };
    const search = async value => {
      await setField('[data-testid="oa-catalogue-search"]', value);
      await click('[data-testid="oa-catalogue-search-btn"]');
    };

    await click('#oa-open-folder-btn');
    await waitFor(() => exists('[data-testid="oa-folder-entry"][data-active="true"]'), { what: 'folder opened' });
    // A guard, not a change: the button already read the status without a folder at page load (T7 review M2).
    await waitFor(() => exists('#oa-model-btn[data-loaded="true"]'), { what: 'the model button has read the status' });

    // ── 1. The recommendation card: name, note « (estimée) », its sentence, « Installer et utiliser » ─────────────
    await openModelDialog();
    assert.equal(await exists('[data-testid="oa-catalogue-card"]'), false, 'no card before the listing answers');
    await waitFor(async () => (await cardKind()) === 'install', { timeout: 60000, what: 'the recommendation card' });
    assert.equal(await text('[data-testid="oa-catalogue-card-title"]'), 'Recommandé pour ta machine');
    assert.equal(await text('[data-testid="oa-catalogue-card-name"]'), 'owner/Outil-GGUF');
    assert.match(await text('[data-testid="oa-catalogue-card"] [data-testid="oa-catalogue-score"]'), /^\d(,5)?\/5 \(estimée\)$/);
    assert.match(await text('[data-testid="oa-catalogue-card-sentence"]'), /Sait appeler des outils\./);
    assert.equal(await text('[data-testid="oa-catalogue-install-btn"]'), 'Installer et utiliser');
    assert.equal(await js(`document.querySelectorAll('[data-testid="oa-catalogue-item"]').length`), 4);
    assert.equal(await exists('[data-testid="oa-catalogue-item"][data-repo="owner/Restreint-GGUF"] [data-testid="oa-catalogue-gated"]'), true, '« Accès restreint » on the gated model');
    await shot('catalogue-1-recommandation.png');

    // ── 2. A model's detail: its versions, the chosen one marked ──────────────────────────────────────────────────
    await click('[data-testid="oa-catalogue-item"][data-repo="owner/Outil-GGUF"] [data-testid="oa-catalogue-item-btn"]');
    await waitFor(() => exists('[data-testid="oa-catalogue-item"][data-repo="owner/Outil-GGUF"] [data-testid="oa-catalogue-variant"]'), { timeout: 30000, what: 'the versions of the model' });
    assert.equal(await js(`document.querySelectorAll('[data-repo="owner/Outil-GGUF"] [data-testid="oa-catalogue-variant"]').length`), 2);
    assert.equal(await attr('[data-repo="owner/Outil-GGUF"] [data-testid="oa-catalogue-variant"][data-chosen="true"]', 'data-variant'), 'outil-Q8');
    assert.equal(await text('[data-repo="owner/Outil-GGUF"] [data-testid="oa-catalogue-variant-chosen"]'), 'Choisie pour ta machine');
    assert.equal(await text('[data-repo="owner/Outil-GGUF"] [data-testid="oa-catalogue-variant"][data-chosen="true"] [data-testid="oa-catalogue-variant-install-btn"]'), 'Installer et utiliser', 'a model that knows tools is installed and used');
    await js(`document.querySelector('[data-repo="owner/Outil-GGUF"] [data-testid="oa-catalogue-variants"]').scrollIntoView({ block: 'center' })`);
    await pause(100);
    await shot('catalogue-2-liste-versions.png');

    // ── 3. A download in progress: progress, figures, remaining time, Annuler — then cancelled ────────────────────
    await click('[data-testid="oa-catalogue-item"][data-repo="owner/Lent-GGUF"] [data-testid="oa-catalogue-item-btn"]');
    await waitFor(() => exists('[data-repo="owner/Lent-GGUF"] [data-testid="oa-catalogue-variant-install-btn"]'), { timeout: 30000, what: 'the held model\'s versions' });
    assert.equal(await exists('[data-testid="oa-catalogue-download"]'), false, 'no download before the click');
    await click('[data-repo="owner/Lent-GGUF"] [data-testid="oa-catalogue-variant-install-btn"]');
    // The held part reached the disk (as worker-catalogue watches it), then the page shows it: the first bytes of a
    // transfer are reported at once (core/model-download.mts), so the bar moves although nothing follows them.
    const part = join(home, 'models', 'lent-Q4.gguf.part');
    await waitFor(async () => (await stat(part).then(s => s.size, () => 0)) === held, { timeout: 30000, what: 'the held part is on disk' });
    await waitFor(async () => (await attr('[data-testid="oa-catalogue-download"]', 'data-state')) === 'downloading'
      && Number(await js(`document.querySelector('[data-testid="oa-catalogue-progress"]')?.value ?? 0`)) > 0, { timeout: 15000, what: 'the download shows its progress' });
    assert.match(await text('[data-testid="oa-catalogue-download-figures"]'), /\//, 'received / total');
    assert.equal(await text('[data-testid="oa-catalogue-cancel-btn"]'), 'Annuler');
    await js(`document.querySelector('[data-testid="oa-catalogue-download"]').scrollIntoView({ block: 'center' })`);
    await pause(100);
    await shot('catalogue-3-telechargement.png');
    await click('[data-testid="oa-catalogue-cancel-btn"]');
    await waitFor(async () => (await attr('[data-testid="oa-catalogue-download"]', 'data-state')) === 'cancelled', { timeout: 30000, what: 'the download is cancelled' });
    await click('[data-testid="oa-catalogue-download"] button');
    await waitFor(async () => !(await exists('[data-testid="oa-catalogue-download"]')), { what: 'the cancelled download is closed' });

    // ── 4. « Installer et utiliser »: downloaded, verified, active in the model dialog ────────────────────────────
    assert.notEqual(await attr('[data-testid="oa-model-active"]', 'data-state'), 'active', 'no model active before the install');
    await click('[data-testid="oa-catalogue-install-btn"]');
    await waitFor(async () => (await attr('[data-testid="oa-catalogue-download"]', 'data-state')) === 'done', { timeout: 60000, what: 'the install ends' });
    await waitFor(async () => (await attr('[data-testid="oa-model-active"]', 'data-state')) === 'active', { timeout: 15000, what: 'the installed model is active' });
    assert.match(await text('[data-testid="oa-model-active"]'), /Modèle actifoutil-Q8\.gguf/);
    // The library's mark comes from its own status request, not ordered with the banner's (T7 review M1).
    await waitFor(() => js(`document.querySelector('[data-testid="oa-local-model-entry"][data-active="true"]')?.textContent.includes('outil-Q8.gguf') ?? false`), { what: 'the library marks it' });
    assert.equal(await text('[data-testid="oa-catalogue-download-done"]'), 'Installé et activé : c’est lui qui répondra à ton prochain message.');
    const [installed] = await callWorker('gguf-list');
    assert.equal((await callWorker('global-settings')).active_local_model, installed.id);
    await click('#oa-model-close-btn');
    // May already be true before the close (an estimate's end re-reads the button): it checks the end, not the order.
    await waitFor(async () => (await text('#oa-model-btn')) === '● outil-Q8.gguf ▾', { what: 'the model button follows' });

    // ── 5. The project selector: « Par défaut » or a library model, saved in the user's data ─────────────────────
    await click('#oa-settings-btn');
    await waitFor(() => exists('[data-testid="oa-settings-tab"][data-tab="folder"]'), { what: 'the settings show the folder tab' });
    await click('[data-testid="oa-settings-tab"][data-tab="folder"]');
    await waitFor(async () => (await exists('[data-testid="oa-project-model"]')) && !(await js(`document.querySelector('[data-testid="oa-project-model"]').disabled`)), { what: 'the project model selector is ready' });
    assert.equal(await js(`document.querySelector('[data-testid="oa-project-model"]').value`), '', '« Par défaut » at first');
    await setField('[data-testid="oa-project-model"]', installed.id);
    await waitFor(() => exists('[data-testid="oa-project-model-status"]'), { what: 'the choice is saved' });
    assert.equal(await callWorker('project-model-get', { folder: project }), installed.id);
    await shot('catalogue-4-modele-projet.png');
    await click('#oa-settings-close-btn');
    await waitFor(async () => !(await exists('[data-testid="oa-settings-dialog"]')), { what: 'settings closed' });

    // ── 6. « À essayer »: tool support unknown, no one-click button ──────────────────────────────────────────────
    await openModelDialog();
    await waitFor(async () => (await cardKind()) === 'install', { timeout: 60000, what: 'the listing' });
    // Set only now: the first listing above holds whether it came from the cache or from the server (T7 review M5).
    hf.setModels([entry('owner/Essai-GGUF', null, { downloads: 900 })]);
    await search('essai');
    await waitFor(async () => (await cardKind()) === 'try', { timeout: 60000, what: 'the « try » card' });
    assert.equal(await text('[data-testid="oa-catalogue-card-title"]'), 'À essayer');
    assert.equal(await exists('[data-testid="oa-catalogue-install-btn"]'), false, 'no one-click install for a model to try');
    assert.equal(await exists('[data-testid="oa-catalogue-try-btn"]'), true);
    await shot('catalogue-5-a-essayer.png');
    // Its versions say what an install does for a model whose tool support is unknown, and how to go back (T7 review I1).
    await click('[data-testid="oa-catalogue-try-btn"]');
    await waitFor(() => exists('[data-repo="owner/Essai-GGUF"] [data-testid="oa-catalogue-variant-install-btn"]'), { timeout: 30000, what: 'the versions of the model to try' });
    assert.equal(await text('[data-repo="owner/Essai-GGUF"] [data-testid="oa-catalogue-variant-install-btn"]'), 'Installer et essayer');
    assert.match(await text('[data-repo="owner/Essai-GGUF"] [data-testid="oa-catalogue-variant-tools"]'), /s’il ne convient pas, choisis un autre modèle/);

    // ── 7. « none »: only a gated model found, its message and no install button ─────────────────────────────────
    hf.setModels([entry('owner/Restreint-GGUF', toolsYes, { downloads: 800, gated: 'manual' })]);
    await search('restreint');
    await waitFor(async () => (await cardKind()) === 'none', { timeout: 60000, what: 'the « none » card' });
    assert.equal(await attr('[data-testid="oa-catalogue-card"]', 'data-reason'), 'gated-only');
    assert.match(await text('[data-testid="oa-catalogue-card-text"]'), /accès restreint/);
    assert.equal(await exists('[data-testid="oa-catalogue-install-btn"]'), false);
    await shot('catalogue-6-aucun.png');
    await click('#oa-model-close-btn');

    assert.equal(hf.hits.every(hit => !hit.authorization), true, 'no token was set: none sent');
    process.stdout.write(`PASS catalogue: recommendation, versions, progress and cancel, install and use, project model, try and none (Electron ${process.versions.electron})\n`);
    process.stdout.write(`Screenshots: ${screenshotDir}\n`);
  } finally {
    // The shutdown op, never terminate(): the dialog may still be estimating a model natively (final review Job 4).
    // Before the window goes: the worker's last messages are still relayed to a live page.
    workerStuck = await endWorker(worker);
    win?.destroy();
    await hf?.close();
    await rm(root, { recursive: true, force: true }).catch(() => {});
  }
  // A worker that does not end is a failure even when every assertion passed.
  if (workerStuck) throw new Error(`the worker did not end within 60 s of the shutdown op (${workerStuck})`);
}).then(() => flush()).then(() => app.exit(0)).catch(async error => {
  process.stderr.write(`FAIL catalogue visual: ${error.stack || error}\n`);
  await flush();
  app.exit(1);
});
