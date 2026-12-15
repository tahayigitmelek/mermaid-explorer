// Plain-text helpers for the diagram editor: coloring, error lines and finding a node's line.

const KEYWORDS = [
	'flowchart', 'graph', 'sequenceDiagram', 'classDiagram', 'stateDiagram-v2', 'stateDiagram', 'erDiagram',
	'gantt', 'pie', 'mindmap', 'timeline', 'journey', 'gitGraph', 'quadrantChart', 'requirementDiagram',
	'subgraph', 'end', 'direction', 'participant', 'actor', 'loop', 'alt', 'else', 'opt', 'par', 'and',
	'critical', 'break', 'rect', 'activate', 'deactivate', 'autonumber', 'Note', 'note', 'over', 'left of',
	'right of', 'title', 'section', 'dateFormat', 'axisFormat', 'excludes', 'class', 'state', 'classDef',
	'style', 'linkStyle', 'click', 'commit', 'branch', 'checkout', 'merge', 'x-axis', 'y-axis',
	'quadrant-1', 'quadrant-2', 'quadrant-3', 'quadrant-4', 'TD', 'TB', 'BT', 'LR', 'RL',
];

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export type TokenKind = 'comment' | 'string' | 'arrow' | 'label' | 'keyword' | 'number';

/** Tried in order at each position; the first match wins. wordStart: only where a word may begin. */
const RULES: Array<{ kind: TokenKind; re: RegExp; wordStart?: boolean }> = [
	{ kind: 'comment', re: /%%[^\n]*/y },
	{ kind: 'string', re: /"[^"\n]*"/y },
	{ kind: 'arrow', re: /(?:<\|?|[|}][|o])?(?:-{2,}|={2,}|-\.+-|-(?=>))(?:>>|>|[|o][|{]|[xo](?!\w)|\))?|-\)/y },
	{ kind: 'label', re: /\(\([^)\n]*\)\)|\[[^\]\n]*\]|\{[^}\n]*\}|\([^)\n]*\)/y },
	{ kind: 'keyword', re: new RegExp(`(?:${KEYWORDS.map(escapeRegex).join('|')})(?![\\w-])`, 'y'), wordStart: true },
	{ kind: 'number', re: /\d+(?:\.\d+)?(?!\w)/y, wordStart: true },
];

const escapeHtml = (text: string) =>
	text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface CodeToken {
	text: string;
	kind: TokenKind | null;
}

/** Mermaid code as HTML with <span class="mh-tok-…"> around its parts. The text itself is unchanged. */
export function highlightMermaid(code: string): string {
	return tokenizeMermaid(code)
		.map((t) => (t.kind ? `<span class="mh-tok-${t.kind}">${escapeHtml(t.text)}</span>` : escapeHtml(t.text)))
		.join('');
}

/** Mermaid code split into colored parts and plain text. Joined back together it is the code itself. */
export function tokenizeMermaid(code: string): CodeToken[] {
	const out: CodeToken[] = [];
	let plain = '';
	let i = 0;
	while (i < code.length) {
		const atWordStart = i === 0 || !/[\w-]/.test(code[i - 1] ?? '');
		let matched = false;
		for (const rule of RULES) {
			if (rule.wordStart && !atWordStart) continue;
			rule.re.lastIndex = i;
			const m = rule.re.exec(code);
			if (!m || m[0].length === 0) continue;
			if (plain) out.push({ text: plain, kind: null });
			out.push({ text: m[0], kind: rule.kind });
			plain = '';
			i += m[0].length;
			matched = true;
			break;
		}
		if (!matched) {
			plain += code[i];
			i++;
		}
	}
	if (plain) out.push({ text: plain, kind: null });
	return out;
}

/** The 1-based line a Mermaid error points at, if it names one. */
export function errorLine(message: string): number | null {
	const m = /\bline (\d+)/i.exec(message);
	return m ? Number(m[1]) : null;
}

/** The node id inside a rendered element's id: "flowchart-Start-12" → "Start". */
export function nodeIdFromElementId(elementId: string): string | null {
	const m = /(?:^|-)(?:flowchart|classId|state)-(.+)-\d+$/.exec(elementId);
	return m?.[1] ?? null;
}

/** The 0-based line of the first candidate (a node id or its label) found: where it is defined, else where it first appears. */
export function lineForTarget(code: string, candidates: readonly string[]): number | null {
	const lines = code.split('\n');
	for (const candidate of candidates) {
		const text = candidate.trim();
		if (!text) continue;
		const word = escapeRegex(text);
		// a node's definition (id followed by its shape) beats an earlier mention in a link
		const defined = new RegExp(`(?:^|[^\\w-])${word}\\s*[[({>]`);
		const mentioned = new RegExp(`(?:^|[^\\w-])${word}(?:[^\\w-]|$)`);
		const definition = lines.findIndex((line) => defined.test(line));
		if (definition !== -1) return definition;
		const index = lines.findIndex((line) => mentioned.test(line));
		if (index !== -1) return index;
	}
	return null;
}

/**
 * Mermaid removes front matter and %% comment lines before parsing, so the line numbers in its
 * errors count only what is left. Turn such a number (1-based) into the line of the code (1-based).
 */
export function sourceLine(code: string, reported: number): number | null {
	const lines = code.split('\n');
	let start = 0;
	if (lines[0]?.trim() === '---') {
		const end = lines.findIndex((line, i) => i > 0 && line.trim() === '---');
		if (end !== -1) start = end + 1;
	}
	let seen = 0;
	for (let i = start; i < lines.length; i++) {
		if ((lines[i] ?? '').trim().startsWith('%%')) continue;
		seen++;
		if (seen === reported) return i + 1;
	}
	return null;
}
