// Starter diagrams and small insertable snippets for the diagram editor.

export interface DiagramTemplate {
	id: string;
	name: string;
	code: string;
	/** Matches the first meaningful line of the diagram's code. */
	detect: RegExp;
	snippets: Array<{ label: string; text: string }>;
}

export const TEMPLATES: DiagramTemplate[] = [
	{
		id: 'flowchart',
		name: 'Flowchart',
		code: 'flowchart TD\n    A[Start] --> B{Decision}\n    B -- Yes --> C[Do it]\n    B -- No --> D[Skip]',
		detect: /^(?:flowchart|graph)\b/i,
		snippets: [
			{ label: 'Node', text: 'id[Label]' },
			{ label: 'Link', text: 'A --> B' },
			{ label: 'Labeled link', text: 'A -- text --> B' },
			{ label: 'Decision', text: 'id{Question}' },
			{ label: 'Subgraph', text: 'subgraph Title\n    A\nend' },
		],
	},
	{
		id: 'sequence',
		name: 'Sequence',
		code: 'sequenceDiagram\n    participant A as Alice\n    participant B as Bob\n    A->>B: Hello\n    B-->>A: Hi!',
		detect: /^sequenceDiagram\b/i,
		snippets: [
			{ label: 'Participant', text: 'participant X' },
			{ label: 'Message', text: 'A->>B: Message' },
			{ label: 'Reply', text: 'B-->>A: Reply' },
			{ label: 'Note', text: 'Note right of A: Note' },
			{ label: 'Loop', text: 'loop Every minute\n    A->>B: Ping\nend' },
		],
	},
	{
		id: 'class',
		name: 'Class',
		code: 'classDiagram\n    class Animal {\n        +String name\n        +move()\n    }\n    Animal <|-- Dog',
		detect: /^classDiagram\b/i,
		snippets: [
			{ label: 'Class', text: 'class Name {\n    +field\n    +method()\n}' },
			{ label: 'Inheritance', text: 'Parent <|-- Child' },
			{ label: 'Association', text: 'A --> B' },
		],
	},
	{
		id: 'state',
		name: 'State',
		code: 'stateDiagram-v2\n    [*] --> Idle\n    Idle --> Running: start\n    Running --> Idle: stop\n    Running --> [*]',
		detect: /^stateDiagram\b/i,
		snippets: [
			{ label: 'Transition', text: 'A --> B: event' },
			{ label: 'Start', text: '[*] --> A' },
			{ label: 'End', text: 'A --> [*]' },
		],
	},
	{
		id: 'er',
		name: 'Entity relationship',
		code: 'erDiagram\n    CUSTOMER ||--o{ ORDER : places\n    ORDER ||--|{ LINE_ITEM : contains',
		detect: /^erDiagram\b/i,
		snippets: [
			{ label: 'One to many', text: 'A ||--o{ B : has' },
			{ label: 'Entity', text: 'NAME {\n    string id\n}' },
		],
	},
	{
		id: 'gantt',
		name: 'Gantt',
		code: 'gantt\n    title Plan\n    dateFormat YYYY-MM-DD\n    section Work\n    Design :a1, 2026-01-01, 7d\n    Build  :after a1, 14d',
		detect: /^gantt\b/i,
		snippets: [
			{ label: 'Section', text: 'section Name' },
			{ label: 'Task', text: 'Task :t1, 2026-01-01, 5d' },
			{ label: 'Milestone', text: 'Release :milestone, 2026-02-01, 0d' },
		],
	},
	{
		id: 'pie',
		name: 'Pie',
		code: 'pie title Share\n    "A" : 40\n    "B" : 35\n    "C" : 25',
		detect: /^pie\b/i,
		snippets: [{ label: 'Slice', text: '"Label" : 10' }],
	},
	{
		id: 'mindmap',
		name: 'Mindmap',
		code: 'mindmap\n  root((Topic))\n    Idea A\n      Detail\n    Idea B',
		detect: /^mindmap\b/i,
		snippets: [{ label: 'Branch', text: 'Branch' }],
	},
	{
		id: 'timeline',
		name: 'Timeline',
		code: 'timeline\n    title History\n    2024 : Started\n    2025 : Grew\n    2026 : Today',
		detect: /^timeline\b/i,
		snippets: [{ label: 'Event', text: '2026 : Event' }],
	},
	{
		id: 'journey',
		name: 'User journey',
		code: 'journey\n    title Ordering a coffee\n    section Order\n      Choose a drink: 4: Me\n      Pay: 3: Me, Cashier\n    section Wait\n      Get the coffee: 5: Me, Barista',
		detect: /^journey\b/i,
		snippets: [
			{ label: 'Section', text: 'section Name' },
			{ label: 'Step', text: 'Step: 3: Me' },
		],
	},
	{
		id: 'gitgraph',
		name: 'Git graph',
		code: 'gitGraph\n    commit\n    branch feature\n    checkout feature\n    commit\n    checkout main\n    merge feature',
		detect: /^gitGraph\b/,
		snippets: [
			{ label: 'Commit', text: 'commit' },
			{ label: 'Branch', text: 'branch name\ncheckout name' },
			{ label: 'Merge', text: 'checkout main\nmerge name' },
		],
	},
	{
		id: 'quadrant',
		name: 'Quadrant chart',
		code: 'quadrantChart\n    title Effort and impact\n    x-axis Low effort --> High effort\n    y-axis Low impact --> High impact\n    quadrant-1 Plan\n    quadrant-2 Do first\n    quadrant-3 Skip\n    quadrant-4 Delegate\n    Idea A: [0.3, 0.8]\n    Idea B: [0.7, 0.4]',
		detect: /^quadrantChart\b/,
		snippets: [{ label: 'Point', text: 'Item: [0.5, 0.5]' }],
	},
];

export function detectTemplate(code: string): DiagramTemplate | null {
	const lines = code.split('\n').map((line) => line.trim());
	// Skip a leading config block (--- ... ---) and comments.
	let index = 0;
	if (lines[0] === '---') {
		const end = lines.indexOf('---', 1);
		index = end === -1 ? lines.length : end + 1;
	}
	const firstLine = lines.slice(index).find((line) => line.length > 0 && !line.startsWith('%%'));
	if (!firstLine) return null;
	return TEMPLATES.find((template) => template.detect.test(firstLine)) ?? null;
}
