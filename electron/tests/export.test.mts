import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHtml, buildJson, buildMarkdown, exportFilename, renderEntries } from '../core/export.mts';

const categoryOf = (name: string): string | undefined =>
  ({ run_command: 'shell', create_file: 'write', edit_file: 'write', read_file: 'read', list_dir: 'read', internet_search: 'network', fetch_url: 'network' }[name]);

const toolCall = (id: string, name: string, args: unknown) => ({ id, type: 'function' as const, function: { name, arguments: JSON.stringify(args) } });

test('renderEntries turns a user + assistant exchange into two entries', () => {
  const entries = renderEntries([
    { role: 'user', content: 'Bonjour' },
    { role: 'assistant', content: 'Salut !' },
  ], categoryOf);
  assert.deepEqual(entries, [
    { kind: 'user', content: 'Bonjour' },
    { kind: 'assistant', content: 'Salut !' },
  ]);
});

test('renderEntries reads legacy roles human/ai the same as user/assistant', () => {
  const entries = renderEntries([{ role: 'human', content: 'a' }, { role: 'ai', content: 'b' }], categoryOf);
  assert.deepEqual(entries.map(e => e.kind), ['user', 'assistant']);
});

test('renderEntries skips a system message and an assistant turn that only calls a tool (empty content, exactly what the screen shows)', () => {
  const entries = renderEntries([
    { role: 'system', content: 'instructions' },
    { role: 'user', content: 'lis le fichier' },
    { role: 'assistant', content: '', tool_calls: [toolCall('c1', 'read_file', { path: 'a.py' })] },
    { role: 'tool', tool_call_id: 'c1', content: 'contenu' },
    { role: 'assistant', content: 'voilà' },
  ], categoryOf);
  assert.deepEqual(entries.map(e => e.kind), ['user', 'tool', 'assistant']);
});

test('renderEntries resolves the tool name and tag from the preceding tool_calls, and the category comes from the real registered category', () => {
  const entries = renderEntries([
    { role: 'user', content: 'lance la commande' },
    { role: 'assistant', content: '', tool_calls: [toolCall('c1', 'run_command', { command: 'pnpm test' })] },
    { role: 'tool', tool_call_id: 'c1', content: 'OK' },
  ], categoryOf);
  const tool = entries.find(e => e.kind === 'tool')!;
  assert.equal(tool.toolName, 'run_command');
  assert.equal(tool.tag, 'run', 'category "shell" is tagged "run", like _TOOL_TAGS in gui_callback.py');
});

test('renderEntries maps every category to the same tag vocabulary as the NiceGUI app', () => {
  const tagOf = (name: string) => {
    const entries = renderEntries([
      { role: 'assistant', content: '', tool_calls: [toolCall('c', name, {})] },
      { role: 'tool', tool_call_id: 'c', content: '' },
    ], categoryOf);
    return entries[0].tag;
  };
  assert.equal(tagOf('create_file'), 'write');
  assert.equal(tagOf('read_file'), 'read');
  assert.equal(tagOf('internet_search'), 'search');
  assert.equal(tagOf('unknown_tool'), 'read', 'unregistered tool defaults to read, like _TOOL_TAGS.get(name, "read")');
});

test('renderEntries derives tool_detail from the arguments: path, then command, then query, then the raw arguments — each truncated to 120', () => {
  const detailOf = (args: unknown) => {
    const entries = renderEntries([
      { role: 'assistant', content: '', tool_calls: [toolCall('c', 'read_file', args)] },
      { role: 'tool', tool_call_id: 'c', content: '' },
    ], categoryOf);
    return entries[0].detail;
  };
  assert.equal(detailOf({ path: 'src/a.py', ignored: 1 }), 'src/a.py');
  assert.equal(detailOf({ command: 'pnpm test' }), 'pnpm test');
  assert.equal(detailOf({ query: 'openagent' }), 'openagent');
  assert.equal(detailOf({ other: 'x' }), JSON.stringify({ other: 'x' }));
  const long = 'x'.repeat(200);
  assert.equal(detailOf({ path: long }), long.slice(0, 120));
});

test('renderEntries copes with a tool message whose call was never seen (an unknown name, not a crash)', () => {
  const entries = renderEntries([{ role: 'tool', tool_call_id: 'inconnu', content: 'x' }], categoryOf);
  assert.equal(entries[0].toolName, undefined);
  assert.equal(entries[0].tag, 'read');
});

test('exportFilename: conversation_YYYYMMDD_HHMMSS.ext, from the given date', () => {
  assert.equal(exportFilename('md', new Date(2026, 8, 23, 9, 5, 3)), 'conversation_20260923_090503.md');
  assert.equal(exportFilename('html', new Date(2026, 11, 1, 23, 59, 0)), 'conversation_20261201_235900.html');
});

test('buildMarkdown: header, then a section per message', () => {
  const entries = renderEntries([{ role: 'user', content: 'Bonjour' }, { role: 'assistant', content: 'Salut !' }], categoryOf);
  const markdown = buildMarkdown(entries, { folder: 'C:\\Users\\killian\\code\\proj\\', model: 'llama3', provider: 'groq', date: new Date(2026, 8, 23, 9, 5) });
  assert.match(markdown, /^# Conversation — 2026-09-23 09:05\n/);
  // C10 (audit 2026-12-05): the folder's name only — its full path names the user's account.
  assert.match(markdown, /Dossier : `proj`\n/);
  assert.doesNotMatch(markdown, /Users|killian/);
  assert.match(buildMarkdown([], { folder: '/home/k/projet', model: 'm', provider: 'p', date: new Date() }), /Dossier : `projet`\n/);
  assert.match(buildMarkdown([], { folder: 'D:\\', model: 'm', provider: 'p', date: new Date() }), /Dossier : `D:`\n/, 'a drive root keeps its letter');
  assert.match(markdown, /Modèle : `llama3` \(groq\)\n\n---\n/);
  assert.match(markdown, /\n## 👤 Utilisateur\n\nBonjour\n/);
  assert.match(markdown, /\n## 🤖 Assistant\n\nSalut !\n/);
});

test('buildMarkdown quotes EVERY line of a multiline tool message, blank lines included (a Markdown blockquote otherwise closes on the first blank line)', () => {
  const entries = renderEntries([
    { role: 'assistant', content: '', tool_calls: [toolCall('c', 'list_dir', {})] },
    { role: 'tool', tool_call_id: 'c', content: 'file1.py\nfile2.py\n\nsubdir/\n  a.py' },
  ], categoryOf);
  const markdown = buildMarkdown(entries, { folder: '/p', model: 'm', provider: 'p', date: new Date() });
  const block = markdown.split('---\n', 2)[1];
  for (const line of block.split('\n')) {
    if (line.trim()) assert.ok(line.startsWith('>'), `line outside the blockquote: ${JSON.stringify(line)}`);
  }
  assert.match(block, /subdir\//);
  assert.match(block, /^>   a\.py$/m);
  assert.match(block, /\*\*\[READ\]\*\* `list_dir` —/);
});

test('buildHtml escapes a code block exactly once: a raw "<" must render as &lt;, not &amp;lt;', () => {
  const entries = renderEntries([{ role: 'assistant', content: 'before\n```python\nx = "<b>"\n```\nafter' }], categoryOf);
  const html = buildHtml(entries, { model: 'm', date: new Date() });
  assert.match(html, /<pre><code class='language-python'>x = &quot;&lt;b&gt;&quot;\n<\/code><\/pre>/);
  assert.equal(html.includes('&amp;lt;'), false);
  assert.equal(html.includes('&amp;quot;'), false);
  assert.equal(html.includes('&amp;gt;'), false);
});

test('buildHtml escapes plain (non-code) user content too', () => {
  const entries = renderEntries([{ role: 'user', content: '<script>alert(1)</script>' }], categoryOf);
  const html = buildHtml(entries, { model: 'm', date: new Date() });
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('buildJson: one object per entry, tool fields present (null when not a tool)', () => {
  const entries = renderEntries([
    { role: 'user', content: 'a' },
    { role: 'assistant', content: '', tool_calls: [toolCall('c', 'read_file', { path: 'x.py' })] },
    { role: 'tool', tool_call_id: 'c', content: 'contenu' },
  ], categoryOf);
  const data = JSON.parse(buildJson(entries));
  assert.deepEqual(data, [
    { role: 'user', content: 'a', tool_name: null, tool_tag: null, tool_detail: null },
    { role: 'tool', content: 'contenu', tool_name: 'read_file', tool_tag: 'read', tool_detail: 'x.py' },
  ]);
});

// ── perception reports ────────────────────────────────────────────────────────────
const image = (name: string) => ({ name, content_type: 'image', content: 'data:image/png;base64,QQ==', size_kb: 1 });
const report = (source: unknown, text: string, extra: Record<string, unknown> = {}) =>
  ({ source, model: { id: 'g', name: 'Gemma' }, question: 'q', status: 'ok', text, durationMs: 3240, ...extra });
const attached = (index: number, name: string) => ({ kind: 'attachment', index, name, sha256: 'ab' });
const exportDate = new Date(2026, 8, 23, 9, 5);
const markdownOf = (entries: ReturnType<typeof renderEntries>) => buildMarkdown(entries, { folder: '/p', model: 'm', provider: 'local', date: exportDate });
const htmlOf = (entries: ReturnType<typeof renderEntries>) => buildHtml(entries, { model: 'm', date: exportDate });

/** A user message with two images (one other file between them) and a `look_at_image` call, each with its report. */
const perceived = () => [
  { role: 'user', content: 'regarde', attachments: [image('a.png'), { name: 'n.txt', content_type: 'text', content: 'x', size_kb: 1 }, image('b.png')],
    perception: [
      report(attached(1, 'b.png'), 'illisible', { status: 'failed', durationMs: 10 }),
      report(attached(0, 'a.png'), 'un chat\n\nsur un toit'),
      report(attached(7, 'absente.png'), 'aucune image à ce rang'),
      { forged: true }, null,
    ] },
  { role: 'assistant', content: '', tool_calls: [toolCall('v', 'look_at_image', { question: 'quoi ?', image: 'docs/c.png' })] },
  { role: 'tool', tool_call_id: 'v', content: 'rapport', perception: report({ kind: 'file', path: 'docs/c.png' }, 'un chien', { durationMs: 12000, secret: 'z' }) },
  { role: 'assistant', content: 'voilà' },
];

test('markdown shows each report as a labelled quote after its user message', () => {
  const markdown = markdownOf(renderEntries(perceived(), categoryOf));
  assert.ok(markdown.includes([
    '\n## 👤 Utilisateur\n\nregarde\n',
    '\n> **Rapport de perception (indicatif)** — image « a.png » — Gemma — 3,2 s\n> un chat\n> \n> sur un toit\n',
    '\n> **Perception échouée** — image « b.png » : illisible\n',
    '\n> **[READ]** `look_at_image` —\n> \n',
    '\n> **Rapport de perception (indicatif)** — image « docs/c.png » — Gemma — 12,0 s\n> un chien\n',
    '\n## 🤖 Assistant\n\nvoilà\n',
  ].join('')), markdown);
  assert.equal(markdown.includes('aucune image'), false);
});

test('markdown keeps a hostile report inside its quote, with no raw markup, link or image', () => {
  const hostile = 'a\r\n\r\n# titre\rb\u2028c\u2029d\u0085e\vf\fg\n<script>x</script> <!-- ![i](http://x/y) \\![j](http://x/z) &lt;';
  const name = 'n\n\n# nom\u2028<img src=x>.png';
  for (const status of ['ok', 'failed']) {
    const markdown = markdownOf(renderEntries([{ role: 'user', content: 'u', attachments: [image(name)],
      perception: [report(attached(0, name), hostile, { status, model: { id: 'g', name: 'M\r\n<b>' } })] }], categoryOf));
    const block = markdown.slice(markdown.indexOf('\n> **') + 1).replace(/\n$/, '');
    const lines = block.split(/\r\n|[\n\r\v\f\u0085\u2028\u2029]/);
    assert.ok(lines.length >= 10, block);
    for (const line of lines) assert.ok(line.startsWith('> '), `line outside the quote: ${JSON.stringify(line)}`);
    assert.match(lines[0], /image « n # nom &lt;img src=x>\.png »/);
    assert.equal(block.includes('<'), false, block);
    assert.ok(block.includes('!\\[i](http://x/y) \\\\!\\[j](http://x/z) &amp;lt;'), block);
  }
});

test('html escapes a report holding <script>', () => {
  const hostile = '<script>alert(1)</script>\n</div>"\'&';
  for (const status of ['ok', 'failed']) {
    const html = htmlOf(renderEntries([{ role: 'user', content: 'u', attachments: [image('<i>.png')],
      perception: [report(attached(0, '<i>.png'), hostile, { status, model: { id: 'g', name: '<b>M</b>' } })] }], categoryOf));
    assert.equal(html.includes('<script>alert'), false);
    assert.equal(html.includes('<i>'), false);
    assert.equal(html.includes('<b>M'), false);
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;\n&lt;/div&gt;&quot;&#x27;&amp;'), html);
    assert.ok(html.includes('image « &lt;i&gt;.png »'), html);
    assert.ok(html.includes(status === 'ok' ? '<b>Rapport de perception (indicatif)</b>' : '<b>Perception échouée</b>'), html);
  }
  const both = htmlOf(renderEntries(perceived(), categoryOf));
  assert.ok(both.indexOf('regarde') < both.indexOf('image « a.png » — Gemma — 3,2 s'));
  assert.ok(both.indexOf('<b>look_at_image</b>') < both.indexOf('image « docs/c.png » — Gemma — 12,0 s'));
});

test('json carries the perception array', () => {
  const data = JSON.parse(buildJson(renderEntries(perceived(), categoryOf)));
  assert.deepEqual(data[0].perception, [
    { name: 'a.png', model: 'Gemma', durationMs: 3240, status: 'ok', text: 'un chat\n\nsur un toit' },
    { name: 'b.png', model: 'Gemma', durationMs: 10, status: 'failed', text: 'illisible' },
  ]);
  assert.deepEqual(data[1].perception, [{ name: 'docs/c.png', model: 'Gemma', durationMs: 12000, status: 'ok', text: 'un chien' }]);
  assert.equal('perception' in data[2], false);
});

test('a voir result with a readable report exports the escaped report, never its raw text', () => {
  const read = 'texte lu : ![x](http://exemple.invalid/p.png) <img src=http://exemple.invalid/q.png>';
  const conversation = (perception: unknown) => [
    { role: 'assistant', content: '', tool_calls: [toolCall('v', 'look_at_image', { question: 'q', image: 'c.png' }), toolCall('r', 'read_file', { path: 'r.md' })] },
    { role: 'tool', tool_call_id: 'v', content: `<<RAPPORT>>\n${read}\n<<FIN>>`, perception },
    { role: 'tool', tool_call_id: 'r', content: read },
  ];
  for (const status of ['ok', 'failed']) {
    const entries = renderEntries(conversation(report({ kind: 'file', path: 'c.png' }, read, { status })), categoryOf);
    const markdown = markdownOf(entries);
    const voirBlock = markdown.slice(markdown.indexOf('`look_at_image`'), markdown.indexOf('`read_file`'));
    assert.equal(voirBlock.includes('!['), false, voirBlock);
    assert.equal(voirBlock.includes('<img'), false, voirBlock);
    assert.ok(voirBlock.includes('!\\[x](http://exemple.invalid/p.png) &lt;img'), voirBlock);
    assert.equal(markdown.includes('<<RAPPORT>>'), false);
    // Another tool's result is unchanged.
    assert.ok(markdown.includes(`\`read_file\` —\n> ${read}\n`), markdown);

    const html = htmlOf(entries);
    assert.equal(html.includes('&lt;&lt;RAPPORT&gt;&gt;'), false, html);
    assert.ok(html.includes("<div class='tool'>[READ] <b>look_at_image</b> — </div>"), html);

    const data = JSON.parse(buildJson(entries));
    assert.equal(data[0].content, '');
    assert.equal(data[0].perception[0].text, read);
    assert.equal(data[1].content, read);
  }
  // No readable report: the raw content stays, as before.
  const plain = renderEntries(conversation({ forged: true }), categoryOf);
  assert.equal(plain[0].content, `<<RAPPORT>>\n${read}\n<<FIN>>`);
});

test('a conversation without reports exports exactly as before', () => {
  const single = report({ kind: 'file', path: 'c.png' }, 't');
  const plain = [
    { role: 'user', content: 'a', attachments: [image('a.png')] },
    { role: 'assistant', content: '', tool_calls: [toolCall('r', 'read_file', {}), toolCall('v', 'look_at_image', {})] },
    { role: 'tool', tool_call_id: 'r', content: 'lu' },
    { role: 'tool', tool_call_id: 'v', content: 'vu' },
    { role: 'assistant', content: 'b' },
  ];
  // Reports nobody can read, or saved where none is expected.
  const noise: unknown[] = [[single, { forged: true }], undefined, single, [single], [single]];
  const entries = renderEntries(plain.map((message, i) => (noise[i] === undefined ? message : { ...message, perception: noise[i] })), categoryOf);
  assert.deepEqual(entries, renderEntries(plain, categoryOf));
  assert.equal(entries.some(entry => 'perception' in entry), false);
  assert.equal(markdownOf(entries), '# Conversation — 2026-09-23 09:05\nDossier : `p`\nModèle : `m` (local)\n\n---\n'
    + '\n## 👤 Utilisateur\n\na\n\n> **[READ]** `read_file` —\n> lu\n\n> **[READ]** `look_at_image` —\n> vu\n\n## 🤖 Assistant\n\nb\n');
  assert.ok(htmlOf(entries).endsWith("<hr style='border-color:#222'><div class='user'><div class='role'>Utilisateur</div>a</div>"
    + "<div class='tool'>[READ] <b>read_file</b> — lu</div><div class='tool'>[READ] <b>look_at_image</b> — vu</div>"
    + "<div class='ai'><div class='role'>Assistant</div>b</div><script>hljs.highlightAll();</script></body></html>"));
  assert.deepEqual(Object.keys(JSON.parse(buildJson(entries))[0]), ['role', 'content', 'tool_name', 'tool_tag', 'tool_detail']);
});
