import { describe, expect, it } from 'vitest';
import type { KV } from '#lib/attempt/store.ts';
import { KEYS } from '#lib/progress/types.ts';
import { NOTES_MAX, readNotes, writeNotes } from './notes.ts';

function memory() {
	const m = new Map<string, string>();
	const kv: KV & { m: Map<string, string> } = {
		m,
		getItem: (k) => m.get(k) ?? null,
		setItem: (k, v) => void m.set(k, v),
		removeItem: (k) => void m.delete(k)
	};
	return kv;
}

describe('notes', () => {
	it('round-trips under the case’s own key', () => {
		const kv = memory();
		writeNotes(kv, 'alpha', 'Android 7.4 build?\nopen gateway logs', '2026-12-18T10:00:00.000Z');
		expect(readNotes(kv, 'alpha')).toBe('Android 7.4 build?\nopen gateway logs');
		expect(readNotes(kv, 'beta')).toBe('');
		expect(JSON.parse(kv.m.get(KEYS.notes('alpha'))!)).toMatchObject({ version: 1, updatedAt: '2026-12-18T10:00:00.000Z' });
		expect(KEYS.notes('alpha')).toBe('case-atlas:v1:notes:alpha');
	});

	it('removes the key for blank text and caps the length', () => {
		const kv = memory();
		writeNotes(kv, 'alpha', 'x', 't');
		writeNotes(kv, 'alpha', '  \n ', 't');
		expect(kv.m.size).toBe(0);
		writeNotes(kv, 'alpha', 'y'.repeat(NOTES_MAX + 50), 't');
		expect(readNotes(kv, 'alpha')).toHaveLength(NOTES_MAX);
	});

	it('reads unreadable or foreign values as no notes', () => {
		const kv = memory();
		for (const raw of ['not json', '42', '{"text":7}', 'null']) {
			kv.setItem(KEYS.notes('alpha'), raw);
			expect(readNotes(kv, 'alpha')).toBe('');
		}
	});
});
