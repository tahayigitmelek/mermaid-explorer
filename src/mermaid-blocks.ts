// Pure helpers for finding, editing and inserting Mermaid code blocks in Markdown.
// Kept free of Obsidian imports so they can be unit tested with `node --test`.

export interface MermaidBlock {
	/** Line of the opening fence. */
	startLine: number;
	/** Line of the closing fence, or the last line of the code when the fence is not closed. */
	endLine: number;
	code: string;
	closed: boolean;
	/** Text in front of the fence on the opening line (quote markers and indentation). */
	prefix: string;
	/** The fence characters, for example ``` or ~~~~. */
	fence: string;
}

/** Replace lines [fromLine, toLine) with `lines`. */
export interface LineEdit {
	fromLine: number;
	toLine: number;
	lines: string[];
}

export interface EditorRange {
	from: { line: number; ch: number };
	to: { line: number; ch: number };
	text: string;
}

interface FencedBlock extends MermaidBlock {
	isMermaid: boolean;
}

const QUOTE_PREFIX = /^((?:[ \t]{0,3}>[ \t]?)*)/;
const FENCE_OPEN = /^(`{3,}|~{3,})(.*)$/;
const LIST_ITEM = /^[ \t]*(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)/;
const MERMAID_INFO = /^mermaid(?:\s|$)/i;

export function splitLines(text: string): string[] {
	return text.split(/\r?\n/);
}

export function findMermaidBlocks(text: string): MermaidBlock[] {
	return findFencedBlocks(splitLines(text))
		.filter((block) => block.isMermaid)
		.map(({ isMermaid: _isMermaid, ...block }) => block);
}

export function blockAtLine(blocks: MermaidBlock[], line: number): MermaidBlock | null {
	return blocks.find((block) => line >= block.startLine && line <= block.endLine) ?? null;
}

/**
 * Find `original` again in the current text. Returns null when the block was edited
 * in the meantime or can no longer be told apart from an identical copy.
 */
export function locateBlock(text: string, original: Pick<MermaidBlock, 'startLine' | 'code'>): MermaidBlock | null {
	const sameCode = findMermaidBlocks(text).filter((block) => block.code === original.code);
	const samePlace = sameCode.find((block) => block.startLine === original.startLine);
	if (samePlace) return samePlace;
	return sameCode.length === 1 ? sameCode[0] ?? null : null;
}

/** Replace the code of `block`, keeping its quote markers and indentation; closes an unclosed fence. */
export function planBlockEdit(block: MermaidBlock, code: string): LineEdit {
	const lines = code
		.replace(/\s+$/, '')
		.split(/\r?\n/)
		.map((line) => withPrefix(block.prefix, line));
	if (!block.closed) {
		lines.push(block.prefix + block.fence);
	}
	return {
		fromLine: block.startLine + 1,
		toLine: block.closed ? block.endLine : block.endLine + 1,
		lines,
	};
}

/** A complete Mermaid block for `code`, with a fence the code cannot close early. */
export function buildFence(code: string): string {
	const longestRun = Math.max(0, ...(code.match(/`+/g) ?? []).map((run) => run.length));
	const fence = '`'.repeat(Math.max(3, longestRun + 1));
	return `${fence}mermaid\n${code.replace(/\s+$/, '')}\n${fence}`;
}

/** Where to put a new block for a cursor on `cursorLine`: on its own lines, never inside another code block. */
export function planInsertion(lines: string[], cursorLine: number, blockText: string): LineEdit {
	const line = Math.min(Math.max(cursorLine, 0), Math.max(lines.length - 1, 0));
	const enclosing = findFencedBlocks(lines).find((block) => line >= block.startLine && line <= block.endLine);

	let fromLine: number;
	let toLine: number;
	if (enclosing) {
		fromLine = toLine = enclosing.endLine + 1;
	} else if ((lines[line] ?? '').trim() === '') {
		fromLine = line;
		toLine = line + 1;
	} else {
		fromLine = toLine = line + 1;
	}

	const isBlank = (index: number) => (lines[index] ?? '').trim() === '';
	const out = blockText.split('\n');
	if (fromLine > 0 && !isBlank(fromLine - 1)) out.unshift('');
	if (toLine < lines.length && !isBlank(toLine)) out.push('');
	return { fromLine, toLine, lines: out };
}

export function applyLineEdit(text: string, edit: LineEdit): string {
	const eol = text.includes('\r\n') ? '\r\n' : '\n';
	const lines = splitLines(text);
	lines.splice(edit.fromLine, edit.toLine - edit.fromLine, ...edit.lines);
	return lines.join(eol);
}

/** The same edit as an editor range replacement, so it can be undone with the editor's undo. */
export function lineEditToRange(edit: LineEdit, lineLengths: number[]): EditorRange {
	const lineCount = lineLengths.length;
	const last = lineCount - 1;
	const endOfDoc = { line: last, ch: lineLengths[last] ?? 0 };
	const body = edit.lines.join('\n');

	if (edit.fromLine >= lineCount) {
		return { from: endOfDoc, to: endOfDoc, text: `\n${body}` };
	}
	const from = { line: edit.fromLine, ch: 0 };
	if (edit.toLine >= lineCount) {
		return { from, to: endOfDoc, text: body };
	}
	return { from, to: { line: edit.toLine, ch: 0 }, text: `${body}\n` };
}

function withPrefix(prefix: string, line: string): string {
	return line === '' ? prefix.trimEnd() : prefix + line;
}

function quoteDepth(prefix: string): number {
	return (prefix.match(/>/g) ?? []).length;
}

function stripQuotes(line: string, depth: number): string | null {
	if (depth === 0) return line;
	const match = new RegExp(`^(?:[ \\t]{0,3}>[ \\t]?){${depth}}`).exec(line);
	return match ? line.slice(match[0].length) : null;
}

function stripIndent(line: string, width: number): string {
	let index = 0;
	while (index < width && (line[index] === ' ' || line[index] === '\t')) index += 1;
	return line.slice(index);
}

function leadingWhitespace(line: string): string {
	return /^[ \t]*/.exec(line)?.[0] ?? '';
}

/** An indented fence (4+ spaces) only counts when it belongs to a list item above it. */
function belongsToList(lines: string[], lineIndex: number, depth: number, indent: number): boolean {
	for (let index = lineIndex - 1; index >= 0; index -= 1) {
		const content = stripQuotes(lines[index] ?? '', depth);
		if (content === null) return false;
		if (content.trim() === '') continue;
		if (leadingWhitespace(content).length >= indent) continue;
		return LIST_ITEM.test(content);
	}
	return false;
}

function findFencedBlocks(lines: string[]): FencedBlock[] {
	const blocks: FencedBlock[] = [];
	let index = 0;

	while (index < lines.length) {
		const line = lines[index] ?? '';
		const quotes = QUOTE_PREFIX.exec(line)?.[1] ?? '';
		const depth = quoteDepth(quotes);
		const rest = line.slice(quotes.length);
		const indent = leadingWhitespace(rest);
		const open = FENCE_OPEN.exec(rest.slice(indent.length));
		const fence = open?.[1];
		const info = (open?.[2] ?? '').trim();
		const validOpening =
			fence !== undefined &&
			!(fence.startsWith('`') && info.includes('`')) &&
			(indent.length <= 3 || belongsToList(lines, index, depth, indent.length));

		if (!validOpening || fence === undefined) {
			index += 1;
			continue;
		}

		const startLine = index;
		const code: string[] = [];
		let endLine = startLine;
		let closed = false;
		let next = index + 1;

		for (; next < lines.length; next += 1) {
			const content = stripQuotes(lines[next] ?? '', depth);
			if (content === null) break; // the quote ended, so the block ends too
			const closing = /^([ \t]*)(`{3,}|~{3,})[ \t]*$/.exec(content);
			if (
				closing &&
				closing[2]?.[0] === fence[0] &&
				(closing[2]?.length ?? 0) >= fence.length &&
				(closing[1]?.length ?? 0) <= indent.length + 3
			) {
				endLine = next;
				closed = true;
				next += 1;
				break;
			}
			code.push(stripIndent(content, indent.length));
			endLine = next;
		}

		blocks.push({
			startLine,
			endLine,
			code: code.join('\n'),
			closed,
			prefix: quotes + indent,
			fence,
			isMermaid: MERMAID_INFO.test(info),
		});
		index = next;
	}

	return blocks;
}
