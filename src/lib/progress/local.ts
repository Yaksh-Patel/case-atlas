// The home and progress pages' window onto localStorage: one read of the whole snapshot for the
// site's cases (plus any other case slugs found in storage, so an export or Start over still
// covers a case that left the site), and whether writes work at all.
import { canWrite, type KV } from '#lib/attempt/store.ts';
import { cases } from '#lib/cases/data.ts';
import { localDay } from './complete.ts';
import { readSnapshot, storedSlugs, type ReadResult } from './store.ts';

export function browserKV(): KV | null {
	try {
		return globalThis.localStorage ?? null;
	} catch {
		// Some privacy modes throw on the property itself.
		return null;
	}
}

export const caseSlugs = () => cases.map((c) => c.slug);

/** Every slug worth reading: the site's cases and any found in storage. */
export const allSlugs = (kv: KV | null) => [...new Set([...caseSlugs(), ...storedSlugs(kv)])];

export interface LocalProgress extends ReadResult {
	/** False when progress can't be saved (the "can't be saved in this browser" banner). */
	writable: boolean;
	/** The browser's local day, for streaks and the calendar. */
	today: string;
}

export function readLocal(kv: KV | null = browserKV()): LocalProgress {
	const now = new Date().toISOString();
	return { ...readSnapshot(kv, allSlugs(kv), now), writable: canWrite(kv), today: localDay(now) };
}
