import { describe, expect, it } from 'vitest';
import data from '../../../generated/cases/checkout-conversion-drop.json';
import type { CaseJson } from '#lib/cases/data.ts';
import {
	band,
	fmtNumber,
	fmtPoints,
	isChoice,
	isNumeric,
	isRanking,
	keyWithUnit,
	lineDomain,
	movement,
	orderables,
	parseDraft,
	questionCredit,
	shuffleIds,
	toggleSign,
	validOrder,
	verdictKind,
	wrongSign,
	type NumericQ
} from './logic.ts';

const c = data as unknown as CaseJson;
const [q1, q2, q3, q4] = c.questions;

describe('question shapes', () => {
	it('tells the three types apart by their fields', () => {
		expect([q1, q2, q3, q4].map((q) => [isNumeric(q), isChoice(q), isRanking(q)])).toEqual([
			[true, false, false],
			[false, true, false],
			[true, false, false],
			[false, false, true]
		]);
	});
});

describe('questionCredit (case 0001)', () => {
	it('numeric: full inside the full band, half inside the half band, 0 outside or with the wrong sign', () => {
		// Points are placed from the key and its tolerance, so a regenerated case keeps the test.
		const key = q1 as NumericQ;
		const k = key.key as number;
		const t = key.tolerance;
		expect(questionCredit(key, Math.round(k))).toBe(1);
		expect(questionCredit(key, k + (t.full + t.half) / 2)).toBe(0.5);
		expect(questionCredit(key, k - t.half - 10)).toBe(0);
		expect(questionCredit(key, -k)).toBe(0);
		expect(questionCredit(key, 'x')).toBeNull();
		expect(questionCredit(key, Number.NaN)).toBeNull();
		// The key text, as the e2e run types it, lands inside the full band.
		expect(questionCredit(q3, parseDraft((q3 as NumericQ).keyText!.replace(/[^\d.,−-]/g, ''))!)).toBe(1);
	});
	it('choice: 1 for the correct option, 0 for a named mistake, null for an unknown id', () => {
		expect(questionCredit(q2, 'a')).toBe(1);
		expect(questionCredit(q2, 'b')).toBe(0);
		expect(questionCredit(q2, 'z')).toBeNull();
	});
	it('ranking: by discordant pairs; anything but a permutation of the items is not an answer', () => {
		expect(questionCredit(q4, ['hotfix', 'route', 'nothing', 'pause'])).toBe(1);
		// One adjacent swap of four: 1 − 2 × 1/6.
		expect(questionCredit(q4, ['route', 'hotfix', 'nothing', 'pause'])).toBeCloseTo(2 / 3);
		expect(questionCredit(q4, ['pause', 'nothing', 'route', 'hotfix'])).toBe(0);
		expect(questionCredit(q4, ['hotfix', 'route', 'nothing'])).toBeNull();
		expect(questionCredit(q4, ['hotfix', 'route', 'nothing', 'nothing'])).toBeNull();
		expect(questionCredit(q4, 'hotfix')).toBeNull();
	});
});

describe('verdicts and numeric feedback', () => {
	it('names the verdict from the credit', () => {
		expect([1, 0.5, 2 / 3, 0].map(verdictKind)).toEqual(['pass', 'partial', 'partial', 'fail']);
	});
	it('spots a wrong sign, and whether the size alone was right', () => {
		const q = q1 as NumericQ;
		const k = Math.round(q.key as number);
		expect(wrongSign(q, k)).toBeNull();
		expect(wrongSign(q, -k)).toEqual({ nearMiss: true });
		expect(wrongSign(q, 300)).toEqual({ nearMiss: false });
		expect(wrongSign(q, 0)).toBeNull();
	});
	it('bands follow the tolerance kind', () => {
		expect(band(-47, 5, 'abs')).toEqual([-52, -42]);
		expect(band(1000, 0.02, 'rel')).toEqual([980, 1020]);
		expect(band(-1000, 0.02, 'rel')).toEqual([-1020, -980]);
		expect(band(100, 2, 'factor')).toEqual([50, 200]);
	});
	it('the number line takes in the half band and a far-off answer', () => {
		const tol = { kind: 'abs' as const, full: 5, half: 8 };
		const [lo, hi] = lineDomain(-47, tol, -47);
		expect(lo).toBeLessThan(-55);
		expect(hi).toBeGreaterThan(-39);
		const [lo2] = lineDomain(-47, tol, -300);
		expect(lo2).toBeLessThan(-300);
		const [, hi2] = lineDomain(-47, tol, 120);
		expect(hi2).toBeGreaterThan(120);
	});
	it('parses drafts and flips their sign', () => {
		expect(parseDraft(' −47 ')).toBe(-47);
		expect(parseDraft('3,366')).toBe(3366);
		expect(parseDraft('12abc')).toBeNull();
		expect(parseDraft('')).toBeNull();
		expect(toggleSign('47')).toBe('−47');
		expect(toggleSign('−47')).toBe('47');
		expect(toggleSign('-47')).toBe('47');
		expect(toggleSign('')).toBe('−');
	});
});

describe('movement badges', () => {
	it('says how far each item must move to its key place (positive = up)', () => {
		expect(movement(['b', 'a', 'c', 'd'], ['a', 'b', 'c', 'd'])).toEqual({ b: -1, a: 1, c: 0, d: 0 });
		expect(movement(['d', 'c', 'b', 'a'], ['a', 'b', 'c', 'd'])).toEqual({ d: -3, c: -1, b: 1, a: 3 });
	});
	it('a tie-group item is in place anywhere inside the group', () => {
		expect(movement(['a', 'c', 'b', 'd'], ['a', 'b', 'c', 'd'], ['b', 'c'])).toEqual({ a: 0, c: 0, b: 0, d: 0 });
	});
});

describe('the once-per-attempt shuffle', () => {
	const ids = ['a', 'b', 'c', 'd'];
	it('is a permutation, stable for a seed, and differs across seeds', () => {
		const one = shuffleIds(ids, '2026-12-13T09:00:00.000Z:q2');
		expect([...one].sort()).toEqual(ids);
		expect(shuffleIds(ids, '2026-12-13T09:00:00.000Z:q2')).toEqual(one);
		const seen = new Set(Array.from({ length: 40 }, (_, i) => shuffleIds(ids, `seed-${i}`).join('')));
		expect(seen.size).toBeGreaterThan(10);
	});
	it('never returns the order it must avoid (a ranking never starts as the key)', () => {
		for (let i = 0; i < 500; i++) expect(shuffleIds(ids, `s${i}`, ids)).not.toEqual(ids);
		expect(shuffleIds(['x', 'y'], 'any', ['x', 'y'])).toEqual(['y', 'x']);
	});
	it('lists what to shuffle: choice options and ranking rows, with the key to avoid', () => {
		expect(orderables(c.questions)).toEqual([
			{ id: 'q2', ids: ['a', 'b', 'c', 'd'] },
			{ id: 'q4', ids: ['hotfix', 'route', 'nothing', 'pause'], avoid: ['hotfix', 'route', 'nothing', 'pause'] }
		]);
	});
	it('validOrder accepts only a permutation of the ids', () => {
		expect(validOrder(['b', 'a'], ['a', 'b'])).toBe(true);
		expect(validOrder(['a', 'a'], ['a', 'b'])).toBe(false);
		expect(validOrder(['a'], ['a', 'b'])).toBe(false);
		expect(validOrder('ab', ['a', 'b'])).toBe(false);
	});
});

describe('display helpers', () => {
	it('formats points, keys and typed numbers', () => {
		expect(fmtPoints(12.5)).toBe('12.5');
		expect(fmtPoints(10)).toBe('10');
		expect(fmtPoints(8.333)).toBe('8.3');
		expect(keyWithUnit(q1 as NumericQ)).toBe(`${(q1 as NumericQ).keyText}`);
		expect(keyWithUnit(q3 as NumericQ)).toMatch(/^\d{1,2},\d{3} orders$/);
		expect(fmtNumber(-3366)).toBe('−3,366');
		expect(fmtNumber(12.5)).toBe('12.5');
	});
});
