// The drills' tallies (PRODUCT.md → Drills): answered and right, per kind, under one key. Kept
// apart from case progress so a drill can never move a case score. Pure over a KV, like notes.ts;
// export, import and Start over cover the key in progress/store.ts.
import { backup, type KV } from '#lib/attempt/store.ts';
import { KEYS } from '#lib/progress/types.ts';
import type { DrillKind } from './types.ts';

export interface DrillTally {
	/** Questions checked. */
	attempts: number;
	/** Of those, inside full credit ("Close" isn't counted as right). */
	right: number;
	/** When one was last answered, ISO. */
	lastAt: string;
}
/** By kind. Open-ended, so tallies of a kind a later build drops still export. */
export type DrillLog = Record<string, DrillTally>;
export interface DrillsFile {
	version: 1;
	kinds: DrillLog;
}

export const drillsFile = (kinds: DrillLog): DrillsFile => ({ version: 1, kinds });

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const KIND = /^[a-z][a-z-]{0,39}$/;

/** `lossy` when a tally had to be dropped. */
export function cleanDrills(v: unknown): { log: DrillLog; lossy: boolean } {
	const log: DrillLog = {};
	if (!isObj(v) || v.version !== 1 || !isObj(v.kinds)) return { log, lossy: true };
	let lossy = false;
	for (const [kind, t] of Object.entries(v.kinds)) {
		if (
			!KIND.test(kind) ||
			!isObj(t) ||
			!isCount(t.attempts) ||
			!isCount(t.right) ||
			t.right > t.attempts ||
			typeof t.lastAt !== 'string' ||
			Number.isNaN(Date.parse(t.lastAt))
		) {
			lossy = true;
			continue;
		}
		log[kind] = { attempts: t.attempts, right: t.right, lastAt: t.lastAt };
	}
	return { log, lossy };
}

/** The saved tallies. Unreadable parts are backed up before the next write replaces them. */
export function readDrills(kv: KV): { log: DrillLog; raw: string | null; lossy: boolean } {
	const raw = kv.getItem(KEYS.drills);
	if (raw === null) return { log: {}, raw, lossy: false };
	let x: unknown;
	try {
		x = JSON.parse(raw);
	} catch {
		x = undefined;
	}
	return { ...cleanDrills(x), raw };
}

/**
 * Counts one checked answer. Reads storage afresh, so two open tabs don't undo each other.
 * May throw (storage full or blocked).
 */
export function recordDrill(kv: KV, kind: DrillKind, right: boolean, now: string): DrillLog {
	const { log, raw, lossy } = readDrills(kv);
	if (lossy && raw !== null) backup(kv, KEYS.drills, raw, now);
	const next = addAnswer(log, kind, right, now);
	kv.setItem(KEYS.drills, JSON.stringify(drillsFile(next)));
	return next;
}

export function addAnswer(log: DrillLog, kind: DrillKind, right: boolean, now: string): DrillLog {
	const t = log[kind];
	return { ...log, [kind]: { attempts: (t?.attempts ?? 0) + 1, right: (t?.right ?? 0) + (right ? 1 : 0), lastAt: now } };
}

/**
 * One kind's tallies merged on import: the one with more answers wins whole (ties keep `a`, this
 * browser). As with activity, the two may cover the same answers, so they can't be added.
 */
export function mergeDrill(a: DrillTally | undefined, b: DrillTally): DrillTally {
	if (!a) return b;
	const base = b.attempts > a.attempts ? b : a;
	return { ...base, lastAt: Date.parse(b.lastAt) > Date.parse(a.lastAt) ? b.lastAt : a.lastAt };
}
