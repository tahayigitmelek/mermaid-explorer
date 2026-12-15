import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditHistory } from '../src/edit-history.ts';

const at = (value: string, cursor = value.length) => ({ value, start: cursor, end: cursor });

test('undo and redo step through recorded edits', () => {
	const h = new EditHistory(at('a'));
	h.record(at('ab'), false, 0);
	h.record(at('abc'), false, 5000);
	assert.deepEqual(h.undo(), at('ab'));
	assert.deepEqual(h.undo(), at('a'));
	assert.equal(h.undo(), null);
	assert.deepEqual(h.redo(), at('ab'));
	assert.deepEqual(h.redo(), at('abc'));
	assert.equal(h.redo(), null);
});

test('typing in quick succession is undone in one step', () => {
	const h = new EditHistory(at(''));
	h.record(at('f'), true, 0);
	h.record(at('fl'), true, 300);
	h.record(at('flo'), true, 600);
	assert.deepEqual(h.undo(), at(''));
});

test('a pause, or an edit that is not typing, starts a new step', () => {
	const h = new EditHistory(at(''));
	h.record(at('a'), true, 0);
	h.record(at('ab'), true, 5000);
	h.record(at('ab  '), false, 5100);
	h.record(at('ab  c'), true, 5200);
	assert.deepEqual(h.undo(), at('ab  '));
	assert.deepEqual(h.undo(), at('ab'));
	assert.deepEqual(h.undo(), at('a'));
});

test('a new edit after undo drops the redo steps', () => {
	const h = new EditHistory(at('a'));
	h.record(at('ab'), false, 0);
	h.undo();
	h.record(at('ax'), false, 10);
	assert.equal(h.redo(), null);
	assert.deepEqual(h.undo(), at('a'));
});

test('typing right after undo does not merge into the undone step', () => {
	const h = new EditHistory(at(''));
	h.record(at('a'), true, 0);
	h.record(at('a\n'), false, 100);
	h.undo();
	h.record(at('ab'), true, 200);
	assert.deepEqual(h.undo(), at('a'));
});

test('recording the same text again only updates the cursor', () => {
	const h = new EditHistory(at('a'));
	h.record(at('ab'), false, 0);
	h.record({ value: 'ab', start: 0, end: 0 }, false, 10);
	assert.deepEqual(h.undo(), at('a'));
});
