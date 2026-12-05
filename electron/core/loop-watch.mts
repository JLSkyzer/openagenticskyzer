// A model going round in circles (tool audit D6). The same call back to back is refused from the fourth time; before
// that, and for the two other circles the Python app caught, the call runs and a warning is added to its result, so
// that checking a state between two edits stays possible.

const SAME_CALL_LIMIT = 3;
const SAME_FILE_EDITS = 4;
export const LOOP_REFUSED = 'Boucle d’outils détectée : exécution refusée';

export interface LoopVerdict { refused: boolean; warning?: string }

/** The file an edit_file call names, else null. */
function editedPath(name: string, args: string): string | null {
  if (name !== 'edit_file') return null;
  try { const path = JSON.parse(args)?.path; return typeof path === 'string' && path ? path : null; }
  catch { return null; }
}

/** One watch per turn: `record` is told every call about to run, in order. */
export function createLoopWatch(): { record(name: string, args: string): LoopVerdict } {
  const recent: { signature: string; name: string }[] = [];
  let streak = 0;
  let edited: string | null = null;
  let edits = 0;
  return {
    record(name, args) {
      const signature = `${name}:${args}`;
      streak = recent.at(-1)?.signature === signature ? streak + 1 : 1;
      recent.push({ signature, name });
      if (recent.length > 4) recent.shift();
      const path = editedPath(name, args);
      edits = path !== null && path === edited ? edits + 1 : path === null ? 0 : 1;
      edited = path;
      if (streak > SAME_CALL_LIMIT) return { refused: true };
      if (streak === SAME_CALL_LIMIT) return { refused: false, warning: '[Attention : même appel 3 fois de suite avec les mêmes arguments. Un 4e sera refusé : change d’approche.]' };
      const [a, b, c, d] = recent;
      if (d && a.signature === c.signature && b.signature === d.signature && c.signature !== d.signature) {
        return { refused: false, warning: `[Attention : les appels « ${d.name} » et « ${c.name} » se répètent à l’identique en alternance. Change d’approche.]` };
      }
      if (edits > 0 && edits % SAME_FILE_EDITS === 0) return { refused: false, warning: `[Attention : « ${path} » modifié ${edits} fois de suite. Relis le fichier entier et corrige tout en une fois.]` };
      return { refused: false };
    },
  };
}
