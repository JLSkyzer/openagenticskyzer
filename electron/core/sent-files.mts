// Les fichiers que l'IA joint à sa réponse (outil `send_file`) : image, vidéo, son ou autre fichier du projet.
// L'outil ne copie rien : il vérifie le fichier et en garde le chemin sur le message `tool` (`sent`). L'interface le
// relit ensuite par `readSentFile` (op `read-sent-file`), avec EXACTEMENT les mêmes refus que read_file : la page n'est
// pas digne de confiance pour ne demander que ce que l'outil a joint.
import { lstat, readFile, realpath } from 'node:fs/promises';
import { basename, extname, isAbsolute, relative } from 'node:path';
import type { AgentTool } from './agent.mts';
import { FolderAccess } from './folder-access.mts';
import { isSensitiveFile } from './file-filter.mts';
import { projectPathGuard } from './path-guard.mts';
import { defineTool } from './tool-kit.mts';

export type SentKind = 'image' | 'video' | 'audio' | 'file';
/** What a `send_file` call saves on its tool message, and what the page asks `read-sent-file` for. */
export interface SentFile { path: string; name: string; kind: SentKind; mime: string; size: number }
/** `dataUrl` is null for a sound/video (played from `diskPath` through oa-media:) or a file too big for a data URI. */
export interface SentFileData extends SentFile { dataUrl: string | null; diskPath: string }

/** Largest file the page receives as a data URI (images, other files). Nothing is refused for its size: a bigger one, and
 * every sound or video, is left on the disk and streamed or revealed from there. */
export const SENT_FILE_MAX_BYTES = 20 * 1024 * 1024;

// Only formats Chromium shows or plays by itself. The SVG goes through <img> (no script runs there).
const TYPES: Record<string, { kind: SentKind; mime: string }> = {
  '.png': { kind: 'image', mime: 'image/png' }, '.jpg': { kind: 'image', mime: 'image/jpeg' }, '.jpeg': { kind: 'image', mime: 'image/jpeg' },
  '.gif': { kind: 'image', mime: 'image/gif' }, '.webp': { kind: 'image', mime: 'image/webp' }, '.svg': { kind: 'image', mime: 'image/svg+xml' },
  '.bmp': { kind: 'image', mime: 'image/bmp' },
  '.mp4': { kind: 'video', mime: 'video/mp4' }, '.webm': { kind: 'video', mime: 'video/webm' }, '.m4v': { kind: 'video', mime: 'video/mp4' }, '.ogv': { kind: 'video', mime: 'video/ogg' },
  '.mp3': { kind: 'audio', mime: 'audio/mpeg' }, '.wav': { kind: 'audio', mime: 'audio/wav' }, '.ogg': { kind: 'audio', mime: 'audio/ogg' }, '.m4a': { kind: 'audio', mime: 'audio/mp4' }, '.flac': { kind: 'audio', mime: 'audio/flac' },
};

/** The kind and MIME type of a file name; anything else is a plain file, offered as a download. */
export function sentType(name: string): { kind: SentKind; mime: string } {
  return TYPES[extname(name).toLowerCase()] ?? { kind: 'file', mime: 'application/octet-stream' };
}

/** The checked file: inside the project (or a folder granted to it), not protected, ignored nor key material, a real
 * file (any size). Returns its path on disk and its description. */
async function checkedFile(folder: string, dataHome: string, ignoredPatterns: string, value: string): Promise<{ file: string; info: SentFile }> {
  if (!isAbsolute(folder)) throw new Error('Dossier projet absolu requis');
  const root = await realpath(folder);
  const access = await new FolderAccess(dataHome).effective(folder).catch(() => ({ folders: [] as string[], bypass: null }));
  const { blocked, typedPath, safePath } = projectPathGuard(root, ignoredPatterns, access.folders, access.bypass);
  const file = await safePath(value);
  const refused = 'Fichier secret (clé ou identifiants) : envoi refusé';
  if (isSensitiveFile(typedPath(value))) throw new Error(refused);
  const onDisk = await realpath(file);
  if (blocked(relative(root, onDisk))) throw new Error('Fichier ignoré ou protégé');
  if (isSensitiveFile(onDisk)) throw new Error(refused);
  const stat = await lstat(file);
  if (!stat.isFile()) throw new Error('Ce chemin n’est pas un fichier');
  const name = basename(file);
  return { file, info: { path: value, name, size: stat.size, ...sentType(name) } };
}

/** The file for the page: refused as `send_file` refuses it. An image or a file within SENT_FILE_MAX_BYTES comes as a data
 * URI; a sound, a video or a bigger file only as its path on disk (no byte is read). */
export async function readSentFile(folder: string, dataHome: string, ignoredPatterns: string, value: unknown): Promise<SentFileData> {
  if (typeof value !== 'string' || !value || value.length > 4096) throw new Error('Chemin invalide');
  const { file, info } = await checkedFile(folder, dataHome, ignoredPatterns, value);
  const streamed = info.kind === 'video' || info.kind === 'audio' || info.size > SENT_FILE_MAX_BYTES;
  if (streamed) return { ...info, dataUrl: null, diskPath: file };
  const bytes = await readFile(file);
  return { ...info, dataUrl: `data:${info.mime};base64,${bytes.toString('base64')}`, diskPath: file };
}

/** send_file, beside the built-in set (pinned by tool-contracts.test.mts): it reads, never writes, so it is `read`. */
export function sentFileTools(folder: string, dataHome: string, ignoredPatterns: string): AgentTool[] {
  return [
    defineTool({
      name: 'send_file',
      description: 'Joindre un fichier du projet à ta réponse finale (aperçu pour image, vidéo, son). Un appel par fichier, quelle que soit sa taille.',
      category: 'read',
      properties: { path: { type: 'string', maxLength: 4096 } },
      required: ['path'],
      execute: async (args) => {
        const { info } = await checkedFile(folder, dataHome, ignoredPatterns, args.path as string);
        const text = `Fichier « ${info.name} » (${info.kind}) joint à ta réponse finale : l’utilisateur le verra sous ton message.`;
        return { content: text, saved: { sent: info } };
      },
    }),
  ];
}
