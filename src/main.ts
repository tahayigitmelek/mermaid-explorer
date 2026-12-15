import { Editor, MarkdownView, Notice, Plugin, TFile } from 'obsidian';
import { DiagramModal } from './diagram-modal';
import { livePreviewButtons, readingViewButtons } from './edit-buttons';
import {
	applyLineEdit,
	blockAtLine,
	buildFence,
	findMermaidBlocks,
	lineEditToRange,
	locateBlock,
	planBlockEdit,
	planInsertion,
	splitLines,
} from './mermaid-blocks';
import type { LineEdit, MermaidBlock } from './mermaid-blocks';
import { ALL_BODY_CLASSES, bodyClasses, normalizeSettings } from './settings';
import type { MermaidHelperSettings } from './settings';
import { MermaidHelperSettingTab } from './settings-tab';
import { TEMPLATES } from './templates';

const TEMPLATE_IDS = TEMPLATES.map((t) => t.id);

export default class MermaidHelperPlugin extends Plugin {
	options!: MermaidHelperSettings;

	async onload(): Promise<void> {
		this.options = normalizeSettings(await this.loadData(), TEMPLATE_IDS);
		this.addSettingTab(new MermaidHelperSettingTab(this.app, this));
		this.applyBodyClasses(activeDocument.body);
		this.registerEvent(this.app.workspace.on('window-open', (win) => this.applyBodyClasses(win.doc.body)));

		this.addCommand({
			id: 'insert-diagram',
			name: 'Insert diagram',
			icon: 'workflow',
			editorCallback: (editor) => this.openInsert(editor),
		});

		this.addCommand({
			id: 'edit-diagram',
			name: 'Edit diagram',
			icon: 'pencil',
			editorCheckCallback: (checking, editor, ctx) => {
				const block = blockAtLine(findMermaidBlocks(editor.getValue()), editor.getCursor().line);
				if (!block || !ctx.file) return false;
				if (!checking) this.openEdit(ctx.file, block);
				return true;
			},
		});

		this.registerEvent(
			this.app.workspace.on('editor-menu', (menu, editor, info) => {
				const file = info.file;
				if (!file) return;
				const block = blockAtLine(findMermaidBlocks(editor.getValue()), editor.getCursor().line);
				menu.addItem((item) => {
					if (block) {
						item.setTitle('Edit diagram').setIcon('pencil').onClick(() => this.openEdit(file, block));
					} else {
						item.setTitle('Insert diagram').setIcon('workflow').onClick(() => this.openInsert(editor));
					}
				});
			}),
		);

		const openAt = (file: TFile, line: number, text?: string) => void this.openEditAtLine(file, line, text);
		this.registerMarkdownPostProcessor(
			readingViewButtons((path) => {
				const file = this.app.vault.getAbstractFileByPath(path);
				return file instanceof TFile ? file : null;
			}, openAt),
		);
		this.registerEditorExtension(livePreviewButtons(openAt));
	}

	onunload(): void {
		this.forEachBody((body) => body.removeClasses([...ALL_BODY_CLASSES]));
	}

	async updateOptions(patch: Partial<MermaidHelperSettings>): Promise<void> {
		this.options = normalizeSettings({ ...this.options, ...patch }, TEMPLATE_IDS);
		await this.saveData(this.options);
		this.forEachBody((body) => this.applyBodyClasses(body));
	}

	/** Alignment, size and edit button mode of diagrams in notes, as classes on <body>. */
	private applyBodyClasses(body: HTMLElement): void {
		body.removeClasses([...ALL_BODY_CLASSES]);
		body.addClasses(bodyClasses(this.options));
	}

	/** The main window and every pop-out window. */
	private forEachBody(fn: (body: HTMLElement) => void): void {
		const bodies = new Set<HTMLElement>([activeDocument.body]);
		this.app.workspace.iterateAllLeaves((leaf) => {
			const body = leaf.view.containerEl.ownerDocument?.body;
			if (body) bodies.add(body);
		});
		bodies.forEach(fn);
	}

	private openInsert(editor: Editor): void {
		const template = TEMPLATES.find((t) => t.id === this.options.defaultTemplate) ?? TEMPLATES[0];
		new DiagramModal(this.app, {
			mode: 'insert',
			settings: this.options,
			code: template?.code ?? 'flowchart TD\n    A --> B',
			onSubmit: async (code) => {
				const edit = planInsertion(splitLines(editor.getValue()), editor.getCursor().line, buildFence(code));
				this.applyToEditor(editor, edit);
				const lastLine = Math.min(edit.fromLine + edit.lines.length - 1, editor.lastLine());
				editor.setCursor({ line: lastLine, ch: editor.getLine(lastLine).length });
				editor.focus();
				return true;
			},
		}).open();
	}

	private async openEditAtLine(file: TFile, line: number, text?: string): Promise<void> {
		const source = text ?? (await this.app.vault.cachedRead(file));
		const blocks = findMermaidBlocks(source);
		// A rendered block reports its first line; fall back to the next block below it.
		const block = blockAtLine(blocks, line) ?? blocks.find((item) => item.startLine >= line) ?? null;
		if (!block) {
			new Notice('Could not find this diagram in the note.');
			return;
		}
		this.openEdit(file, block);
	}

	private openEdit(file: TFile, original: MermaidBlock): void {
		new DiagramModal(this.app, {
			mode: 'edit',
			settings: this.options,
			code: original.code,
			onSubmit: (code) => this.saveBlock(file, original, code),
		}).open();
	}

	/**
	 * Write new code into the block it came from. Nothing is written when that block
	 * changed in the meantime, so a different diagram can never be overwritten.
	 */
	private async saveBlock(file: TFile, original: MermaidBlock, code: string): Promise<boolean> {
		const changedNotice = () =>
			new Notice('This diagram was changed in the note after you opened it. Nothing was saved.');

		const editor = this.findSourceEditor(file);
		if (editor) {
			const block = locateBlock(editor.getValue(), original);
			if (!block) {
				changedNotice();
				return false;
			}
			this.applyToEditor(editor, planBlockEdit(block, code));
			return true;
		}

		let saved = false;
		await this.app.vault.process(file, (data) => {
			const block = locateBlock(data, original);
			if (!block) return data;
			saved = true;
			return applyLineEdit(data, planBlockEdit(block, code));
		});
		if (!saved) changedNotice();
		return saved;
	}

	/** An open editor for the note, so saving goes through its undo history. */
	private findSourceEditor(file: TFile): Editor | null {
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			const view = leaf.view;
			if (view instanceof MarkdownView && view.file === file && view.getMode() === 'source') {
				return view.editor;
			}
		}
		return null;
	}

	private applyToEditor(editor: Editor, edit: LineEdit): void {
		const lineLengths = Array.from({ length: editor.lineCount() }, (_, line) => editor.getLine(line).length);
		const range = lineEditToRange(edit, lineLengths);
		editor.replaceRange(range.text, range.from, range.to);
	}
}
