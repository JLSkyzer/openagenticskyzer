// Which links of a model's reply may be clicked. The reply is untrusted: main.cjs opens in the system browser only the
// `https://` addresses its window-open handler is given, and cancels every navigation of the app's own page. So only an
// absolute https address becomes a link (opened in a new window, which that handler turns into the browser); anything
// else (another scheme, a relative path, an anchor) stays plain text. Nothing is widened in main.cjs.

/** The address to open, normalised (what main.cjs's `startsWith('https://')` accepts), or null: not a link. */
export function externalHref(href: string | undefined | null): string | null {
  if (!href) return null;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  return url.protocol === 'https:' ? url.href : null;
}
