import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { installPermissionHandlers, chooseLoadTarget } = createRequire(import.meta.url)('../main.cjs');

function install(origin: string) {
  const handlers: { request?: any; check?: any } = {};
  installPermissionHandlers({
    setPermissionRequestHandler: (h: any) => { handlers.request = h; },
    setPermissionCheckHandler: (h: any) => { handlers.check = h; },
  }, origin);
  const ask = (permission: string, details: any) => { let verdict: boolean | undefined; handlers.request(null, permission, (v: boolean) => { verdict = v; }, details); return verdict; };
  const check = (permission: string, origin: string, details: any) => handlers.check(null, permission, origin, details);
  return { ask, check };
}

const BUILT = 'file:///C:/app/renderer-dist/';
const PAGE = 'file:///C:/app/renderer-dist/index.html';

test('the app page gets the microphone, audio alone', () => {
  const { ask, check } = install(BUILT);
  assert.equal(ask('media', { mediaTypes: ['audio'], requestingUrl: PAGE }), true);
  assert.equal(check('media', PAGE, { mediaType: 'audio' }), true);
});

test('the camera is refused, alone or with the microphone', () => {
  const { ask, check } = install(BUILT);
  assert.equal(ask('media', { mediaTypes: ['video'], requestingUrl: PAGE }), false);
  assert.equal(ask('media', { mediaTypes: ['audio', 'video'], requestingUrl: PAGE }), false);
  assert.equal(ask('media', { requestingUrl: PAGE }), false, 'no declared type: refused');
  assert.equal(check('media', PAGE, { mediaType: 'video' }), false);
  assert.equal(check('media', PAGE, {}), false);
});

test('another origin never gets the microphone', () => {
  const { ask, check } = install(BUILT);
  assert.equal(ask('media', { mediaTypes: ['audio'], requestingUrl: 'https://example.com/' }), false);
  assert.equal(ask('media', { mediaTypes: ['audio'], requestingUrl: 'artifact://x/index.html' }), false);
  assert.equal(ask('media', { mediaTypes: ['audio'], requestingUrl: '' }), false);
  assert.equal(ask('media', { mediaTypes: ['audio'] }), false);
  assert.equal(check('media', 'https://example.com', { mediaType: 'audio' }), false);
});

test('full screen (a video player in the chat) is for the app page only', () => {
  const { ask, check } = install(BUILT);
  assert.equal(ask('fullscreen', { requestingUrl: PAGE }), true);
  assert.equal(check('fullscreen', PAGE, {}), true);
  assert.equal(ask('fullscreen', { requestingUrl: 'https://example.com/' }), false);
  assert.equal(check('fullscreen', 'https://example.com', {}), false);
  assert.equal(ask('fullscreen', {}), false);
});

test('every other permission is refused, even for the app page', () => {
  const { ask, check } = install(BUILT);
  for (const permission of ['notifications', 'geolocation', 'clipboard-read', 'midi', 'display-capture', 'openExternal']) {
    assert.equal(ask(permission, { requestingUrl: PAGE, mediaTypes: ['audio'] }), false, permission);
    assert.equal(check(permission, PAGE, { mediaType: 'audio' }), false, permission);
  }
});

test('the dev server page is the app only on its own origin', () => {
  const dev = chooseLoadTarget({ isPackaged: false, devFlag: '1' }).target;
  const { ask } = install(dev);
  assert.equal(ask('media', { mediaTypes: ['audio'], requestingUrl: `${dev}/index.html` }), true);
  assert.equal(ask('media', { mediaTypes: ['audio'], requestingUrl: 'http://localhost:9999/' }), false);
  assert.equal(ask('media', { mediaTypes: ['audio'], requestingUrl: PAGE }), false, 'a file page is not the dev server');
});
