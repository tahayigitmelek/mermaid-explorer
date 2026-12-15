// Plugin options. Kept free of Obsidian imports so they can be tested on their own.

export type DiagramAlign = 'left' | 'center' | 'right';
export type DiagramWidth = 'natural' | 'fit' | 'full';
export type EditButtonMode = 'hover' | 'always' | 'never';

export interface MermaidHelperSettings {
	/** Where diagrams sit in notes. */
	align: DiagramAlign;
	/** natural: Mermaid's own size; fit: shrink to the note width; full: stretch to the note width. */
	width: DiagramWidth;
	/** When the pencil button shows on diagrams in notes. */
	editButton: EditButtonMode;
	/** Diagram type a new diagram starts from. */
	defaultTemplate: string;
	/** Line numbers next to the code. */
	lineNumbers: boolean;
	/** Colored code. */
	highlight: boolean;
}

export const DEFAULT_SETTINGS: Readonly<MermaidHelperSettings> = Object.freeze({
	align: 'center',
	width: 'natural',
	editButton: 'hover',
	defaultTemplate: 'flowchart',
	lineNumbers: true,
	highlight: true,
});

const ALIGNS: readonly DiagramAlign[] = ['left', 'center', 'right'];
const WIDTHS: readonly DiagramWidth[] = ['natural', 'fit', 'full'];
const EDIT_BUTTONS: readonly EditButtonMode[] = ['hover', 'always', 'never'];

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
	typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
const bool = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);

/** Saved data (possibly old, partial or hand-edited) to complete, valid options. */
export function normalizeSettings(raw: unknown, templateIds: readonly string[]): MermaidHelperSettings {
	const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
	const fallbackTemplate = templateIds.includes(DEFAULT_SETTINGS.defaultTemplate)
		? DEFAULT_SETTINGS.defaultTemplate
		: (templateIds[0] ?? DEFAULT_SETTINGS.defaultTemplate);
	return {
		align: oneOf(r.align, ALIGNS, DEFAULT_SETTINGS.align),
		width: oneOf(r.width, WIDTHS, DEFAULT_SETTINGS.width),
		editButton: oneOf(r.editButton, EDIT_BUTTONS, DEFAULT_SETTINGS.editButton),
		defaultTemplate: oneOf(r.defaultTemplate, templateIds, fallbackTemplate),
		lineNumbers: bool(r.lineNumbers, DEFAULT_SETTINGS.lineNumbers),
		highlight: bool(r.highlight, DEFAULT_SETTINGS.highlight),
	};
}

/** Classes on <body> that place and size the diagrams in notes. */
export function bodyClasses(s: MermaidHelperSettings): string[] {
	return [`mermaid-helper-align-${s.align}`, `mermaid-helper-width-${s.width}`, `mermaid-helper-edit-${s.editButton}`];
}

/** Every class bodyClasses can produce, to clear the old ones. */
export const ALL_BODY_CLASSES: readonly string[] = [
	...ALIGNS.map((a) => `mermaid-helper-align-${a}`),
	...WIDTHS.map((w) => `mermaid-helper-width-${w}`),
	...EDIT_BUTTONS.map((e) => `mermaid-helper-edit-${e}`),
];
