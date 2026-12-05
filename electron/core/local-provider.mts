// Pure mapping between our OpenAI-shaped agent messages (model-types.mts::ChatMessage/ToolSchema) and
// node-llama-cpp's own chat types (ChatHistoryItem, ChatModelFunctions, LlamaChatResponse). Deliberately
// has NO import of node-llama-cpp itself — that native binding lives in local-engine.mts, loaded only on
// first actual use — so every function here is fast and testable with plain fixtures, exactly like
// pdf-text.ts/pdf-loader.ts. `LlamaChat.generateResponse(history, options)` takes the FULL history on
// every call (no session state kept between turns), which matches agent.mts's own stateless loop exactly:
// it rebuilds `messages` fresh every iteration, so there is no session to keep in sync.
import type { ChatMessage, ToolCall, ToolSchema } from './model-types.mts';
import { perfLevers } from './perf-levers.mts';
import { grammarShape } from './grammar-shape.mts';

// ── node-llama-cpp's own shapes, declared locally (structural — no runtime import) ──────────────────────
export interface GgufFunctionSpec { description?: string; params?: unknown }
export type GgufFunctions = Record<string, GgufFunctionSpec>;
export type GgufHistoryItem =
  | { type: 'system'; text: string }
  | { type: 'user'; text: string }
  | { type: 'model'; response: GgufModelPart[] };
export type GgufModelPart = string | GgufFunctionCall;
export interface GgufFunctionCall { type: 'functionCall'; name: string; params: unknown; result?: unknown }
export interface GgufResponse {
  response: string;
  functionCalls?: readonly { functionName: string; params: unknown }[];
  // node-llama-cpp 3.x: why generation stopped ("maxTokens" = the output cap was reached).
  metadata?: { stopReason?: string };
}

/** The keys a JSON schema carries for people, not for the model's arguments: dropped by compactSchema. */
const SCHEMA_NOISE = new Set(['$schema', 'title', 'examples', '$comment']);
/** The keys whose value is argument data, not a schema: copied as they are. */
const SCHEMA_DATA = new Set(['enum', 'const', 'default']);
/** The keys whose value maps NAMES (a parameter, a definition, a pattern) to schemas: the names are kept as they are. */
const SCHEMA_MAPS = new Set(['properties', '$defs', 'definitions', 'patternProperties', 'dependentRequired', 'dependentSchemas', 'dependencies']);

/** `schema` without its noise, recursively: `$schema`, `title`, `examples`, `$comment` and an empty `required: []`.
 * Everything else stays — types, enums, limits, a non-empty `required`, `additionalProperties`, descriptions. The keys
 * of `properties`, `$defs`, `definitions`, `patternProperties` and the `dependent*` maps are names, never schema keys: a parameter or a
 * definition named `title` is kept; `enum`, `const` and `default` hold data, copied untouched. */
export function compactSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(compactSchema);
  if (!schema || typeof schema !== 'object') return schema;
  const kept: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema)) {
    if (SCHEMA_NOISE.has(key) || (key === 'required' && Array.isArray(value) && value.length === 0)) continue;
    if (SCHEMA_DATA.has(key)) kept[key] = value;
    else if (SCHEMA_MAPS.has(key) && value && typeof value === 'object' && !Array.isArray(value)) {
      kept[key] = Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, compactSchema(inner)]));
    } else kept[key] = compactSchema(value);
  }
  return kept;
}

/** The largest length, item or property bound handed to the grammar. node-llama-cpp writes a bound as a llama.cpp
 * repetition (`{0,2000}`, `{0,1999}` for items after the first), and llama.cpp refuses a repetition of 2000 or more
 * (llama-grammar.cpp, MAX_REPETITION_THRESHOLD in node-llama-cpp 3.21.1): the params grammar of the function then fails
 * to build once the model names it, and the whole generation with it. Kept well below, with room to spare. */
export const GRAMMAR_MAX_BOUND = 1000;
/** The bounds node-llama-cpp turns into repetitions, and how the model is told one kept out of the grammar. */
const GRAMMAR_BOUNDS: Readonly<Record<string, (n: number) => string>> = {
  maxLength: n => `${n} caractères au plus`, minLength: n => `${n} caractères au moins`,
  maxItems: n => `${n} éléments au plus`, minItems: n => `${n} éléments au moins`,
  maxProperties: n => `${n} propriétés au plus`, minProperties: n => `${n} propriétés au moins`,
};

/** `schema` as the grammar can take it, recursively: a length, item or property bound above GRAMMAR_MAX_BOUND is
 * removed and stated in the description instead (node-llama-cpp renders a bound it keeps as « maximum length: N »).
 * The tool keeps its own schema: validate() still enforces the bound. Returns `schema` itself when nothing changes. */
export function grammarSafeSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) {
    const items = schema.map(grammarSafeSchema);
    return items.some((item, index) => item !== schema[index]) ? items : schema;
  }
  if (!schema || typeof schema !== 'object') return schema;
  const kept: Record<string, unknown> = {};
  const notes: string[] = [];
  let changed = false;
  for (const [key, value] of Object.entries(schema)) {
    let next: unknown;
    if (Object.hasOwn(GRAMMAR_BOUNDS, key) && typeof value === 'number' && value > GRAMMAR_MAX_BOUND) {
      notes.push(GRAMMAR_BOUNDS[key](value));
      changed = true;
      continue;
    }
    if (SCHEMA_DATA.has(key)) next = value;
    else if (SCHEMA_MAPS.has(key) && value && typeof value === 'object' && !Array.isArray(value)) {
      const entries = Object.entries(value).map(([name, inner]) => [name, grammarSafeSchema(inner)] as const);
      next = entries.some(([name, inner]) => inner !== (value as Record<string, unknown>)[name]) ? Object.fromEntries(entries) : value;
    } else next = grammarSafeSchema(value);
    if (next !== value) changed = true;
    kept[key] = next;
  }
  if (!changed) return schema;
  if (notes.length) {
    const said = typeof kept.description === 'string' && kept.description ? `${kept.description} ` : '';
    kept.description = `${said}(${notes.join(', ')})`;
  }
  return kept;
}

/** OpenAI tool schemas → node-llama-cpp's `functions` option. `undefined` (not `{}`) when there are none:
 * an empty object still turns function-calling grammar ON with nothing to call. `compact` (the slimToolDefinitions
 * lever by default, shipped on) passes every tool's parameters through compactSchema, MCP tools included. Every
 * schema, built-in, MCP or plugin, goes through grammarShape (shapes the grammar would force to null or {}) and
 * grammarSafeSchema (one oversized bound must not fail a turn). */
export function toGgufFunctions(tools: readonly ToolSchema[], compact: boolean = perfLevers().slimToolDefinitions): GgufFunctions | undefined {
  if (tools.length === 0) return undefined;
  const functions: GgufFunctions = {};
  for (const tool of tools) {
    const params = compact ? compactSchema(tool.function.parameters) : tool.function.parameters;
    functions[tool.function.name] = { description: tool.function.description, params: grammarSafeSchema(grammarShape(params)) };
  }
  return functions;
}

function textOf(content: ChatMessage['content']): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  // A local GGUF text model cannot see an attached image: it is told so, and not to make the content up. An image
  // with a perception report never gets here as an image part (attachments.mts).
  const images = content.filter((part): part is { type: 'image_url' } => (part as { type?: string })?.type === 'image_url').length;
  const text = content.filter((part): part is { type: 'text'; text: string } => (part as { type?: string })?.type === 'text').map(part => part.text).join('\n\n');
  if (!images) return text;
  const unseen = images > 1
    ? `[${images} images jointes que tu n’as pas vues : la perception n’est pas active. Ne décris pas leur contenu.]`
    : '[1 image jointe que tu n’as pas vue : la perception n’est pas active. Ne décris pas son contenu.]';
  return `${unseen}\n\n${text}`;
}
const isUser = (role: string) => role === 'user' || role === 'human';
const isAssistant = (role: string) => role === 'assistant' || role === 'ai';

/**
 * Our flat `messages` array (system, user, assistant-with-tool_calls, tool-with-result, …) → node-llama-cpp's
 * history. A tool-role message is never its own item: it is folded INTO the `functionCall` it answers
 * (matched by id), because node-llama-cpp keeps a call and its result together on the model's own turn.
 */
export function historyFromMessages(messages: readonly ChatMessage[]): GgufHistoryItem[] {
  const resultsByCallId = new Map<string, string>();
  for (const message of messages) if (message.role === 'tool' && message.tool_call_id) resultsByCallId.set(message.tool_call_id, textOf(message.content));
  const history: GgufHistoryItem[] = [];
  for (const message of messages) {
    if (message.role === 'system') history.push({ type: 'system', text: textOf(message.content) });
    else if (isUser(message.role)) history.push({ type: 'user', text: textOf(message.content) });
    else if (isAssistant(message.role)) {
      const response: GgufModelPart[] = [];
      const text = textOf(message.content);
      if (text) response.push(text);
      for (const call of message.tool_calls ?? []) {
        const item: GgufFunctionCall = { type: 'functionCall', name: call.function.name, params: JSON.parse(call.function.arguments) };
        if (resultsByCallId.has(call.id)) item.result = resultsByCallId.get(call.id);
        response.push(item);
      }
      history.push({ type: 'model', response });
    }
    // 'tool' messages are consumed above, not appended on their own.
  }
  return history;
}

/** What node-llama-cpp's `onFunctionCallParamsChunk` reports (3.21.1). */
export interface ParamsChunk { callIndex: number; functionName: string; paramsChunk: string; done: boolean }
/** A call the output limit cut while its arguments were being written: its name and the arguments written so far. */
export interface LeftOutCall { name: string; params: string }

/**
 * The call being written, followed through its params chunks. When the output limit cuts a call, node-llama-cpp
 * 3.21.1 returns only the finished ones (LlamaChat.js, handleMaxTokensTrigger maps `resFunctionCalls`, which a call
 * joins only once its params are done): this is the one it left out (audit A2). A cut while the function NAME is being
 * written reports no chunk, and stays unseen.
 */
export class CallInProgress {
  #index = -1;
  #name = '';
  #params = '';

  chunk(chunk: ParamsChunk): void {
    if (chunk.callIndex !== this.#index) { this.#index = chunk.callIndex; this.#name = chunk.functionName; this.#params = ''; }
    this.#params += chunk.paramsChunk;
  }

  /** The call left out of a response holding `finished` calls, or null when the last one it saw is among them. */
  leftOut(finished: number): LeftOutCall | null {
    return this.#index >= finished ? { name: this.#name, params: this.#params } : null;
  }
}

/** node-llama-cpp's response → our ChatMessage, in the exact shape `ModelProvider.complete()` returns: no
 * `tool_calls` key at all when there are none. `mintId` supplies a fresh, unique id per call (node-llama-cpp
 * does not generate one) — the SAME id then correlates the later 'tool' role message back to this call. On a cut
 * reply, `leftOut` (CallInProgress) is added after the finished calls, marked `truncated` for agent.mts. */
export function responseToMessage(response: GgufResponse, mintId: () => string, leftOut: LeftOutCall | null = null): ChatMessage & { content: string } {
  const tool_calls: ToolCall[] = (response.functionCalls ?? []).map(call => ({
    id: mintId(), type: 'function', function: { name: call.functionName, arguments: JSON.stringify(call.params) },
  }));
  // The engine's own finish_reason "length": the `truncated` flag of model-types.mts::ChatMessage.
  const truncated = response.metadata?.stopReason === 'maxTokens';
  if (truncated && leftOut) tool_calls.push({ id: mintId(), type: 'function', function: { name: leftOut.name, arguments: leftOut.params }, truncated: true });
  return { role: 'assistant', content: response.response, ...(tool_calls.length ? { tool_calls } : {}), ...(truncated ? { truncated: true } : {}) };
}
