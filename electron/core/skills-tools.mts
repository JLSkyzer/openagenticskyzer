// `use_skill`: reads a skill's instructions (core/skills.mts) on demand. Beside the built-in set pinned by
// tool-contracts.test.mts, like undo_edit. It only reads, and only inside the skills folders: `read` category.
import { realpath } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { AgentTool } from './agent.mts';
import { loadSkill, recordSkillRun } from './skills.mts';
import { defineTool } from './tool-kit.mts';

export function skillTools(folder: string, dataHome: string): AgentTool[] {
  return [
    defineTool({
      name: 'use_skill',
      description: 'Charger une compétence listée.',
      category: 'read',
      properties: { name: { type: 'string', maxLength: 64 } },
      required: ['name'],
      execute: async args => {
        if (!isAbsolute(folder)) throw new Error('Dossier projet absolu requis');
        const metadata = join(await realpath(folder), '.openagent');
        const loaded = await loadSkill(dataHome, metadata, String(args.name));
        await recordSkillRun(dataHome, { name: String(args.name).slice(0, 64), scope: loaded.ok ? loaded.skill.scope : undefined, ok: loaded.ok });
        if (!loaded.ok) return loaded.reason;
        return `Compétence « ${loaded.skill.name} » (${loaded.skill.scope}) :\n\n${loaded.body}`;
      },
    }),
  ];
}
