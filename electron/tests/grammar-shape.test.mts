// node-llama-cpp's grammar reads only a part of JSON Schema: `anyOf`, a value with no `type` and a free object were
// forced to null or {} (tool audit D5). grammarShape rewrites those shapes before the grammar sees them. The behaviour
// is checked with node-llama-cpp's own validator on the rewritten schema; it agrees with the grammar as long as no
// schema mixes `type` with `oneOf` (a test below holds that). No model is loaded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { grammarShape } from '../core/grammar-shape.mts';
import { toGgufFunctions } from '../core/local-provider.mts';
import { builtInTools } from '../core/builtin-tools.mts';
import { removeAtEnd } from './teardown.mts';

const { validateObjectAgainstGbnfSchema } = await import(new URL('../node_modules/node-llama-cpp/dist/utils/gbnfJson/utils/validateObjectAgainstGbnfSchema.js', import.meta.url).href) as {
  validateObjectAgainstGbnfSchema: (value: unknown, schema: unknown) => boolean;
};
const accepts = (schema: unknown, value: unknown) => {
  try { validateObjectAgainstGbnfSchema(value, schema); return true; }
  catch { return false; }
};
/** The params handed to node-llama-cpp for a tool declaring `parameters`. */
const handed = (parameters: Record<string, unknown>) =>
  toGgufFunctions([{ type: 'function', function: { name: 't', description: 'd', parameters } }], false)!.t.params as any;
const one = (value: Record<string, unknown>) => handed({ type: 'object', properties: { v: value } });

test('anyOf lets the model give any of its alternatives, not only null', () => {
  const params = one({ anyOf: [{ type: 'string' }, { type: 'integer' }], description: 'texte ou nombre' });
  assert.equal(accepts(params, { v: 'a' }), true);
  assert.equal(accepts(params, { v: 3 }), true);
  assert.equal(accepts(params, { v: null }), false);
  assert.equal(params.properties.v.description, 'texte ou nombre');
});

test('a value with no type takes any JSON value', () => {
  for (const value of [{}, { description: 'libre' }, true as unknown as Record<string, unknown>]) {
    const params = one(value);
    for (const given of ['a', 2.5, false, null, [1, 'b'], { k: 1 }]) assert.equal(accepts(params, { v: given }), true, `${JSON.stringify(value)} ${JSON.stringify(given)}`);
  }
});

test('an object that declares no properties takes keys; one that declares an empty list stays empty', () => {
  assert.equal(accepts(one({ type: 'object' }), { v: { filtre: 'x', n: 2 } }), true);
  assert.equal(accepts(handed({ type: 'object' }), { chemin: 'a' }), true, 'the parameters themselves');
  assert.equal(accepts(handed({}), { chemin: 'a' }), true, 'parameters with nothing declared are still an object');
  assert.equal(accepts(handed({}), 'a'), false);
  assert.equal(accepts(handed({ type: 'object', properties: {} }), { chemin: 'a' }), false);
});

test('a list of types naming an object or an array keeps them', () => {
  const params = one({ type: ['object', 'null'], properties: { a: { type: 'string' } } });
  assert.equal(accepts(params, { v: { a: 'x' } }), true);
  assert.equal(accepts(params, { v: null }), true);
  const list = one({ type: ['array', 'string'], items: { type: 'integer' } });
  assert.equal(accepts(list, { v: [1, 2] }), true);
  assert.equal(accepts(list, { v: 'x' }), true);
  assert.equal(accepts(list, { v: ['x'] }), false);
});

test('properties or items with no type are read as an object or an array', () => {
  assert.equal(accepts(one({ properties: { a: { type: 'string' } } }), { v: { a: 'x' } }), true);
  assert.equal(accepts(one({ items: { type: 'string' } }), { v: ['x'] }), true);
});

test('alternatives that only add constraints are left to the server, alternatives that give the values are kept', () => {
  const constrained = handed({ type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } }, anyOf: [{ required: ['a'] }, { required: ['b'] }], oneOf: [{ required: ['a'] }] });
  assert.equal(accepts(constrained, { a: 'x', b: 'y' }), true);
  const choices = one({ type: 'string', oneOf: [{ const: 'oui' }, { const: 'non' }] });
  assert.equal(accepts(choices, { v: 'oui' }), true);
  assert.equal(accepts(choices, { v: 'peut-être' }), false);
  const anyChoices = one({ type: 'string', anyOf: [{ const: 'oui' }, { const: 'non' }] });
  assert.equal(accepts(anyChoices, { v: 'peut-être' }), false, 'anyOf of values on a typed parent narrows it too');
});

test('a typed object keeps its properties when its alternatives only repeat its type to add constraints', () => {
  const parent = { type: 'object', properties: { a: { type: 'string' }, b: { type: 'integer' } } };
  for (const key of ['anyOf', 'oneOf']) {
    const params = handed({ ...parent, [key]: [{ type: 'object', required: ['a'] }, { type: 'object', required: ['b'] }] });
    assert.deepEqual(params, parent, key);
  }
  const referred = handed({ type: 'object', properties: { common: { type: 'string' } }, anyOf: [{ $ref: '#/$defs/A' }], $defs: { A: { type: 'object', properties: { x: { type: 'string' } } } } });
  assert.equal(accepts(referred, { common: 'c' }), true);
});

test('a typed object whose variants are references keeps them, as the grammar read it before', () => {
  const $defs = { A: { type: 'object', properties: { a: { type: 'string' } } }, B: { type: 'object', properties: { b: { type: 'integer' } } } };
  for (const key of ['oneOf', 'anyOf']) {
    const params = handed({ type: 'object', [key]: [{ $ref: '#/$defs/A' }, { $ref: '#/$defs/B' }], $defs });
    assert.deepEqual(params.oneOf, [{ $ref: '#/$defs/A' }, { $ref: '#/$defs/B' }], key);
    assert.equal(params.type, undefined);
  }
});

test('a nullable reference written with a list of types keeps the reference', () => {
  const $defs = { A: { type: 'object', properties: { a: { type: 'string' } } } };
  for (const key of ['oneOf', 'anyOf']) {
    const params = handed({ type: 'object', properties: { v: { type: ['object', 'null'], [key]: [{ $ref: '#/$defs/A' }, { type: 'null' }] } }, $defs });
    assert.deepEqual(params.properties.v, { oneOf: [{ $ref: '#/$defs/A' }, { type: 'null' }] }, key);
  }
});

test('a list of types keeps its properties when its alternatives only repeat the types', () => {
  const params = one({ type: ['object', 'null'], properties: { a: { type: 'string' } }, anyOf: [{ type: 'object', required: ['a'] }, { type: 'null' }] });
  assert.equal(accepts(params, { v: { a: 'x' } }), true);
  assert.equal(accepts(params, { v: null }), true);
  assert.equal(accepts(params, { v: { zzz: 1 } }), false);
});

test('parameters combined with allOf in a way that cannot be merged stay an object', () => {
  const $defs = { B: { type: 'object', properties: { b: { type: 'string' } } } };
  const referred = handed({ type: 'object', allOf: [{ $ref: '#/$defs/B' }], $defs });
  assert.equal(referred.$ref, '#/$defs/B');
  const several = handed({ type: 'object', allOf: [{ $ref: '#/$defs/B' }, { type: 'string' }], $defs });
  assert.equal(accepts(several, 'x'), false);
  assert.equal(accepts(several, { k: 1 }), true);
});

test('variants that bring their own properties are offered beside the common ones', () => {
  const params = handed({ type: 'object', properties: { id: { type: 'string' } }, oneOf: [{ properties: { path: { type: 'string' } } }, { type: 'object', properties: { url: { type: 'string' } } }] });
  assert.equal(accepts(params, { id: 'i', path: 'p' }), true);
  assert.equal(accepts(params, { id: 'i', url: 'u' }), true);
  assert.equal(accepts(params, { zzz: 1 }), false);
});

test('what is handed over never mixes a type with oneOf, which the grammar and the validator read in a different order', () => {
  const mixed = (value: unknown): boolean => !!value && typeof value === 'object'
    && (('oneOf' in (value as object) && 'type' in (value as object)) || Object.values(value as object).some(mixed));
  assert.equal(mixed(handed({ type: 'object', properties: {
    a: { type: 'string', oneOf: [{ const: 'x' }] }, b: { type: 'object', anyOf: [{ type: 'null' }, { type: 'string' }] },
    c: { type: ['object', 'null'], oneOf: [{ required: ['q'] }] }, d: { type: 'object', properties: { e: {} }, oneOf: [{ properties: { f: {} } }] },
  } })), false);
});

test('an alternative that is no schema is dropped, never handed to the grammar', () => {
  for (const value of [{ anyOf: [null] }, { oneOf: [null, 7, false] }, { allOf: [null] }]) assert.equal(accepts(one(value as any), { v: 'x' }), true, JSON.stringify(value));
  assert.equal(accepts(one({ anyOf: [null, { type: 'string' }] } as any), { v: 3 }), false);
  assert.equal(accepts(one({ type: 'array', items: true }), { v: ['x', 1] }), true);
});

test('the parameters are an object whatever combination they are written with', () => {
  for (const parameters of [{ anyOf: [{ required: ['a'] }, { required: ['b'] }] }, { type: ['object', 'null'], properties: { a: { type: 'string' } } }, { allOf: [{ required: ['a'] }] }]) {
    const params = handed(parameters);
    assert.equal(accepts(params, 'x'), false, JSON.stringify(parameters));
    assert.equal(accepts(params, null), false, JSON.stringify(parameters));
  }
  const union = handed({ anyOf: [{ type: 'object', properties: { a: { type: 'string' } } }, { type: 'object', properties: { b: { type: 'string' } } }] });
  assert.equal(accepts(union, { b: 'x' }), true);
});

test('nested lists of types stay small', () => {
  let nested: Record<string, unknown> = { type: 'string' };
  for (let depth = 0; depth < 14; depth++) nested = { type: ['object', 'array', 'null'], properties: { x: nested } };
  assert.ok(JSON.stringify(one(nested)).length < 20000);
});

test('allOf is read as the one schema it describes', () => {
  assert.equal(accepts(one({ allOf: [{ type: 'string' }] }), { v: 'x' }), true);
  const merged = one({ allOf: [{ type: 'object', properties: { a: { type: 'string' } } }, { properties: { b: { type: 'integer' } } }] });
  assert.equal(accepts(merged, { v: { a: 'x', b: 1 } }), true);
  const narrowed = one({ allOf: [{ type: 'object', properties: { a: { type: 'string' } } }, { properties: { a: { maxLength: 5 } } }] });
  assert.equal(accepts(narrowed, { v: { a: 3 } }), false, 'a later constraint does not erase the type');
  const open = one({ allOf: [{ type: 'object', additionalProperties: { type: 'integer' } }, { type: 'object' }] });
  assert.equal(accepts(open, { v: { k: 'x' } }), false, 'what the extra keys must be is kept');
});

test('the rewrite reaches nested items, additionalProperties, alternatives and definitions, and never parameter names', () => {
  const params = handed({
    type: 'object',
    properties: {
      list: { type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'boolean' }] } },
      map: { type: 'object', additionalProperties: {} },
      anyOf: { type: 'string' },
      type: { type: 'string' },
      ref: { $ref: '#/$defs/free' },
    },
    $defs: { free: { type: 'object' } },
  });
  assert.equal(accepts(params, { list: ['a', true], map: { k: [1] }, anyOf: 'x', type: 'y', ref: { z: 1 } }), true);
});

test('a schema the grammar already reads is handed over unchanged, every built-in tool included', async t => {
  const root = await mkdtemp(join(tmpdir(), 'openagent-grammar-shape-'));
  removeAtEnd(t, root);
  for (const tool of await builtInTools(root, root, '')) assert.equal(grammarShape(tool.parameters), tool.parameters, tool.name);
  const fine = { type: 'object', properties: { a: { type: ['string', 'null'] }, b: { oneOf: [{ type: 'string' }, { type: 'null' }] }, c: { enum: [1, 2] }, d: { type: 'array' } } };
  assert.equal(grammarShape(fine), fine);
});
