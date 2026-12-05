import { test } from 'node:test';
import assert from 'node:assert/strict';
import { permissionView, SUMMARY_MAX } from '../renderer-src/src/state/permission-view.ts';

const longPath = `D:\\projets\\${'dossier-tres-long\\'.repeat(8)}fin-du-chemin.md`;

test('outside the shell, a path or an address is shown IN FULL, whatever its length', () => {
  const view = permissionView({ tool: 'create_file', category: 'files', arguments: { path: longPath, content: 'x'.repeat(500) } });
  assert.equal(view.command, null);
  assert.deepEqual(view.targets, [{ name: 'path', value: longPath }], 'the end of the path is readable before approving');

  const web = permissionView({ tool: 'fetch_url', category: 'web', arguments: { url: `https://example.com/${'a'.repeat(200)}?fin=1` } });
  assert.equal(web.targets[0].value.endsWith('?fin=1'), true);

  const moved = permissionView({ tool: 'move_file', arguments: { source: 'a.txt', destination: 'b/a.txt' } });
  assert.deepEqual(moved.targets.map(target => target.name), ['source', 'destination']);
});

test('the summary line stays short, and every argument can be read in full in the detail', () => {
  const view = permissionView({ tool: 'create_file', arguments: { path: longPath, content: 'x'.repeat(500) } });
  assert.ok(view.summary.length <= SUMMARY_MAX + 1);
  assert.ok(view.summary.endsWith('…'));
  assert.ok(view.detail.includes('x'.repeat(500)), 'nothing is cut in the detail');
  assert.ok(view.detail.includes('fin-du-chemin.md'));
  assert.equal(view.truncated, true);
  const short = permissionView({ tool: 'read_file', arguments: { path: 'a.md' } });
  assert.equal(short.truncated, false);
  assert.equal(short.summary, '{"path":"a.md"}');
});

test('a shell command keeps its own full display; arguments that are not text are not taken for a path', () => {
  const shell = permissionView({ tool: 'run_command', category: 'shell', arguments: { command: 'echo FIN' } });
  assert.equal(shell.command, 'echo FIN');
  const odd = permissionView({ tool: 'x', arguments: { path: 42, url: '' } });
  assert.deepEqual(odd.targets, []);
});
