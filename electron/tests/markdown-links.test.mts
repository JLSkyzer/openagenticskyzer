import { test } from 'node:test';
import assert from 'node:assert/strict';
import { externalHref } from '../renderer-src/src/markdown/links.ts';

// The model's replies are untrusted. main.cjs denies every new window and opens only `https://` addresses in the
// system browser (setWindowOpenHandler); every navigation of the app's own page is cancelled (will-navigate).

test('an https link becomes clickable, with its full address', () => {
  assert.equal(externalHref('https://example.com/a?b=1#c'), 'https://example.com/a?b=1#c');
  assert.equal(externalHref('HTTPS://Example.com'), 'https://example.com/', 'normalised to the spelling main.cjs accepts');
  assert.ok(externalHref('https://example.com')!.startsWith('https://'));
});

test('any other scheme, a relative or a malformed address stays plain text', () => {
  for (const href of [
    'http://example.com',
    'javascript:alert(1)',
    ' javascript:alert(1)',
    'file:///C:/Windows/win.ini',
    'data:text/html,<b>x</b>',
    'mailto:a@b.c',
    'oa-artifact://x',
    '/relative/path',
    '#anchor',
    'example.com',
    'https//missing-colon',
    '',
    undefined,
  ]) {
    assert.equal(externalHref(href), null, String(href));
  }
});
