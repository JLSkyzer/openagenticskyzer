// Operations of the personal knowledge base ('knowledge-list' / 'knowledge-add' / 'knowledge-remove'), split out of
// worker.mjs (P-005, idea 21). The op names the renderer calls do not change.
import { addFileToKnowledge, listSources, removeSource } from './knowledge-base.mts';

export const KNOWLEDGE_OPS = ['knowledge-list', 'knowledge-add', 'knowledge-remove'] as const;

export class KnowledgeOps {
  #adds = 0;
  readonly #dataHome: string;

  constructor(dataHome: string) {
    this.#dataHome = dataHome;
  }

  /** Adds in progress: a data move asked meanwhile is refused (MIGRATION_KNOWLEDGE_BUSY). */
  get busy(): number {
    return this.#adds;
  }

  handles(op: string): boolean {
    return (KNOWLEDGE_OPS as readonly string[]).includes(op);
  }

  async run(op: string, payload: { filePath?: string; source?: string }): Promise<unknown> {
    if (op === 'knowledge-list') return listSources(this.#dataHome);
    if (op === 'knowledge-remove') return removeSource(payload.source as string, this.#dataHome);
    if (op === 'knowledge-add') {
      // Counted from the op's entry, with no await before it.
      this.#adds++;
      try { return await addFileToKnowledge(payload.filePath as string, this.#dataHome); } finally { this.#adds--; }
    }
    throw new Error(`Opération inconnue : ${op}`);
  }
}
