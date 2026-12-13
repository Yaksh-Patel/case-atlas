// What the home and progress pages show from a snapshot (store.ts): totals and averages, score by
// part, by type and by industry, recent attempts, streaks and the activity calendar, and the home
// page's Continue / Start choice. Pure: no storage, no clock (callers pass `today`).
import type { CaseSummary, IndustryInfo, TypeInfo } from '#lib/cases/data.ts';
import { SHARES } from '#lib/scoring/score.ts';
import type { Score, Step } from './types.ts';
import type { ActivityLog, DayActivity, Snapshot } from './store.ts';

export type CaseLite = Pick<CaseSummary, 'slug' | 'id' | 'title' | 'type' | 'industry' | 'difficulty' | 'budget' | 'version'>;

/** A case counts as completed when its entry says so and carries a best score (what the list shows). */
const bestOf = (snap: Snapshot, slug: string): Score | undefined => {
	const p = snap.progress[slug];
	return p?.status === 'completed' ? p.best : undefined;
};

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/**
 * The unfinished attempt worth continuing for a case, if any: a saved attempt on the case's
 * current version (an older one is discarded when the case opens), or, for a case not yet
 * completed, a progress entry whose attempt is gone (restarted): back at the brief.
 */
function going(c: CaseLite, snap: Snapshot): { step: Step; cutsUsed: number; at: string } | null {
	const a = snap.attempts[c.slug];
	if (a && a.caseVersion === c.version)
		return { step: a.step, cutsUsed: Math.min(a.cuts.length, c.budget), at: a.updatedAt || a.startedAt };
	const p = snap.progress[c.slug];
	if (p && p.status === 'in-progress') return { step: 'brief', cutsUsed: 0, at: p.lastActiveAt };
	return null;
}

export interface PartShares {
	/** Average share (0–1) of each part's points, over completed cases' best scores; null with no data. */
	investigation: number | null;
	answers: number | null;
	synthesis: number | null;
}

export interface Overview {
	total: number;
	completed: number;
	/** Not completed, with an attempt under way (the list's "In progress"). */
	inProgress: number;
	averageBest: number | null;
	/** The honest number: each case's first completed score. */
	averageFirst: number | null;
	parts: PartShares;
	/** Anything stored at all: false on a first visit. */
	started: boolean;
}

export function overview(cases: readonly CaseLite[], snap: Snapshot): Overview {
	const bests: Score[] = [];
	const firsts: number[] = [];
	let inProgress = 0;
	for (const c of cases) {
		const best = bestOf(snap, c.slug);
		if (best) {
			bests.push(best);
			const first = snap.progress[c.slug].first;
			firsts.push((first ?? best).total);
		} else if (going(c, snap)) inProgress++;
	}
	const share = (s: Score, part: 'investigation' | 'answers' | 'synthesis') => {
		const shares = s.investigation === null ? SHARES.noCuts : SHARES.withCuts;
		const v = s[part];
		return v === null || !shares[part] ? null : Math.max(0, Math.min(1, v / shares[part]));
	};
	const avgPart = (part: 'investigation' | 'answers' | 'synthesis') =>
		mean(bests.map((s) => share(s, part)).filter((x): x is number => x !== null));
	return {
		total: cases.length,
		completed: bests.length,
		inProgress,
		averageBest: mean(bests.map((s) => s.total)),
		averageFirst: mean(firsts),
		parts: { investigation: avgPart('investigation'), answers: avgPart('answers'), synthesis: avgPart('synthesis') },
		started:
			Object.keys(snap.progress).length > 0 || Object.keys(snap.history).length > 0 || Object.keys(snap.attempts).length > 0
	};
}

export interface Group {
	key: string;
	label: string;
	total: number;
	done: number;
	averageBest: number | null;
}

function group(key: string, label: string, list: readonly CaseLite[], snap: Snapshot): Group {
	const bests = list.map((c) => bestOf(snap, c.slug)).filter((s): s is Score => !!s);
	return { key, label, total: list.length, done: bests.length, averageBest: mean(bests.map((s) => s.total)) };
}

/** One row per case type that has cases, in taxonomy order. */
export function byType(cases: readonly CaseLite[], snap: Snapshot, types: readonly TypeInfo[]): (Group & { skill: string })[] {
	return types
		.map((t) => ({ ...group(t.code, t.name, cases.filter((c) => c.type === t.code), snap), skill: t.skill }))
		.filter((g) => g.total > 0);
}

/** One row per industry that has cases, in taxonomy order. */
export function byIndustry(cases: readonly CaseLite[], snap: Snapshot, industries: readonly IndustryInfo[]): Group[] {
	return industries.map((i) => group(i.slug, i.name, cases.filter((c) => c.industry === i.slug), snap)).filter((g) => g.total > 0);
}

export interface RecentAttempt {
	case: CaseLite;
	completedAt: string;
	total: number;
}

/** Completed attempts across the site's cases, newest first. */
export function recentAttempts(cases: readonly CaseLite[], snap: Snapshot, limit = 10): RecentAttempt[] {
	return cases
		.flatMap((c) => (snap.history[c.slug] ?? []).map((h) => ({ case: c, completedAt: h.completedAt, total: h.score.total })))
		.sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt))
		.slice(0, limit);
}

export type NextUp<C extends CaseLite = CaseLite> =
	| { kind: 'continue'; case: C; step: Step; cutsUsed: number; at: string }
	/** `first`: nothing stored yet ("Start with"), else "Up next". */
	| { kind: 'start'; case: C; first: boolean }
	| { kind: 'done'; lowest: C; lowestScore: number; averageBest: number }
	| { kind: 'none' };

const RANK: Record<string, number> = { easy: 0, medium: 1, hard: 2 };

/**
 * Home's hero tile (PRODUCT.md → Home): the unfinished attempt touched most recently; else the
 * lowest-numbered case not completed at the easiest difficulty left; else All done with the
 * lowest best score to retry.
 */
export function nextUp<C extends CaseLite>(cases: readonly C[], snap: Snapshot): NextUp<C> {
	let cont: Extract<NextUp<C>, { kind: 'continue' }> | null = null;
	for (const c of cases) {
		const g = going(c, snap);
		if (g && (!cont || Date.parse(g.at) > Date.parse(cont.at))) cont = { kind: 'continue', case: c, ...g };
	}
	if (cont) return cont;
	const open = cases
		.filter((c) => !bestOf(snap, c.slug))
		.sort((a, b) => (RANK[a.difficulty] ?? 9) - (RANK[b.difficulty] ?? 9) || a.id.localeCompare(b.id));
	if (open.length) return { kind: 'start', case: open[0], first: !overview(cases, snap).started };
	if (!cases.length) return { kind: 'none' };
	let lowest = cases[0];
	for (const c of cases) if (bestOf(snap, c.slug)!.total < bestOf(snap, lowest.slug)!.total) lowest = c;
	const avg = overview(cases, snap).averageBest ?? 0;
	return { kind: 'done', lowest, lowestScore: bestOf(snap, lowest.slug)!.total, averageBest: avg };
}

// ───────────────────────── Days, streaks, the calendar (from SQL Atlas's stats.ts) ─────────────────────────
// Day keys are the browser's local date ("2026-12-13"); arithmetic on them is in UTC, which has
// no DST, so a 23- or 25-hour day is still one day.

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_DAY = 86_400_000;
const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** Midnight UTC of a day key (NaN when it isn't a real date). */
export function dayMs(key: string): number {
	const m = DAY_KEY.exec(key);
	if (!m) return NaN;
	const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
	const t = Date.UTC(y, mo - 1, d);
	const back = new Date(t);
	return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d ? t : NaN;
}
const keyOf = (t: number) => {
	const d = new Date(t);
	return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
export const addDays = (key: string, n: number) => keyOf(dayMs(key) + n * MS_DAY);
export const daysBetween = (a: string, b: string) => Math.round((dayMs(b) - dayMs(a)) / MS_DAY);
/** 0 = Monday … 6 = Sunday. */
export const weekday = (key: string) => (new Date(dayMs(key)).getUTCDay() + 6) % 7;

/** A day counts towards a streak when a case was started or completed on it. */
export const isActive = (d: DayActivity | undefined) => !!d && (d.completed > 0 || d.started > 0);

export interface Streaks {
	/** Consecutive active days up to today (today still counts until midnight, so an empty today
	 * doesn't break yesterday's streak). */
	current: number;
	longest: number;
}

export function streaks(log: ActivityLog, today: string): Streaks {
	const days = Object.keys(log)
		.filter((k) => isActive(log[k]) && !Number.isNaN(dayMs(k)))
		.sort();
	let longest = 0;
	let run = 0;
	let prev = '';
	for (const d of days) {
		run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1;
		longest = Math.max(longest, run);
		prev = d;
	}
	let day = isActive(log[today]) ? today : addDays(today, -1);
	let current = 0;
	while (isActive(log[day])) {
		current++;
		day = addDays(day, -1);
	}
	return { current, longest };
}

/**
 * Shade 0–4. A cell is tinted exactly when the day counts towards a streak: a day with only a
 * start is the lightest step, then one, two, three or more cases completed.
 */
export function activityLevel(d: DayActivity | undefined): 0 | 1 | 2 | 3 | 4 {
	if (!isActive(d)) return 0;
	const c = d!.completed;
	return c <= 0 ? 1 : c === 1 ? 2 : c === 2 ? 3 : 4;
}

export interface CalendarDay {
	day: string;
	activity: DayActivity;
	level: 0 | 1 | 2 | 3 | 4;
}
export interface CalendarWeek {
	/** Monday first; null after today. */
	days: (CalendarDay | null)[];
	/** Short month name on the first week that starts in a new month. */
	month?: string;
}
export interface Calendar {
	weeks: CalendarWeek[];
	activeDays: number;
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const monthOf = (key: string) => Number(key.slice(5, 7)) - 1;

/** `weeks` columns ending with the week that holds `today`, Monday first. */
export function calendar(log: ActivityLog, today: string, weeks = 53): Calendar {
	const first = addDays(today, -weekday(today) - (weeks - 1) * 7);
	const out: CalendarWeek[] = [];
	let activeDays = 0;
	for (let w = 0; w < weeks; w++) {
		const monday = addDays(first, w * 7);
		const days: (CalendarDay | null)[] = [];
		for (let i = 0; i < 7; i++) {
			const day = addDays(monday, i);
			if (daysBetween(today, day) > 0) {
				days.push(null);
				continue;
			}
			const activity = log[day] ?? { completed: 0, started: 0 };
			if (isActive(activity)) activeDays++;
			days.push({ day, activity, level: activityLevel(activity) });
		}
		const week: CalendarWeek = { days };
		if (w === 0 || monthOf(monday) !== monthOf(addDays(monday, -7))) week.month = MONTHS[monthOf(monday)];
		out.push(week);
	}
	// The first column's label is dropped when the next one is too close to fit beside it.
	const next = out.findIndex((wk, i) => i > 0 && wk.month);
	if (next !== -1 && next < 3) delete out[0].month;
	return { weeks: out, activeDays };
}

/** "Thu 4 Dec", with the year when it isn't `today`'s year. */
export function dayLabel(key: string, today: string): string {
	const d = new Date(dayMs(key));
	const base = `${WEEKDAYS[weekday(key)]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
	return key.slice(0, 4) === today.slice(0, 4) ? base : `${base} ${d.getUTCFullYear()}`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A cell's tooltip: "2 completed, 1 started · Thu 4 Dec". */
export function dayTip(c: CalendarDay, today: string): string {
	const a = c.activity;
	const parts = isActive(a)
		? [a.completed && `${a.completed} completed`, a.started && `${a.started} started`].filter(Boolean)
		: ['Nothing'];
	return `${parts.join(', ')} · ${dayLabel(c.day, today)}`;
}

/** What screen readers hear for the whole grid. */
export function activitySummary(cal: Calendar, s: Streaks): string {
	if (!cal.activeDays && !s.longest) return 'No cases started or completed in the last year yet.';
	return `Active on ${plural(cal.activeDays, 'day')} in the last year; current streak ${plural(s.current, 'day')}, longest ${s.longest}.`;
}
