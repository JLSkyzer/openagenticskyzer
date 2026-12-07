import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commandName, enabledCommands, expandCommand, parseFrontMatter, resolveCommand, splitArguments } from '../core/plugin-commands.mts';

async function claudeHome(): Promise<string> {
  const home = await mkdtemp(join(tmpdir(), 'oa-cmd-'));
  const install = join(home, 'plugins', 'cache', 'deploy');
  await mkdir(join(install, 'commands', 'sub'), { recursive: true });
  await mkdir(join(install, '.claude-plugin'), { recursive: true });
  await writeFile(join(install, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'deploy', version: '1' }));
  await writeFile(join(install, 'commands', 'ship.md'), '---\ndescription: "Ship it"\nargument-hint: [env]\n---\nDeploy to $1 now. All: $ARGUMENTS\n');
  await writeFile(join(install, 'commands', 'sub', 'check.md'), 'Check things');
  await writeFile(join(home, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'deploy@m': [{ scope: 'user', installPath: install, version: '1' }] } }));
  return home;
}

test('front matter, names and arguments', () => {
  assert.deepEqual(parseFrontMatter('---\ndescription: "a b"\n---\nbody').meta, { description: 'a b' });
  assert.equal(parseFrontMatter('no front').body, 'no front');
  assert.equal(commandName('deploy', 'sub\\check.md'), 'deploy:sub-check');
  assert.deepEqual(splitArguments('prod "two words" x'), ['prod', 'two words', 'x']);
  assert.equal(expandCommand('Do $1 / $ARGUMENTS', 'a b'), 'Do a / a b');
  assert.equal(expandCommand('Plain', 'extra'), 'Plain\n\nextra');
});

test('only enabled plugins offer commands, with their description and no file path in the name', async () => {
  const home = await claudeHome();
  try {
    assert.deepEqual(await enabledCommands(home, []), []);
    const list = await enabledCommands(home, ['deploy@m']);
    assert.deepEqual(list.map(c => c.name).sort(), ['deploy:ship', 'deploy:sub-check']);
    assert.equal(list.find(c => c.name === 'deploy:ship')?.description, 'Ship it');
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('resolveCommand fills in the arguments and refuses unknown or non enabled commands', async () => {
  const home = await claudeHome();
  try {
    assert.match((await resolveCommand(home, ['deploy@m'], 'deploy:ship', 'prod fast')) ?? '', /^Deploy to prod now\. All: prod fast$/);
    assert.equal(await resolveCommand(home, [], 'deploy:ship', ''), null);
    assert.equal(await resolveCommand(home, ['deploy@m'], '../../etc/passwd', ''), null);
    assert.equal(await resolveCommand(home, ['deploy@m'], 'deploy:nope', ''), null);
  } finally { await rm(home, { recursive: true, force: true }); }
});
