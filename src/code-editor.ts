import { tokenizeMermaid } from './code-tools';
import { EditHistory, type Snapshot } from './edit-history';

export interface CodeEditorOptions {
	lineNumbers: boolean;
	highlight: boolean;
}

/**
 * A plain textarea with colored code drawn underneath and line numbers beside it.
 * The textarea stays the real editor, so typing, selection and mobile keyboards work as usual.
 * Undo and redo come from the editor's own history, which also covers the text it inserts itself.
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
	private history: EditHistory;
	/** True while an undo or redo puts text back, so that it isn't recorded as a new edit. */
	private restoring = false;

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
		this.history = new EditHistory(this.snapshot());
		this.textarea.addEventListener('input', (event) => {
			this.refresh();
			if (this.restoring) return;
			const kind = event instanceof InputEvent ? event.inputType : '';
			const typing = kind === 'insertText' || kind === 'deleteContentBackward' || kind === 'deleteContentForward';
			this.history.record(this.snapshot(), typing, Date.now());
		});
		this.textarea.addEventListener('keydown', (event) => {
			const mod = event.metaKey || event.ctrlKey;
			const key = event.key.toLowerCase();
			if (mod && key === 'z') {
				event.preventDefault();
				this.restore(event.shiftKey ? this.history.redo() : this.history.undo());
			} else if (event.ctrlKey && !event.metaKey && key === 'y') {
				event.preventDefault();
				this.restore(this.history.redo());
			}
		});
		// Undo and Redo from the app menu
		this.textarea.addEventListener('beforeinput', (event) => {
			if (event.inputType !== 'historyUndo' && event.inputType !== 'historyRedo') return;
			event.preventDefault();
			this.restore(event.inputType === 'historyUndo' ? this.history.undo() : this.history.redo());
		});
	}

	/** Replace the selection with `text` (or insert it at the cursor), as one undo step. */
	insert(text: string): void {
		const { selectionStart, selectionEnd } = this.textarea;
		this.textarea.setRangeText(text, selectionStart, selectionEnd, 'end');
		this.textarea.dispatchEvent(new Event('input', { bubbles: true }));
	}

	private snapshot(): Snapshot {
		return { value: this.textarea.value, start: this.textarea.selectionStart, end: this.textarea.selectionEnd };
	}

	private restore(snapshot: Snapshot | null): void {
		if (!snapshot) return;
		this.restoring = true;
		this.textarea.value = snapshot.value;
		this.textarea.setSelectionRange(snapshot.start, snapshot.end);
		// let the modal redraw the preview, without recording the change
		this.textarea.dispatchEvent(new Event('input', { bubbles: true }));
		this.restoring = false;
	}

	get value(): string {
		return this.textarea.value;
	}

	set value(code: string) {
		this.textarea.value = code;
		this.history = new EditHistory(this.snapshot());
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
