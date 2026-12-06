// The non-quantized MiniLM that the graphics card runs (DirectML wants fp32; the quantized 8-bit one shipped with the app
// is made for the processor). 90 MB, so it is not shipped: the user asks for it in Réglages › Matériel, and it is
// downloaded once from the model's own Hugging Face page into <data home>/embeddings-gpu/, then checked by size.
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { EMBEDDING_MODEL } from './embeddings.mts';

export const GPU_MODEL_BASE_URL = 'https://huggingface.co/';
/** The files the fp32 pipeline loads, with the size the model page had on 2026-12-06 (a different size is refused). */
export const GPU_MODEL_FILES: ReadonlyArray<{ file: string; size: number | null }> = [
  { file: 'config.json', size: null },
  { file: 'tokenizer.json', size: null },
  { file: 'tokenizer_config.json', size: null },
  { file: 'onnx/model.onnx', size: 90387606 },
];
export const GPU_UNSUPPORTED = 'L’indexation sur la carte graphique (DirectML) n’existe que sous Windows.';

export function gpuModelsDir(home: string): string {
  return join(home, 'embeddings-gpu');
}
export const gpuAvailable = (platform: string = process.platform) => platform === 'win32';

/** True when every file is there with its pinned size. */
export async function gpuModelReady(home: string): Promise<boolean> {
  for (const { file, size } of GPU_MODEL_FILES) {
    try {
      const info = await stat(join(gpuModelsDir(home), EMBEDDING_MODEL, file));
      if (!info.isFile() || info.size === 0 || (size !== null && info.size !== size)) return false;
    } catch { return false; }
  }
  return true;
}

/** Downloads what is missing. `onProgress(done, total)` counts bytes of the files still to fetch. Throws a French message. */
export async function installGpuModel(home: string, onProgress: (done: number, total: number) => void, signal?: AbortSignal, baseUrl = GPU_MODEL_BASE_URL): Promise<void> {
  if (!gpuAvailable()) throw new Error(GPU_UNSUPPORTED);
  const root = join(gpuModelsDir(home), EMBEDDING_MODEL);
  const total = GPU_MODEL_FILES.reduce((sum, item) => sum + (item.size ?? 1_000_000), 0);
  let done = 0;
  for (const { file, size } of GPU_MODEL_FILES) {
    const target = join(root, file);
    const have = await stat(target).then(info => info.isFile() && info.size > 0 && (size === null || info.size === size), () => false);
    if (have) { done += size ?? 1_000_000; onProgress(done, total); continue; }
    await mkdir(dirname(target), { recursive: true });
    const part = `${target}.part`;
    let response: Response;
    try {
      response = await fetch(`${baseUrl}${EMBEDDING_MODEL}/resolve/main/${file}`, { signal });
    } catch (error: any) {
      if (signal?.aborted) throw new Error('Téléchargement annulé.');
      throw new Error('Hugging Face est injoignable : vérifie ta connexion à internet.');
    }
    if (!response.ok || !response.body) throw new Error(`Hugging Face a répondu HTTP ${response.status} pour ${file}.`);
    const reader = Readable.fromWeb(response.body as any);
    let received = 0;
    reader.on('data', (chunk: Buffer) => { received += chunk.length; onProgress(Math.min(total, done + received), total); });
    try {
      await pipeline(reader, createWriteStream(part), { signal });
    } catch (error) {
      await rm(part, { force: true });
      if (signal?.aborted) throw new Error('Téléchargement annulé.');
      throw new Error(`Téléchargement interrompu (${file}).`);
    }
    const written = (await stat(part)).size;
    if (written === 0 || (size !== null && written !== size)) {
      await rm(part, { force: true });
      throw new Error(`${file} : taille inattendue (${written} octets) : le fichier n’a pas été gardé.`);
    }
    await rename(part, target);
    done += size ?? 1_000_000;
    onProgress(Math.min(total, done), total);
  }
}

export async function removeGpuModel(home: string): Promise<void> {
  await rm(gpuModelsDir(home), { recursive: true, force: true });
}
