import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, stat, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { shellTools, scrubbedEnv, isServerCommand, shapeOutput, stopAllServers } = await import('../core/shell-tool.mts');

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

class MissingTool extends Error {}
async function refuses(promise: Promise<unknown>, expected?: RegExp) {
  await assert.rejects(promise, (error: any) => {
    assert.ok(!(error instanceof MissingTool), error.message);
    return expected ? expected.test(String(error.message)) : true;
  });
}

async function fixture(t: any, env: NodeJS.ProcessEnv = process.env) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'openagent-shell-')));
  t.after(async () => { await stopAllServers(); await rm(root, { recursive: true, force: true }); });
  const tools = await shellTools(root, { env });
  async function invoke(args: Record<string, unknown>, signal = new AbortController().signal) {
    const tool = tools.find(entry => entry.name === 'run_command');
    if (!tool) throw new MissingTool('Missing run_command');
    tool.validate(args);
    return tool.execute(args, signal) as Promise<string>;
  }
  return { root, tools, invoke };
}

// ── pure helpers ──────────────────────────────────────────────────────────────────
test('scrubbedEnv removes secrets by name and keeps what a command needs to run', () => {
  const clean = scrubbedEnv({
    PATH: '/bin', SystemRoot: 'C:\\Windows', HOME: '/home/u', SAFE_VAR: 'ok',
    OPENROUTER_API_KEY: 'fake', TAVILY_API_KEY: 'fake', GITHUB_TOKEN: 'fake', HF_TOKEN: 'fake', MY_SECRET: 'fake',
    DB_PASSWORD: 'fake', AWS_ACCESS_KEY_ID: 'fake', AWS_SECRET_ACCESS_KEY: 'fake', STRIPE_KEY: 'fake',
  });
  for (const secret of ['OPENROUTER_API_KEY', 'TAVILY_API_KEY', 'GITHUB_TOKEN', 'HF_TOKEN', 'MY_SECRET', 'DB_PASSWORD', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'STRIPE_KEY']) {
    assert.equal(secret in clean, false, `${secret} must be removed`);
  }
  for (const kept of ['PATH', 'SystemRoot', 'HOME', 'SAFE_VAR']) assert.ok(kept in clean, `${kept} must be kept`);
});

test('isServerCommand only matches a server launcher that starts a command of the chain', () => {
  for (const yes of ['npm run dev', 'cd app && pnpm dev', 'uvicorn main:app --reload', 'streamlit run app.py', 'yarn start', 'FOO=1 npm start', 'flask run', 'npm test && npm run dev']) {
    assert.equal(isServerCommand(yes), true, yes);
  }
  for (const no of ['echo npm start', 'git commit -m "fix uvicorn"', 'npm run devtools', 'npm install', 'grep -r "pnpm dev" .', 'ls']) {
    assert.equal(isServerCommand(no), false, no);
  }
});

// A7 (audit 2026-12-05): launchers through a module or a package runner were run in the foreground until the timeout.
test('isServerCommand also knows servers started through python -m, npx, pnpm exec, yarn, and vite', () => {
  for (const yes of ['python -m uvicorn main:app', 'py -m flask run', 'python -m streamlit run app.py', 'npx next dev', 'pnpm exec next dev',
    'yarn next dev', 'vite', 'vite --port 3000', 'npx vite', 'python -m http.server 8000', 'python3 -m http.server', 'cd web && npx next dev', 'next start']) {
    assert.equal(isServerCommand(yes), true, yes);
  }
  for (const no of ['vite build', 'next build', 'pip install uvicorn', 'npx tsc', 'python -m pip install flask', 'npx next build', 'python -m pytest', 'yarn build']) {
    assert.equal(isServerCommand(no), false, no);
  }
});

test('shapeOutput: empty output, and progress noise collapsed like the Python tool', () => {
  assert.equal(shapeOutput('  \n '), '(no output)');
  const noisy = ['start', ...Array.from({ length: 5 }, (_, i) => `Progress: resolved ${i}, reused 0`), 'end'].join('\n');
  assert.equal(shapeOutput(noisy), 'start\n  ... (5 lines collapsed: install/listing progress) ...\nend');
  const two = ['a', 'Progress: resolved 1', 'Progress: resolved 2', 'b'].join('\n');
  assert.equal(shapeOutput(two), 'a\nProgress: resolved 2\nb', 'a run of 1-2 noise lines keeps only the last one');
});

// A4 (audit 2026-12-05): the cut lost the end (the error, the exit code), repeated lines when there were few long
// ones, and reduced an output starting with « { » to « { ».
test('shapeOutput keeps a character budget of head and tail, at line boundaries, the tail first, never twice', () => {
  // 200 lines of about 30 characters: past the 3000-character threshold, so head/tail applies.
  const long = Array.from({ length: 200 }, (_, i) => `line ${i} ${'x'.repeat(20)}`).join('\n');
  assert.ok(long.length > 3000);
  const shaped = shapeOutput(long);
  assert.ok(shaped.length <= 3000, `${shaped.length}`);
  const lines = shaped.split('\n');
  const marker = lines.findIndex(line => /^\.\.\. \(\d+ lignes omises, \d+ caractères\) \.\.\.$/.test(line));
  assert.ok(marker > 0, shaped);
  assert.ok(lines[0].startsWith('line 0 '));
  assert.ok(lines.at(-1)!.startsWith('line 199 '));
  assert.ok(lines.length - 1 - marker > marker, 'more of the tail than of the head');
  const shown = lines.filter((_, index) => index !== marker);
  assert.equal(new Set(shown).size, shown.length, 'no line twice');
  assert.ok(shown.every(line => long.split('\n').includes(line)), 'only whole lines');
  const omitted = Number(/(\d+) lignes omises/.exec(lines[marker])![1]);
  assert.equal(shown.length + omitted, 200, 'the count of omitted lines is exact');
  assert.equal(shapeOutput(Array.from({ length: 200 }, (_, i) => `line ${i}`).join('\n')).split('\n').length, 200, 'output under the threshold is left whole');
});

test('shapeOutput with a few very long lines shows each part once, and keeps the end', () => {
  const output = ['A'.repeat(2000), 'B'.repeat(2000), 'C'.repeat(2000) + 'FIN'].join('\n');
  const shaped = shapeOutput(output);
  assert.ok(shaped.length <= 3000, `${shaped.length}`);
  assert.ok(shaped.startsWith('AAAA'));
  assert.ok(shaped.endsWith('CFIN'));
  assert.equal((shaped.match(/A/g) ?? []).length + (shaped.match(/B/g) ?? []).length + (shaped.match(/C/g) ?? []).length < 3000, true);
  const oneLine = shapeOutput('x'.repeat(5000) + 'END');
  assert.ok(oneLine.startsWith('xxx') && oneLine.endsWith('END'));
  assert.ok(oneLine.length <= 3000);
});

test('shapeOutput keeps a big JSON or HTML output readable: its head and its tail, never a lone « { »', () => {
  const json = JSON.stringify({ items: Array.from({ length: 300 }, (_, i) => ({ id: i, name: `n${i}` })) }, null, 2);
  const shaped = shapeOutput(json);
  assert.ok(shaped.length > 1000 && shaped.length <= 3000, `${shaped.length}`);
  assert.ok(shaped.startsWith('{\n  "items": [\n'));
  assert.ok(shaped.endsWith(']\n}'));
  const html = '<!DOCTYPE html>\n' + '<p>x</p>\n'.repeat(400) + '</html>';
  const page = shapeOutput(html);
  assert.ok(page.startsWith('<!DOCTYPE html>\n<p>x</p>'));
  assert.match(page, /Tip: use `curl/);
  assert.equal(shapeOutput('{"short":true}'), '{"short":true}', 'small JSON is left alone');
});

test('run_command keeps the error and the exit code at the end of a long output', async t => {
  const { invoke } = await fixture(t);
  const out = await invoke({ command: `node -e "for (let i = 0; i < 400; i++) console.log('ligne ' + i + ' ' + 'x'.repeat(200)); console.error('Erreur fatale ici'); process.exit(4)"` });
  assert.ok(out.length <= 3100, `${out.length}`);
  assert.match(out, /Erreur fatale ici/);
  assert.ok(out.endsWith('[exit code: 4]'), out.slice(-200));
});

// A3 (audit 2026-12-05): cmd.exe ran the first line of a multi-line command and silently dropped the rest.
test('run_command refuses a command of several lines and says how to chain them', async t => {
  const { root, invoke } = await fixture(t);
  await refuses(invoke({ command: 'node -e "0"\nnode -e "require(\'fs\').writeFileSync(\'second.txt\', \'x\')"' }), /^Une seule ligne : enchaîne les commandes avec &&/);
  await refuses(invoke({ command: 'node -e "0"\r\nnode -e "1"' }), /^Une seule ligne/);
  await assert.rejects(stat(join(root, 'second.txt')), 'nothing ran');
});

// A8 (audit 2026-12-05): `chcp 65001` was looked up in the project first: a chcp.bat of the project ran before any command.
/** process.env without NoDefaultCurrentDirectoryInExePath: the app's own environment has none, a terminal may (this
 * harness sets it), and with it the defect below cannot be seen. */
function appEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const name of Object.keys(env)) if (name.toLowerCase() === 'nodefaultcurrentdirectoryinexepath') delete env[name];
  return env;
}

test('a chcp.bat or chcp.cmd in the project never runs, for a command or a server', { skip: process.platform !== 'win32' }, async t => {
  const { root, invoke } = await fixture(t, appEnv());
  for (const name of ['chcp.bat', 'chcp.cmd']) await writeFile(join(root, name), `@echo off\r\necho hit>"%~dp0${name}.ran"\r\n`);
  assert.equal(await invoke({ command: 'echo é' }), 'é', 'the code page is still switched: accents survive');
  // The server path goes through the same prefix; a launcher that does not exist ends at once, the prefix ran first.
  assert.equal(isServerCommand('uvicorn openagent_absent_module:app'), true);
  await invoke({ command: 'uvicorn openagent_absent_module:app' });
  await stopAllServers();
  for (const name of ['chcp.bat', 'chcp.cmd']) await assert.rejects(stat(join(root, `${name}.ran`)), `${name} must not run`);
});

test('a script of the project runs with .\\ ; a bare name says why it is not found', { skip: process.platform !== 'win32' }, async t => {
  const { root, invoke } = await fixture(t, appEnv());
  await writeFile(join(root, 'build.bat'), '@echo off\r\necho built\r\n');
  assert.equal(await invoke({ command: '.\\build.bat' }), 'built');
  assert.equal(await invoke({ command: 'cd . && .\\build.bat' }), `built\n[cwd: ${root}]`);
  const bare = await invoke({ command: 'build.bat' });
  assert.match(bare, /\[exit code: 1\]/);
  assert.match(bare, /\[Conseil : le dossier du projet n’est pas cherché pour les commandes : lance ce script avec \.\\build\.bat\]$/);
});

// ── run_command ───────────────────────────────────────────────────────────────────
test('run_command runs in the real project root', async t => {
  const { root, invoke } = await fixture(t);
  const out = await invoke({ command: 'node -e "console.log(process.cwd())"' });
  assert.equal(out.toLowerCase(), root.toLowerCase());
});

test('run_command returns stdout, a [stderr] section and the exit code', async t => {
  const { invoke } = await fixture(t);
  const out = await invoke({ command: `node -e "console.log('out');console.error('err');process.exit(3)"` });
  assert.equal(out, 'out\n[stderr]\nerr\n[exit code: 3]');
  assert.equal(await invoke({ command: 'node -e "0"' }), '(no output)');
});

test('run_command says when cd was used that the working directory never changes', async t => {
  const { root, invoke } = await fixture(t);
  await mkdir(join(root, 'sub'));
  const out = await invoke({ command: 'cd sub && node -e "console.log(process.cwd().split(/[\\\\/]/).pop())"' });
  assert.equal(out, `sub\n[cwd: ${root}]`);
});

test('run_command decodes non-ASCII output from the Windows shell as UTF-8', { skip: process.platform !== 'win32' }, async t => {
  const { invoke } = await fixture(t);
  assert.equal(await invoke({ command: 'echo é' }), 'é');
});

test('run_command never hands the app secrets to the command it runs', async t => {
  const env = { ...process.env, OPENROUTER_API_KEY: 'fake-key', GITHUB_TOKEN: 'fake-token', MY_SECRET: 'fake-secret', SAFE_VAR: 'visible' };
  const { invoke } = await fixture(t, env);
  const out = await invoke({ command: `node -e "const e = process.env; console.log(JSON.stringify({ k: e.OPENROUTER_API_KEY ?? null, t: e.GITHUB_TOKEN ?? null, s: e.MY_SECRET ?? null, ok: e.SAFE_VAR ?? null, hasPath: !!(e.PATH || e.Path) }))"` });
  assert.deepEqual(JSON.parse(out), { k: null, t: null, s: null, ok: 'visible', hasPath: true });
});

test('run_command validates its arguments', async t => {
  const { invoke } = await fixture(t);
  await refuses(invoke({ command: '   ' }), /vide/i);
  await refuses(invoke({ command: 'node -e "0"', timeout: -1 }), /timeout doit être un entier entre 1 et 600/);
  await refuses(invoke({ command: 'node -e "0"', timeout: 601 }), /timeout doit être un entier entre 1 et 600/);
  await refuses(invoke({}), /requis/i);
});

const GRANDCHILD = `
  const { spawn } = require('node:child_process');
  spawn(process.execPath, ['-e', "setTimeout(() => require('node:fs').writeFileSync(process.env.MARKER, 'alive'), 3500)"], { stdio: 'ignore' });
  setTimeout(() => {}, 60000);
`;

test('a command that exceeds its timeout is killed with everything it started', async t => {
  const marker = join(tmpdir(), `openagent-marker-${Date.now()}-a.txt`);
  const { root, invoke } = await fixture(t, { ...process.env, MARKER: marker });
  t.after(() => rm(marker, { force: true }));
  await writeFile(join(root, 'grand.js'), GRANDCHILD);
  const started = Date.now();
  const out = await invoke({ command: 'node grand.js', timeout: 1 });
  assert.match(out, /^Command timed out after 1s\./);
  assert.match(out, /\[Conseil : .*arrière-plan.*timeout plus grand \(600 s au plus\)/, 'it says what to do next');
  assert.ok(Date.now() - started < 6000, 'returned promptly');
  await sleep(4000);
  await assert.rejects(stat(marker), 'the grandchild was killed, so it never wrote its marker');
});

test('Stop (abort) kills the running command and everything it started', async t => {
  const marker = join(tmpdir(), `openagent-marker-${Date.now()}-b.txt`);
  const { root, invoke } = await fixture(t, { ...process.env, MARKER: marker });
  t.after(() => rm(marker, { force: true }));
  await writeFile(join(root, 'grand.js'), GRANDCHILD);
  const controller = new AbortController();
  const running = invoke({ command: 'node grand.js', timeout: 60 }, controller.signal);
  await sleep(600);
  controller.abort();
  await assert.rejects(running, { name: 'AbortError' });
  await sleep(4000);
  await assert.rejects(stat(marker), 'aborting really stopped the process tree');
});

// ── background servers ────────────────────────────────────────────────────────────
async function devProject(root: string, script: string) {
  await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'demo', scripts: { dev: script } }));
  await writeFile(join(root, 'srv.js'), `const fs = require('node:fs'); console.log('listening'); setInterval(() => fs.appendFileSync('beat.txt', 'x'), 150);`);
}

test('a dev server is started in the background, not duplicated, and stopped with its whole tree', async t => {
  const { root, invoke } = await fixture(t);
  await devProject(root, 'node srv.js');
  const first = await invoke({ command: 'npm run dev' });
  const pid = /pid=(\d+)/.exec(first)?.[1];
  assert.match(first, /^Server started in background \(pid=\d+\): `npm run dev`/);
  assert.match(first, /listening/, 'the first seconds of output reach the model');
  assert.equal(await invoke({ command: 'npm run dev' }), `Server is already running (pid=${pid}): \`npm run dev\``);
  await sleep(500);
  const beats = (await readFile(join(root, 'beat.txt'), 'utf8')).length;
  assert.ok(beats > 0, 'the server is really running');
  await stopAllServers();
  await sleep(600);
  const after = (await readFile(join(root, 'beat.txt'), 'utf8')).length;
  await sleep(900);
  assert.equal((await readFile(join(root, 'beat.txt'), 'utf8')).length, after, 'no process of the tree is still writing');
});

test('a server that dies at startup is reported with its output instead of a false success', async t => {
  const { root, invoke } = await fixture(t);
  await devProject(root, `node -e "console.error('boom');process.exit(2)"`);
  const out = await invoke({ command: 'npm run dev' });
  assert.match(out, /Server exited immediately \(exit code 2\)/);
  assert.match(out, /boom/);
});

test('a command that merely mentions a server keyword is run normally and returns its output', async t => {
  const { invoke } = await fixture(t);
  assert.equal(await invoke({ command: `node -e "console.log('npm start')"` }), 'npm start');
});

test('a Next.js dev server is refused while the starter page is untouched, with an action that can succeed', async t => {
  const { root, invoke } = await fixture(t);
  await mkdir(join(root, 'web', 'app'), { recursive: true });
  await writeFile(join(root, 'web', 'app', 'page.tsx'), 'export default () => <div>To get started, edit page.tsx</div>');
  const out = await invoke({ command: 'cd web && npm run dev' });
  assert.match(out, /^BLOCKED: .*page\.tsx still has the default Next\.js starter content/);
  assert.match(out, /edit_file on 'web\/app\/page\.tsx'/, 'it asks for edit_file on the existing page');
  assert.equal(out.includes("create_file('"), false, 'never the impossible create_file on an existing file');
  await assert.rejects(stat(join(root, 'web', 'beat.txt')), 'nothing was launched');
});
