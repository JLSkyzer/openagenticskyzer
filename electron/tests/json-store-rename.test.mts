// Windows refuses to rename over a file another handle holds (a read in flight, an antivirus): a settings save then
// failed with EPERM. The store retries. A read-only target stands in for the lock: it refuses the rename until freed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JsonStore } from '../core/json-store.mts';
import { removeAtEnd } from './teardown.mts';

test('a write whose target is briefly refused succeeds once it is free', { skip: process.platform !== 'win32' }, async t => {
  const home = await mkdtemp(join(tmpdir(), 'openagent-json-rename-'));
  removeAtEnd(t, home);
  const file = join(home, 'config.json');
  await writeFile(file, '{"a":1}\n');
  await chmod(file, 0o444);
  const freed = new Promise<void>(resolve => setTimeout(() => { void chmod(file, 0o666).then(resolve, resolve); }, 400));
  await new JsonStore().update(file, { a: 0 }, () => ({ a: 2 }), { backup: false });
  await freed;
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { a: 2 });
  assert.deepEqual(await readdir(home), ['config.json'], 'no temporary file is left');
});
