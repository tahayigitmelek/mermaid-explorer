import { loadMermaid } from 'obsidian';

interface MermaidApi {
	parse(code: string): Promise<unknown>;
	render(id: string, code: string): Promise<{ svg: string }>;
}

export type RenderResult = { svg: SVGElement; error: null } | { svg: null; error: string };

let counter = 0;
// Mermaid cannot render two diagrams at the same time, so renders run one after another.
let queue: Promise<unknown> = Promise.resolve();

/** Render with Obsidian's own Mermaid, so the result looks exactly like the diagram in the note. */
export function renderDiagram(code: string): Promise<RenderResult> {
	const run = queue.then(() => renderNow(code));
	queue = run.catch(() => undefined);
	return run;
}

async function renderNow(code: string): Promise<RenderResult> {
	if (code.trim() === '') {
		return { svg: null, error: 'The diagram is empty.' };
	}

	const id = `mermaid-helper-${Date.now().toString(36)}-${counter++}`;
	try {
		const mermaid = (await loadMermaid()) as MermaidApi;
		await mermaid.parse(code);
		const { svg } = await mermaid.render(id, code);
		const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
		if (parsed.nodeName.toLowerCase() !== 'svg') {
			return { svg: null, error: 'Mermaid did not return a diagram.' };
		}
		return { svg: activeDocument.importNode(parsed, true) as unknown as SVGElement, error: null };
	} catch (error) {
		return { svg: null, error: describeError(error) };
	} finally {
		// On errors Mermaid can leave its temporary element in the page.
		activeDocument.getElementById(id)?.remove();
		activeDocument.getElementById(`d${id}`)?.remove();
	}
}

function describeError(error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	return message.replace(/^Error:\s*/, '').trim() || 'The diagram could not be rendered.';
}
