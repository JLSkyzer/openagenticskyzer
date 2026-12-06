import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  LEVEL_LABELS, LLAMA_CPP_LICENSE, LLAMA_CPP_LICENSE_SHA256, PERCEPTION_CONTEXT_TOKENS, PERCEPTION_HOST_RAM_BYTES,
  PERCEPTION_MODELS, PERCEPTION_RUNTIME, audioModels, perceptionFit, perceptionMemory, perceptionModel, perceptionVariant,
  recommendPerception,
} from '../core/perception-catalogue.mts';
import { safeModelFileName } from '../core/hf-catalogue.mts';
import type { HardwareInfo } from '../core/hardware.mts';

const GIB = 1_073_741_824;

function machine(vramBytes: number | null, ramBytes: number): HardwareInfo {
  return {
    backend: vramBytes === null ? 'cpu' : 'vulkan',
    gpuNames: [],
    vram: vramBytes === null ? null : { total: vramBytes, free: vramBytes },
    ram: { total: ramBytes, free: ramBytes },
    cpu: { model: 'test', mathCores: 8, logicalCores: 16 },
    nvidia: false,
    notice: null,
  };
}

test('every perception model is pinned to a repository, a revision and hashed .gguf files', () => {
  assert.deepEqual(PERCEPTION_MODELS.map((m) => m.id),
    ['qwen3.5-4b', 'gemma-4-e4b', 'gemma-4-12b-qat', 'gemma-4-26b-a4b', 'qwen3.6-27b']);
  assert.equal(new Set(PERCEPTION_MODELS.map((m) => m.id)).size, PERCEPTION_MODELS.length);
  for (const m of PERCEPTION_MODELS) {
    assert.match(m.repo, /^[\w.-]+\/[\w.-]+$/, m.id);
    assert.match(m.revision, /^[0-9a-f]{40}$/, m.id);
    assert.equal(m.licence, 'Apache 2.0', m.id);
    assert.equal(m.licenceUrl, `https://huggingface.co/${m.repo}`, m.id);
    for (const f of [m.model, m.mmproj]) {
      assert.match(f.sha256, /^[0-9a-f]{64}$/, f.path);
      assert.ok(Number.isInteger(f.size) && f.size > 0, f.path);
      assert.equal(safeModelFileName(f.path), f.path);
    }
  }
});

test('names, levels, image tokens and tried marks', () => {
  assert.deepEqual(LEVEL_LABELS, { light: 'Léger', medium: 'Moyen', strong: 'Fort', 'very-strong': 'Très fort' });
  assert.deepEqual(PERCEPTION_MODELS.map((m) => [m.name, m.level, m.imageTokens]), [
    ['Qwen3.5 4B', 'light', 2048],
    ['Gemma 4 E4B', 'medium', 1120],
    ['Gemma 4 12B QAT', 'strong', 1120],
    ['Gemma 4 26B-A4B', 'very-strong', 1120],
    ['Qwen3.6 27B', 'very-strong', 2048],
  ]);
  assert.deepEqual(audioModels().map((m) => m.id), ['gemma-4-e4b'], 'only Gemma 4 E4B listens');
  assert.deepEqual(PERCEPTION_MODELS.filter((m) => !m.audio).length, PERCEPTION_MODELS.length - 1);
  assert.deepEqual(PERCEPTION_MODELS.filter((m) => m.tried).map((m) => m.id), ['qwen3.5-4b', 'gemma-4-e4b', 'gemma-4-12b-qat', 'gemma-4-26b-a4b', 'qwen3.6-27b']);
});

test('strengths and weaknesses are the written texts', () => {
  assert.deepEqual(PERCEPTION_MODELS.map((m) => [m.strengths, m.weaknesses]), [
    ['Lit bien le texte d’une capture d’écran (essai du 2026-12-04).',
      'Sur une capture sans défaut, il a signalé un défaut d’affichage qui n’existait pas (essai du 2026-12-04).'],
    ['N’a rien inventé aux essais du 2026-12-04. Sait aussi écouter.',
      'N’a pas vu les défauts d’affichage des essais du 2026-12-04.'],
    ['A vu le bouton en double d’une capture d’écran, entière ou découpée (essai du 2026-12-06).',
      'Lent : 20 à 50 secondes par image sur 8 Go de mémoire graphique ; n’a pas vu la ligne décalée (essai du 2026-12-06).'],
    ['A vu le bouton en double d’une capture d’écran, entière ou découpée (essai du 2026-12-06). Modèle à experts : environ 4 milliards de paramètres actifs par mot, d’après Google.',
      'Lent : 46 à 58 secondes par image sur 8 Go de mémoire graphique ; n’a pas vu la ligne décalée et a signalé un texte coupé qui n’existait pas (essai du 2026-12-06).'],
    ['Le plus grand modèle de la liste. A décrit précisément le bouton en double d’une capture d’écran (essai du 2026-12-06).',
      'Très lent : 112 secondes pour une seule image sur 8 Go de mémoire graphique, presque le délai de 120 secondes de l’app ; les images suivantes l’ont dépassé et le programme a été arrêté (essai du 2026-12-06).'],
  ]);
});

test('the two tried models carry the exact pinned values', () => {
  const qwen = perceptionModel('qwen3.5-4b')!;
  assert.equal(qwen.repo, 'ggml-org/Qwen3.5-4B-GGUF');
  assert.equal(qwen.revision, '8d43d974efc48399cb58957ad49c8b26bf5a109c');
  assert.deepEqual(qwen.model, { path: 'Qwen3.5-4B-Q4_K_M.gguf', size: 3032091584, sha256: '217002fa8008ef4fc6d548353a3aebef055a96e6ff8e0e2c0953ef8254a89c14' });
  assert.deepEqual(qwen.mmproj, { path: 'mmproj-Qwen3.5-4B-Q8_0.gguf', size: 366894560, sha256: '5a5ba634d46f9888599963bfc52194eadf099e1efdbee46d71957d911cf62654' });
  const gemma = perceptionModel('gemma-4-e4b')!;
  assert.equal(gemma.repo, 'ggml-org/gemma-4-E4B-it-GGUF');
  assert.equal(gemma.revision, '8903cb408c7df39cde2ed15fac397e6d7be92951');
  assert.deepEqual(gemma.model, { path: 'gemma-4-E4B-it-Q4_0.gguf', size: 4590807392, sha256: 'a555b900214b477d8880e7832e0b8925e139b0159640036b09fe472b6f2097f2' });
  assert.deepEqual(gemma.mmproj, { path: 'mmproj-gemma-4-E4B-it-Q8_0.gguf', size: 559874848, sha256: '9257f21a0f5358204b4a612cff83fad2e56412f4f607f0049331ce60c0cf9d34' });
  assert.equal(perceptionModel('inconnu'), null);
});

test('the program is the pinned llama.cpp release', () => {
  assert.deepEqual(PERCEPTION_RUNTIME, {
    build: 'b12988',
    commit: '34bb65674c44746c9278fa25d79c97b26ca015b0',
    url: 'https://github.com/ggml-org/llama.cpp/releases/download/b12988/llama-b12988-bin-win-vulkan-x64.zip',
    fileName: 'llama-b12988-bin-win-vulkan-x64.zip',
    size: 38600603,
    sha256: 'e5110a81ed3b14b44595924444277e9af1ec18cf34874501f1ef144647fd688c',
    files: 53,
    extractedBytes: 110572829,
  });
  assert.match(PERCEPTION_RUNTIME.sha256, /^[0-9a-f]{64}$/);
});

test('the embedded llama.cpp licence is byte for byte the pinned file', () => {
  assert.equal(LLAMA_CPP_LICENSE_SHA256, '94f29bbed6a22c35b992c5c6ebf0e7c92f13b836b90f36f461c9cf2f0f1d010d');
  assert.equal(LLAMA_CPP_LICENSE.includes('\r'), false);
  assert.equal(Buffer.byteLength(LLAMA_CPP_LICENSE, 'utf8'), 1078);
  assert.equal(LLAMA_CPP_LICENSE.length, 1078);
  assert.equal(createHash('sha256').update(LLAMA_CPP_LICENSE, 'utf8').digest('hex'), LLAMA_CPP_LICENSE_SHA256);
});

test('variant and memory estimate add the model and its projector', () => {
  const qwen = perceptionModel('qwen3.5-4b')!;
  assert.equal(PERCEPTION_CONTEXT_TOKENS, 12_288);
  assert.equal(PERCEPTION_HOST_RAM_BYTES, GIB);
  assert.deepEqual(perceptionVariant(qwen), { name: 'qwen3.5-4b', files: [qwen.model, qwen.mmproj], totalBytes: 3398986144 });
  assert.deepEqual(perceptionMemory(qwen), { downloadBytes: 3398986144, vramBytes: 3398986144 + 1265986560, ramBytes: GIB, estimated: true });
});

test('fit and recommendation follow the machine', () => {
  const card8 = machine(8_589_934_592, 32 * GIB);
  assert.equal(perceptionFit(perceptionModel('gemma-4-e4b')!, card8), 'full');
  assert.equal(perceptionFit(perceptionModel('gemma-4-12b-qat')!, card8), 'partial');
  assert.equal(recommendPerception(card8), 'gemma-4-e4b');
  assert.equal(recommendPerception(machine(null, 16 * GIB)), 'qwen3.5-4b');
  assert.equal(recommendPerception(machine(null, 2 * GIB)), null);
});
