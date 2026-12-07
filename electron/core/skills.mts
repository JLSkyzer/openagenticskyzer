// P-010 ideas 36 and 37: skills — reusable procedures loaded on demand, and a journal of their runs.
// A skill is a folder `<name>/SKILL.md` (frontmatter `name`, `description`, then Markdown), in the data home (global) or in the
// project's `.openagent/skills/` (the project wins on a same name). Only name + description go in the prompt; the body is read
// by the `use_skill` tool. Read-only: nothing here writes a skill. The journal records name and outcome, never the content.
import { appendFile, lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export const SKILL_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const SKILL_MAX_BYTES = 64 * 1024;
export const SKILLS_LISTED_MAX = 30;
export const SKILL_RUNS_MAX_LINES = 500;

export interface Skill { name: string; description: string; scope: 'projet' | 'global'; file: string }

/** Frontmatter `key: value` lines (flat YAML only, which is all a SKILL.md header needs), and the body after it. */
export function parseSkill(text: string): { meta: Record<string, string>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text.replace(/^\uFEFF/, ''));
  if (!match) return { meta: {}, body: text };
  const meta: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z_-]+):\s*(.*)$/.exec(line);
    if (kv) meta[kv[1].toLowerCase()] = kv[2].trim().replace(/^(["'])(.*)\1$/, '$2');
  }
  return { meta, body: match[2] };
}

async function readRegular(file: string): Promise<string | undefined> {
  try {
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || info.size > SKILL_MAX_BYTES) return undefined;
    return await readFile(file, 'utf8');
  } catch { return undefined; }
}

async function listIn(root: string, scope: Skill['scope']): Promise<Skill[]> {
  let entries: string[];
  try { entries = await readdir(root); } catch { return []; }
  const found: Skill[] = [];
  for (const name of entries.sort()) {
    if (!SKILL_NAME.test(name)) continue;
    const file = join(root, name, 'SKILL.md');
    const text = await readRegular(file);
    if (text === undefined) continue;
    const description = parseSkill(text).meta.description;
    if (description) found.push({ name, description: description.slice(0, 300), scope, file });
  }
  return found;
}

export const globalSkillsDir = (home: string) => join(home, 'skills');
export const projectSkillsDir = (metadata: string) => join(metadata, 'skills');

/** Project skills first: a project skill replaces a global one of the same name. */
export async function listSkills(home: string, metadata: string): Promise<Skill[]> {
  const byName = new Map<string, Skill>();
  for (const skill of [...await listIn(globalSkillsDir(home), 'global'), ...await listIn(projectSkillsDir(metadata), 'projet')]) byName.set(skill.name, skill);
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const words = (text: string) => [...new Set(fold(text).split(/[^a-z0-9]+/).filter(word => word.length >= 2))];

/** Ranks every skill (the prompt lists at most SKILLS_LISTED_MAX) against a free-text request: accents and case ignored,
 *  a name hit weighs more than a description hit, a prefix counts less than a whole word. Skills with no hit are left out. */
export function searchSkills(skills: readonly Skill[], query: string, limit = 5): Skill[] {
  const terms = words(query);
  if (!terms.length) return [];
  const scored = skills.map(skill => {
    const nameWords = words(skill.name);
    const descWords = words(skill.description);
    let score = 0;
    for (const term of terms) {
      if (nameWords.includes(term)) score += 3;
      else if (nameWords.some(word => word.startsWith(term) || term.startsWith(word))) score += 2;
      if (descWords.includes(term)) score += 2;
      else if (term.length >= 4 && descWords.some(word => word.startsWith(term) || term.startsWith(word))) score += 1;
    }
    return { skill, score };
  });
  return scored.filter(item => item.score > 0).sort((a, b) => b.score - a.score || a.skill.name.localeCompare(b.skill.name)).slice(0, limit).map(item => item.skill);
}

/** The prompt block: a short catalogue, never the bodies. Empty when there is no skill. */
export function skillsBlock(skills: readonly Skill[]): string {
  if (!skills.length) return '';
  const lines = skills.slice(0, SKILLS_LISTED_MAX).map(skill => `- ${skill.name} : ${skill.description}`);
  const more = skills.length > SKILLS_LISTED_MAX ? `\n(+ ${skills.length - SKILLS_LISTED_MAX} autres non listées)` : '';
  return `[COMPÉTENCES DISPONIBLES]\nProcédures prêtes à l’emploi. Avant une tâche, vérifie si l’une correspond : sinon cherche avec find_skill (paramètre query), puis charge-la avec use_skill (paramètre name) et suis-la.\n${lines.join('\n')}${more}\n[FIN COMPÉTENCES]`;
}

export type SkillLoad = { ok: true; skill: Skill; body: string } | { ok: false; reason: string };

export async function loadSkill(home: string, metadata: string, name: string): Promise<SkillLoad> {
  if (!SKILL_NAME.test(name)) return { ok: false, reason: 'Nom de compétence invalide (minuscules, chiffres et tirets).' };
  const skill = (await listSkills(home, metadata)).find(item => item.name === name);
  if (!skill) return { ok: false, reason: `Aucune compétence nommée « ${name} ».` };
  const text = await readRegular(skill.file);
  if (text === undefined) return { ok: false, reason: `La compétence « ${name} » ne peut pas être lue.` };
  return { ok: true, skill, body: parseSkill(text).body.trim() };
}

/** P-010 idea 37: one line per run (date, name, scope, outcome). Capped; a write that fails never breaks the turn. */
export async function recordSkillRun(home: string, entry: { name: string; scope?: string; ok: boolean }): Promise<void> {
  const file = join(home, 'logs', 'skill-runs.jsonl');
  try {
    await mkdir(dirname(file), { recursive: true });
    await appendFile(file, `${JSON.stringify({ at: new Date().toISOString(), name: entry.name, scope: entry.scope ?? null, ok: entry.ok })}\n`);
    const lines = (await readFile(file, 'utf8')).split('\n').filter(Boolean);
    if (lines.length > SKILL_RUNS_MAX_LINES) await writeFile(file, `${lines.slice(-SKILL_RUNS_MAX_LINES).join('\n')}\n`);
  } catch { /* a journal is a convenience */ }
}
