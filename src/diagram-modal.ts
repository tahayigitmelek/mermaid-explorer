import { App, Modal, Platform, setIcon } from 'obsidian';
import { CodeEditor } from './code-editor';
import { errorLine, lineForTarget, nodeIdFromElementId, sourceLine } from './code-tools';
import { PreviewViewer } from './preview-viewer';
import { renderDiagram } from './render';
import type { MermaidHelperSettings } from './settings';
import { TEMPLATES, detectTemplate } from './templates';

export interface DiagramModalOptions {
	mode: 'insert' | 'edit';
	code: string;
	settings: MermaidHelperSettings;
	/** Save the code; resolve to false to keep the window open. */
	onSubmit: (code: string) => Promise<boolean>;
}

const RENDER_DELAY_MS = 300;
const NARROW_BELOW_PX = 640;
const INDENT = '    ';

export class DiagramModal extends Modal {
	private readonly options: DiagramModalOptions;
	private readonly initialCode: string;
	private textarea!: HTMLTextAreaElement;
	private editor!: CodeEditor;
	private preview!: PreviewViewer;
	private errorEl!: HTMLElement;
	private snippetsEl!: HTMLElement;
	private discardEl!: HTMLElement;
	private submitButton!: HTMLButtonElement;
	private renderTimer: number | null = null;
	private renderToken = 0;
	private snippetsFor: string | null | undefined = undefined;
	private closing = false;
	private resizeObserver: ResizeObserver | null = null;

	constructor(app: App, options: DiagramModalOptions) {
		super(app);
		this.options = options;
		this.initialCode = options.code;
	}

	onOpen(): void {
		const isNew = this.options.mode === 'insert';
		this.modalEl.addClass('mermaid-helper-modal');
		this.setTitle(isNew ? 'Insert diagram' : 'Edit diagram');
		const { contentEl } = this;
		contentEl.addClass('mermaid-helper');

		const toolbar = contentEl.createDiv({ cls: 'mermaid-helper-toolbar' });
		if (isNew) this.renderTemplatePicker(toolbar);
		this.snippetsEl = toolbar.createDiv({ cls: 'mermaid-helper-snippets' });
		this.renderTabs(toolbar);

		const panes = contentEl.createDiv({ cls: 'mermaid-helper-panes' });
		const codePane = panes.createDiv({ cls: 'mermaid-helper-pane mermaid-helper-code-pane' });
		this.editor = new CodeEditor(codePane, { lineNumbers: this.options.settings.lineNumbers, highlight: this.options.settings.highlight });
		this.textarea = this.editor.textarea;
		this.editor.value = this.options.code;
		this.errorEl = codePane.createDiv({ cls: 'mermaid-helper-error' });

		const previewPane = panes.createDiv({ cls: 'mermaid-helper-pane mermaid-helper-preview-pane' });
		this.preview = new PreviewViewer(previewPane, (target) => this.jumpToCode(target));

		this.discardEl = contentEl.createDiv({ cls: 'mermaid-helper-discard' });
		this.discardEl.createSpan({ text: 'Discard your changes?' });
		const discardButtons = this.discardEl.createDiv({ cls: 'mermaid-helper-discard-buttons' });
		discardButtons.createEl('button', { text: 'Keep editing' }).addEventListener('click', () => this.discardEl.removeClass('is-visible'));
		const discard = discardButtons.createEl('button', { text: 'Discard', cls: 'mod-warning' });
		discard.addEventListener('click', () => this.forceClose());

		const buttons = contentEl.createDiv({ cls: 'modal-button-container' });
		buttons.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
		this.submitButton = buttons.createEl('button', { text: isNew ? 'Insert' : 'Save', cls: 'mod-cta' });
		this.submitButton.addEventListener('click', () => void this.submit());

		this.textarea.addEventListener('input', () => this.onCodeChange());
		this.textarea.addEventListener('keydown', (event) => this.onKeydown(event));

		this.resizeObserver = new ResizeObserver(() => {
			this.modalEl.toggleClass('is-narrow', this.modalEl.clientWidth < NARROW_BELOW_PX);
		});
		this.resizeObserver.observe(this.modalEl);

		this.refreshSnippets();
		void this.renderPreview();
		if (!Platform.isMobile) {
			this.textarea.focus();
			this.textarea.setSelectionRange(0, 0);
		}
	}

	onClose(): void {
		this.resizeObserver?.disconnect();
		this.preview?.destroy();
		this.editor?.destroy();
		if (this.renderTimer !== null) window.clearTimeout(this.renderTimer);
		this.contentEl.empty();
	}

	/** Ask before throwing away edits; Escape, the close button and the backdrop all come here. */
	close(): void {
		if (this.closing || this.textarea === undefined || this.textarea.value === this.initialCode) {
			this.forceClose();
			return;
		}
		this.discardEl.addClass('is-visible');
	}

	private forceClose(): void {
		this.closing = true;
		super.close();
	}

	private renderTemplatePicker(parent: HTMLElement): void {
		const select = parent.createEl('select', { cls: 'dropdown mermaid-helper-template', attr: { 'aria-label': 'Diagram type' } });
		this.templateSelect = select;
		for (const template of TEMPLATES) {
			select.createEl('option', { text: template.name, value: template.id });
		}
		select.value = detectTemplate(this.options.code)?.id ?? TEMPLATES[0]?.id ?? '';
		select.addEventListener('change', () => {
			const template = TEMPLATES.find((item) => item.id === select.value);
			if (!template) return;
			// Replace through the editing commands so Undo brings the previous code back.
			this.textarea.focus();
			this.textarea.select();
			this.insertText(template.code);
		});
	}

	private tabsEl!: HTMLElement;
	private templateSelect: HTMLSelectElement | null = null;

	private renderTabs(parent: HTMLElement): void {
		this.tabsEl = parent.createDiv({ cls: 'mermaid-helper-tabs', attr: { role: 'tablist' } });
		for (const [pane, label] of [['code', 'Code'], ['preview', 'Preview']] as const) {
			const button = this.tabsEl.createEl('button', { text: label, attr: { role: 'tab', 'data-pane': pane } });
			button.addEventListener('click', () => this.showPane(pane));
		}
		this.showPane('code');
	}

	private showPane(pane: 'code' | 'preview'): void {
		this.modalEl.toggleClass('shows-preview', pane === 'preview');
		for (const button of Array.from(this.tabsEl.children)) {
			const active = (button as HTMLElement).dataset.pane === pane;
			button.toggleClass('is-active', active);
			button.setAttr('aria-selected', String(active));
		}
	}

	private refreshSnippets(): void {
		const template = detectTemplate(this.textarea.value);
		const id = template?.id ?? null;
		if (id === this.snippetsFor) return;
		this.snippetsFor = id;
		// the type picker follows the code when it is changed by hand
		if (this.templateSelect && id) this.templateSelect.value = id;
		this.snippetsEl.empty();
		for (const snippet of template?.snippets ?? []) {
			const chip = this.snippetsEl.createEl('button', { cls: 'mermaid-helper-chip', text: snippet.label });
			setIcon(chip.createSpan({ cls: 'mermaid-helper-chip-icon', prepend: true }), 'plus');
			chip.addEventListener('mousedown', (event) => event.preventDefault()); // keep the text cursor
			chip.addEventListener('click', () => this.insertSnippet(snippet.text));
		}
	}

	private onCodeChange(): void {
		this.editor.refresh();
		this.discardEl.removeClass('is-visible');
		this.refreshSnippets();
		if (this.renderTimer !== null) window.clearTimeout(this.renderTimer);
		this.renderTimer = window.setTimeout(() => void this.renderPreview(), RENDER_DELAY_MS);
	}

	private async renderPreview(): Promise<void> {
		const token = ++this.renderToken;
		const result = await renderDiagram(this.textarea.value);
		if (token !== this.renderToken) return; // a newer render is on its way

		this.showError(result.error);
		// Keep the last good diagram on screen while the code has an error.
		this.preview.setStale(result.error !== null);
		if (result.svg) {
			this.preview.setSvg(result.svg);
		} else if (!this.preview.hasDiagram()) {
			this.preview.showPlaceholder('Nothing to preview yet.');
		}
	}

	/** The error under the code, with a link to the line it points at. */
	private showError(error: string | null): void {
		this.errorEl.empty();
		this.errorEl.toggleClass('is-visible', error !== null);
		const reported = error === null ? null : errorLine(error);
		const target = reported === null ? null : sourceLine(this.textarea.value, reported);
		this.editor.setErrorLine(target);
		if (error === null) return;
		const head = this.errorEl.createDiv({ cls: 'mermaid-helper-error-head' });
		setIcon(head.createSpan({ cls: 'mermaid-helper-error-icon' }), 'alert-circle');
		head.createSpan({ text: target !== null ? `Error on line ${target}` : 'This diagram has an error' });
		if (target !== null) {
			const go = head.createEl('button', { cls: 'mermaid-helper-error-go', text: 'Go to line', attr: { type: 'button' } });
			go.addEventListener('click', () => this.editor.revealLine(target - 1));
		}
		// Mermaid's own line number skips comments; the heading above has the real one
		const text = target !== null ? error.replace(/^\s*(?:Parse|Lexical) error on line \d+[:.]?\s*/i, '') : error;
		this.errorEl.createDiv({ cls: 'mermaid-helper-error-text', text });
	}

	/** A click on the preview selects the code line of the node, actor or label that was clicked. */
	private jumpToCode(target: Element): void {
		const candidates: string[] = [];
		for (let el: Element | null = target; el && el.tagName.toLowerCase() !== 'svg'; el = el.parentElement) {
			const id = el.id ? nodeIdFromElementId(el.id) : null;
			if (id) {
				candidates.push(id);
				break;
			}
		}
		const group = target.closest('.pele-node, .pele-actor, .pele-cluster, .pele-label, .pele-edge-label, .node, .cluster, .actor, .task, .edgeLabel, g') ?? target;
		for (const el of [target, group]) {
			const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
			if (text) candidates.push(text.slice(0, 120));
			// labels written as A[Long text] may wrap; try the first line of text too
			const first = el.querySelector?.('text, tspan, p, span')?.textContent?.trim();
			if (first) candidates.push(first);
		}
		const line = lineForTarget(this.textarea.value, candidates);
		if (line === null) return;
		if (this.modalEl.hasClass('is-narrow')) this.showPane('code');
		this.editor.revealLine(line);
	}

	private async submit(): Promise<void> {
		this.submitButton.disabled = true;
		try {
			if (await this.options.onSubmit(this.textarea.value)) this.forceClose();
		} finally {
			this.submitButton.disabled = false;
		}
	}

	private onKeydown(event: KeyboardEvent): void {
		if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
			event.preventDefault();
			void this.submit();
		} else if (event.key === 'Tab' && !event.metaKey && !event.ctrlKey && !event.altKey) {
			event.preventDefault();
			this.indentSelection(event.shiftKey);
		} else if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
			event.preventDefault();
			this.insertText(`\n${this.currentIndent()}`);
		}
	}

	private currentIndent(): string {
		const { value, selectionStart } = this.textarea;
		const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
		return /^[ \t]*/.exec(value.slice(lineStart))?.[0] ?? '';
	}

	private insertSnippet(text: string): void {
		const { value, selectionStart } = this.textarea;
		const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
		const lineEnd = value.indexOf('\n', selectionStart);
		const line = value.slice(lineStart, lineEnd === -1 ? value.length : lineEnd);
		// Snippets go on their own line, indented like the line the cursor is on.
		const indent = line.trim() === '' ? line : (/^[ \t]*/.exec(line)?.[0] ?? '') || INDENT;
		const body = text.split('\n').join(`\n${indent}`);
		this.textarea.focus();
		if (line.trim() === '') {
			this.textarea.setSelectionRange(lineStart, lineStart + line.length);
			this.insertText(indent + body);
		} else {
			const end = lineEnd === -1 ? value.length : lineEnd;
			this.textarea.setSelectionRange(end, end);
			this.insertText(`\n${indent}${body}`);
		}
	}

	private indentSelection(outdent: boolean): void {
		const { value, selectionStart, selectionEnd } = this.textarea;
		const multiLine = value.slice(selectionStart, selectionEnd).includes('\n');
		if (!multiLine && !outdent) {
			this.insertText(INDENT);
			return;
		}
		const from = value.lastIndexOf('\n', selectionStart - 1) + 1;
		const block = value.slice(from, selectionEnd);
		const changed = block
			.split('\n')
			.map((line) => (outdent ? line.replace(/^(?: {1,4}|\t)/, '') : INDENT + line))
			.join('\n');
		this.textarea.setSelectionRange(from, selectionEnd);
		this.insertText(changed);
		this.textarea.setSelectionRange(from, from + changed.length);
	}

	/** Insert like typing, so the browser's undo history keeps working. */
	private insertText(text: string): void {
		// execCommand is the only way to change a textarea and keep its native undo history.
		// eslint-disable-next-line @typescript-eslint/no-deprecated
		const inserted = activeDocument.execCommand('insertText', false, text);
		if (!inserted) {
			this.textarea.setRangeText(text, this.textarea.selectionStart, this.textarea.selectionEnd, 'end');
			this.onCodeChange();
		}
	}
}
