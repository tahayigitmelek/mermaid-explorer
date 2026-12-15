/** The editor's text and selection at one moment. */
export interface Snapshot {
	value: string;
	start: number;
	end: number;
}

/** Typing within this many milliseconds of the last keystroke is undone in one step. */
const TYPING_GROUP_MS = 1000;
const MAX_STEPS = 500;

/**
 * Undo and redo for the code editor. Text is changed with `setRangeText`, which the browser's own
 * undo history does not track, so the editor keeps its own.
 */
export class EditHistory {
	private steps: Snapshot[];
	private index = 0;
	/** When the top step was last extended by typing; null when it can't be extended. */
	private typingAt: number | null = null;

	constructor(initial: Snapshot) {
		this.steps = [initial];
	}

	/** Remember the editor after a change. `typing` merges it with the typing just before it. */
	record(snapshot: Snapshot, typing: boolean, now: number): void {
		const top = this.steps[this.index];
		if (top && top.value === snapshot.value) {
			this.steps[this.index] = snapshot;
			return;
		}
		this.steps.length = this.index + 1;
		if (typing && this.typingAt !== null && now - this.typingAt < TYPING_GROUP_MS && this.index > 0) {
			this.steps[this.index] = snapshot;
		} else {
			this.steps.push(snapshot);
			this.index++;
		}
		this.typingAt = typing ? now : null;
		if (this.steps.length > MAX_STEPS) {
			this.steps.shift();
			this.index--;
		}
	}

	undo(): Snapshot | null {
		if (this.index === 0) return null;
		this.typingAt = null;
		return this.steps[--this.index] ?? null;
	}

	redo(): Snapshot | null {
		if (this.index >= this.steps.length - 1) return null;
		this.typingAt = null;
		return this.steps[++this.index] ?? null;
	}
}
