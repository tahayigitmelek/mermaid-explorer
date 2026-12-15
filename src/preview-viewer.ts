import { setIcon } from 'obsidian';

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 8;
/** A fitted diagram is never blown up beyond this. */
const MAX_FIT_ZOOM = 1.5;
const PAD = 16;
/** Pointer movement (px) below which a press counts as a click. */
const CLICK_SLOP = 4;

/** Diagram preview that can be zoomed and moved; a click on the diagram is reported. */
export class PreviewViewer {
	readonly el: HTMLElement;
	private readonly stage: HTMLElement;
	private readonly zoomLabel: HTMLElement;
	private readonly resizeObserver: ResizeObserver;
	private svg: SVGElement | null = null;
	private size = { width: 0, height: 0 };
	private x = 0;
	private y = 0;
	private k = 1;
	/** The user zoomed or moved: keep their view on later renders and resizes. */
	private moved = false;
	private readonly pointers = new Map<number, { x: number; y: number }>();
	private press: { x: number; y: number; target: EventTarget | null; dragged: boolean } | null = null;
	private pinch: { distance: number; k: number } | null = null;

	constructor(parent: HTMLElement, private readonly onSelect: (target: Element) => void) {
		this.el = parent.createDiv({ cls: 'mermaid-helper-preview' });
		this.stage = this.el.createDiv({ cls: 'mermaid-helper-stage' });

		const controls = parent.createDiv({ cls: 'mermaid-helper-zoom' });
		const button = (icon: string, label: string, action: () => void) => {
			const b = controls.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': label, type: 'button' } });
			setIcon(b, icon);
			b.addEventListener('click', action);
		};
		button('minus', 'Zoom out', () => this.zoomAtCenter(1 / 1.25));
		this.zoomLabel = controls.createEl('button', { cls: 'mermaid-helper-zoom-label', attr: { 'aria-label': 'Actual size', type: 'button' } });
		this.zoomLabel.addEventListener('click', () => this.zoomAtCenter(1 / this.k));
		button('plus', 'Zoom in', () => this.zoomAtCenter(1.25));
		button('maximize', 'Fit to view', () => this.fit());

		this.el.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
		this.el.addEventListener('pointerdown', (event) => this.onPointerDown(event));
		this.el.addEventListener('pointermove', (event) => this.onPointerMove(event));
		this.el.addEventListener('pointerup', (event) => this.onPointerUp(event));
		this.el.addEventListener('pointercancel', (event) => this.onPointerUp(event, true));
		this.el.addEventListener('dblclick', (event) => this.zoomAt(2, event.clientX, event.clientY));

		this.resizeObserver = new ResizeObserver(() => {
			if (!this.moved) this.fit(false);
		});
		this.resizeObserver.observe(this.el);
	}

	/** Show a new rendering. The view stays where the user left it; otherwise the diagram is fitted. */
	setSvg(svg: SVGElement): void {
		this.stage.empty();
		this.stage.appendChild(svg);
		this.svg = svg;
		this.size = naturalSize(svg);
		svg.setAttribute('width', String(this.size.width));
		svg.setAttribute('height', String(this.size.height));
		this.el.removeClass('is-empty');
		if (this.moved) this.apply();
		else this.fit(false);
	}

	showPlaceholder(text: string): void {
		this.stage.empty();
		this.svg = null;
		this.el.addClass('is-empty');
		this.stage.createDiv({ cls: 'mermaid-helper-placeholder', text });
		this.x = 0;
		this.y = 0;
		this.k = 1;
		this.apply();
	}

	hasDiagram(): boolean {
		return this.svg !== null;
	}

	setStale(stale: boolean): void {
		this.el.toggleClass('is-stale', stale);
	}

	/** Fit the whole diagram in view. */
	fit(byUser = true): void {
		const vw = this.el.clientWidth, vh = this.el.clientHeight;
		if (!this.svg || vw === 0 || vh === 0 || this.size.width === 0) return;
		this.k = Math.min((vw - PAD * 2) / this.size.width, (vh - PAD * 2) / this.size.height, MAX_FIT_ZOOM);
		this.k = Math.max(this.k, MIN_ZOOM);
		this.x = (vw - this.size.width * this.k) / 2;
		this.y = (vh - this.size.height * this.k) / 2;
		if (byUser) this.moved = false;
		this.apply();
	}

	destroy(): void {
		this.resizeObserver.disconnect();
	}

	private zoomAtCenter(factor: number): void {
		const r = this.el.getBoundingClientRect();
		this.zoomAt(factor, r.left + r.width / 2, r.top + r.height / 2);
	}

	/** Zoom by a factor, keeping the point under (clientX, clientY) in place. */
	private zoomAt(factor: number, clientX: number, clientY: number): void {
		if (!this.svg) return;
		const r = this.el.getBoundingClientRect();
		const px = clientX - r.left, py = clientY - r.top;
		const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.k * factor));
		this.x = px - ((px - this.x) / this.k) * k;
		this.y = py - ((py - this.y) / this.k) * k;
		this.k = k;
		this.moved = true;
		this.apply();
	}

	private apply(): void {
		this.stage.style.setProperty('transform', `translate(${this.x}px, ${this.y}px) scale(${this.k})`);
		this.zoomLabel.setText(`${Math.round(this.k * 100)}%`);
	}

	private onWheel(event: WheelEvent): void {
		if (!this.svg) return;
		event.preventDefault();
		if (event.ctrlKey || event.metaKey) {
			// pinch on a trackpad arrives as a wheel event with ctrlKey
			this.zoomAt(Math.exp(-event.deltaY * 0.01), event.clientX, event.clientY);
		} else {
			this.x -= event.deltaX;
			this.y -= event.deltaY;
			this.moved = true;
			this.apply();
		}
	}

	private onPointerDown(event: PointerEvent): void {
		if (event.button !== 0 && event.pointerType === 'mouse') return;
		this.el.setPointerCapture(event.pointerId);
		this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
		if (this.pointers.size === 1) {
			this.press = { x: event.clientX, y: event.clientY, target: event.target, dragged: false };
		} else if (this.pointers.size === 2) {
			this.pinch = { distance: this.pointerDistance(), k: this.k };
			if (this.press) this.press.dragged = true;
		}
	}

	private onPointerMove(event: PointerEvent): void {
		const last = this.pointers.get(event.pointerId);
		if (!last) return;
		const dx = event.clientX - last.x, dy = event.clientY - last.y;
		this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

		if (this.pinch && this.pointers.size === 2) {
			const [a, b] = [...this.pointers.values()];
			if (!a || !b) return;
			const factor = (this.pinch.k * (this.pointerDistance() / this.pinch.distance)) / this.k;
			this.zoomAt(factor, (a.x + b.x) / 2, (a.y + b.y) / 2);
			return;
		}
		if (!this.press || !this.svg) return;
		if (!this.press.dragged && Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) < CLICK_SLOP) return;
		this.press.dragged = true;
		this.el.addClass('is-dragging');
		this.x += dx;
		this.y += dy;
		this.moved = true;
		this.apply();
	}

	private onPointerUp(event: PointerEvent, cancelled = false): void {
		this.pointers.delete(event.pointerId);
		if (this.pointers.size < 2) this.pinch = null;
		if (this.pointers.size > 0) return;
		this.el.removeClass('is-dragging');
		const press = this.press;
		this.press = null;
		if (!cancelled && press && !press.dragged && press.target instanceof Element && this.svg?.contains(press.target)) {
			this.onSelect(press.target);
		}
	}

	private pointerDistance(): number {
		const [a, b] = [...this.pointers.values()];
		return a && b ? Math.hypot(a.x - b.x, a.y - b.y) || 1 : 1;
	}
}

/** The diagram's own size, from its viewBox (Mermaid sets width to 100%). */
function naturalSize(svg: SVGElement): { width: number; height: number } {
	const box = svg.getAttribute('viewBox')?.split(/[\s,]+/).map(Number);
	if (box && box.length === 4 && (box[2] ?? 0) > 0 && (box[3] ?? 0) > 0) return { width: box[2] ?? 0, height: box[3] ?? 0 };
	const width = parseFloat(svg.getAttribute('width') ?? '') || 300;
	const height = parseFloat(svg.getAttribute('height') ?? '') || 150;
	return { width, height };
}
