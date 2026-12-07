// Cheap check that a file really is a GGUF model, before it is added to the library or handed to node-llama-cpp:
// the first four bytes must read « GGUF », followed by a version (uint32 little-endian) of 1 to 3. A renamed
// document, an HTML error page saved as .gguf or an empty file is refused with a clear message instead of an
// obscure native error. Only the header is read (8 bytes).
import { open } from 'node:fs/promises';

export const NOT_GGUF = 'Ce fichier n’est pas un modèle GGUF valide (en-tête absent ou illisible).';

export async function assertGgufHeader(path: string): Promise<void> {
  let handle;
  try { handle = await open(path, 'r'); } catch { throw new Error('Fichier introuvable'); }
  try {
    const head = Buffer.alloc(8);
    const { bytesRead } = await handle.read(head, 0, 8, 0);
    if (bytesRead < 8 || head.toString('latin1', 0, 4) !== 'GGUF') throw new Error(NOT_GGUF);
    const version = head.readUInt32LE(4);
    if (version < 1 || version > 3) throw new Error(`${NOT_GGUF} Version ${version} non reconnue.`);
  } finally {
    await handle.close();
  }
}
