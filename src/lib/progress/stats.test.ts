import { describe, expect, it } from 'vitest';
import { newAttempt } from '#lib/attempt/store.ts';
import type { TypeInfo } from '#lib/cases/data.ts';
import {
	activityLevel,
	activitySummary,
	byIndustry,
	byType,
	calendar,
	dayTip,
	nextUp,
	overview,
	recentAttempts,
	streaks,
	type CaseLite
} from './stats.ts';
import { emptySnapshot, type Snapshot } from './store.ts';
import type { CaseProgress, CompletedAttempt, Score } from './types.ts';

const at = (day: number) => `2026-12-${String(day).padStart(2, '0')}T10:00:00.000Z`;
const lite = (id: string, o: Partial<CaseLite> = {}): CaseLite => ({
	slug: `case-${id}`,
	id,
	title: `Case ${id}`,
	type: 'RCA',
	industry: 'ecommerce',
	difficulty: 'medium',
	budget: 4,
	version: 1,
	...o
});
const CASES = [
	lite('0001'),
	lite('0002', { difficulty: 'easy', type: 'EXP', industry: 'payments' }),
	lite('0003', { difficulty: 'easy' }),
	lite('0004', { difficulty: 'hard', type: 'EXP' })
];
const score = (total: number, day: number, parts: Partial<Score> = {}): Score => ({
	total,
	investigation: 10,
	answers: 25,
	synthesis: 15,
	at: at(day),
	...parts
});
const done = (best: Score, first: Score = best): CaseProgress => ({
	status: 'completed',
	caseVersion: 1,
	first,
	best,
	latest: best,
	completions: 1,
	startedAt: first.at,
	lastActiveAt: best.at
});
const snap = (o: Partial<Snapshot>): Snapshot => ({ ...emptySnapshot(), ...o });
const TYPES: TypeInfo[] = [
	{ code: 'RCA', name: 'Metric diagnosis', skill: 'mix' },
	{ code: 'POL', name: 'Policy', skill: 'costs' },
	{ code: 'EXP', name: 'Experiments', skill: 'power' }
];

describe('overview', () => {
	it('is empty on a first visit', () => {
		expect(overview(CASES, emptySnapshot())).toEqual({
			total: 4,
			completed: 0,
			inProgress: 0,
			averageBest: null,
			averageFirst: null,
			parts: { investigation: null, answers: null, synthesis: null },
			started: false
		});
	});

	it('averages best and first scores and each part’s share', () => {
		const s = snap({
			progress: {
				'case-0001': done(score(80, 3, { investigation: 20, answers: 40, synthesis: 20 }), score(60, 1)),
				// No cuts: answers out of 65, synthesis out of 35, no investigation.
				'case-0002': done(score(70, 4, { investigation: null, answers: 32.5, synthesis: 35 })),
				'case-0003': { status: 'in-progress', caseVersion: 1, completions: 0, startedAt: at(5), lastActiveAt: at(5) },
				'retired-case': done(score(10, 1))
			}
		});
		const o = overview(CASES, s);
		expect(o).toMatchObject({ completed: 2, inProgress: 1, averageBest: 75, averageFirst: 65, started: true });
		expect(o.parts.investigation).toBe(1);
		expect(o.parts.answers).toBeCloseTo((0.8 + 0.5) / 2);
		expect(o.parts.synthesis).toBeCloseTo((20 / 30 + 1) / 2);
	});

	it('groups by type and industry, only those with cases', () => {
		const s = snap({ progress: { 'case-0001': done(score(80, 3)), 'case-0003': done(score(60, 3)) } });
		expect(byType(CASES, s, TYPES)).toEqual([
			{ key: 'RCA', label: 'Metric diagnosis', skill: 'mix', total: 2, done: 2, averageBest: 70 },
			{ key: 'EXP', label: 'Experiments', skill: 'power', total: 2, done: 0, averageBest: null }
		]);
		expect(byIndustry(CASES, s, [{ slug: 'payments', name: 'Payments' }, { slug: 'ads', name: 'Ads' }, { slug: 'ecommerce', name: 'E-commerce' }])).toEqual([
			{ key: 'payments', label: 'Payments', total: 1, done: 0, averageBest: null },
			{ key: 'ecommerce', label: 'E-commerce', total: 3, done: 2, averageBest: 70 }
		]);
	});

	it('lists recent completed attempts across cases, newest first, at most ten', () => {
		const h = (day: number, total: number) => ({ completedAt: at(day), score: score(total, day) }) as CompletedAttempt;
		const s = snap({
			history: {
				'case-0001': [h(9, 90), h(2, 50), h(1, 40)],
				'case-0002': [h(8, 70), h(7, 60), h(6, 55), h(5, 52), h(4, 51)],
				'case-0003': [h(3, 30), h(10, 99), h(11, 98)],
				'retired-case': [h(12, 1)]
			}
		});
		const r = recentAttempts(CASES, s);
		expect(r).toHaveLength(10);
		expect(r.map((x) => x.total)).toEqual([98, 99, 90, 70, 60, 55, 52, 51, 30, 50]);
		expect(r[0].case.slug).toBe('case-0003');
	});
});

describe('nextUp', () => {
	it('starts with the lowest-numbered easiest case on a first visit, then says Up next', () => {
		expect(nextUp(CASES, emptySnapshot())).toMatchObject({ kind: 'start', case: { id: '0002' }, first: true });
		const s = snap({ progress: { 'case-0002': done(score(70, 1)) } });
		expect(nextUp(CASES, s)).toMatchObject({ kind: 'start', case: { id: '0003' }, first: false });
	});

	it('continues the unfinished attempt touched most recently, with its step and cuts', () => {
		const a1 = { ...newAttempt(1, at(2)), cuts: ['x', 'y'], updatedAt: at(4) };
		const a2 = { ...newAttempt(1, at(3)), step: 'answer' as const, cuts: ['x'], updatedAt: at(3) };
		const s = snap({
			attempts: { 'case-0001': a1, 'case-0004': a2 },
			progress: { 'case-0003': { status: 'in-progress', caseVersion: 1, completions: 0, startedAt: at(1), lastActiveAt: at(1) } }
		});
		expect(nextUp(CASES, s)).toMatchObject({ kind: 'continue', case: { id: '0001' }, step: 'investigate', cutsUsed: 2 });
		// A retry of a completed case counts too.
		const retry = { ...newAttempt(1, at(9)), updatedAt: at(9) };
		expect(nextUp(CASES, { ...s, attempts: { ...s.attempts, 'case-0002': retry }, progress: { ...s.progress, 'case-0002': done(score(50, 1)) } })).toMatchObject({
			kind: 'continue',
			case: { id: '0002' }
		});
		// An attempt on an older case version is discarded when it opens, so it isn't offered;
		// an in-progress entry whose attempt was restarted is back at the brief.
		const old = { ...a1, caseVersion: 0 };
		expect(nextUp(CASES, { ...s, attempts: { 'case-0001': old } })).toMatchObject({ kind: 'continue', case: { id: '0003' }, step: 'brief', cutsUsed: 0 });
	});

	it('is All done with the lowest score to retry once every case is completed', () => {
		const s = snap({
			progress: Object.fromEntries(CASES.map((c, i) => [c.slug, done(score([80, 60, 90, 70][i], 1))]))
		});
		expect(nextUp(CASES, s)).toMatchObject({ kind: 'done', lowest: { id: '0002' }, lowestScore: 60, averageBest: 75 });
		expect(nextUp([], emptySnapshot())).toEqual({ kind: 'none' });
	});
});

describe('streaks and the calendar', () => {
	const today = '2026-12-13';
	const d = (completed: number, started = 0) => ({ completed, started });

	it('counts the current run up to today (or yesterday) and the longest run', () => {
		const log = { '2026-12-01': d(1), '2026-12-02': d(0, 1), '2026-12-03': d(2), '2026-12-11': d(1), '2026-12-12': d(0, 1) };
		expect(streaks(log, today)).toEqual({ current: 2, longest: 3 });
		expect(streaks({ ...log, '2026-12-13': d(1) }, today)).toEqual({ current: 3, longest: 3 });
		expect(streaks({ '2026-12-10': d(1) }, today)).toEqual({ current: 0, longest: 1 });
		// Across a month and a year end.
		expect(streaks({ '2025-12-31': d(1), '2026-01-01': d(1) }, '2026-01-01').current).toBe(2);
	});

	it('shades started-only days lightest, then by cases completed', () => {
		expect([d(0), d(0, 2), d(1), d(2, 5), d(3), d(9)].map(activityLevel)).toEqual([0, 1, 2, 3, 4, 4]);
	});

	it('draws 53 Monday-first weeks ending today', () => {
		const cal = calendar({ '2026-12-13': d(1, 1), '2025-01-01': d(4) }, today);
		expect(cal.weeks).toHaveLength(53);
		const last = cal.weeks.at(-1)!.days;
		// 2026-12-13 is a Sunday: the last column is full.
		expect(last.map((c) => c?.day)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
		expect(cal.activeDays).toBe(1);
		expect(cal.weeks[0].days[0]!.day).toBe('2025-12-08');
		const short = calendar({}, '2026-12-09', 18);
		expect(short.weeks).toHaveLength(18);
		expect(short.weeks.at(-1)!.days.filter((c) => c === null)).toHaveLength(4);
		expect(dayTip(last[6]!, today)).toBe('1 completed, 1 started · Sun 13 Dec');
		expect(dayTip({ day: '2025-12-08', activity: d(0), level: 0 }, today)).toBe('Nothing · Mon 8 Dec 2025');
		expect(activitySummary(cal, streaks({ '2026-12-13': d(1) }, today))).toBe('Active on 1 day in the last year; current streak 1 day, longest 1.');
	});
});
