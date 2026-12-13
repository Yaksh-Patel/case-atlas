import { describe, expect, it } from 'vitest';
import { caseRecord, caseStatus, readProgress, readRecords, tier, type Store } from './status.ts';
import { KEYS } from './types.ts';

const T1 = '2026-12-01T10:00:00.000Z';
const T2 = '2026-12-05T10:00:00.000Z';
const T3 = '2026-12-09T10:00:00.000Z';

function store(entries: Record<string, unknown>): Store {
	const m = new Map(Object.entries(entries).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
	return { getItem: (k) => m.get(k) ?? null };
}

const score = (total: number) => ({ total, investigation: 15, answers: 40, synthesis: 20, at: T2 });
const attempt = (step: string, cuts: string[], extra: Record<string, unknown> = {}) => ({
	version: 1,
	caseVersion: 1,
	startedAt: T1,
	updatedAt: T3,
	step,
	cuts,
	answers: {},
	drafts: {},
	optionOrder: {},
	rubric: {},
	...extra
});
const progress = (cases: Record<string, unknown>) => ({ version: 1, cases });

describe('caseStatus', () => {
	it('is not started with nothing stored', () => {
		expect(caseStatus('a', 4, { store: store({}) })).toEqual({ kind: 'not-started' });
		expect(caseRecord('a', 4, { store: store({}) }).lastActiveAt).toBeNull();
	});

	it('is not started when storage is unavailable', () => {
		expect(caseStatus('a', 4, { store: null })).toEqual({ kind: 'not-started' });
		const throwing: Store = {
			getItem: () => {
				throw new Error('SecurityError');
			}
		};
		expect(caseStatus('a', 4, { store: throwing })).toEqual({ kind: 'not-started' });
	});

	it('shows an attempt in progress with its step and cuts', () => {
		const s = store({ [KEYS.attempt('a')]: attempt('investigate', ['c1', 'c2']) });
		expect(caseStatus('a', 4, { store: s })).toEqual({ kind: 'in-progress', step: 'investigate', cutsUsed: 2, budget: 4 });
		expect(caseRecord('a', 4, { store: s }).lastActiveAt).toBe(T3);
	});

	it('shows a completed case by its best score, even during a retry', () => {
		const s = store({
			[KEYS.progress]: progress({ a: { status: 'completed', caseVersion: 1, best: score(81), latest: score(70), completions: 2, startedAt: T1, lastActiveAt: T2 } }),
			[KEYS.attempt('a')]: attempt('answer', ['c1'])
		});
		const r = caseRecord('a', 4, { store: s });
		expect(r.status).toMatchObject({ kind: 'completed', best: { total: 81 } });
		// The retry is the latest activity.
		expect(r.lastActiveAt).toBe(T3);
	});

	it('treats progress without an attempt as started, back at the brief', () => {
		const s = store({ [KEYS.progress]: progress({ a: { status: 'in-progress', caseVersion: 1, completions: 0, startedAt: T1, lastActiveAt: T2 } }) });
		expect(caseStatus('a', 3, { store: s })).toEqual({ kind: 'in-progress', step: 'brief', cutsUsed: 0, budget: 3 });
	});

	it('ignores an attempt on an older case version', () => {
		const s = store({ [KEYS.attempt('a')]: attempt('answer', ['c1'], { caseVersion: 1 }) });
		expect(caseStatus('a', 4, { store: s, version: 2 })).toEqual({ kind: 'not-started' });
		expect(caseStatus('a', 4, { store: s, version: 1 }).kind).toBe('in-progress');
	});

	it('survives garbled data', () => {
		for (const bad of ['{not json', 'null', '[]', '42', '"x"', { cases: [] }, { cases: { a: 'x' } }, { cases: { a: { status: 'weird' } } }]) {
			expect(caseStatus('a', 4, { store: store({ [KEYS.progress]: bad }) })).toEqual({ kind: 'not-started' });
		}
		for (const bad of ['{', 'null', { step: 'nowhere' }, { cuts: ['x'] }]) {
			expect(caseStatus('a', 4, { store: store({ [KEYS.attempt('a')]: bad }) })).toEqual({ kind: 'not-started' });
		}
		// Completed without a usable best score falls back to "started".
		const noBest = store({ [KEYS.progress]: progress({ a: { status: 'completed', best: { total: 'high' } } }) });
		expect(caseStatus('a', 4, { store: noBest }).kind).toBe('in-progress');
		// Junk in an attempt's cuts is dropped, and cuts never exceed the budget.
		const junkCuts = store({ [KEYS.attempt('a')]: attempt('investigate', ['c1', 7, null, 'c2', 'c3', 'c4', 'c5'] as never) });
		expect(caseStatus('a', 4, { store: junkCuts })).toMatchObject({ cutsUsed: 4 });
	});

	it('clamps a stored score into 0–100', () => {
		const s = store({ [KEYS.progress]: progress({ a: { status: 'completed', best: score(140) } }) });
		expect(caseStatus('a', 4, { store: s })).toMatchObject({ best: { total: 100 } });
	});
});

describe('readProgress and readRecords', () => {
	it('keeps well-formed entries and drops the rest', () => {
		const s = store({
			[KEYS.progress]: progress({ good: { status: 'in-progress', startedAt: T1, lastActiveAt: T2 }, bad: { status: 1 } })
		});
		expect(Object.keys(readProgress(s))).toEqual(['good']);
	});

	it('reads every case in one go', () => {
		const s = store({
			[KEYS.progress]: progress({ b: { status: 'completed', best: score(90), lastActiveAt: T2 } }),
			[KEYS.attempt('c')]: attempt('brief', [])
		});
		const r = readRecords(
			[
				{ slug: 'a', budget: 4 },
				{ slug: 'b', budget: 4 },
				{ slug: 'c', budget: 3 }
			],
			s
		);
		expect(r.a.status.kind).toBe('not-started');
		expect(r.b.status.kind).toBe('completed');
		expect(r.c.status).toEqual({ kind: 'in-progress', step: 'brief', cutsUsed: 0, budget: 3 });
	});
});

describe('tier', () => {
	it('follows the scoring bands', () => {
		expect([100, 85, 84, 65, 64, 0].map(tier)).toEqual(['Sharp', 'Sharp', 'Solid', 'Solid', 'Another pass', 'Another pass']);
	});
});
