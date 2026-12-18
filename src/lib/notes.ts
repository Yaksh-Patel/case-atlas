// A case's scratch notes (PRODUCT.md → What is saved): free text typed while reading and working
// the case. Never graded, never exported. They belong to the case, not the attempt, so Restart
// keeps them; Reset this case and Start over clear them (attempt/store.ts, progress/store.ts).
import type { KV } from '#lib/attempt/store.ts';
import { KEYS } from '#lib/progress/types.ts';

export const NOTES_MAX = 4000;

interface StoredNotes {
	version: 1;
	text: string;
	updatedAt: string;
}

/** The saved text, or '' when there is none or it can't be read. */
export function readNotes(kv: KV, slug: string): string {
	try {
		const x = JSON.parse(kv.getItem(KEYS.notes(slug)) ?? 'null') as Partial<StoredNotes> | null;
		return x && typeof x === 'object' && typeof x.text === 'string' ? x.text.slice(0, NOTES_MAX) : '';
	} catch {
		return '';
	}
}

/** Saves the text (cut to NOTES_MAX); blank text removes the key. May throw (storage full). */
export function writeNotes(kv: KV, slug: string, text: string, now: string): void {
	const t = text.slice(0, NOTES_MAX);
	if (!t.trim()) kv.removeItem(KEYS.notes(slug));
	else kv.setItem(KEYS.notes(slug), JSON.stringify({ version: 1, text: t, updatedAt: now } satisfies StoredNotes));
}
