// The user's OpenRouter and Google AI Studio keys, kept by the main process only, encrypted by the system
// (Electron safeStorage) in <data home>/cloud-key-<provider>.bin. The page can set, clear and ask whether there is
// one, never read it. Same discipline as the Claude key (anthropic-key.cjs).
const fs = require('node:fs');
const path = require('node:path');

const PROVIDERS = ['openrouter', 'google'];
const keyFile = (home, provider) => path.join(home, `cloud-key-${provider}.bin`);
function checkProvider(provider) {
  if (!PROVIDERS.includes(provider)) throw new Error('Fournisseur inconnu');
  return provider;
}

function saveKey(home, provider, key, safeStorage) {
  checkProvider(provider);
  const value = typeof key === 'string' ? key.trim() : '';
  if (!value || value.length > 500 || /\s/.test(value)) throw new Error('Clé API invalide : colle la clé entière, sans espace.');
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Chiffrement du système indisponible : la clé n’est pas enregistrée.');
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(keyFile(home, provider), safeStorage.encryptString(value));
}

/** The key, or null when there is none or it cannot be decrypted. */
function readKey(home, provider, safeStorage) {
  try { return safeStorage.decryptString(fs.readFileSync(keyFile(home, checkProvider(provider)))) || null; }
  catch { return null; }
}

function clearKey(home, provider) { fs.rmSync(keyFile(home, checkProvider(provider)), { force: true }); }
function hasKey(home, provider) { return fs.existsSync(keyFile(home, checkProvider(provider))); }

/** The ops that call a cloud model: main adds the keys to their payload, replacing anything the page put there. */
const KEYED_OPS = new Set(['send', 'compact', 'cloud-test']);
function withCloudKeys(request, home, safeStorage) {
  if (!KEYED_OPS.has(request.op)) return request;
  const payload = { ...request.payload };
  delete payload.cloudKeys;
  const keys = {};
  for (const provider of PROVIDERS) {
    const key = home ? readKey(home, provider, safeStorage) : null;
    if (key) keys[provider] = key;
  }
  payload.cloudKeys = keys;
  return { ...request, payload };
}

module.exports = { PROVIDERS, saveKey, readKey, clearKey, hasKey, withCloudKeys };
