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
	const done = toCompleted(attempt, score);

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

/** The record a completed attempt is stored as (also what the workspace keeps in memory when
 * storage is unavailable). */
export function toCompleted(attempt: Attempt, score: Score): CompletedAttempt {
	return { ...attempt, step: 'review', updatedAt: score.at, completedAt: score.at, score };
}

/**
 * A self-grade changed after completion (the rubric stays open on the Review just completed).
 * The stored record and the progress entry follow it; a completion's identity is its time, so
 * the revised score keeps the original `at`. Activity and completions don't count it again.
 * `first` and `latest` follow when they are this attempt; `best` is the higher of the revised
 * score and the best of the other stored completions (older ones beyond the last five are gone,
 * so a best that was another attempt stays unless this one beats it).
 */
export function reviseCompleted(kv: KV, slug: string, done: CompletedAttempt, rubric: Attempt['rubric'], score: Score): CompletedAttempt {
	const at = done.score.at;
	const revised: CompletedAttempt = { ...done, rubric, score: { ...score, at } };

	const history = readHistory(kv, slug);
	const i = history.findIndex((h) => h.completedAt === done.completedAt);
	const next = i >= 0 ? history.map((h, j) => (j === i ? revised : h)) : [revised, ...history].slice(0, HISTORY_MAX);
	kv.setItem(KEYS.history(slug), JSON.stringify(next));

	const file = readJson(kv, KEYS.progress, isProgress, { version: 1, cases: {} } as ProgressFile);
	const prev = file.cases[slug];
	if (prev && prev.caseVersion === done.caseVersion) {
		const s = revised.score;
		const others = next.filter((h) => h.completedAt !== done.completedAt && h.caseVersion === done.caseVersion).map((h) => h.score);
		let best = prev.best;
		if (!best || best.at === at) best = [s, ...others].reduce((b, x) => (x.total > b.total ? x : b));
		else if (s.total > best.total) best = s;
		file.cases[slug] = {
			...prev,
			first: prev.first?.at === at ? s : prev.first,
			latest: prev.latest?.at === at ? s : prev.latest,
			best
		};
		kv.setItem(KEYS.progress, JSON.stringify(file));
	}
	return revised;
}

/** The progress entry for one case, as completeAttempt wrote it (null when there is none). */
export function readCaseProgress(kv: KV, slug: string): CaseProgress | null {
	return readJson(kv, KEYS.progress, isProgress, { version: 1, cases: {} } as ProgressFile).cases[slug] ?? null;
}
