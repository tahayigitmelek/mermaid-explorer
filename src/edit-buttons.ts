import { ViewPlugin } from '@codemirror/view';
import type { EditorView, ViewUpdate } from '@codemirror/view';
import { Notice, editorInfoField, setIcon } from 'obsidian';
import type { MarkdownPostProcessorContext, TFile } from 'obsidian';

/** Called with the note and the line of the diagram's opening fence (or a line inside it). */
export type OpenDiagram = (file: TFile, line: number, text?: string) => void;

const BUTTON_CLASS = 'mermaid-helper-edit-button';
const MERMAID_FENCE_LINE = /^(?:[ \t]{0,3}>[ \t]?)*[ \t]*(?:`{3,}|~{3,})[ \t]*mermaid(?:\s|$)/i;

function createEditButton(onOpen: () => void): HTMLElement {
	const button = createEl('button', {
		cls: `clickable-icon ${BUTTON_CLASS}`,
		attr: { 'aria-label': 'Edit diagram', type: 'button' },
	});
	setIcon(button, 'pencil');
	// Keep the editor from moving the cursor into the block, which would hide the diagram.
	for (const type of ['pointerdown', 'mousedown'] as const) {
		button.addEventListener(type, (event) => {
			event.preventDefault();
			event.stopPropagation();
		});
	}
	button.addEventListener('click', (event) => {
		event.preventDefault();
		event.stopPropagation();
		onOpen();
	});
	return button;
}

/** Reading view: add the button to every section that holds a Mermaid diagram. */
export function readingViewButtons(getFile: (path: string) => TFile | null, open: OpenDiagram) {
	return (el: HTMLElement, ctx: MarkdownPostProcessorContext): void => {
		const isMermaid =
			el.querySelector('code.language-mermaid, .mermaid') !== null || el.hasClass('block-language-mermaid');
		if (!isMermaid) return;

		const ensureButton = () => {
			if (el.querySelector(`:scope > .${BUTTON_CLASS}`)) return;
			el.addClass('mermaid-helper-host');
			el.appendChild(
				createEditButton(() => {
					const file = getFile(ctx.sourcePath);
					const info = ctx.getSectionInfo(el);
					if (file && info) {
						open(file, info.lineStart, info.text);
					} else {
						new Notice('Open the note that contains this diagram to edit it.');
					}
				}),
			);
		};
		ensureButton();
		// Mermaid renders after this runs and may replace the section's content.
		new MutationObserver(ensureButton).observe(el, { childList: true });
	};
}

/** Live Preview: add the button to the rendered Mermaid blocks of the editor. */
export function livePreviewButtons(open: OpenDiagram) {
	return ViewPlugin.fromClass(
		class {
			private readonly observer: MutationObserver;
			private frame = 0;

			constructor(private readonly view: EditorView) {
				// Rendered blocks are direct children of the content element.
				this.observer = new MutationObserver(() => this.schedule());
				this.observer.observe(view.contentDOM, { childList: true });
				this.schedule();
			}

			update(update: ViewUpdate): void {
				if (update.docChanged || update.viewportChanged || update.geometryChanged) this.schedule();
			}

			destroy(): void {
				this.observer.disconnect();
				if (this.frame) window.cancelAnimationFrame(this.frame);
			}

			private schedule(): void {
				if (this.frame) return;
				this.frame = window.requestAnimationFrame(() => {
					this.frame = 0;
					this.decorate();
				});
			}

			private decorate(): void {
				const blocks = this.view.contentDOM.querySelectorAll<HTMLElement>(':scope > .cm-embed-block');
				for (const block of Array.from(blocks)) {
					if (block.querySelector(`:scope > .${BUTTON_CLASS}`) || !this.isMermaidBlock(block)) continue;
					block.addClass('mermaid-helper-host');
					block.appendChild(createEditButton(() => this.openBlock(block)));
				}
			}

			/** Decide from the note's text, so it does not depend on how the block is drawn. */
			private isMermaidBlock(block: HTMLElement): boolean {
				if (block.hasClass('cm-lang-mermaid') || block.querySelector('.mermaid')) return true;
				const line = this.lineOf(block);
				return line !== null && MERMAID_FENCE_LINE.test(this.view.state.doc.line(line + 1).text);
			}

			private lineOf(block: HTMLElement): number | null {
				try {
					return this.view.state.doc.lineAt(this.view.posAtDOM(block)).number - 1;
				} catch {
					return null;
				}
			}

			private openBlock(block: HTMLElement): void {
				const file = this.view.state.field(editorInfoField, false)?.file;
				const line = this.lineOf(block);
				if (!file || line === null) return;
				open(file, line, this.view.state.doc.toString());
			}
		},
	);
}
