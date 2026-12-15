import { PluginSettingTab, type App, type SettingDefinitionItem } from 'obsidian';
import type MermaidHelperPlugin from './main';
import type { MermaidHelperSettings } from './settings';
import { TEMPLATES } from './templates';

type Key = keyof MermaidHelperSettings;
const KEYS: readonly Key[] = ['align', 'width', 'editButton', 'defaultTemplate', 'lineNumbers', 'highlight'];
const isKey = (key: string): key is Key => (KEYS as readonly string[]).includes(key);

export class MermaidHelperSettingTab extends PluginSettingTab {
	constructor(app: App, private readonly plugin: MermaidHelperPlugin) {
		super(app, plugin);
	}

	getControlValue(key: string): unknown {
		return isKey(key) ? this.plugin.options[key] : undefined;
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		if (!isKey(key)) return;
		await this.plugin.updateOptions({ [key]: value });
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				type: 'group',
				heading: 'Diagrams in notes',
				items: [
					{
						name: 'Alignment',
						desc: 'Where diagrams sit in your notes.',
						control: { type: 'dropdown', key: 'align', options: { left: 'Left', center: 'Center', right: 'Right' } },
					},
					{
						name: 'Size',
						desc: 'Large diagrams can shrink to the width of the note, or every diagram can fill it.',
						control: {
							type: 'dropdown',
							key: 'width',
							options: { natural: 'Natural size', fit: 'Shrink to fit the note', full: 'Fill the note width' },
						},
					},
					{
						name: 'Edit button',
						desc: 'When the pencil button shows on diagrams. On phones and tablets it always shows unless turned off.',
						control: { type: 'dropdown', key: 'editButton', options: { hover: 'On hover', always: 'Always', never: 'Never' } },
					},
				],
			},
			{
				type: 'group',
				heading: 'Diagram editor',
				items: [
					{
						name: 'New diagrams start as',
						desc: 'The diagram type the insert command opens with.',
						control: {
							type: 'dropdown',
							key: 'defaultTemplate',
							options: Object.fromEntries(TEMPLATES.map((t) => [t.id, t.name])),
						},
					},
					{
						name: 'Line numbers',
						control: { type: 'toggle', key: 'lineNumbers' },
					},
					{
						name: 'Syntax highlighting',
						desc: 'Color keywords, arrows, labels and comments in the code.',
						control: { type: 'toggle', key: 'highlight' },
					},
				],
			},
		];
	}
}
