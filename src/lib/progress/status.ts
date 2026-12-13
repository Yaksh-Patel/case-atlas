// A case's status for the list and home (PRODUCT.md → Case list, What is saved). Read-only: the
// workspace writes attempts (chunk 5b) and the progress store writes progress (chunk 8). Stored
// data may be missing, from an older build or hand-edited, so every read here is defensive and
// nothing throws; anything unreadable counts as "not started" rather than breaking the list.
import { KEYS, STEPS, type Attempt, type CaseProgress, type CaseStatus, type Score, type Step } from './types.ts';

/** The part of Storage this module reads. Tests pass a Map-backed fake. */
export type Store = Pick<Storage, 'getItem'>;

/** What the list needs about one case: its status and when it was last worked on. */
export interface CaseRecord {
	status: CaseStatus;
	/** ISO time of the latest activity (progress or attempt), or null if never touched. */
	lastActiveAt: string | null;
}

export const NOT_STARTED: Readonly<CaseRecord> = { status: { kind: 'not-started' }, lastActiveAt: null };

/** localStorage, or null where it can't be reached (SSR, privacy modes that throw on access). */
function defaultStore(): Store | null {
	try {
		return globalThis.localStorage ?? null;
	} catch {
		return null;
	}
}

function readJson(store: Store | null, key: string): unknown {
	if (!store) return undefined;
	try {
		const raw = store.getItem(key);
		return raw ? JSON.parse(raw) : undefined;
	} catch {
		return undefined;
	}
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function asScore(v: unknown): Score | null {
	if (!isObject(v) || !isFiniteNumber(v.total)) return null;
	return {
		total: Math.max(0, Math.min(100, v.total)),
		investigation: isFiniteNumber(v.investigation) ? v.investigation : null,
		answers: isFiniteNumber(v.answers) ? v.answers : 0,
		synthesis: isFiniteNumber(v.synthesis) ? v.synthesis : 0,
		at: isTime(v.at) ? v.at : ''
	};
}

/** The progress file's per-case entries, minus any entry that isn't shaped like one. */
export function readProgress(store: Store | null = defaultStore()): Record<string, CaseProgress> {
	const file = readJson(store, KEYS.progress);
	if (!isObject(file) || !isObject(file.cases)) return {};
	const out: Record<string, CaseProgress> = {};
	for (const [slug, p] of Object.entries(file.cases)) {
		if (!isObject(p) || (p.status !== 'in-progress' && p.status !== 'completed')) continue;
		const first = asScore(p.first);
		const best = asScore(p.best);
		const latest = asScore(p.latest);
		out[slug] = {
			status: p.status,
			caseVersion: isFiniteNumber(p.caseVersion) ? p.caseVersion : 1,
			...(first && { first }),
			...(best && { best }),
			...(latest && { latest }),
			completions: isFiniteNumber(p.completions) ? p.completions : 0,
			startedAt: isTime(p.startedAt) ? p.startedAt : '',
			lastActiveAt: isTime(p.lastActiveAt) ? p.lastActiveAt : ''
		};
	}
	return out;
}

/** The fields of an attempt in progress the list uses, or null if there is none worth showing. */
function readAttempt(store: Store | null, slug: string): Pick<Attempt, 'step' | 'cuts' | 'caseVersion' | 'updatedAt'> | null {
	const a = readJson(store, KEYS.attempt(slug));
	if (!isObject(a) || !STEPS.includes(a.step as Step)) return null;
	return {
		step: a.step as Step,
		cuts: Array.isArray(a.cuts) ? a.cuts.filter((c): c is string => typeof c === 'string') : [],
		caseVersion: isFiniteNumber(a.caseVersion) ? a.caseVersion : 1,
		updatedAt: isTime(a.updatedAt) ? a.updatedAt : isTime(a.startedAt) ? a.startedAt : ''
	};
}

const later = (a: string, b: string) => (a > b ? a : b);

export interface RecordOptions {
	/** The case's current version: an unfinished attempt on an older one will be discarded when
	 * the case opens (PRODUCT.md → A case that changed), so the list doesn't show it either. */
	version?: number;
	store?: Store | null;
	/** Pass the progress file when reading many cases, so it's parsed once. */
	progress?: Record<string, CaseProgress>;
}

/**
 * One case's record. A completed case shows its best score even while a retry is under way
 * (the list and home show the best); otherwise an attempt in progress shows its step and cuts.
 */
export function caseRecord(slug: string, budget: number, opts: RecordOptions = {}): CaseRecord {
	try {
		const store = opts.store === undefined ? defaultStore() : opts.store;
		const p = (opts.progress ?? readProgress(store))[slug];
		let attempt = readAttempt(store, slug);
		if (attempt && opts.version !== undefined && attempt.caseVersion < opts.version) attempt = null;
		const lastActiveAt = later(p?.lastActiveAt ?? '', attempt?.updatedAt ?? '') || null;

		if (p?.status === 'completed' && p.best) return { status: { kind: 'completed', best: p.best }, lastActiveAt };
		if (attempt) {
			const used = Math.min(attempt.cuts.length, Math.max(0, budget));
			return { status: { kind: 'in-progress', step: attempt.step, cutsUsed: used, budget }, lastActiveAt };
		}
		// Progress says started but the attempt is gone (cleared, or discarded after a case update):
		// it's still a case they've opened, back at the brief.
		if (p) return { status: { kind: 'in-progress', step: 'brief', cutsUsed: 0, budget }, lastActiveAt };
		return NOT_STARTED;
	} catch {
		return NOT_STARTED;
	}
}

/** caseRecord's status alone. */
export function caseStatus(slug: string, budget: number, opts: RecordOptions = {}): CaseStatus {
	return caseRecord(slug, budget, opts).status;
}

/** Records for every case, keyed by slug, reading the progress file once. */
export function readRecords(
	cases: readonly { slug: string; budget: number; version?: number }[],
	store: Store | null = defaultStore()
): Record<string, CaseRecord> {
	const progress = readProgress(store);
	return Object.fromEntries(cases.map((c) => [c.slug, caseRecord(c.slug, c.budget, { version: c.version, store, progress })]));
}

export type Tier = 'Sharp' | 'Solid' | 'Another pass';

/** PRODUCT.md → Scoring: 85–100 Sharp · 65–84 Solid · under 65 Another pass. */
export function tier(total: number): Tier {
	return total >= 85 ? 'Sharp' : total >= 65 ? 'Solid' : 'Another pass';
}

export const STEP_LABEL: Record<Step, string> = {
	brief: 'Brief',
	investigate: 'Investigate',
	answer: 'Answer',
	review: 'Review'
};
