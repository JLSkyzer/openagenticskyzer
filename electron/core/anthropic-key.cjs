// The user's Claude API key, kept by the main process only: encrypted by the system (Electron safeStorage, DPAPI on
// Windows) in <data home>/anthropic-key.bin. The page can set it, clear it and ask whether there is one, never read it.
const fs = require('node:fs');
const path = require('node:path');

const keyFile = home => path.join(home, 'anthropic-key.bin');

function saveKey(home, key, safeStorage) {
  const value = typeof key === 'string' ? key.trim() : '';
  if (!value || value.length > 500 || /\s/.test(value)) throw new Error('Clé API invalide : colle la clé entière, sans espace.');
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Chiffrement du système indisponible : la clé n’est pas enregistrée.');
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(keyFile(home), safeStorage.encryptString(value));
}

/** The key, or null when there is none or it cannot be decrypted (another Windows account, a damaged file). */
function readKey(home, safeStorage) {
  try { return safeStorage.decryptString(fs.readFileSync(keyFile(home))) || null; }
  catch { return null; }
}

function clearKey(home) { fs.rmSync(keyFile(home), { force: true }); }

/** The ops that call Claude: main adds the key to their payload, replacing anything the page put there. */
const KEYED_OPS = new Set(['send', 'compact', 'anthropic-models', 'cloud-test']);
function withKey(request, home, safeStorage) {
  if (!KEYED_OPS.has(request.op)) return request;
  const payload = { ...request.payload };
  delete payload.anthropicKey;
  const key = home ? readKey(home, safeStorage) : null;
  if (key) payload.anthropicKey = key;
  return { ...request, payload };
}

module.exports = { saveKey, readKey, clearKey, withKey };
