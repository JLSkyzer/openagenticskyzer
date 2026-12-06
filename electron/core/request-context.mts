// What the provider receives, built from the conversation as it is saved (audit H3/H4, 2026-10-03). The
// saved and displayed conversation never changes; only the request does.
import { toWireMessage, type Attachment } from './attachments.mts';
import { characters, tokensFor } from './context-budget.mts';
import { earlierReport, reportFor, reportForMedia } from './perception-report.mts';
import type { ChatMessage, ToolSchema } from './model-types.mts';

export const CONTEXT_FULL = 'Contexte plein : compacte ou efface la conversation';

const isUser = (message: ChatMessage) => message.role === 'user' || (message.role as string) === 'human';
const isAssistant = (message: ChatMessage) => message.role === 'assistant' || (message.role as string) === 'ai';
const textOf = (content: ChatMessage['content']) => (typeof content === 'string' ? content : '');

/** Where the turn in progress starts: the last user message (-1 when there is none: everything is current). */
function currentTurnStart(messages: readonly ChatMessage[]): number {
  for (let index = messages.length - 1; index >= 0; index--) if (isUser(messages[index])) return index;
  return -1;
}

/** An earlier user message: what was typed, each of its files reduced to one `[pièce jointe : <nom>]` line — or, for
 * an image with a perception report that succeeded and `reports` set, to that line with the report shortened. */
function withPlaceholders(message: ChatMessage, reports: boolean): string {
  const files = Array.isArray(message.attachments) ? (message.attachments as Attachment[]) : [];
  let image = 0;
  const lines = files.map(file => {
    if (file.content_type === 'media') {
      const heard = reportForMedia(message.perception, file.content);
      return reports && heard?.status === 'ok' ? earlierReport(file.name, heard) : `[pièce jointe : ${file.name}]`;
    }
    const report = file.content_type === 'image' ? reportFor(message.perception, image++) : null;
    return reports && report?.status === 'ok' ? earlierReport(file.name, report) : `[pièce jointe : ${file.name}${file.path ? ` — ${file.path}` : ''}]`;
  });
  return [...lines, textOf(message.content)].filter(Boolean).join('\n');
}

function isJsonObject(text: string): boolean {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  } catch { return false; }
}

/** A call whose arguments are not a JSON object — cut by the output limit, or refused as « JSON illisible » —
 * goes out with `{}`: providers that parse the assistant's arguments answer 400 to the whole request otherwise.
 * Its result (the error the model must read) is unchanged. */
function withSendableArguments(message: ChatMessage): ChatMessage {
  if (!message.tool_calls?.some(call => !isJsonObject(call.function.arguments))) return message;
  return {
    ...message,
    tool_calls: message.tool_calls.map(call => isJsonObject(call.function.arguments) ? call : { ...call, function: { ...call.function, arguments: '{}' } }),
  };
}

/** A tool result as the provider receives it: role, tool_call_id and content — the OpenAI format's fields. The `name`
 * and `category` saved beside it for the screen (agent.mts) never leave. */
function wireToolResult(message: ChatMessage): ChatMessage {
  if (message.role !== 'tool') return message;
  return { role: 'tool', ...(message.tool_call_id === undefined ? {} : { tool_call_id: message.tool_call_id }), content: message.content };
}

/** An assistant message as the provider receives it: the reasoning, its duration and the turn's figures, saved for the
 * screen, never leave. */
function wireAssistant(message: ChatMessage): ChatMessage {
  if (!('reasoning' in message || 'reasoningMs' in message || 'timing' in message)) return message;
  const { reasoning: _reasoning, reasoningMs: _reasoningMs, timing: _timing, ...sent } = message;
  return sent;
}

/** A request, and for each of its messages that holds earlier perception reports — keyed by its index in `messages` —
 * the form without them, for when context runs short (fitToBudget). */
export interface RequestPlan { messages: ChatMessage[]; plainer: ReadonlyMap<number, ChatMessage> }

/**
 * The messages to send (system message excluded). Earlier turns — before the last user message — keep only
 * the user messages and the TEXT of the assistant ones (tool calls, tool results and text-less assistant
 * messages are dropped, as Python sent them), an image's perception report shortened beside its file name; the turn in
 * progress is sent whole, its attachments expanded, unreadable call arguments replaced by `{}`, its tool results
 * reduced to the OpenAI fields and its assistant messages stripped of their reasoning and timing (in the request only:
 * the saved transcript keeps everything).
 */
export function requestPlan(messages: readonly ChatMessage[]): RequestPlan {
  const start = Math.max(0, currentTurnStart(messages));
  const earlier: ChatMessage[] = [];
  const plainer = new Map<number, ChatMessage>();
  for (const message of messages.slice(0, start)) {
    if (isUser(message)) {
      const content = withPlaceholders(message, true);
      const bare = withPlaceholders(message, false);
      if (bare !== content) plainer.set(earlier.length, { role: 'user', content: bare });
      earlier.push({ role: 'user', content });
    } else if (isAssistant(message) && textOf(message.content).trim()) earlier.push({ role: 'assistant', content: textOf(message.content) });
  }
  const current = messages.slice(start).map(message => wireAssistant(wireToolResult(withSendableArguments(toWireMessage(message as never) as unknown as ChatMessage))));
  return { messages: [...earlier, ...current], plainer };
}

export const requestMessages = (messages: readonly ChatMessage[]): ChatMessage[] => requestPlan(messages).messages;

function messageCharacters(message: ChatMessage): number {
  let total = 0;
  if (typeof message.content === 'string') total += characters(message.content);
  else if (Array.isArray(message.content)) {
    // An image part is not text: providers bill it in their own unit, it is not estimated here.
    for (const part of message.content as Array<{ type?: string; text?: unknown }>) {
      if (part?.type === 'text' && typeof part.text === 'string') total += characters(part.text);
    }
  }
  for (const call of message.tool_calls ?? []) total += characters(call.function.name) + characters(call.function.arguments);
  return total;
}

/** Estimated tokens of a whole request: system prompt, tool schemas and messages (text, arguments, results). */
export function estimateRequestTokens(system: string, tools: readonly ToolSchema[], messages: readonly ChatMessage[]): number {
  let total = characters(system) + (tools.length ? characters(JSON.stringify(tools)) : 0);
  for (const message of messages) total += messageCharacters(message);
  return tokensFor(total);
}

/** `end` moved back one unit when it would leave a high surrogate without its pair (review M5). */
const pairEnd = (text: string, end: number) => (end > 0 && end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1]) ? end - 1 : end);
/** `start` moved on one unit when it would begin on a low surrogate. */
const pairStart = (text: string, start: number) => (start > 0 && start < text.length && /[\uDC00-\uDFFF]/.test(text[start]) ? start + 1 : start);

/** The loop warning agent.mts appends to a result (core/loop-watch.mts), apart from the output: it must survive a cut. */
function withoutWarning(content: string): { output: string; warning: string } {
  const at = content.lastIndexOf('\n\n[Attention : ');
  if (at < 0 || !content.endsWith(']') || content.indexOf('\n', at + 2) >= 0) return { output: content, warning: '' };
  return { output: content.slice(0, at), warning: content.slice(at) };
}

/** The `path` argument of a call, when its arguments are a JSON object holding one. */
function pathArgument(args: string | undefined): string | null {
  try { const path = JSON.parse(args ?? '')?.path; return typeof path === 'string' && path ? path : null; } catch { return null; }
}

/** What stands in for an older result of the turn in progress: its size, and how to see a part of it again. */
function removedNotice(tool: string, args: string | undefined, content: string): string {
  const path = pathArgument(args);
  const again = tool === 'read_file'
    ? `relis seulement la partie utile : read_file${path ? ` path="${path}"` : ''} avec offset et limit`
    : 'relance l’outil avec une demande plus ciblée';
  return `[sortie de ${tool} retirée pour tenir dans le contexte : ${characters(content)} caractères. Pour la revoir, ${again}]${withoutWarning(content).warning}`;
}

/** A read_file output (`N|text` lines, with or without its `[Lignes X–Y sur N]` header) cut to `room` characters at a
 * line, with the offset and limit to read on — the offset always past the last line shown (lessons 2026-10-03). Null
 * when the output is not in that form or not even the notice fits. */
function cutReadFile(output: string, room: number, path: string | null): string | null {
  const header = /^\[Lignes (\d+)–(\d+) sur (\d+)\]\n/.exec(output);
  const lines = (header ? output.slice(header[0].length) : output).split('\n');
  const numbered = lines.filter(line => /^\d+\|/.test(line));
  if (!numbered.length) return null;
  const first = parseInt(numbered[0], 10);
  const total = header ? Number(header[3]) : parseInt(numbered.at(-1)!, 10);
  const where = path ? ` path="${path}"` : '';
  // A line shown in part cannot be read further with read_file (review M4): the rest is reached by a search, and the
  // file goes on at the next line.
  const notice = (last: number, kept: number, partial: boolean) => partial
    ? `\n[Coupé pour tenir dans le contexte : ligne ${first} affichée en partie. Pour le reste de cette ligne, cherche ce qu’il te faut avec grep_codebase ou run_command${first < total ? ` ; la suite du fichier : read_file${where} offset=${first + 1}` : ''}]`
    : `\n[Coupé pour tenir dans le contexte : lignes ${first}–${last} affichées sur ${total}. Suite : read_file${where} offset=${last + 1} limit=${kept}]`;
  const head = (last: number) => `[Lignes ${first}–${last} sur ${total}]\n`;
  // The longest the notice and the header can be: the room left for the lines never depends on how many there are.
  const reserved = notice(total, total, false).length + head(total).length;
  let size = 0;
  let kept = 0;
  while (kept < numbered.length) {
    const cost = numbered[kept].length + (kept ? 1 : 0);
    if (size + cost > room - reserved) break;
    size += cost;
    kept++;
  }
  if (kept) {
    const last = first + kept - 1;
    return `${head(last)}${numbered.slice(0, kept).join('\n')}${notice(last, kept, false)}`;
  }
  const partialRoom = room - head(first).length - notice(first, 1, true).length;
  if (partialRoom < 20) return null;
  return `${head(first)}${numbered[0].slice(0, pairEnd(numbered[0], partialRoom))}${notice(first, 1, true)}`;
}

/** Any other output cut to `room` characters: its beginning and, first, its end (an error, an exit code). */
function cutMiddle(output: string, room: number): string | null {
  const marker = (removed: number) => `\n[… ${removed} caractères retirés au milieu pour tenir dans le contexte : relance l’outil avec une demande plus ciblée …]\n`;
  const keep = room - marker(output.length).length;
  if (keep < 40) return null;
  const headEnd = pairEnd(output, keep - Math.ceil(keep * 0.6));
  const tailStart = pairStart(output, output.length - Math.ceil(keep * 0.6));
  return `${output.slice(0, headEnd)}${marker(tailStart - headEnd)}${output.slice(tailStart)}`;
}

/** `content` (a result of `tool`) cut to at most `room` characters, its loop warning kept whole. Null when it cannot. */
function cutResult(tool: string, args: string | undefined, content: string, room: number): string | null {
  const { output, warning } = withoutWarning(content);
  const left = room - warning.length;
  const cut = (tool === 'read_file' ? cutReadFile(output, left, pathArgument(args)) : null) ?? cutMiddle(output, left);
  return cut === null ? null : cut + warning;
}

/**
 * `messages` (from requestPlan) fitted into `budgetTokens`, one replacement at a time until the request fits: first
 * the earlier messages holding perception reports take their `plainer` form, the oldest first; then the older tool
 * results OF THE TURN IN PROGRESS are replaced by a notice saying how to read a part again, the oldest first. The
 * results of the newest calls are never replaced (audit A1: the model asked for the same read again and hit the loop
 * guard): they are cut to what the budget leaves, with where to go on. A loop warning always stays. Nothing of the
 * earlier turns is cut here: if the request still does not fit, nothing is sent (CONTEXT_FULL). The input array is
 * not modified.
 */
export function fitToBudget(messages: readonly ChatMessage[], options: { system: string; tools: readonly ToolSchema[]; budgetTokens: number; plainer?: ReadonlyMap<number, ChatMessage> }): ChatMessage[] {
  const fitted = messages.slice();
  const fits = () => estimateRequestTokens(options.system, options.tools, fitted) <= options.budgetTokens;
  if (fits()) return fitted;
  for (const [index, bare] of [...options.plainer ?? []].sort(([a], [b]) => a - b)) {
    fitted[index] = bare;
    if (fits()) return fitted;
  }
  const start = Math.max(0, currentTurnStart(fitted));
  const calls = new Map<string, { name: string; args: string }>();
  let newest = start;
  for (let index = start; index < fitted.length; index++) {
    for (const call of fitted[index].tool_calls ?? []) calls.set(call.id, { name: call.function.name, args: call.function.arguments });
    if (fitted[index].tool_calls?.length) newest = index;
  }
  const results = (from: number, to: number) => {
    const found: number[] = [];
    for (let index = from; index < to; index++) if (fitted[index].role === 'tool' && typeof fitted[index].content === 'string') found.push(index);
    return found;
  };
  const callOf = (message: ChatMessage) => calls.get(message.tool_call_id ?? '') ?? { name: 'outil', args: undefined };
  for (const index of results(start, newest)) {
    const message = fitted[index];
    const { name, args } = callOf(message);
    const notice = removedNotice(name, args, message.content as string);
    // A result already shorter than its notice stays (review M3).
    if (notice.length >= (message.content as string).length) continue;
    fitted[index] = { ...message, content: notice };
    if (fits()) return fitted;
  }
  // The newest results share what the rest of the request leaves, in characters (the estimate is 4 per token, rounded
  // down, so a request fits while it holds at most budget × 4 + 3): equal parts, a result smaller than its part kept
  // whole and what it leaves shared by the others (review C1: each one's room assumed the others whole).
  const newestResults = results(newest, fitted.length);
  const originals = new Map(newestResults.map(index => [index, fitted[index].content as string]));
  for (const index of newestResults) fitted[index] = { ...fitted[index], content: '' };
  const others = characters(options.system) + (options.tools.length ? characters(JSON.stringify(options.tools)) : 0)
    + fitted.reduce((sum, message) => sum + messageCharacters(message), 0);
  let room = options.budgetTokens * 4 + 3 - others;
  const parts = new Map<number, number>();
  const bySize = [...newestResults].sort((a, b) => originals.get(a)!.length - originals.get(b)!.length);
  bySize.forEach((index, rank) => {
    const part = Math.max(0, Math.min(originals.get(index)!.length, Math.floor(room / (bySize.length - rank))));
    parts.set(index, part);
    room -= part;
  });
  // Lengths in UTF-16 units are never below the estimate's characters: a request built to them fits. The retries only
  // guard against a cut longer than asked.
  for (let attempt = 0; attempt < 4; attempt++) {
    for (const index of newestResults) {
      const content = originals.get(index)!;
      const part = parts.get(index)!;
      if (part >= content.length) { fitted[index] = { ...fitted[index], content }; continue; }
      const { name, args } = callOf(fitted[index]);
      const cut = cutResult(name, args, content, part);
      if (cut === null) throw new Error(CONTEXT_FULL);
      fitted[index] = { ...fitted[index], content: cut };
    }
    if (fits()) return fitted;
    for (const index of newestResults) parts.set(index, Math.max(0, parts.get(index)! - 16));
  }
  throw new Error(CONTEXT_FULL);
}

/**
 * Every tool call left without a result (Stop during a permission prompt or a running tool, an error) gets
 * one, placed right after the results its message already has, in call order: the saved transcript stays a
 * valid sequence for providers that enforce the pairing. `added` lists what was created, in order.
 */
export function closeDanglingCalls(messages: readonly ChatMessage[], reason: string): { messages: ChatMessage[]; added: ChatMessage[] } {
  const answered = new Set(messages.filter(message => message.role === 'tool' && message.tool_call_id).map(message => message.tool_call_id));
  const repaired: ChatMessage[] = [];
  const added: ChatMessage[] = [];
  for (let index = 0; index < messages.length; index++) {
    const message = messages[index];
    repaired.push(message);
    if (!isAssistant(message) || !message.tool_calls?.length) continue;
    while (index + 1 < messages.length && messages[index + 1].role === 'tool') repaired.push(messages[++index]);
    for (const call of message.tool_calls) {
      if (answered.has(call.id)) continue;
      const closing: ChatMessage = { role: 'tool', tool_call_id: call.id, content: reason };
      repaired.push(closing); added.push(closing); answered.add(call.id);
    }
  }
  return { messages: repaired, added };
}
