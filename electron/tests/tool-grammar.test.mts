// What the built-in engine hands node-llama-cpp must always make a grammar llama.cpp accepts. On a real turn,
// node-llama-cpp builds a function's params grammar (FunctionCallParamsGrammar) only once the model has written that
// function's name, from the schema toGgufFunctions passed; a grammar llama.cpp refuses ("Failed to parse grammar")
// then rejects the whole generation. llama.cpp refuses a repetition of 2000 or more (llama-grammar.cpp,
// MAX_REPETITION_THRESHOLD): a `maxLength: 2000` was enough. No model is loaded here: the grammar is parsed by the
// native binding alone (AddonGrammar parses with no vocabulary).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getLlama, type Llama } from 'node-llama-cpp';
import { builtInTools } from '../core/builtin-tools.mts';
import { toolSchemas } from '../core/agent.mts';
import { toGgufFunctions, type GgufFunctions } from '../core/local-provider.mts';
import type { ToolSchema } from '../core/model-types.mts';
import { removeAtEnd } from './teardown.mts';

// The very class LlamaChat builds on a real turn (LlamaChat.js), not a look-alike: not in the package's exports, so
// reached by its file.
const { FunctionCallParamsGrammar } = await import(new URL('../node_modules/node-llama-cpp/dist/evaluator/LlamaChat/utils/FunctionCallParamsGrammar.js', import.meta.url).href) as {
  FunctionCallParamsGrammar: new (llama: Llama, functions: GgufFunctions, chatWrapper: unknown, name: string, params: unknown) => unknown;
};

let llama: Llama | null = null;
const processorLlama = async () => (llama ??= await getLlama({ gpu: false, build: 'never' }));

/** Builds the params grammar of every function, as a real turn would once the model names it; returns the refusals. */
async function refusedGrammars(functions: GgufFunctions | undefined): Promise<string[]> {
  const refused: string[] = [];
  for (const [name, spec] of Object.entries(functions ?? {})) {
    try { new FunctionCallParamsGrammar(await processorLlama(), functions!, undefined, name, spec.params); }
    catch (error) { refused.push(`${name}: ${(error as Error).message}`); }
  }
  return refused;
}

const ALL_TOOLS = { mode: 'auto', permission_mode: 'auto' } as const;

test('the params grammar of every built-in tool is accepted by llama.cpp: full and slim texts, compacted or not', { timeout: 60000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'openagent-tool-grammar-'));
  removeAtEnd(t, root);
  for (const slim of [false, true]) {
    const schemas = toolSchemas(await builtInTools(root, root, '', slim), ALL_TOOLS);
    assert.equal(schemas.length, 34, 'every built-in tool is offered');
    for (const compact of [false, true]) {
      assert.deepEqual(await refusedGrammars(toGgufFunctions(schemas, compact)), [], `slim ${slim}, compact ${compact}`);
    }
  }
});

test('the params grammar of MCP-like schemas the app rewrites is accepted by llama.cpp', { timeout: 60000 }, async () => {
  const parameters = {
    type: 'object',
    properties: {
      free: {}, bag: { type: 'object' }, either: { anyOf: [{ type: 'string' }, { type: 'array', items: {} }] },
      mixed: { type: ['object', 'array', 'null'] }, all: { allOf: [{ type: 'string', maxLength: 5000 }] },
    },
    anyOf: [{ required: ['free'] }],
  };
  const functions = toGgufFunctions([{ type: 'function', function: { name: 'mcp_x', description: 'x', parameters } }]);
  assert.deepEqual(await refusedGrammars(functions), []);
});

test('the bounds kept out of the grammar are still enforced by validate() and still in the tools\' own schemas', async t => {
  const root = await mkdtemp(join(tmpdir(), 'openagent-tool-grammar-'));
  removeAtEnd(t, root);
  const tools = await builtInTools(root, root, '');
  for (const [name, field] of [['fetch_url', 'url'], ['semantic_search', 'query'], ['knowledge_search', 'query']] as const) {
    const tool = tools.find(candidate => candidate.name === name)!;
    assert.equal((tool.parameters as any).properties[field].maxLength, 2000, `${name}.${field}`);
    tool.validate({ [field]: 'x'.repeat(2000) });
    assert.throws(() => tool.validate({ [field]: 'x'.repeat(2001) }), { message: `${field} : texte trop long (2000 caractères au plus)` });
  }
});

test('an oversized bound from any source (MCP, plugin) is kept out of the grammar, and the model is still told it', { timeout: 60000 }, async () => {
  const parameters = {
    type: 'object',
    properties: {
      at_threshold: { type: 'string', maxLength: 2000, description: 'Adresse' },
      long_min: { type: 'string', minLength: 5000 },
      small: { type: 'string', maxLength: 300 },
      list: { type: 'array', items: { type: 'string', maxLength: 2000 }, maxItems: 2001 },
      bag: { type: 'object', properties: { maxLength: { type: 'integer' } }, additionalProperties: { type: 'string' }, maxProperties: 2000 },
      nested: { $ref: '#/$defs/deep' },
    },
    $defs: { deep: { type: 'string', maxLength: 4000 } },
    required: ['at_threshold'],
  };
  const tools: ToolSchema[] = [{ type: 'function', function: { name: 'mcp_tool', description: 'Outil MCP', parameters } }];
  const snapshot = JSON.stringify(parameters);
  for (const compact of [false, true]) {
    const functions = toGgufFunctions(tools, compact);
    assert.deepEqual(await refusedGrammars(functions), [], `compact ${compact}`);
    const params = functions!.mcp_tool.params as any;
    assert.equal(params.properties.at_threshold.maxLength, undefined);
    assert.equal(params.properties.at_threshold.description, 'Adresse (2000 caractères au plus)');
    assert.equal(params.properties.long_min.minLength, undefined);
    assert.equal(params.properties.long_min.description, '(5000 caractères au moins)');
    assert.equal(params.properties.small.maxLength, 300, 'a bound llama.cpp takes stays in the grammar');
    assert.equal(params.properties.list.maxItems, undefined);
    assert.equal(params.properties.list.description, '(2001 éléments au plus)');
    assert.equal(params.properties.list.items.maxLength, undefined);
    assert.equal(params.properties.bag.maxProperties, undefined);
    assert.deepEqual(params.properties.bag.properties, { maxLength: { type: 'integer' } }, 'a parameter NAMED maxLength is a name, kept');
    assert.equal(params.$defs.deep.maxLength, undefined);
  }
  assert.equal(JSON.stringify(parameters), snapshot, 'the tool\'s own schema is not edited: validate() still enforces it');
});

test('a schema without an oversized bound is handed over as it is', () => {
  const parameters = { type: 'object', properties: { path: { type: 'string', maxLength: 1000 } } };
  const tools: ToolSchema[] = [{ type: 'function', function: { name: 'read_file', description: 'Lire', parameters } }];
  assert.equal(toGgufFunctions(tools, false)?.read_file.params, parameters);
});

after(async () => { await llama?.dispose(); });
