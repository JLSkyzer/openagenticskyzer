import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { translateToolNames } from '../core/claude-tool-names.mts';
import { syncSkillSources } from '../core/skills-sync.mts';

test('translates backticked names and header lists, leaves prose and unknown tools alone', () => {
  const input = [
    '---',
    'name: x',
    'allowed-tools: Read, Grep, Bash(git:*), TodoWrite',
    'tools: Read, Glob, Task',
    '---',
    'Use `Read` then `Bash(npm:*)`, call `Skill` and `AskUserQuestion`, track with `TodoWrite`.',
    'Read the file carefully. Task: do it.',
  ].join('\n');
  const out = translateToolNames(input);
  assert.match(out, /^allowed-tools: read_file, grep_file, grep_codebase, run_command\(git:\*\), TodoWrite$/m);
  assert.match(out, /^tools: read_file, glob_files, Task$/m);
  assert.match(out, /`read_file` then `run_command\(npm:\*\)`, call `use_skill` and `ask_questions`, track with `TodoWrite`\./);
  assert.match(out, /Read the file carefully\. Task: do it\./);
});

test('is idempotent', () => {
  const once = translateToolNames('tools: Read, Bash\nUse `Edit`.');
  assert.equal(translateToolNames(once), once);
});

test('a synced plugin skill is written translated', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oa-translate-'));
  try {
    const src = join(dir, 'src', 'SKILL.md');
    await mkdir(join(dir, 'src'), { recursive: true });
    await writeFile(src, '---\nname: demo\ndescription: d\nallowed-tools: Read, Write\n---\nUse `Skill`.\n');
    const home = join(dir, 'home');
    const report = await syncSkillSources(home, 'test', [{ name: 'demo', file: src }]);
    assert.equal(report.copied, 1);
    const written = await readFile(join(home, 'skills', 'demo', 'SKILL.md'), 'utf8');
    assert.match(written, /allowed-tools: read_file, create_file/);
    assert.match(written, /`use_skill`/);
    const again = await syncSkillSources(home, 'test', [{ name: 'demo', file: src }]);
    assert.equal(again.copied, 0);
    assert.equal(again.conflicts, 0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
