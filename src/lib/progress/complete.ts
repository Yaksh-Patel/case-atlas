// Recording a completed attempt (PRODUCT.md → Retry and reset rules, What is saved): the
// progress entry's first / best / latest, the case's history (newest first, at most 5), the day's
// activity, and the attempt key removed. Pure over a KV so it is unit-tested in node; the
// workspace calls it when the last rubric item is marked (chunk 6), the progress pages read
// what it wrote (chunk 8).
import type { KV } from '#lib/attempt/store.ts';
import { KEYS, type Attempt, type CaseProgress, type CompletedAttempt, type ProgressFile, type Score } from './types.ts';

export const HISTORY_MAX = 5;

/** Local calendar day, "2026-12-13", for the activity map. */
export function localDay(iso: string): string {
	const d = new Date(iso);
	const p = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function readJson<T>(kv: KV, key: string, ok: (x: unknown) => x is T, fallback: T): T {
	try {
		const raw = kv.getItem(key);
		if (raw === null) return fallback;
		const x: unknown = JSON.parse(raw);
		if (ok(x)) return x;
		kv.setItem(KEYS.backup(`${new Date().toISOString()}:${key}`), raw);
	} catch {
		// unreadable: start fresh (the backup above keeps the text when it parsed but was the wrong shape)
	}
	return fallback;
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isProgress = (x: unknown): x is ProgressFile => isObj(x) && x.version === 1 && isObj(x.cases);
const isHistory = (x: unknown): x is CompletedAttempt[] => Array.isArray(x);
type Activity = Record<string, { completed: number; started: number }>;
const isActivity = (x: unknown): x is Activity => isObj(x);

export function readHistory(kv: KV, slug: string): CompletedAttempt[] {
	return readJson(kv, KEYS.history(slug), isHistory, []);
}

/** Folds one score into a progress entry: the earliest first, the highest best, the newest latest. */
export function foldScore(prev: CaseProgress | undefined, caseVersion: number, score: Score, startedAt: string): CaseProgress {
	const sameVersion = prev?.caseVersion === caseVersion;
	const best = sameVersion && prev?.best && prev.best.total >= score.total ? prev.best : score;
	return {
		status: 'completed',
		caseVersion,
		first: sameVersion && prev?.first ? prev.first : score,
		best,
		latest: score,
		completions: (sameVersion ? (prev?.completions ?? 0) : 0) + 1,
		startedAt: prev?.startedAt ?? startedAt,
		lastActiveAt: score.at
	};
}

/**
 * Records the attempt as completed and returns the stored record. A result on a newer case
 * version starts first/best afresh (older results are "earlier version", PRODUCT.md).
 */
export function completeAttempt(kv: KV, slug: string, attempt: Attempt, score: Score): CompletedAttempt {
	const done: CompletedAttempt = { ...attempt, step: 'review', updatedAt: score.at, completedAt: score.at, score };

	const file = readJson(kv, KEYS.progress, isProgress, { version: 1, cases: {} } as ProgressFile);
	file.cases[slug] = foldScore(file.cases[slug], attempt.caseVersion, score, attempt.startedAt);
	kv.setItem(KEYS.progress, JSON.stringify(file));

	const history = [done, ...readHistory(kv, slug).filter((h) => h.completedAt !== done.completedAt)].slice(0, HISTORY_MAX);
	kv.setItem(KEYS.history(slug), JSON.stringify(history));

	const activity = readJson(kv, KEYS.activity, isActivity, {} as Activity);
	const day = localDay(score.at);
	const today = activity[day] ?? { completed: 0, started: 0 };
	activity[day] = { ...today, completed: today.completed + 1 };
	kv.setItem(KEYS.activity, JSON.stringify(activity));

	kv.removeItem(KEYS.attempt(slug));
	return done;
}
