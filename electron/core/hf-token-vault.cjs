// The Hugging Face token, kept by the main process only, encrypted by the system (Electron safeStorage) in
// <data home>/hf-token.bin. Same discipline as the cloud keys (cloud-keys.cjs): the page can set or clear it, never read
// it back. The worker cannot call safeStorage, so main adds the token to the payload of every op it forwards
// (`hfToken`, replacing anything the page put there); the worker keeps it in memory only.
const fs = require('node:fs');
const path = require('node:path');

const tokenFile = home => path.join(home, 'hf-token.bin');
const MAX_LENGTH = 1000;
/** The ops whose result carries `hf_token_configured`: main corrects it, because config.json no longer holds the token. */
const SETTINGS_OPS = new Set(['global-settings', 'save-global-settings', 'settings', 'save_settings', 'reset-global-settings']);

function normalize(value) {
  const token = typeof value === 'string' ? value.trim() : '';
  if (token.length > MAX_LENGTH || /\s/.test(token)) throw new Error('Jeton invalide : colle le jeton entier, sans espace.');
  return token;
}

function save(home, token, safeStorage) {
  const value = normalize(token);
  if (!value) return clear(home);
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Chiffrement du système indisponible : le jeton n’est pas enregistré.');
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(tokenFile(home), safeStorage.encryptString(value));
}

/** The token, or null when there is none or it cannot be decrypted. */
function read(home, safeStorage) {
  try { return safeStorage.decryptString(fs.readFileSync(tokenFile(home))) || null; }
  catch { return null; }
}

function clear(home) { fs.rmSync(tokenFile(home), { force: true }); }
const has = home => fs.existsSync(tokenFile(home));

/**
 * Moves a token left in config.json (an older version, or the old Python app) into the vault, then removes it from the
 * file. Nothing is removed unless the encrypted copy was written. Returns true when a token was moved.
 */
function migrateFromConfig(home, safeStorage) {
  const file = path.join(home, 'config.json');
  let config;
  try { config = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return false; }
  if (!config || typeof config !== 'object' || typeof config.hf_token !== 'string' || !config.hf_token.trim()) return false;
  if (!has(home)) {
    try { save(home, config.hf_token, safeStorage); } catch { return false; }
    if (!has(home)) return false;
  }
  delete config.hf_token;
  const temp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(temp, JSON.stringify(config, null, 2), 'utf8');
  fs.renameSync(temp, file);
  return true;
}

/** Takes `hf_token` out of a settings patch the page sent and stores it; leaves every other key alone. */
function takeFromPatch(request, home, safeStorage) {
  const key = request.op === 'save-global-settings' ? 'patch' : request.op === 'save_settings' ? 'settings' : null;
  const body = key ? request.payload?.[key] : null;
  if (!body || typeof body !== 'object' || !('hf_token' in body)) return request;
  save(home, body.hf_token, safeStorage);
  const { hf_token: _taken, ...rest } = body;
  return { ...request, payload: { ...request.payload, [key]: rest } };
}

/** Adds the token to the payload of a forwarded op, replacing anything the page put there. */
function withToken(request, home, safeStorage) {
  const payload = { ...request.payload };
  delete payload.hfToken;
  const token = home ? read(home, safeStorage) : null;
  if (token) payload.hfToken = token;
  return { ...request, payload };
}

/** The answer of a settings op, with `hf_token_configured` taken from the vault (config.json no longer has the token). */
function fixAnswer(op, value, home) {
  if (!SETTINGS_OPS.has(op) || !value || typeof value !== 'object') return value;
  return { ...value, hf_token_configured: Boolean(home) && has(home) };
}

module.exports = { save, read, clear, has, migrateFromConfig, takeFromPatch, withToken, fixAnswer, SETTINGS_OPS };
