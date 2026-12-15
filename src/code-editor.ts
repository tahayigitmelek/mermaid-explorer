import { tokenizeMermaid } from './code-tools';

export interface CodeEditorOptions {
	lineNumbers: boolean;
	highlight: boolean;
}

/**
 * A plain textarea with colored code drawn underneath and line numbers beside it.
 * The textarea stays the real editor, so typing, undo, selection and mobile keyboards work as usual.
 */
export class CodeEditor {
	readonly el: HTMLElement;
	readonly textarea: HTMLTextAreaElement;
	private readonly gutterInner: HTMLElement;
	private readonly highlightInner: HTMLElement;
	private errorLine: number | null = null;
	private flashLine: number | null = null;
	private flashTimer: number | null = null;
	private lineCount = 0;

	constructor(parent: HTMLElement, private readonly options: CodeEditorOptions) {
		this.el = parent.createDiv({ cls: 'mermaid-helper-editor' });
		this.el.toggleClass('has-line-numbers', options.lineNumbers);
		this.el.toggleClass('has-highlight', options.highlight);

		const gutter = this.el.createDiv({ cls: 'mermaid-helper-gutter', attr: { 'aria-hidden': 'true' } });
		this.gutterInner = gutter.createDiv({ cls: 'mermaid-helper-gutter-inner' });

		const body = this.el.createDiv({ cls: 'mermaid-helper-editor-body' });
		const highlight = body.createDiv({ cls: 'mermaid-helper-highlight', attr: { 'aria-hidden': 'true' } });
		this.highlightInner = highlight.createDiv({ cls: 'mermaid-helper-highlight-inner' });
		this.textarea = body.createEl('textarea', {
			cls: 'mermaid-helper-code',
			attr: { spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': 'Mermaid code' },
		});

		this.textarea.addEventListener('scroll', () => this.syncScroll());
		this.textarea.addEventListener('input', () => this.refresh());
	}

	get value(): string {
		return this.textarea.value;
	}

	set value(code: string) {
		this.textarea.value = code;
		this.refresh();
	}

	/** Redraw colors and line numbers from the current text. */
	refresh(): void {
		const lines = this.textarea.value.split('\n');
		if (this.options.highlight) {
			this.highlightInner.empty();
			let line = this.highlightInner.createDiv({ cls: this.lineClass(0) });
			let index = 0;
			// colored tokens never span lines; only plain text holds line breaks
			for (const token of tokenizeMermaid(this.textarea.value)) {
				const parts = token.kind ? [token.text] : token.text.split('\n');
				parts.forEach((part, i) => {
					if (i > 0) {
						if (!line.hasChildNodes()) line.setText('\u200b');
						line = this.highlightInner.createDiv({ cls: this.lineClass(++index) });
					}
					if (!part) return;
					if (token.kind) line.createSpan({ cls: `mh-tok-${token.kind}`, text: part });
					else line.appendText(part);
				});
			}
			if (!line.hasChildNodes()) line.setText('\u200b');
		}
		if (this.options.lineNumbers && lines.length !== this.lineCount) {
			this.gutterInner.empty();
			for (let i = 0; i < lines.length; i++) this.gutterInner.createDiv({ cls: 'mermaid-helper-line-number', text: String(i + 1) });
		}
		this.lineCount = lines.length;
		this.markLines();
		this.syncScroll();
	}

	/** Mark the line a Mermaid error points at (1-based), or clear it. */
	setErrorLine(line: number | null): void {
		this.errorLine = line;
		this.markLines();
	}

	/** Select a line (0-based), scroll it into view and flash it. */
	revealLine(index: number): void {
		const lines = this.textarea.value.split('\n');
		if (index < 0 || index >= lines.length) return;
		const start = lines.slice(0, index).reduce((sum, line) => sum + line.length + 1, 0);
		const line = lines[index] ?? '';
		const indent = /^\s*/.exec(line)?.[0].length ?? 0;
		this.textarea.focus({ preventScroll: true });
		this.textarea.setSelectionRange(start + indent, start + line.length);

		const style = getComputedStyle(this.textarea);
		const lineHeight = parseFloat(style.lineHeight) || 20;
		const top = index * lineHeight;
		const view = this.textarea.clientHeight - lineHeight * 2;
		if (top < this.textarea.scrollTop || top > this.textarea.scrollTop + view) {
			this.textarea.scrollTop = Math.max(0, top - view / 2);
		}

		this.flashLine = index;
		this.markLines();
		if (this.flashTimer !== null) window.clearTimeout(this.flashTimer);
		this.flashTimer = window.setTimeout(() => {
			this.flashLine = null;
			this.markLines();
		}, 1200);
	}

	destroy(): void {
		if (this.flashTimer !== null) window.clearTimeout(this.flashTimer);
	}

	private lineClass(index: number): string {
		let cls = 'mermaid-helper-line';
		if (this.errorLine !== null && index === this.errorLine - 1) cls += ' is-error';
		if (index === this.flashLine) cls += ' is-flash';
		return cls;
	}

	private markLines(): void {
		const mark = (container: HTMLElement) => {
			Array.from(container.children).forEach((child, i) => {
				child.toggleClass('is-error', this.errorLine !== null && i === this.errorLine - 1);
				child.toggleClass('is-flash', i === this.flashLine);
			});
		};
		if (this.options.highlight) mark(this.highlightInner);
		if (this.options.lineNumbers) mark(this.gutterInner);
	}

	private syncScroll(): void {
		const { scrollTop, scrollLeft } = this.textarea;
		this.highlightInner.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
		this.gutterInner.style.transform = `translateY(${-scrollTop}px)`;
	}
}
