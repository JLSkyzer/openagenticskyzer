import { spawn, type ChildProcess } from 'node:child_process';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { AgentTool } from './agent.mts';
import { killTree, runProcess } from './process.mts';
import { defineTool } from './tool-kit.mts';
import { backgroundTools, stopAllBackground } from './background-process.mts';

// ── environment ───────────────────────────────────────────────────────────────────
// A command the model runs must not inherit the app's secrets: `printenv`/`env` would hand
// them straight back. Names are matched, not values, so nothing needs to be known in advance.
const SECRET_NAME = /API[_-]?KEY|ACCESS[_-]?KEY|SECRET|TOKEN|PASSW(?:OR)?D|CREDENTIAL|PRIVATE[_-]?KEY|_KEY$/i;
const NO_CWD_SEARCH = 'NoDefaultCurrentDirectoryInExePath';
/**
 * The environment a command runs with: the app's, without its secrets. On Windows it also sets
 * NoDefaultCurrentDirectoryInExePath: cmd.exe then never looks for a command in the project folder (a chcp.bat or
 * git.cmd placed in a project would run instead of the real one, audit A8); a script of the project runs with `.\`.
 */
export function scrubbedEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined || SECRET_NAME.test(name) || name.toLowerCase() === NO_CWD_SEARCH.toLowerCase()) continue;
    clean[name] = value;
  }
  if (process.platform === 'win32') clean[NO_CWD_SEARCH] = '1';
  return clean;
}

/** The Windows shell's code page switched to UTF-8, by the system's chcp.com named in full: never one of the project. */
function utf8Prefix(env: NodeJS.ProcessEnv): string {
  const systemRoot = env.SystemRoot ?? env.SYSTEMROOT ?? env.windir ?? 'C:\\Windows';
  return `"${join(systemRoot, 'System32', 'chcp.com')}" 65001>nul & `;
}

// ── output shaping (ported from shell_exec.py: it protects the model's context window) ──
const MAX_OUTPUT_CHARS = 3000;
const HTML_TIP = '\nTip: use `curl -s -o /dev/null -w "%{http_code}"` to check status only.';
const NOISE = /^(?:Progress: resolved \d+|\++$|\.{3,}\/\S+ \|)/;
function collapseNoise(text: string): string {
  const result: string[] = [];
  let count = 0;
  let last = '';
  for (const line of text.split(/\r?\n/)) {
    if (NOISE.test(line)) { count++; last = line; continue; }
    if (count > 2) result.push(`  ... (${count} lines collapsed: install/listing progress) ...`);
    else if (count > 0) result.push(last);
    count = 0;
    result.push(line);
  }
  if (count > 2) result.push(`  ... (${count} lines collapsed) ...`);
  else if (count > 0) result.push(last);
  return result.join('\n');
}
/**
 * At most MAX_OUTPUT_CHARS characters of `raw`: a third for its beginning, the rest for its end (where an error and
 * the outcome are), each cut at a line when that keeps at least half of it, and between them how much was left out.
 * Nothing is shown twice. A JSON or HTML output is cut the same way (audit A4: it was reduced to its first line).
 */
export function shapeOutput(raw: string): string {
  const output = collapseNoise(raw.trim() || '(no output)');
  if (output.length <= MAX_OUTPUT_CHARS) return output;
  const start = output.slice(0, 200).trimStart().toLowerCase();
  const tip = start.startsWith('<!doctype') || start.startsWith('<html') ? HTML_TIP : '';
  const marker = (lines: number, chars: number) => `... (${lines} ligne${lines > 1 ? 's' : ''} omise${lines > 1 ? 's' : ''}, ${chars} caractères) ...`;
  const budget = MAX_OUTPUT_CHARS - tip.length - marker(output.length, output.length).length - 2;
  let head = output.slice(0, Math.floor(budget / 3));
  let tail = output.slice(output.length - (budget - head.length));
  const headEnd = head.lastIndexOf('\n');
  if (headEnd >= head.length / 2) head = head.slice(0, headEnd);
  const tailStart = tail.indexOf('\n');
  if (tailStart >= 0 && tailStart <= tail.length / 2) tail = tail.slice(tailStart + 1);
  const middle = output.slice(head.length, output.length - tail.length);
  // Lines left out whole: those between the first and the last line break of the middle.
  const hidden = Math.max(0, middle.split('\n').length - 2);
  return `${head}\n${marker(hidden, middle.length)}\n${tail}${tip}`;
}

// ── dev servers ───────────────────────────────────────────────────────────────────
const SERVER_KEYWORDS = [
  'streamlit run', 'uvicorn', 'flask run', 'fastapi run', 'fastapi dev', 'next dev', 'next start', 'http.server',
  'npm start', 'npm run dev', 'npm run start', 'yarn start', 'yarn dev',
  'pnpm dev', 'pnpm start', 'pnpm run dev', 'pnpm run start',
];
/** What runs a program on behalf of the command: a package runner, or Python running a module (audit A7). */
const RUNNER = /^(?:npx(?:\s+(?:-y|--yes))?|pnpm\s+(?:exec|dlx)|yarn(?:\s+exec)?|bunx|(?:python3?|py(?:\s+-3(?:\.\d+)?)?)\s+-m)\s+/;
const startsWith = (s: string, keyword: string) => s === keyword || s.startsWith(keyword + ' ');
/** Vite with no subcommand, or one that serves (`vite build` and `vite optimize` end on their own). */
const isVite = (s: string) => s === 'vite' || /^vite\s+(?:dev|serve|preview|-)/.test(s);

/**
 * True when a command of the chain STARTS with a server launcher, directly or through a package runner (npx, pnpm
 * exec, yarn) or `python -m`. Python matched the keyword anywhere, so `git commit -m "fix uvicorn"` was detached as a
 * server and its output lost.
 */
export function isServerCommand(command: string): boolean {
  const withoutQuotes = command.replace(/"[^"]*"|'[^']*'/g, '""');
  return withoutQuotes.split(/&&|\|\||[;|&\n]/).some(segment => {
    const s = segment.replace(/^\s*(?:[A-Za-z_]\w*=\S*\s+)*/, '').trim().toLowerCase().replace(/\s+/g, ' ');
    const run = s.replace(RUNNER, '');
    return SERVER_KEYWORDS.some(keyword => startsWith(s, keyword) || startsWith(run, keyword)) || isVite(run);
  });
}

interface RunningServer { child: ChildProcess }
const servers = new Map<string, RunningServer>();
const STARTUP_WINDOW_MS = 2500;
const alive = (child: ChildProcess) => child.exitCode === null && child.signalCode === null;

/** Stops every background server started by run_command, whole process trees included. */
export async function stopAllServers(): Promise<void> {
  await stopAllBackground();
  const running = [...servers.values()].map(entry => entry.child).filter(alive);
  servers.clear();
  await Promise.all(running.map(child => killTree(child)));
}

async function startServer(command: string, shellCommand: string, root: string, env: NodeJS.ProcessEnv): Promise<string> {
  const key = `${root}\n${command}`;
  const existing = servers.get(key)?.child;
  if (existing && alive(existing)) return `Server is already running (pid=${existing.pid}): \`${command}\``;

  const child = spawn(shellCommand, { shell: true, cwd: root, env, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
  servers.set(key, { child });
  // The first seconds of output are what tells the model the server really came up (or why not);
  // afterwards the pipes keep being drained and dropped so the server never blocks on them.
  let startup = '';
  let collecting = true;
  const onData = (chunk: Buffer) => { if (collecting && startup.length < 4000) startup += chunk.toString('utf8'); };
  child.stdout!.on('data', onData);
  child.stderr!.on('data', onData);

  const outcome = await new Promise<{ code: number | null } | { error: Error } | null>(resolveOutcome => {
    const timer = setTimeout(() => resolveOutcome(null), STARTUP_WINDOW_MS);
    child.once('exit', code => { clearTimeout(timer); resolveOutcome({ code }); });
    child.once('error', error => { clearTimeout(timer); resolveOutcome({ error }); });
  });
  collecting = false;
  if (outcome !== null) {
    servers.delete(key);
    if ('error' in outcome) return `Error executing command: ${outcome.error.message}`;
    return `Server exited immediately (exit code ${outcome.code}):\n${shapeOutput(startup)}`;
  }
  return `Server started in background (pid=${child.pid}): \`${command}\`` + (startup.trim() ? `\n[startup output]\n${shapeOutput(startup)}` : '');
}

// ── Next.js starter gate (ported): do not serve the untouched create-next-app page ──
const NEXT_DEFAULT_MARKERS = ['vercel.svg', 'next.svg', 'create-next-app', 'To get started, edit', 'get-started'];
async function checkNextPage(command: string, root: string): Promise<string | null> {
  if (!['pnpm run dev', 'npm run dev', 'next dev'].some(keyword => command.toLowerCase().includes(keyword))) return null;
  const cd = /^cd\s+"?([^"&]+?)"?\s*&&/.exec(command);
  const projectDir = cd ? resolve(root, cd[1].trim()) : root;
  const inside = relative(root, projectDir);
  if (inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside)) return null;
  for (const candidate of [join(projectDir, 'app', 'page.tsx'), join(projectDir, 'src', 'app', 'page.tsx')]) {
    let content: string;
    try {
      const info = await lstat(candidate);
      if (!info.isFile() || info.size > 1024 * 1024) continue;
      content = await readFile(candidate, 'utf8');
    } catch { continue; }
    if (NEXT_DEFAULT_MARKERS.some(marker => content.includes(marker))) {
      const rel = relative(root, candidate).split(sep).join('/');
      // The page exists by definition here, and create_file never overwrites: ask for an action that can succeed.
      return `BLOCKED: ${rel} still has the default Next.js starter content (found default marker).\n` +
        'You MUST replace it with the real landing page that imports and renders your components before launching the dev server.\n' +
        `Read it with read_file('${rel}'), then call edit_file on '${rel}' to replace the starter markup with the full page content.`;
    }
  }
  return null;
}

/** When a failed command starts with the bare name of a script of the project (`build.bat`, `gradlew`), the note that
 * the project folder is not searched for commands (scrubbedEnv) and how to run it; else ''. */
async function scriptHint(command: string, root: string): Promise<string> {
  if (process.platform !== 'win32') return '';
  const name = /^[^\s"&|<>()\\/:]+/.exec(command)?.[0];
  if (!name) return '';
  for (const candidate of [name, ...['.bat', '.cmd', '.exe', '.com'].map(extension => name + extension)]) {
    try {
      if ((await lstat(join(root, candidate))).isFile()) return `\n[Conseil : le dossier du projet n’est pas cherché pour les commandes : lance ce script avec .\\${name}]`;
    } catch { /* not this one */ }
  }
  return '';
}

// ── the tool ──────────────────────────────────────────────────────────────────────
export interface ShellOptions { env?: NodeJS.ProcessEnv }

/**
 * run_command. It always asks for permission (category "shell"); what it guarantees on top:
 * it runs in the project root, without the app's secrets, and a timeout or Stop kills the
 * whole process tree instead of just the shell.
 */
export async function shellTools(folder: string, options: ShellOptions = {}): Promise<AgentTool[]> {
  if (!isAbsolute(folder)) throw new Error('Dossier projet absolu requis');
  const root = await realpath(folder);
  if (!(await lstat(root)).isDirectory()) throw new Error('Dossier projet invalide');

  return [
    defineTool({
      name: 'run_command',
      description: 'Exécuter une commande shell dans le dossier du projet et renvoyer sa sortie (stdout + stderr). Un « cd » n’a aucun effet durable : le dossier de travail ne change jamais. Les serveurs de développement (npm run dev, uvicorn…) sont lancés en arrière-plan.',
      category: 'shell',
      properties: {
        command: { type: 'string', maxLength: 8000, description: 'Commande à exécuter' },
        timeout: { type: 'integer', maximum: 600, description: 'Délai maximal en secondes (300 par défaut)' },
      },
      required: ['command'],
      execute: async (args, signal) => {
        const command = (args.command as string).trim();
        if (!command) throw new Error('Commande vide');
        // cmd.exe runs the first line and drops the rest without a word (audit A3).
        if (/[\r\n]/.test(command)) throw new Error('Une seule ligne : enchaîne les commandes avec && (d’une commande de plusieurs lignes, seule la première serait exécutée)');
        const timeout = (args.timeout as number | undefined) ?? 300;
        const env = scrubbedEnv(options.env ?? process.env);
        // The Windows shell prints in the OEM code page: switch it to UTF-8 so accents survive.
        const shellCommand = process.platform === 'win32' ? `${utf8Prefix(env)}${command}` : command;

        if (isServerCommand(command)) {
          const blocked = await checkNextPage(command, root);
          return blocked ?? startServer(command, shellCommand, root, env);
        }

        const result = await runProcess(shellCommand, [], { cwd: root, env, timeout: timeout * 1000, signal, shell: true, maxBytes: 1024 * 1024 });
        const out = result.stdout.replace(/\r\n/g, '\n').replace(/\n$/, '');
        const err = result.stderr.replace(/\r\n/g, '\n').replace(/\n$/, '');
        let output = out;
        if (err) output += `\n[stderr]\n${err}`;
        if (result.truncated) output += '\n[output cut at 1 MiB per stream]';

        if (result.timedOut) {
          const partial = output.trim();
          return `Command timed out after ${timeout}s.` + (partial ? `\n[partial output]\n${shapeOutput(partial)}` : '') +
            '\n[Conseil : un serveur ou un programme qui attend une saisie ne se termine jamais : lance un serveur ou un programme qui ne finit pas avec run_background (puis read_background et stop_background), ou un serveur de dev par sa commande habituelle (npm run dev, python -m uvicorn…) pour qu’il parte en arrière-plan, ' +
            'donne au programme ses entrées en arguments, sinon relance avec un timeout plus grand (600 s au plus) ou une commande plus courte.]';
        }
        // The exit code goes after the shaping: a long output never pushes it out (audit A4).
        const status = result.code !== 0 ? `[exit code: ${result.code}]` : '';
        let shaped = output.trim() || !status ? shapeOutput(output) : '';
        if (status) shaped = shaped ? `${shaped}\n${status}` : status;
        if (result.code !== 0) shaped += await scriptHint(command, root);
        if (/\bcd\b/i.test(command)) shaped += `\n[cwd: ${root}]`;
        return shaped;
      },
    }),
  ];
}

/** run_background, read_background and stop_background for a project folder. Kept apart from shellTools: the built-in
 * tool set is pinned tool by tool (tool-contracts.test.mts), so these are added beside it, where builtInTools is used. */
export async function backgroundShellTools(folder: string, options: ShellOptions = {}): Promise<AgentTool[]> {
  if (!isAbsolute(folder)) throw new Error('Dossier projet absolu requis');
  const root = await realpath(folder);
  const prepare = (command: string) => {
    const env = scrubbedEnv(options.env ?? process.env);
    return { env, shellCommand: process.platform === 'win32' ? `${utf8Prefix(env)}${command}` : command };
  };
  return backgroundTools(root, { prepare });
}
