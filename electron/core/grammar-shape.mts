// node-llama-cpp 3.21.1 builds a tool's argument grammar from a part of JSON Schema only: it reads `oneOf` but not
// `anyOf` or `allOf`, forces `null` on a value with no `type`, forces `{}` on an object with no `properties`, keeps
// only the simple types of a list of types, and reads `oneOf` before `type`. MCP servers and plugins use all of these
// (tool audit D5). This rewrites those shapes into ones it reads, before the grammar. The tool keeps its own schema:
// the server still validates. Not covered: the grammar makes every declared property required, at every depth.

type Schema = Record<string, unknown>;

const plain = (value: unknown): value is Schema => !!value && typeof value === 'object' && !Array.isArray(value);
const present = (schema: Schema, keys: readonly string[]) => keys.some(key => schema[key] !== undefined);
/** Any JSON value, said in the grammar's own terms. */
const anyValue = (): Schema => ({
  oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }, { type: 'null' }, { type: 'object', additionalProperties: true }, { type: 'array' }],
});
/** The keywords each type reads: what a list of types hands to each of them. */
const TYPE_KEYS: Readonly<Record<string, readonly string[]>> = {
  object: ['properties', 'additionalProperties', 'minProperties', 'maxProperties'],
  array: ['items', 'prefixItems', 'minItems', 'maxItems'],
  string: ['minLength', 'maxLength', 'format'],
};

function mapValues(map: unknown): unknown {
  if (!plain(map)) return map;
  const entries = Object.entries(map).map(([name, inner]) => [name, shape(inner)] as const);
  return entries.some(([name, inner]) => inner !== map[name]) ? Object.fromEntries(entries) : map;
}
function list(items: unknown): unknown {
  if (!Array.isArray(items)) return items;
  const next = items.map(item => shape(item));
  return next.some((item, index) => item !== items[index]) ? next : items;
}

/** The subschemas of a schema, rewritten; the schema itself when none changed. */
function children(schema: Schema): Schema {
  let out = schema;
  const set = (key: string, value: unknown) => { if (value !== schema[key]) out = { ...out, [key]: value }; };
  for (const key of ['properties', '$defs']) if (schema[key] !== undefined) set(key, mapValues(schema[key]));
  for (const key of ['oneOf', 'prefixItems']) if (schema[key] !== undefined) set(key, list(schema[key]));
  for (const key of ['items', 'additionalProperties']) if (plain(schema[key]) || (key === 'items' && schema[key] === true)) set(key, shape(schema[key]));
  return out;
}

/** `schema` without the alternatives that are no schema (the grammar throws on them), nor a list left empty by that. */
function sound(schema: Schema): Schema {
  let out = schema;
  for (const key of ['oneOf', 'anyOf', 'allOf']) {
    const given = out[key];
    if (!Array.isArray(given)) continue;
    const kept = given.filter(item => plain(item) || item === true);
    if (kept.length === given.length && kept.length > 0) continue;
    const { [key]: _dropped, ...rest } = out;
    out = kept.length ? { ...rest, [key]: kept } : rest;
  }
  return out;
}

/** Several schemas that all apply, read as one object when each can be, else as any value. */
function together(parts: unknown[]): Schema {
  if (parts.length === 1 && plain(parts[0])) return parts[0];
  if (!parts.every(part => plain(part) && (part.type === 'object' || (part.type === undefined && (plain(part.properties) || part.required !== undefined))))) return anyValue();
  const out: Schema = { type: 'object' };
  const properties: Record<string, unknown> = {};
  let defs: Schema | undefined;
  for (const part of parts as Schema[]) {
    for (const [name, inner] of Object.entries(plain(part.properties) ? part.properties : {})) {
      const before = properties[name];
      properties[name] = plain(before) && plain(inner) ? { ...before, ...inner } : inner;
    }
    if (part.additionalProperties !== undefined) out.additionalProperties = part.additionalProperties;
    if (plain(part.$defs)) defs = { ...defs, ...part.$defs };
  }
  if (Object.keys(properties).length) out.properties = properties;
  if (defs) out.$defs = defs;
  return out;
}

/** A schema that says its type and also lists alternatives (`oneOf` or `anyOf`). The result never holds both, since the
 * grammar would read the alternatives alone. Alternatives that give values or another type replace the type; variants
 * that bring properties are offered beside the common ones; alternatives that only add constraints are left to the
 * server. */
function alternativesOfTyped(schema: Schema, key: 'oneOf' | 'anyOf'): Schema {
  const { [key]: given, ...rest } = schema;
  const alternatives = given as unknown[];
  const type = schema.type ?? 'object';
  const wrap = (oneOf: unknown[]): Schema => ({
    ...(schema.description === undefined ? {} : { description: schema.description }),
    ...(schema.$defs === undefined ? {} : { $defs: schema.$defs }),
    oneOf,
  });
  const types: unknown[] = Array.isArray(type) ? type : [type];
  // A reference gives the whole value; beside common properties it cannot be merged with them, and they are kept.
  const bare = !plain(schema.properties) || Object.keys(schema.properties).length === 0;
  // `null` is a whole value too, even when the parent's list of types names it (a nullable reference).
  const gives = (item: Schema) => present(item, ['const', 'enum']) || (bare && item.$ref !== undefined)
    || item.type === 'null' || (item.type !== undefined && !types.includes(item.type));
  if (alternatives.every(item => plain(item) && gives(item))) return wrap(alternatives);
  if (type === 'object' && alternatives.every(item => plain(item) && plain(item.properties) && (item.type === undefined || item.type === 'object'))) {
    const common = plain(schema.properties) ? schema.properties : {};
    return wrap((alternatives as Schema[]).map(item => ({ ...item, type: 'object', properties: { ...common, ...(item.properties as Schema) } })));
  }
  return rest;
}

function shape(value: unknown): unknown {
  if (value === true) return anyValue();
  if (!plain(value)) return value;
  let schema = sound(value);
  if (present(schema, ['$ref', 'const', 'enum'])) return children(schema);
  if (present(schema, ['type', 'properties'])) {
    for (const key of ['oneOf', 'anyOf'] as const) if (Array.isArray(schema[key])) schema = alternativesOfTyped(schema, key);
  } else if (Array.isArray(schema.anyOf) && schema.oneOf === undefined) {
    const { anyOf, ...rest } = schema;
    schema = { ...rest, oneOf: anyOf };
  } else if (Array.isArray(schema.allOf) && schema.oneOf === undefined) {
    const { allOf, ...rest } = schema;
    return shape({ ...rest, ...together(allOf) });
  }
  if (schema.oneOf !== undefined) return children(schema);
  if (Array.isArray(schema.type) && schema.type.some(type => type === 'object' || type === 'array')) {
    const alternatives = (schema.type as string[]).map(type => shape({ type, ...Object.fromEntries((TYPE_KEYS[type] ?? []).filter(key => schema[key] !== undefined).map(key => [key, schema[key]])) }));
    return children({
      ...(schema.description === undefined ? {} : { description: schema.description }),
      ...(schema.$defs === undefined ? {} : { $defs: schema.$defs }),
      oneOf: alternatives,
    });
  }
  if (schema.type === undefined) {
    if (schema.properties !== undefined) schema = { ...schema, type: 'object' };
    else if (present(schema, ['items', 'prefixItems'])) schema = { ...schema, type: 'array' };
    else return children({ ...schema, ...anyValue() });
  }
  if (schema.type === 'object' && schema.properties === undefined && schema.additionalProperties === undefined) schema = { ...schema, additionalProperties: true };
  return children(schema);
}

/** A tool's parameters as the grammar can read them. Returns `parameters` itself when nothing needs rewriting. The
 * parameters stay an object, whatever they leave unsaid: only a union of described objects is kept as a union. */
export function grammarShape(parameters: unknown): unknown {
  if (!plain(parameters)) return parameters;
  let root = sound(parameters);
  if (Array.isArray(root.type) && root.type.includes('object')) root = { ...root, type: 'object' };
  const described = (item: unknown) => plain(item) && present(item, ['$ref', 'properties']);
  const union = ['oneOf', 'anyOf', 'allOf'].some(key => Array.isArray(root[key]) && (root[key] as unknown[]).some(described));
  if (root.type === undefined && root.$ref === undefined && !union) root = { ...root, type: 'object' };
  if (root.type === 'object' && Array.isArray(root.allOf)) {
    const { allOf, ...rest } = root;
    const parts = allOf as unknown[];
    const merged = together([{ type: 'object', ...(plain(rest.properties) ? { properties: rest.properties } : {}) }, ...parts]);
    if (merged.oneOf === undefined) root = { ...rest, ...merged };
    else if (rest.properties === undefined && parts.length === 1 && plain(parts[0]) && parts[0].$ref !== undefined) {
      const { type: _type, ...untyped } = rest;
      root = { ...untyped, $ref: parts[0].$ref };
    } else root = rest;
  }
  return shape(root);
}
