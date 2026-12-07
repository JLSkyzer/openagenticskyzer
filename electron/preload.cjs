const { contextBridge, ipcRenderer, webUtils } = require('electron');

// Closed surface: `request` for the existing request/response ops, and a single typed,
// filtered event subscription for agent runs (streaming deltas, tool calls, permission
// requests, ...) — no generic relay of arbitrary backend-message payloads (which also
// carries request/response bookkeeping messages the renderer has no business seeing).
contextBridge.exposeInMainWorld('openagent', {
  request: (request) => ipcRenderer.invoke('backend-request', request),
  // The real path of a file the user picked or dropped (empty for a pasted one): a sound or video is attached by path,
  // never read into the page.
  pathForFile: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch { return ''; } },
  onAgentEvent: (callback) => {
    const listener = (_event, message) => {
      if (message?.type === 'event' && message.event === 'agent') callback(message);
    };
    ipcRenderer.on('backend-message', listener);
    return () => ipcRenderer.removeListener('backend-message', listener);
  },
  onIndexEvent: (callback) => {
    const listener = (_event, message) => {
      if (message?.type === 'event' && message.event === 'index') callback(message);
    };
    ipcRenderer.on('backend-message', listener);
    return () => ipcRenderer.removeListener('backend-message', listener);
  },
  // The model a turn runs on and its engine's real window (worker.mjs posts it once per turn).
  onModelEvent: (callback) => {
    const listener = (_event, message) => {
      if (message?.type === 'event' && message.event === 'model') callback(message);
    };
    ipcRenderer.on('backend-message', listener);
    return () => ipcRenderer.removeListener('backend-message', listener);
  },
  // The end of a background offload estimate (worker.mjs, op estimate-model).
  onEstimateEvent: (callback) => {
    const listener = (_event, message) => {
      if (message?.type === 'event' && message.event === 'estimate') callback(message);
    };
    ipcRenderer.on('backend-message', listener);
    return () => ipcRenderer.removeListener('backend-message', listener);
  },
  // The engine finished starting (worker.mjs::startEngine): a hardware-info answered `initializing` can be read again.
  onEngineEvent: (callback) => {
    const listener = (_event, message) => {
      if (message?.type === 'event' && message.event === 'engine') callback(message);
    };
    ipcRenderer.on('backend-message', listener);
    return () => ipcRenderer.removeListener('backend-message', listener);
  },
  // A CUDA pack install's progress and end (worker.mjs, op cuda-pack-install).
  onCudaPackEvent: (callback) => {
    const listener = (_event, message) => {
      if (message?.type === 'event' && message.event === 'cuda-pack') callback(message);
    };
    ipcRenderer.on('backend-message', listener);
    return () => ipcRenderer.removeListener('backend-message', listener);
  },
  // A cloud provider's free quota was spent and the turn went on with the next one (core/provider-chain.mts).
  onCloudFallbackEvent: (callback) => {
    const listener = (_event, message) => {
      if (message?.type === 'event' && message.event === 'cloud-fallback') callback(message);
    };
    ipcRenderer.on('backend-message', listener);
    return () => ipcRenderer.removeListener('backend-message', listener);
  },
  // The results of « Tester les modèles » (worker.mjs, op cloud-test).
  onCloudTestEvent: (callback) => {
    const listener = (_event, message) => {
      if (message?.type === 'event' && message.event === 'cloud-test') callback(message);
    };
    ipcRenderer.on('backend-message', listener);
    return () => ipcRenderer.removeListener('backend-message', listener);
  },
  // A catalogue model download's progress and end (worker.mjs, op catalogue-install).
  onCatalogueDownloadEvent: (callback) => {
    const listener = (_event, message) => {
      if (message?.type === 'event' && message.event === 'catalogue-download') callback(message);
    };
    ipcRenderer.on('backend-message', listener);
    return () => ipcRenderer.removeListener('backend-message', listener);
  },
  // Perception (Réglages › Perception): the program install's progress and end (op perception-runtime-install) and a
  // perception model download's (op perception-model-download). Nothing else passes.
  onPerceptionEvent: (callback) => {
    const listener = (_event, message) => {
      if (message?.type === 'event' && (message.event === 'perception-runtime' || message.event === 'media-runtime' || message.event === 'perception-download')) callback(message);
    };
    ipcRenderer.on('backend-message', listener);
    return () => ipcRenderer.removeListener('backend-message', listener);
  },
  // The engine's thread died on its own (main.cjs::afterWorkerDeath).
  onBackendStoppedEvent: (callback) => {
    const listener = (_event, message) => {
      if (message?.type === 'event' && message.event === 'backend-stopped') callback(message);
    };
    ipcRenderer.on('backend-message', listener);
    return () => ipcRenderer.removeListener('backend-message', listener);
  },
  // Update statuses come from the main process on their own channel (never the worker's).
  onUpdateStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('update-status', listener);
    return () => ipcRenderer.removeListener('update-status', listener);
  },
});
