import { test } from 'node:test';
import assert from 'node:assert/strict';
import { errorLine, highlightMermaid, lineForTarget, nodeIdFromElementId, sourceLine } from '../src/code-tools.ts';
import { DEFAULT_SETTINGS, bodyClasses, normalizeSettings } from '../src/settings.ts';

const strip = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const tokens = (html: string, kind: string) =>
	[...html.matchAll(new RegExp(`<span class="mh-tok-${kind}">([^<]*)</span>`, 'g'))].map((m) => strip(m[1] ?? ''));

test('highlightMermaid keeps the text exactly and escapes HTML', () => {
	const code = 'flowchart TD\n    A[Start <b>] -->|yes| B{"Ok & go"}\n    %% a note\n';
	assert.equal(strip(highlightMermaid(code)), code);
	assert.ok(!highlightMermaid(code).includes('<b>'));
});

test('highlightMermaid marks keywords, arrows, labels, strings and comments', () => {
	const html = highlightMermaid('flowchart LR\n    A[Start] --> B\n    B -.-> C\n    %% done\n    X ||--o{ Y : has\n    "quoted" : 40');
	assert.deepEqual(tokens(html, 'keyword'), ['flowchart', 'LR']);
	assert.deepEqual(tokens(html, 'arrow'), ['-->', '-.->', '||--o{']);
	assert.deepEqual(tokens(html, 'label'), ['[Start]']);
	assert.deepEqual(tokens(html, 'comment'), ['%% done']);
	assert.deepEqual(tokens(html, 'string'), ['"quoted"']);
	assert.deepEqual(tokens(html, 'number'), ['40']);
});

test('highlightMermaid marks sequence arrows', () => {
	const html = highlightMermaid('sequenceDiagram\n    A->>B: hi\n    B-->>A: yo\n    Parent <|-- Child');
	assert.deepEqual(tokens(html, 'arrow'), ['->>', '-->>', '<|--']);
});

test('errorLine reads the line number from Mermaid errors', () => {
	assert.equal(errorLine('Parse error on line 4:\n...A --> \n---^\nExpecting'), 4);
	assert.equal(errorLine('Lexical error on line 12. Unrecognized text.'), 12);
	assert.equal(errorLine('No diagram type detected'), null);
});

test('nodeIdFromElementId understands flowchart, class and state ids', () => {
	assert.equal(nodeIdFromElementId('flowchart-Start-12'), 'Start');
	assert.equal(nodeIdFromElementId('mermaid-helper-x-flowchart-my-node-3'), 'my-node');
	assert.equal(nodeIdFromElementId('classId-Animal-0'), 'Animal');
	assert.equal(nodeIdFromElementId('state-Idle-4'), 'Idle');
	assert.equal(nodeIdFromElementId('random'), null);
});

test('lineForTarget finds the line that defines a node, by id first, then by label', () => {
	const code = 'flowchart TD\n    Start[Begin here] --> B\n    B --> Start\n    C["Big label"]';
	assert.equal(lineForTarget(code, ['Start']), 1);
	assert.equal(lineForTarget(code, ['Nope', 'Big label']), 3);
	assert.equal(lineForTarget(code, ['B']), 1);
	assert.equal(lineForTarget(code, ['Star']), null); // whole words only for ids
	assert.equal(lineForTarget(code, ['']), null);
});

test('normalizeSettings keeps valid values and falls back to defaults', () => {
	assert.deepEqual(normalizeSettings(null, ['flowchart']), DEFAULT_SETTINGS);
	const s = normalizeSettings({ align: 'right', width: 'full', editButton: 'never', defaultTemplate: 'pie', lineNumbers: false, highlight: false }, ['flowchart', 'pie']);
	assert.deepEqual(s, { align: 'right', width: 'full', editButton: 'never', defaultTemplate: 'pie', lineNumbers: false, highlight: false });
	const bad = normalizeSettings({ align: 'middle', width: 3, defaultTemplate: 'gone' }, ['flowchart']);
	assert.equal(bad.align, DEFAULT_SETTINGS.align);
	assert.equal(bad.width, DEFAULT_SETTINGS.width);
	assert.equal(bad.defaultTemplate, 'flowchart');
});

test('bodyClasses describe how diagrams sit in notes', () => {
	assert.deepEqual(bodyClasses({ ...DEFAULT_SETTINGS, align: 'left', width: 'fit', editButton: 'always' }), [
		'mermaid-helper-align-left',
		'mermaid-helper-width-fit',
		'mermaid-helper-edit-always',
	]);
});

test('sourceLine maps a Mermaid line number back to the code, skipping comments and front matter', () => {
	const code = '---\ntitle: T\n---\nflowchart TD\n    %% note\n    A --> B\n    %%{init: {}}%%\n    B -->';
	// Mermaid sees: flowchart TD / A --> B / B -->
	assert.equal(sourceLine(code, 1), 4);
	assert.equal(sourceLine(code, 2), 6);
	assert.equal(sourceLine(code, 3), 8);
	assert.equal(sourceLine(code, 9), null);
	assert.equal(sourceLine('graph LR\n  A --> B', 2), 2);
});

test('lineForTarget prefers the line where a node is defined over earlier mentions', () => {
	const code = 'flowchart LR\n    SignIn --> Pay\n    Signed -- Yes --> Pay[Payment]\n    Pay --> Done';
	assert.equal(lineForTarget(code, ['Pay', 'Payment']), 2);
	assert.equal(lineForTarget(code, ['Done']), 3); // never defined with a shape: first mention
});
