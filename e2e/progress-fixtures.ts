// Seeded progress for the home and progress specs. Until the Answer and Review steps can finish
// a case in the browser, completions are written here by the same code the workspace runs
// (markActive, saveAttempt, scoreParts, completeAttempt) over an in-memory storage, then copied
// into the page's localStorage before any page script runs. Only case 0001 exists, so every
// fixture uses it; dates are relative to now so the calendar and streaks have something to show.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { markActive, newAttempt, openCut, commitAttempt, saveAttempt, type KV } from '../src/lib/attempt/store.ts';
import { completeAttempt } from '../src/lib/progress/complete.ts';
import { scoreParts, toScore } from '../src/lib/scoring/score.ts';
import type { Attempt } from '../src/lib/progress/types.ts';

export const SLUG = 'checkout-conversion-drop';
const CASE = JSON.parse(readFileSync(new URL(`../generated/cases/${SLUG}.json`, import.meta.url), 'utf8'));

function memory(): KV & { m: Map<string, string> } {
	const m = new Map<string, string>();
	return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

/** Midday `daysAgo` days back, local time, so the day is the same in any timezone offset. */
function day(daysAgo: number, hour = 12): Date {
	const d = new Date();
	d.setHours(hour, 0, 0, 0);
	d.setDate(d.getDate() - daysAgo);
	return d;
}
const iso = (d: Date, minutes = 0) => new Date(d.getTime() + minutes * 60_000).toISOString();

/** Starts an attempt and opens `cuts`, as the workspace does. */
function startAttempt(kv: KV, when: Date, cuts: string[]): Attempt {
	let a = newAttempt(CASE.version, iso(when));
	saveAttempt(kv, SLUG, a);
	markActive(kv, SLUG, CASE.version, iso(when));
	cuts.forEach((id, i) => {
		a = openCut(a, id, CASE.budget, iso(when, i + 1))!;
		saveAttempt(kv, SLUG, a);
		markActive(kv, SLUG, CASE.version, iso(when, i + 1));
	});
	return a;
}

/** A whole attempt: cuts, answers at the given credit, the rubric marked at `mark`. */
function playCase(kv: KV, when: Date, cuts: string[], credit: number, mark: 0 | 0.5 | 1) {
	let a = startAttempt(kv, when, cuts);
	a = commitAttempt(a, iso(when, 5))!;
	saveAttempt(kv, SLUG, a);
	markActive(kv, SLUG, CASE.version, iso(when, 5));
	const at = iso(when, 12);
	const answers = Object.fromEntries(CASE.questions.map((q: { id: string }) => [q.id, { value: 0, credit, at }]));
	const rubric = Object.fromEntries(CASE.synthesis.rubric.map((r: { id: string }) => [r.id, mark]));
	a = { ...a, answers, rubric, summary: 'Mix shifted to the app; the Android build broke the payment step.', revealedAt: at };
	completeAttempt(kv, SLUG, a, toScore(scoreParts(CASE, a), at));
}

export type Seed = Record<string, string>;

/** An attempt under way: Investigate, two cuts open. */
export function inProgressSeed(): Seed {
	const kv = memory();
	startAttempt(kv, day(0, 9), ['platform', 'funnel']);
	return Object.fromEntries(kv.m);
}

/** Case 0001 completed five times over the last weeks (the last three days in a row), and one
 * attempt started and restarted (a started-only day). History keeps the newest five. */
export function completedSeed(): Seed {
	const kv = memory();
	playCase(kv, day(40), ['supply', 'demand'], 0.5, 0.5);
	playCase(kv, day(9), ['platform', 'tiers'], 0.5, 0.5);
	startAttempt(kv, day(5), ['platform']);
	kv.removeItem(`case-atlas:v1:attempt:${SLUG}`);
	playCase(kv, day(2), ['platform', 'funnel', 'gateway'], 1, 0.5);
	playCase(kv, day(1), ['platform', 'funnel', 'gateway', 'buyers'], 1, 1);
	playCase(kv, day(0, 10), ['buyers', 'supply'], 0.5, 0);
	return Object.fromEntries(kv.m);
}

/** Writes `seed` into localStorage before the first page script, once per tab (so a reload
 * after Start over or an import doesn't put it back). */
export async function seed(page: Page, entries: Seed) {
	await page.addInitScript((entries) => {
		if (sessionStorage.getItem('e2e-seeded')) return;
		sessionStorage.setItem('e2e-seeded', '1');
		for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v);
	}, entries);
}
