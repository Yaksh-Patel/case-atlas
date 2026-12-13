import { describe, expect, it } from 'vitest';
import { scoreParts, tier, rubricComplete } from './score.ts';
import { completeAttempt, foldScore, localDay } from '#lib/progress/complete.ts';
import { KEYS, type Attempt } from '#lib/progress/types.ts';

const c = {
	cuts: [
		{ id: 'a', evidence: { h1: 2, h2: 0 } },
		{ id: 'b', evidence: { h1: 1, h2: 1 } },
		{ id: 'c', evidence: { h2: 2 } }
	],
	hypotheses: [
		{ id: 'h1', weight: 3 },
		{ id: 'h2', weight: 1 }
	],
	bestInformation: 4,
	questions: [
		{ id: 'q1', points: 10 },
		{ id: 'q2', points: 30 }
	],
	synthesis: { rubric: [{ id: 'r1', weight: 6 }, { id: 'r2', weight: 4 }] }
} as never;

const attempt = (over: Partial<Attempt> = {}): Attempt => ({
	version: 1,
	caseVersion: 1,
	startedAt: '2026-12-13T09:00:00.000Z',
	updatedAt: '2026-12-13T09:00:00.000Z',
	step: 'review',
	cuts: [],
	answers: {},
	drafts: {},
	optionOrder: {},
	rubric: {},
	...over
});

describe('scoreParts', () => {
	it('perfect attempt scores 100', () => {
		const p = scoreParts(c, attempt({ cuts: ['a', 'c'], answers: { q1: { value: 1, credit: 1, at: '' }, q2: { value: 1, credit: 1, at: '' } }, rubric: { r1: 1, r2: 1 } }));
		expect(p).toMatchObject({ investigation: 20, answers: 50, synthesis: 30, total: 100, synthesisOpen: 0 });
	});
	it('weights answers by points and synthesis by rubric weight; rounds the total once, half up', () => {
		// investigation: cut b only → h1 0.5×3 + h2 0.5×1 = 2 of 4 → 10
		// answers: q2 half credit → 15 of 40 points → 18.75
		// synthesis: r1 partly → 3 of 10 → 9; r2 open → 12 still possible
		const p = scoreParts(c, attempt({ cuts: ['b'], answers: { q2: { value: 1, credit: 0.5, at: '' } }, rubric: { r1: 0.5 } }));
		expect(p.investigation).toBe(10);
		expect(p.answers).toBeCloseTo(18.75);
		expect(p.synthesis).toBeCloseTo(9);
		expect(p.synthesisOpen).toBeCloseTo(12);
		expect(p.total).toBe(38); // 37.75 → 38
	});
	it('a case without cuts uses the 65 / 35 split and no investigation part', () => {
		const p = scoreParts({ ...(c as object), cuts: [] } as never, attempt({ answers: { q1: { value: 1, credit: 1, at: '' }, q2: { value: 1, credit: 1, at: '' } }, rubric: { r1: 1, r2: 0 } }));
		expect(p.investigation).toBeNull();
		expect(p.answers).toBe(65);
		expect(p.synthesis).toBeCloseTo(21);
		expect(p.total).toBe(86);
	});
	it('tiers and rubric completion', () => {
		expect([tier(85), tier(84), tier(65), tier(64)]).toEqual(['Sharp', 'Solid', 'Solid', 'Another pass']);
		expect(rubricComplete(c, { rubric: { r1: 0 } })).toBe(false);
		expect(rubricComplete(c, { rubric: { r1: 0, r2: 0.5 } })).toBe(true);
	});
});

function memoryKV() {
	const m = new Map<string, string>();
	return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}
const score = (total: number, at: string) => ({ total, investigation: 10, answers: 30, synthesis: total - 40, at });

describe('completeAttempt', () => {
	it('keeps the first, the best and the latest; trims history to 5; counts the day; removes the attempt', () => {
		const kv = memoryKV();
		kv.setItem(KEYS.attempt('x'), '{}');
		const totals = [70, 90, 60, 75, 80, 65];
		totals.forEach((t, i) => completeAttempt(kv, 'x', attempt(), score(t, `2026-12-13T1${i}:00:00.000Z`)));
		const p = JSON.parse(kv.getItem(KEYS.progress)!).cases.x;
		expect(p.first.total).toBe(70);
		expect(p.best.total).toBe(90);
		expect(p.latest.total).toBe(65);
		expect(p.completions).toBe(6);
		expect(p.status).toBe('completed');
		const h = JSON.parse(kv.getItem(KEYS.history('x'))!);
		expect(h.map((x: { score: { total: number } }) => x.score.total)).toEqual([65, 80, 75, 60, 90]);
		expect(kv.getItem(KEYS.attempt('x'))).toBeNull();
		const act = JSON.parse(kv.getItem(KEYS.activity)!);
		expect(Object.values(act).reduce((s: number, d) => s + (d as { completed: number }).completed, 0)).toBe(6);
	});
	it('a newer case version starts first and best afresh', () => {
		const prev = foldScore(undefined, 1, score(95, '2026-12-01T10:00:00.000Z'), '2026-12-01T09:00:00.000Z');
		const next = foldScore(prev, 2, score(60, '2026-12-13T10:00:00.000Z'), '2026-12-13T09:00:00.000Z');
		expect(next).toMatchObject({ caseVersion: 2, completions: 1, first: { total: 60 }, best: { total: 60 } });
	});
	it('survives a garbled progress file', () => {
		const kv = memoryKV();
		kv.setItem(KEYS.progress, '{not json');
		completeAttempt(kv, 'x', attempt(), score(70, '2026-12-13T10:00:00.000Z'));
		expect(JSON.parse(kv.getItem(KEYS.progress)!).cases.x.best.total).toBe(70);
	});
	it('localDay uses the local calendar', () => {
		expect(localDay('2026-12-13T12:00:00.000Z')).toMatch(/^2026-12-1[234]$/);
	});
});
