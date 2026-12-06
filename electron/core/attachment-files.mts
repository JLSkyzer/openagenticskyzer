// Les pièces jointes de l'utilisateur, posées dans le projet pour que l'IA puisse s'en servir : `send_file` pour les lui
// renvoyer, ou tout outil de fichier. Elles vont dans `<projet>/.openagent/attachments/` (le seul sous-dossier de
// .openagent que les outils de fichiers laissent ouvert : core/file-filter.mts). Le message enregistré garde le chemin
// (`path`) à côté du fichier ; il est dit au modèle (core/attachments.mts) mais n'apparaît jamais dans la bulle.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Attachment } from './attachments.mts';
import { metadataDirectory } from './json-store.mts';

export const ATTACHMENTS_DIRECTORY = '.openagent/attachments';

const IMAGE_EXTENSIONS: Record<string, string> = { png: '.png', jpeg: '.jpg', webp: '.webp', gif: '.gif' };

/** A name safe on Windows and for path-guard.mts (no trailing dot or space, no separator, bounded). */
function safeName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const cleaned = base.replace(/[<>:"|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '').slice(-80);
  return cleaned || 'fichier';
}

/** The file's bytes and its name on disk. Text, a PDF's text and a CSV are saved as the text the model gets; an image as
 * its real bytes. A PDF becomes `<name>.txt`: what is kept is the extracted text, not the PDF itself. */
function fileOf(file: Attachment): { name: string; bytes: Buffer } {
  let name = safeName(file.name);
  if (file.content_type === 'image') {
    const match = /^data:image\/(\w+);base64,/.exec(file.content);
    const extension = (match && IMAGE_EXTENSIONS[match[1]]) || '.png';
    if (!name.toLowerCase().endsWith(extension) && !(extension === '.jpg' && /\.jpe?g$/i.test(name))) name += extension;
    return { name, bytes: Buffer.from(file.content.slice(file.content.indexOf(',') + 1), 'base64') };
  }
  if (file.content_type === 'pdf') name += '.txt';
  return { name, bytes: Buffer.from(file.content, 'utf8') };
}

/**
 * Saves each attachment and returns the same list with its project-relative `path`. The name carries a short hash of the
 * bytes: sending the same file again (a regenerate) rewrites the same file. A file that cannot be written keeps no
 * `path` — the turn goes on without it. Never throws.
 */
export async function saveAttachments(folder: string, files: readonly Attachment[]): Promise<Attachment[]> {
  if (files.every(file => file.content_type === 'media')) return [...files];
  let directory: string;
  try {
    directory = join(await metadataDirectory(folder), 'attachments');
    await mkdir(directory, { recursive: true });
    // The files are a cache of what the conversation holds: in a git project they must never show as `?? .openagent/`.
    await writeFile(join(directory, '.gitignore'), '*\n', { flag: 'w' });
  } catch { return [...files]; }
  const saved: Attachment[] = [];
  for (const file of files) {
    // A sound or a video is read where it is (its `content` is its path): copying it would double a file that can be huge.
    if (file.content_type === 'media') { saved.push(file); continue; }
    try {
      const { name, bytes } = fileOf(file);
      const stored = `${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}-${name}`;
      await writeFile(join(directory, stored), bytes);
      saved.push({ ...file, path: `${ATTACHMENTS_DIRECTORY}/${stored}` });
    } catch { saved.push(file); }
  }
  return saved;
}
