// The pinned perception catalogue: the one llama.cpp program and the only models the perception feature may
// download. Every revision, size and hash was read on 2026-12-04 and is fixed here: nothing is looked up at run
// time. Memory figures are estimates.
import { contextCostBytes, fitOf, type Fit } from './model-score.mts';
import type { ModelVariant } from './hf-catalogue.mts';
import type { HardwareInfo } from './hardware.mts';

export interface RuntimeAsset { build: string; commit: string; url: string; fileName: string; size: number; sha256: string; files: number; extractedBytes: number }

/** ggml-org/llama.cpp release b12988, Windows x64 Vulkan. */
export const PERCEPTION_RUNTIME: RuntimeAsset = {
  build: 'b12988',
  commit: '34bb65674c44746c9278fa25d79c97b26ca015b0',
  url: 'https://github.com/ggml-org/llama.cpp/releases/download/b12988/llama-b12988-bin-win-vulkan-x64.zip',
  fileName: 'llama-b12988-bin-win-vulkan-x64.zip',
  size: 38_600_603,
  sha256: 'e5110a81ed3b14b44595924444277e9af1ec18cf34874501f1ef144647fd688c',
  files: 53,
  extractedBytes: 110_572_829,
};

/** The archive ships no llama.cpp licence: this is the LICENSE file at the pinned commit, byte for byte. */
/** FFmpeg n9.1 (build 10-g918444b930), Windows x64, LGPL, shared libraries — BtbN/FFmpeg-Builds, autobuild of 2026-12-05. Size and SHA-256 measured on the downloaded file and equal to the digest GitHub reports. */
export const FFMPEG_RUNTIME: RuntimeAsset = {
  build: 'n9.1-10-g918444b930',
  commit: '918444b930',
  url: 'https://github.com/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-12-05-12-43/ffmpeg-n9.1-10-g918444b930-win64-lgpl-shared-9.1.zip',
  fileName: 'ffmpeg-n9.1-10-g918444b930-win64-lgpl-shared-9.1.zip',
  size: 82_802_849,
  sha256: '5589201421b99dd1f8b5c0fd5050a1bf7837c123fcb0b22e0e687c8e6a34875c',
  files: 225,
  extractedBytes: 202_024_951,
};
/** Where the programs sit inside the FFmpeg archive. */
export const FFMPEG_FOLDER = 'ffmpeg-n9.1-10-g918444b930-win64-lgpl-shared-9.1';
export const FFMPEG_LICENSE_NOTICE = `FFmpeg est distribué sous licence LGPL (version 2.1 ou ultérieure), en bibliothèques partagées, sans composant GPL.
Cette copie est la version n9.1-10-g918444b930, construite par le projet BtbN/FFmpeg-Builds (https://github.com/BtbN/FFmpeg-Builds).
Le texte complet de la licence est dans le fichier LICENSE.txt de l’archive installée ; le code source est sur https://ffmpeg.org/ et dans les scripts de construction de ce projet.
`;

export const LLAMA_CPP_LICENSE = `MIT License

Copyright (c) 2023-2026 The ggml authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;
export const LLAMA_CPP_LICENSE_SHA256 = '94f29bbed6a22c35b992c5c6ebf0e7c92f13b836b90f36f461c9cf2f0f1d010d';

export type PerceptionLevel = 'light' | 'medium' | 'strong' | 'very-strong';

export const LEVEL_LABELS: Record<PerceptionLevel, string> = {
  light: 'Léger',
  medium: 'Moyen',
  strong: 'Fort',
  'very-strong': 'Très fort',
};

export interface PerceptionFile { path: string; size: number; sha256: string }

export interface PerceptionModelInfo {
  id: string; name: string; level: PerceptionLevel; repo: string; revision: string;
  model: PerceptionFile; mmproj: PerceptionFile;
  licence: 'Apache 2.0'; licenceUrl: string;
  tried: boolean; imageTokens: number; strengths: string; weaknesses: string;
  /** Can also listen (sound as input): the model that transcribes a sound or a video's soundtrack. */
  audio: boolean;
}

type Entry = Omit<PerceptionModelInfo, 'licence' | 'licenceUrl' | 'audio'> & { audio?: true };

// Every repository below and its base model declared apache-2.0, not gated, on 2026-12-04.
const entry = (info: Entry): PerceptionModelInfo => ({ ...info, audio: info.audio === true, licence: 'Apache 2.0', licenceUrl: `https://huggingface.co/${info.repo}` });

/** Ordered from the lightest to the strongest. Image tokens of an untried model repeat its tried family: an assumption. */
export const PERCEPTION_MODELS: readonly PerceptionModelInfo[] = [
  entry({
    id: 'qwen3.5-4b', name: 'Qwen3.5 4B', level: 'light',
    repo: 'ggml-org/Qwen3.5-4B-GGUF', revision: '8d43d974efc48399cb58957ad49c8b26bf5a109c',
    model: { path: 'Qwen3.5-4B-Q4_K_M.gguf', size: 3_032_091_584, sha256: '217002fa8008ef4fc6d548353a3aebef055a96e6ff8e0e2c0953ef8254a89c14' },
    mmproj: { path: 'mmproj-Qwen3.5-4B-Q8_0.gguf', size: 366_894_560, sha256: '5a5ba634d46f9888599963bfc52194eadf099e1efdbee46d71957d911cf62654' },
    tried: true, imageTokens: 2048,
    strengths: 'Lit bien le texte d’une capture d’écran (essai du 2026-12-04).',
    weaknesses: 'Sur une capture sans défaut, il a signalé un défaut d’affichage qui n’existait pas (essai du 2026-12-04).',
  }),
  entry({
    id: 'gemma-4-e4b', name: 'Gemma 4 E4B', level: 'medium',
    repo: 'ggml-org/gemma-4-E4B-it-GGUF', revision: '8903cb408c7df39cde2ed15fac397e6d7be92951',
    model: { path: 'gemma-4-E4B-it-Q4_0.gguf', size: 4_590_807_392, sha256: 'a555b900214b477d8880e7832e0b8925e139b0159640036b09fe472b6f2097f2' },
    mmproj: { path: 'mmproj-gemma-4-E4B-it-Q8_0.gguf', size: 559_874_848, sha256: '9257f21a0f5358204b4a612cff83fad2e56412f4f607f0049331ce60c0cf9d34' },
    tried: true, imageTokens: 1120, audio: true,
    strengths: 'N’a rien inventé aux essais du 2026-12-04. Sait aussi écouter.',
    weaknesses: 'N’a pas vu les défauts d’affichage des essais du 2026-12-04.',
  }),
  entry({
    id: 'gemma-4-12b-qat', name: 'Gemma 4 12B QAT', level: 'strong',
    repo: 'google/gemma-4-12B-it-qat-q4_0-gguf', revision: '29d097773436b69ff9feafd636ab4cf873786537',
    model: { path: 'gemma-4-12b-it-qat-q4_0.gguf', size: 6_975_879_296, sha256: '93567e57a8fe10b23569b9d9ec38cd005deedf71e29477c421a4b83f418a538b' },
    mmproj: { path: 'mmproj-gemma-4-12b-it-qat-q4_0.gguf', size: 175_115_616, sha256: 'cb018338a7538a9814d994bfe54644c71eb7ed54e31eae2f721e45fd3c260da7' },
    tried: true, imageTokens: 1120,
    strengths: 'A vu le bouton en double d’une capture d’écran, entière ou découpée (essai du 2026-12-06).',
    weaknesses: 'Lent : 20 à 50 secondes par image sur 8 Go de mémoire graphique ; n’a pas vu la ligne décalée (essai du 2026-12-06).',
  }),
  entry({
    id: 'gemma-4-26b-a4b', name: 'Gemma 4 26B-A4B', level: 'very-strong',
    repo: 'ggml-org/gemma-4-26B-A4B-it-GGUF', revision: '1ca99aae748b4b01f609fa51eb23682ee5f00b85',
    model: { path: 'gemma-4-26B-A4B-it-Q4_0.gguf', size: 14_618_145_824, sha256: 'd208665ab1cd3a69f7a9a4bc59430e8448c8093d9b06334f566ac59d6d504a03' },
    mmproj: { path: 'mmproj-gemma-4-26B-A4B-it-Q8_0.gguf', size: 806_408_320, sha256: 'cc4e855736da450bf1e162d8cccfe0ad685727d0c9e04ef7dd8d884f3121039b' },
    tried: true, imageTokens: 1120,
    strengths: 'A vu le bouton en double d’une capture d’écran, entière ou découpée (essai du 2026-12-06). Modèle à experts : environ 4 milliards de paramètres actifs par mot, d’après Google.',
    weaknesses: 'Lent : 46 à 58 secondes par image sur 8 Go de mémoire graphique ; n’a pas vu la ligne décalée et a signalé un texte coupé qui n’existait pas (essai du 2026-12-06).',
  }),
  entry({
    id: 'qwen3.6-27b', name: 'Qwen3.6 27B', level: 'very-strong',
    repo: 'unsloth/Qwen3.6-27B-GGUF', revision: '82d411acf4a06cfb8d9b073a5211bf410bfc29bf',
    model: { path: 'Qwen3.6-27B-Q4_K_M.gguf', size: 16_817_244_384, sha256: '5ed60d0af4650a854b1755bd392f9aef4872643dc25a254bc68043fa638392a0' },
    mmproj: { path: 'mmproj-F16.gguf', size: 927_607_360, sha256: 'eacf610d1ee4bd5ed0197a0777dd8f4fceb8eefa27009067c7d496cb68fbde45' },
    tried: true, imageTokens: 2048,
    strengths: 'Le plus grand modèle de la liste. A décrit précisément le bouton en double d’une capture d’écran (essai du 2026-12-06).',
    weaknesses: 'Très lent : 112 secondes pour une seule image sur 8 Go de mémoire graphique, presque le délai de 120 secondes de l’app ; les images suivantes l’ont dépassé et le programme a été arrêté (essai du 2026-12-06).',
  }),
];

export const PERCEPTION_CONTEXT_TOKENS = 12_288;
/** Estimated, not measured: what the server process takes in RAM besides the weights. */
export const PERCEPTION_HOST_RAM_BYTES = 1_073_741_824;

export function perceptionModel(id: string): PerceptionModelInfo | null {
  return PERCEPTION_MODELS.find((model) => model.id === id) ?? null;
}

/** The models that can listen. */
export function audioModels(): PerceptionModelInfo[] {
  return PERCEPTION_MODELS.filter((model) => model.audio);
}

export function perceptionVariant(model: PerceptionModelInfo): ModelVariant {
  const files = [model.model, model.mmproj];
  return { name: model.id, files, totalBytes: files.reduce((sum, file) => sum + file.size, 0) };
}

export function perceptionMemory(model: PerceptionModelInfo): { downloadBytes: number; vramBytes: number; ramBytes: number; estimated: true } {
  const downloadBytes = perceptionVariant(model).totalBytes;
  return {
    downloadBytes,
    vramBytes: downloadBytes + contextCostBytes(downloadBytes, PERCEPTION_CONTEXT_TOKENS),
    ramBytes: PERCEPTION_HOST_RAM_BYTES,
    estimated: true,
  };
}

export function perceptionFit(model: PerceptionModelInfo, hardware: HardwareInfo): Fit {
  return fitOf(perceptionVariant(model), hardware, PERCEPTION_CONTEXT_TOKENS);
}

/** The strongest model that fits the card entirely; otherwise the lightest one that runs at all. */
export function recommendPerception(hardware: HardwareInfo): string | null {
  const fits = PERCEPTION_MODELS.map((model) => ({ id: model.id, fit: perceptionFit(model, hardware) }));
  const found = fits.findLast((item) => item.fit === 'full') ?? fits.find((item) => item.fit === 'partial' || item.fit === 'slow');
  return found?.id ?? null;
}
