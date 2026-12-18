// The attempt in progress for one case (PRODUCT.md → What is saved, Retry and reset rules).
// Pure functions over a small storage interface, so the rules are unit-tested in node; the
// reactive session that the workspace uses (session.svelte.ts) is a thin layer over these.
import { localDay } from '#lib/progress/complete.ts';
import { KEYS, STEPS, type Attempt, type CaseProgress, type LockedAnswer, type ProgressFile, type Step } from '#lib/progress/types.ts';

/** The part of `Storage` the store needs. Every call may throw (private mode, blocked, full). */
export interface KV {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export type Loaded =
	| { status: 'none' }
	| { status: 'ok'; attempt: Attempt }
	/** Saved on an older version of the case: discarded, and the user is told. */
	| { status: 'outdated' }
	/** Unreadable: moved to a backup key (null if even that failed) and treated as none. */
	| { status: 'corrupt'; backupKey: string | null };

const stepIndex = (s: Step) => STEPS.indexOf(s);

/** A fresh attempt, created by Start investigating: it begins at step 2. */
export function newAttempt(caseVersion: number, now: string, step: Step = 'investigate'): Attempt {
	return {
		version: 1,
		caseVersion,
		startedAt: now,
		updatedAt: now,
		step,
		cuts: [],
		answers: {},
		drafts: {},
		optionOrder: {},
		rubric: {}
	};
}

const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/**
 * The stored value as an Attempt, or null when it isn't one. Lenient about the record fields a
 * later chunk adds (a missing `drafts` becomes `{}`), strict about the ones that decide what the
 * user sees (step, cuts, versions).
 */
export function parseAttempt(raw: string): Attempt | null {
	let x: unknown;
	try {
		x = JSON.parse(raw);
	} catch {
		return null;
	}
	if (!isRecord(x) || x.version !== 1) return null;
	if (typeof x.caseVersion !== 'number' || typeof x.startedAt !== 'string') return null;
	if (typeof x.step !== 'string' || !STEPS.includes(x.step as Step)) return null;
	if (!Array.isArray(x.cuts) || !x.cuts.every((c) => typeof c === 'string')) return null;
	const rec = (v: unknown) => (isRecord(v) ? v : {});
	return {
		...(x as unknown as Attempt),
		updatedAt: typeof x.updatedAt === 'string' ? x.updatedAt : x.startedAt,
		answers: rec(x.answers) as Attempt['answers'],
		drafts: rec(x.drafts),
		optionOrder: rec(x.optionOrder) as Attempt['optionOrder'],
		rubric: rec(x.rubric) as Attempt['rubric']
	};
}

/** Keeps unreadable text under a backup key instead of dropping it (PRODUCT.md → What is saved). */
export function backup(kv: KV, from: string, raw: string, now: string): string | null {
	const key = KEYS.backup(`${now}:${from.slice(from.lastIndexOf(':v1:') + 4)}`);
	try {
		kv.setItem(key, JSON.stringify({ version: 1, from, raw }));
		return key;
	} catch {
		return null;
	}
}

/**
 * Reads the saved attempt for a case. Throws only if storage itself throws on read (the caller
 * then runs in memory). An attempt on another version of the case is removed; one that names
 * cuts the case no longer has, or more than the budget, is trimmed to what is valid.
 */
export function loadAttempt(kv: KV, slug: string, c: { version: number; budget: number; cutIds: string[] }, now: string): Loaded {
	const key = KEYS.attempt(slug);
	const raw = kv.getItem(key);
	if (raw === null) return { status: 'none' };
	const a = parseAttempt(raw);
	if (!a) {
		const backupKey = backup(kv, key, raw, now);
		tryRemove(kv, key);
		return { status: 'corrupt', backupKey };
	}
	if (a.caseVersion !== c.version) {
		tryRemove(kv, key);
		return { status: 'outdated' };
	}
	const known = new Set(c.cutIds);
	const cuts = [...new Set(a.cuts)].filter((id) => known.has(id)).slice(0, c.budget);
	// Brief is never stored (the attempt starts at Start investigating).
	const step = a.step === 'brief' ? 'investigate' : a.step;
	return { status: 'ok', attempt: { ...a, cuts, step } };
}

function tryRemove(kv: KV, key: string) {
	try {
		kv.removeItem(key);
	} catch {
		// Nothing more to do: the next successful save overwrites it.
	}
}

export function saveAttempt(kv: KV, slug: string, a: Attempt): void {
	kv.setItem(KEYS.attempt(slug), JSON.stringify(a));
}

/** Whether writes work at all (Safari's old private mode, storage disabled, quota full). */
export function canWrite(kv: KV | null): boolean {
	if (!kv) return false;
	const probe = KEYS.attempt('__probe__');
	try {
		kv.setItem(probe, '1');
		kv.removeItem(probe);
		return true;
	} catch {
		return false;
	}
}

// ───────────────────────── Transitions (pure: a new Attempt, or null if not allowed) ─────────────────────────

export const tokensLeft = (a: Attempt | null, budget: number) => Math.max(0, budget - (a?.cuts.length ?? 0));

export function openCut(a: Attempt, cutId: string, budget: number, now: string): Attempt | null {
	if (a.committedAt || a.step !== 'investigate') return null;
	if (a.cuts.includes(cutId) || a.cuts.length >= budget) return null;
	return { ...a, cuts: [...a.cuts, cutId], updatedAt: now };
}

/** Commit to answers: needs one opened cut; afterwards no more cuts open. */
export function commitAttempt(a: Attempt, now: string): Attempt | null {
	if (a.committedAt || a.step !== 'investigate' || a.cuts.length === 0) return null;
	return { ...a, step: 'answer', committedAt: now, updatedAt: now };
}

// ── Answer and Review (chunk 6) ──

/** What may be shuffled, as session.svelte.ts gets it from questions/logic.ts `orderables`. */
export interface OrderSpec {
	id: string;
	ids: string[];
	avoid?: string[];
}

/**
 * Fills `optionOrder` for every choice / ranking question that has no valid stored order: a
 * stable shuffle seeded by the attempt's start time, so it is fixed for the attempt and a new
 * attempt gets a new one. Returns the same object when nothing changed (no needless write).
 */
export function withOrders(a: Attempt, specs: readonly OrderSpec[], shuffle: (ids: string[], seed: string, avoid?: string[]) => string[]): Attempt {
	let orders: Attempt['optionOrder'] | null = null;
	for (const s of specs) {
		const have = a.optionOrder[s.id];
		const ok = Array.isArray(have) && have.length === s.ids.length && new Set(have).size === s.ids.length && have.every((x) => s.ids.includes(x));
		if (ok) continue;
		orders ??= { ...a.optionOrder };
		orders[s.id] = shuffle(s.ids, `${a.startedAt}:${s.id}`, s.avoid);
	}
	return orders ? { ...a, optionOrder: orders } : a;
}

/** The first question (in case order) not yet locked, or null when all are. */
export const firstOpen = (a: Pick<Attempt, 'answers'>, questionIds: readonly string[]) => questionIds.find((id) => !a.answers[id]) ?? null;

export type LockedValue = LockedAnswer['value'];

/** Unlocked input for a question (typed text, a half-made ranking, a picked option). */
export function setDraft(a: Attempt, questionId: string, value: unknown): Attempt {
	if (a.answers[questionId]) return a;
	return { ...a, drafts: { ...a.drafts, [questionId]: value } };
}

/**
 * Locks one answer. Only the next open question, in order, at the Answer step; a locked answer
 * never changes. Its draft goes. Locking the last one moves the attempt to Review (PRODUCT.md:
 * the Answer step ends when the last checked question is locked; the dock then reads Review).
 */
export function lockAnswer(
	a: Attempt,
	questionId: string,
	questionIds: readonly string[],
	value: LockedValue,
	credit: number,
	now: string
): Attempt | null {
	if (a.step !== 'answer' || firstOpen(a, questionIds) !== questionId) return null;
	if (!Number.isFinite(credit) || credit < 0 || credit > 1) return null;
	const answers = { ...a.answers, [questionId]: { value, credit, at: now } };
	const drafts = { ...a.drafts };
	delete drafts[questionId];
	const done = questionIds.every((id) => answers[id]);
	return { ...a, answers, drafts, step: done ? 'review' : a.step, updatedAt: now };
}

export const SUMMARY_MAX = 2000;

/** The synthesis text: kept as typed (trimmed to the limit), only until the score is shown. */
export function setSummary(a: Attempt, text: string): Attempt | null {
	if (a.step !== 'review' || a.revealedAt) return null;
	return { ...a, summary: text.slice(0, SUMMARY_MAX) };
}

/** Show the score: once, at Review. */
export function revealScore(a: Attempt, now: string): Attempt | null {
	if (a.step !== 'review' || a.revealedAt) return null;
	return { ...a, revealedAt: now, updatedAt: now };
}

export const RUBRIC_VALUES = [1, 0.5, 0] as const;
export type Mark = (typeof RUBRIC_VALUES)[number];

/** One self-grade mark (Hit 1 · Partly 0.5 · Missed 0); marks can change until the case is left. */
export function markRubric<A extends Attempt>(a: A, itemId: string, value: Mark, now: string): A | null {
	if (a.step !== 'review' || !a.revealedAt || !RUBRIC_VALUES.includes(value)) return null;
	return { ...a, rubric: { ...a.rubric, [itemId]: value }, updatedAt: now };
}

/** The furthest step the user has reached (Brief before an attempt exists). */
export const currentStep = (a: Attempt | null): Step => a?.step ?? 'brief';

export const isReached = (a: Attempt | null, s: Step) => stepIndex(s) <= stepIndex(currentStep(a));

/** The step to show for a requested one: a step not reached yet falls back to the current. */
export function resolveView(requested: string | null | undefined, a: Attempt | null): Step {
	if (requested && STEPS.includes(requested as Step) && isReached(a, requested as Step)) return requested as Step;
	return currentStep(a);
}

/** `#investigate` → 'investigate'; `#cut-platform` → { cut: 'platform' }; anything else null. */
export function parseHash(hash: string): { step: Step } | { cut: string } | null {
	const h = hash.replace(/^#/, '');
	if (STEPS.includes(h as Step)) return { step: h as Step };
	if (h.startsWith('cut-') && h.length > 4) return { cut: h.slice(4) };
	return null;
}

// ───────────────────────── The progress file (minimal: chunk 8 owns the full store) ─────────────────────────

function readProgress(kv: KV, now: string): ProgressFile {
	const raw = kv.getItem(KEYS.progress);
	if (raw === null) return { version: 1, cases: {} };
	try {
		const x: unknown = JSON.parse(raw);
		if (isRecord(x) && x.version === 1 && isRecord(x.cases)) return x as unknown as ProgressFile;
	} catch {
		// fall through to the backup
	}
	backup(kv, KEYS.progress, raw, now);
	return { version: 1, cases: {} };
}

/**
 * Records that a case was started or touched, so the list can say "In progress". A completed
 * case keeps its status and scores (a retry is a new attempt, not a new case).
 *
 * Also counts a start in the day's activity (the progress calendar) when this is the first touch
 * of a new attempt: no entry yet, or the saved attempt began after the entry was last touched (a
 * retry, or a restart). The workspace saves the attempt just before calling this, so later calls
 * for the same attempt find `startedAt <= lastActiveAt` and don't count it again.
 */
export function markActive(kv: KV, slug: string, caseVersion: number, now: string): void {
	const file = readProgress(kv, now);
	const prev = file.cases[slug];
	const entry: CaseProgress = prev
		? { ...prev, lastActiveAt: now }
		: { status: 'in-progress', caseVersion, completions: 0, startedAt: now, lastActiveAt: now };
	file.cases[slug] = entry;
	kv.setItem(KEYS.progress, JSON.stringify(file));
	if (!prev || newAttemptSince(kv, slug, prev.lastActiveAt)) countStart(kv, now);
}

function newAttemptSince(kv: KV, slug: string, lastActiveAt: string): boolean {
	const raw = kv.getItem(KEYS.attempt(slug));
	const a = raw === null ? null : parseAttempt(raw);
	if (!a) return false;
	const started = Date.parse(a.startedAt);
	const last = Date.parse(lastActiveAt);
	return Number.isFinite(started) && (!Number.isFinite(last) || started > last);
}

/** Adds one to today's `started` count. An unreadable activity log is left for the progress
 * store to back up and repair; a missed count is better than a lost log. */
function countStart(kv: KV, now: string): void {
	const raw = kv.getItem(KEYS.activity);
	let log: Record<string, unknown> = {};
	if (raw !== null) {
		try {
			const x: unknown = JSON.parse(raw);
			if (!isRecord(x)) return;
			log = x;
		} catch {
			return;
		}
	}
	const day = localDay(now);
	const prev = isRecord(log[day]) ? (log[day] as Record<string, unknown>) : {};
	const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
	log[day] = { completed: n(prev.completed), started: n(prev.started) + 1 };
	kv.setItem(KEYS.activity, JSON.stringify(log));
}

/** Reset this case: its attempt, history, notes and progress entry go (PRODUCT.md → Retry and reset rules). */
export function clearCase(kv: KV, slug: string, now: string): void {
	kv.removeItem(KEYS.attempt(slug));
	kv.removeItem(KEYS.history(slug));
	kv.removeItem(KEYS.notes(slug));
	const file = readProgress(kv, now);
	if (file.cases[slug]) {
		delete file.cases[slug];
		kv.setItem(KEYS.progress, JSON.stringify(file));
	}
}

/** Whether anything at all has been started on this device (the first-case intro strip). */
export function anyProgress(kv: KV): boolean {
	try {
		const x: unknown = JSON.parse(kv.getItem(KEYS.progress) ?? 'null');
		return isRecord(x) && isRecord(x.cases) && Object.keys(x.cases).length > 0;
	} catch {
		return false;
	}
}
