const REAL_ENDPOINT = 'https://huggingface.co/api/whoami-v2';

export interface HfTokenResult {
  name: string;
}

/** Where the token is set, as the settings window names it (Réglages › Général › section HuggingFace). */
export const HF_TOKEN_PLACE = 'Réglages › Général › HuggingFace';
/** A 401/403 to a request that carried the token: Hugging Face refuses the token itself. */
export const hfTokenRefused = (status: number) =>
  `Hugging Face refuse ce jeton (HTTP ${status}) : il est révoqué, expiré ou mal copié. Corrige-le ou retire-le dans ${HF_TOKEN_PLACE}.`;

/**
 * Validates a HuggingFace access token the same way settings.py's _test_token did: a real GET
 * against whoami-v2 with the token as a bearer, resolving with the account name on success.
 * A failure says which it is: the token refused (401/403), the rate limit (429), an error of Hugging Face (5xx), no
 * network, or a delay. `baseUrl` is overridable only by tests — production always hits the real HuggingFace API.
 */
export async function testHfToken(token: string, options: { baseUrl?: string; timeoutMs?: number } = {}): Promise<HfTokenResult> {
  const trimmed = (token ?? '').trim();
  if (!trimmed) throw new Error('Jeton vide.');
  const { baseUrl = REAL_ENDPOINT, timeoutMs = 8000 } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response: Response;
    try {
      // `redirect: 'manual'`: the token is never carried to another address than the one asked; a redirect is said below.
      response = await fetch(baseUrl, { headers: { Authorization: `Bearer ${trimmed}` }, signal: controller.signal, redirect: 'manual' });
    } catch (error: any) {
      if (error?.name === 'AbortError') throw new Error(`Délai dépassé (>${timeoutMs / 1000}s) : Hugging Face ne répond pas. Ton jeton n’a pas pu être testé.`);
      throw new Error('Hugging Face est injoignable : vérifie ta connexion à internet. Ton jeton n’a pas pu être testé.');
    }
    const { status } = response;
    if (!response.ok) await response.body?.cancel().catch(() => {});
    if (status >= 300 && status < 400) throw new Error(`Hugging Face a répondu par une redirection (HTTP ${status}) : ton jeton n’y est pas envoyé, il n’a pas pu être testé.`);
    if (status === 401 || status === 403) throw new Error(hfTokenRefused(status));
    if (status === 429) throw new Error(`Hugging Face limite les requêtes pour le moment (HTTP 429). Réessaie dans un instant : ton jeton n’est pas en cause.`);
    if (status >= 500) throw new Error(`Hugging Face a une erreur de son côté (HTTP ${status}). Réessaie plus tard : ton jeton n’est pas en cause.`);
    if (!response.ok) throw new Error(`Réponse inattendue de Hugging Face (HTTP ${status}).`);
    let info: unknown;
    try { info = await response.json(); }
    catch { throw new Error('Réponse inattendue de Hugging Face.'); }
    if (!info || typeof (info as any).name !== 'string') throw new Error('Réponse inattendue de Hugging Face.');
    return { name: (info as any).name };
  } finally {
    clearTimeout(timer);
  }
}
