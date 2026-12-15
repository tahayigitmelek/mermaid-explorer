import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	applyLineEdit,
	lineEditToRange,
	blockAtLine,
	buildFence,
	findMermaidBlocks,
	locateBlock,
	planBlockEdit,
	planInsertion,
} from '../src/mermaid-blocks.ts';

const doc = (...lines: string[]) => lines.join('\n');

test('finds fenced mermaid blocks with their lines and code', () => {
	const text = doc('# Title', '', '```mermaid', 'graph TD', '  A --> B', '```', '', 'text');
	const blocks = findMermaidBlocks(text);
	assert.equal(blocks.length, 1);
	assert.deepEqual(
		{ start: blocks[0]!.startLine, end: blocks[0]!.endLine, code: blocks[0]!.code, closed: blocks[0]!.closed },
		{ start: 2, end: 5, code: 'graph TD\n  A --> B', closed: true },
	);
});

test('accepts tilde fences, longer fences and an info string after the language', () => {
	const text = doc('~~~ Mermaid title', 'pie', '~~~', '````mermaid', 'gantt', '```', '````');
	const blocks = findMermaidBlocks(text);
	assert.equal(blocks.length, 2);
	assert.equal(blocks[0]!.code, 'pie');
	assert.equal(blocks[1]!.code, 'gantt\n```', 'a shorter fence inside does not close a longer one');
});

test('ignores other languages and mermaid fences shown inside another code block', () => {
	const text = doc('```mermaidx', 'no', '```', '````markdown', '```mermaid', 'graph TD', '```', '````', '```js', 'x', '```');
	assert.deepEqual(findMermaidBlocks(text), []);
});

test('an indented line is a fence only inside a list item', () => {
	const indentedCode = doc('Paragraph', '', '    ```mermaid', '    graph TD', '    ```');
	assert.deepEqual(findMermaidBlocks(indentedCode), [], 'four spaces after a paragraph is an indented code block');

	const inList = doc('- item', '    ```mermaid', '    graph TD', '      A-->B', '    ```');
	const blocks = findMermaidBlocks(inList);
	assert.equal(blocks.length, 1);
	assert.equal(blocks[0]!.code, 'graph TD\n  A-->B', 'the fence indentation is removed from code lines');
});

test('finds blocks inside blockquotes and callouts and strips the quote markers', () => {
	const text = doc('> [!note] Flow', '> ```mermaid', '> graph LR', '>   A --> B', '>', '> ```', 'after');
	const blocks = findMermaidBlocks(text);
	assert.equal(blocks.length, 1);
	assert.equal(blocks[0]!.code, 'graph LR\n  A --> B\n');
	assert.equal(blocks[0]!.endLine, 5);
});

test('a block inside a quote ends where the quote ends', () => {
	const text = doc('> ```mermaid', '> graph TD', 'outside');
	const block = findMermaidBlocks(text)[0]!;
	assert.equal(block.closed, false);
	assert.equal(block.endLine, 1);
	assert.equal(block.code, 'graph TD');
});

test('an unclosed fence runs to the end of the note', () => {
	const block = findMermaidBlocks(doc('```mermaid', 'graph TD', 'A-->B'))[0]!;
	assert.equal(block.closed, false);
	assert.equal(block.endLine, 2);
	assert.equal(block.code, 'graph TD\nA-->B');
});

test('handles Windows line endings', () => {
	const block = findMermaidBlocks('```mermaid\r\ngraph TD\r\n```\r\n')[0]!;
	assert.equal(block.code, 'graph TD');
});

test('blockAtLine returns the block that contains a line, fences included', () => {
	const blocks = findMermaidBlocks(doc('a', '```mermaid', 'pie', '```', 'b'));
	assert.equal(blockAtLine(blocks, 0), null);
	assert.equal(blockAtLine(blocks, 1)?.code, 'pie');
	assert.equal(blockAtLine(blocks, 3)?.code, 'pie');
	assert.equal(blockAtLine(blocks, 4), null);
});

test('locateBlock finds the original block, even after lines above it changed', () => {
	const original = findMermaidBlocks(doc('```mermaid', 'pie', '```', '```mermaid', 'gantt', '```'))[1]!;
	const shifted = doc('new line', '```mermaid', 'pie', '```', '```mermaid', 'gantt', '```');
	assert.equal(locateBlock(shifted, original)?.startLine, 4);
});

test('locateBlock refuses when the block itself changed or is ambiguous', () => {
	const original = findMermaidBlocks(doc('```mermaid', 'pie', '```'))[0]!;
	assert.equal(locateBlock(doc('```mermaid', 'pie edited', '```'), original), null);
	const twoCopies = doc('x', '```mermaid', 'pie', '```', '```mermaid', 'pie', '```');
	assert.equal(locateBlock(twoCopies, original), null, 'two identical blocks moved: unsafe to guess');
});

test('editing replaces only the code lines and keeps quote prefixes', () => {
	const text = doc('before', '> ```mermaid', '> graph TD', '> ```', 'after');
	const block = findMermaidBlocks(text)[0]!;
	const result = applyLineEdit(text, planBlockEdit(block, 'graph LR\n  A --> B'));
	assert.equal(result, doc('before', '> ```mermaid', '> graph LR', '>   A --> B', '> ```', 'after'));
});

test('editing keeps list indentation and closes an unclosed fence', () => {
	const listed = doc('- item', '    ```mermaid', '    pie', '    ```');
	assert.equal(
		applyLineEdit(listed, planBlockEdit(findMermaidBlocks(listed)[0]!, 'gantt\n  title X')),
		doc('- item', '    ```mermaid', '    gantt', '      title X', '    ```'),
	);
	const open = doc('a', '```mermaid', 'pie');
	assert.equal(applyLineEdit(open, planBlockEdit(findMermaidBlocks(open)[0]!, 'gantt')), doc('a', '```mermaid', 'gantt', '```'));
});

test('editing an empty block at the very end of the note', () => {
	const text = doc('a', '```mermaid');
	assert.equal(applyLineEdit(text, planBlockEdit(findMermaidBlocks(text)[0]!, 'pie')), doc('a', '```mermaid', 'pie', '```'));
});

test('buildFence uses a fence longer than any backtick run in the code', () => {
	assert.equal(buildFence('pie'), '```mermaid\npie\n```');
	assert.equal(buildFence('A["```"]'), '````mermaid\nA["```"]\n````');
});

test('planInsertion keeps the block on its own lines with blank lines around it', () => {
	const fence = '```mermaid\npie\n```';
	assert.equal(applyLineEdit(doc('a', '', 'b'), planInsertion(['a', '', 'b'], 1, fence)), doc('a', '', fence, '', 'b'));
	assert.equal(applyLineEdit(doc('a', 'b'), planInsertion(['a', 'b'], 0, fence)), doc('a', '', fence, '', 'b'));
	assert.equal(applyLineEdit('', planInsertion([''], 0, fence)), fence);
	assert.equal(applyLineEdit('a', planInsertion(['a'], 0, fence)), doc('a', '', fence));
});

test('planInsertion never splits an existing code block', () => {
	const lines = ['```js', 'code', '```', 'after'];
	const edit = planInsertion(lines, 1, '```mermaid\npie\n```');
	assert.equal(edit.fromLine >= 3, true, 'insert below the block the cursor is in');
});

test('lineEditToRange produces the same text as applyLineEdit', () => {
	const applyRange = (text: string, range: ReturnType<typeof lineEditToRange>) => {
		const lines = text.split('\n');
		const offset = (pos: { line: number; ch: number }) =>
			lines.slice(0, pos.line).reduce((sum, line) => sum + line.length + 1, 0) + pos.ch;
		return text.slice(0, offset(range.from)) + range.text + text.slice(offset(range.to));
	};
	const cases: Array<[string, ReturnType<typeof planBlockEdit>]> = [];
	for (const text of [doc('a', '```mermaid', 'pie', '```', 'b'), doc('a', '```mermaid', 'pie'), doc('a', '```mermaid')]) {
		cases.push([text, planBlockEdit(findMermaidBlocks(text)[0]!, 'gantt\n  x')]);
	}
	for (const [text, cursor] of [[doc('a', 'b'), 1], ['', 0], [doc('a', '', 'b'), 1]] as const) {
		cases.push([text, planInsertion(text.split('\n'), cursor, '```mermaid\npie\n```')]);
	}
	for (const [text, edit] of cases) {
		const range = lineEditToRange(edit, text.split('\n').map((line) => line.length));
		assert.equal(applyRange(text, range), applyLineEdit(text, edit), JSON.stringify({ text, edit }));
	}
});

test('detectTemplate skips comments and a leading config block', async () => {
	const { detectTemplate } = await import('../src/templates.ts');
	assert.equal(detectTemplate('%% note\ngraph TD\n A-->B')?.id, 'flowchart');
	assert.equal(detectTemplate('---\ntitle: Flow\n---\nsequenceDiagram\n A->>B: hi')?.id, 'sequence');
	assert.equal(detectTemplate('')?.id, undefined);
});
