import { spawn, type ChildProcess } from 'node:child_process';
import type { AgentTool } from './agent.mts';
import { killTree } from './process.mts';
import { defineTool } from './tool-kit.mts';

// Long-running programs the agent starts and keeps talking to (a game server, a dev server, a watcher): run_background
// starts one, read_background reads what it printed since the last read (and can wait for a line to show up), and
// stop_background ends it, whole process tree. Everything stops with the app (stopAllBackground).

/** The most output kept per process; older output is dropped, and read_background says so. */
export const MAX_KEPT_CHARS = 200_000;
export const MAX_PROCESSES = 5;
export const STARTUP_WINDOW_MS = 2500;
const MAX_REPLY_CHARS = 12_000;
const DEFAULT_WAIT_S = 30;

interface Background {
  id: string;
  root: string;
  command: string;
  child: ChildProcess;
  kept: string;       // the last MAX_KEPT_CHARS characters printed
  total: number;      // characters printed since the start (kept starts at total - kept.length)
  cursor: number;     // what read_background already returned
  exit: { code: number | null; signal: string | null } | null;
  listeners: Set<() => void>;
}

const processes = new Map<string, Background>();
let counter = 0;
const running = (entry: Background) => entry.exit === null;

/** Stops every background process, process trees included (the app closing, or a test). */
export async function stopAllBackground(): Promise<void> {
  const live = [...processes.values()].filter(running).map(entry => entry.child);
  processes.clear();
  await Promise.all(live.map(child => killTree(child)));
}

function append(entry: Background, chunk: Buffer): void {
  const text = chunk.toString('utf8');
  entry.total += text.length;
  entry.kept += text;
  if (entry.kept.length > MAX_KEPT_CHARS) entry.kept = entry.kept.slice(entry.kept.length - MAX_KEPT_CHARS);
  for (const listener of entry.listeners) listener();
}

/** What was printed from `from` on, with a note when the start of it was already dropped. */
function sliceFrom(entry: Background, from: number): string {
  const start = entry.total - entry.kept.length;
  const lost = from < start;
  const text = entry.kept.slice(Math.max(0, from - start));
  return (lost ? `[… ${start - from} caractères plus anciens supprimés]\n` : '') + text;
}

function shape(text: string): string {
  if (text.length <= MAX_REPLY_CHARS) return text;
  const head = Math.floor(MAX_REPLY_CHARS / 4);
  return `${text.slice(0, head)}\n[… ${text.length - MAX_REPLY_CHARS} caractères omis …]\n${text.slice(text.length - (MAX_REPLY_CHARS - head))}`;
}

const statusLine = (entry: Background) =>
  running(entry) ? `[en cours, pid ${entry.child.pid}]` : `[terminé, code ${entry.exit!.code ?? entry.exit!.signal}]`;

export interface BackgroundDeps {
  /** The command as the shell must run it (the Windows UTF-8 prefix included) and the environment it gets. */
  prepare(command: string): { shellCommand: string; env: NodeJS.ProcessEnv };
}

export function backgroundTools(root: string, deps: BackgroundDeps): AgentTool[] {
  const mine = (id: string): Background | string => {
    const entry = processes.get(id);
    return entry && entry.root === root ? entry : `Aucun processus « ${id} » dans ce dossier. Lance-le avec run_background, ou liste-les avec read_background sans id.`;
  };
  return [
    defineTool({
      name: 'run_background',
      description: 'Lancer en arrière-plan un programme qui ne se termine pas seul (serveur de jeu ou de dev, watcher) dans le dossier du projet. Rend un id : lis sa sortie avec read_background, arrête-le avec stop_background. Une commande qui se termine se lance avec run_command.',
      category: 'shell',
      properties: { command: { type: 'string', maxLength: 8000, description: 'Commande à lancer (une seule ligne)' } },
      required: ['command'],
      execute: async args => {
        const command = (args.command as string).trim();
        if (!command) throw new Error('Commande vide');
        if (/[\r\n]/.test(command)) throw new Error('Une seule ligne : enchaîne les commandes avec &&');
        if ([...processes.values()].filter(entry => entry.root === root && running(entry)).length >= MAX_PROCESSES) {
          return `Déjà ${MAX_PROCESSES} processus en arrière-plan : arrête-en un avec stop_background.`;
        }
        const { shellCommand, env } = deps.prepare(command);
        const child = spawn(shellCommand, { shell: true, cwd: root, env, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
        const entry: Background = { id: `bg${++counter}`, root, command, child, kept: '', total: 0, cursor: 0, exit: null, listeners: new Set() };
        processes.set(entry.id, entry);
        child.stdout!.on('data', chunk => append(entry, chunk));
        child.stderr!.on('data', chunk => append(entry, chunk));
        child.once('exit', (code, signal) => { entry.exit = { code, signal }; for (const listener of entry.listeners) listener(); });
        const spawnError = new Promise<string>(resolve => child.once('error', error => resolve(error.message)));
        const failed = await Promise.race([spawnError, new Promise<null>(resolve => setTimeout(() => resolve(null), STARTUP_WINDOW_MS)), new Promise<null>(resolve => { entry.listeners.add(() => { if (!running(entry)) resolve(null); }); })]);
        if (failed !== null) { processes.delete(entry.id); return `Erreur au lancement : ${failed}`; }
        const startup = sliceFrom(entry, 0);
        entry.cursor = entry.total;
        return `${running(entry) ? 'Lancé' : 'Terminé aussitôt'} en arrière-plan (id=${entry.id}) : ${command}\n${statusLine(entry)}` + (startup.trim() ? `\n[sortie de démarrage]\n${shape(startup)}` : '');
      },
    }),
    defineTool({
      name: 'read_background',
      description: 'Lire la sortie nouvelle d’un processus lancé avec run_background (depuis la dernière lecture). Sans id : liste les processus. wait_for : attend qu’un texte apparaisse (ou la fin du processus, ou timeout) avant de répondre.',
      category: 'read',
      properties: {
        id: { type: 'string', maxLength: 40, description: 'Id rendu par run_background ; absent = lister' },
        wait_for: { type: 'string', maxLength: 200, description: 'Texte à attendre dans la sortie (sans tenir compte de la casse)' },
        timeout: { type: 'integer', minimum: 1, maximum: 120, description: 'Attente maximale en secondes (30 par défaut)' },
      },
      execute: async (args, signal) => {
        const id = (args.id as string | undefined)?.trim();
        if (!id) {
          const own = [...processes.values()].filter(entry => entry.root === root);
          return own.length ? own.map(entry => `${entry.id} ${statusLine(entry)} ${entry.command}`).join('\n') : 'Aucun processus en arrière-plan.';
        }
        const entry = mine(id);
        if (typeof entry === 'string') return entry;
        const needle = (args.wait_for as string | undefined)?.toLowerCase();
        const deadline = Date.now() + ((args.timeout as number | undefined) ?? DEFAULT_WAIT_S) * 1000;
        let matched = false;
        if (needle) {
          matched = await new Promise<boolean>(resolve => {
            const check = () => {
              if (sliceFrom(entry, entry.cursor).toLowerCase().includes(needle)) return finish(true);
              if (!running(entry)) return finish(false);
            };
            const timer = setTimeout(() => finish(false), Math.max(0, deadline - Date.now()));
            const onAbort = () => finish(false);
            const finish = (value: boolean) => { clearTimeout(timer); entry.listeners.delete(check); signal?.removeEventListener('abort', onAbort); resolve(value); };
            entry.listeners.add(check);
            signal?.addEventListener('abort', onAbort);
            check();
          });
        }
        signal?.throwIfAborted();
        const output = sliceFrom(entry, entry.cursor);
        entry.cursor = entry.total;
        const head = `${entry.id} ${statusLine(entry)}${needle ? (matched ? ` [texte trouvé : « ${args.wait_for} »]` : ' [texte non trouvé]') : ''}`;
        return output.trim() ? `${head}\n${shape(output)}` : `${head}\n(aucune nouvelle sortie)`;
      },
    }),
    defineTool({
      name: 'stop_background',
      description: 'Arrêter un processus lancé avec run_background, avec tous ses sous-processus. Rend ce qu’il avait encore à dire.',
      category: 'shell',
      properties: { id: { type: 'string', maxLength: 40, description: 'Id rendu par run_background' } },
      required: ['id'],
      execute: async args => {
        const entry = mine((args.id as string).trim());
        if (typeof entry === 'string') return entry;
        if (running(entry)) {
          await killTree(entry.child);
          await new Promise<void>(resolve => { if (!running(entry)) return resolve(); const done = () => { if (!running(entry)) { entry.listeners.delete(done); resolve(); } }; entry.listeners.add(done); setTimeout(resolve, 3000); });
        }
        const rest = sliceFrom(entry, entry.cursor);
        entry.cursor = entry.total;
        processes.delete(entry.id);
        return `${entry.id} arrêté.` + (rest.trim() ? `\n[fin de sortie]\n${shape(rest)}` : '');
      },
    }),
  ];
}
