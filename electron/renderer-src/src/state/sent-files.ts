// Les fichiers que l'IA a joints à une réponse (outil send_file) : sauvegardés sur le message `tool` (`sent`), montrés
// sous la réponse finale de leur tour. La valeur sauvegardée n'est pas digne de confiance : on ne garde que ce qui a la bonne forme.
import type { ChatMessage } from '../ipc/bridge';

export interface SentRef { path: string; name: string; kind: 'image' | 'video' | 'audio' | 'file' }
const KINDS = new Set(['image', 'video', 'audio', 'file']);

function readRef(value: unknown): SentRef | null {
  if (typeof value !== 'object' || value === null) return null;
  const { path, name, kind } = value as Record<string, unknown>;
  if (typeof path !== 'string' || !path || typeof name !== 'string' || typeof kind !== 'string' || !KINDS.has(kind)) return null;
  return { path, name, kind: kind as SentRef['kind'] };
}

/** The files attached to the reply at `index`: those of the `send_file` results of its turn (back to the user message
 * before it), only when that reply is the turn's last — a reply that goes on to call tools is not the final one. */
export function sentFilesFor(messages: readonly ChatMessage[], index: number): SentRef[] {
  const reply = messages[index];
  if (!reply || reply.role !== 'assistant' || (Array.isArray(reply.tool_calls) && reply.tool_calls.length > 0)) return [];
  const found: SentRef[] = [];
  for (let i = index - 1; i >= 0 && messages[i].role !== 'user'; i--) {
    if (messages[i].role !== 'tool') continue;
    const ref = readRef(messages[i].sent);
    if (ref) found.unshift(ref);
  }
  // The same file attached twice shows once.
  return found.filter((ref, i) => found.findIndex(other => other.path === ref.path) === i);
}
