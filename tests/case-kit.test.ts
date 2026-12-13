import { describe, expect, it } from 'vitest';
import {
	analyseBudget,
	bareNumerals,
	decompose,
	display,
	information,
	largestRemainder,
	numericCredit,
	parseNumeric,
	rankingCredit,
	render,
	round,
	z,
	type EvidenceMatrix
} from '../src/lib/case-kit/index.ts';

describe('format', () => {
	it('displays each format', () => {
		expect(display(0.14653, 'pct2')).toBe('14.65%');
		expect(display(0.0204, 'pct1')).toBe('2.0%');
		expect(display(-46.92, 'bps')).toBe('−47 bps');
		expect(display(12.4, 'bps')).toBe('+12 bps');
		expect(display(0.139, 'rel1')).toBe('+13.9%');
		expect(display(912652, 'int')).toBe('912,652');
		expect(display(10_512_345, 'usdc')).toBe('$10.5M');
		expect(display(462_801, 'usdc')).toBe('$463K');
		expect(display(null, 'int')).toBe('—');
	});
	it('rounds half away from zero, despite float noise', () => {
		expect(round(0.14655, 'pct2')).toBe(0.1466);
		expect(round(-2.5, 'bps')).toBe(-3);
	});
	it('largest remainder sums to exactly 100%', () => {
		for (let i = 0; i < 200; i++) {
			const raw = [Math.random(), Math.random(), Math.random(), Math.random()];
			const t = raw.reduce((a, b) => a + b);
			const lr = largestRemainder(raw.map((x) => x / t), 1);
			expect(Math.round(lr.reduce((a, b) => a + b) * 1000)).toBe(1000);
		}
	});
});

describe('decompose', () => {
	it('mix + rate = total exactly, on random segments', () => {
		for (let i = 0; i < 200; i++) {
			const segs = [0, 1, 2, 3].map((k) => {
				const n0 = 1000 + Math.floor(Math.random() * 1e5);
				const n1 = 1000 + Math.floor(Math.random() * 1e5);
				return { id: `s${k}`, before: { n: n0, x: Math.floor(n0 * Math.random()) }, after: { n: n1, x: Math.floor(n1 * Math.random()) } };
			});
			const d = decompose(segs);
			expect(Math.abs(d.mix + d.rate - d.total)).toBeLessThan(1e-12);
		}
	});
	it('pure mix shift has zero rate effect', () => {
		const d = decompose([
			{ id: 'a', before: { n: 100, x: 20 }, after: { n: 100, x: 20 } },
			{ id: 'b', before: { n: 100, x: 10 }, after: { n: 300, x: 30 } }
		]);
		expect(d.rate).toBeCloseTo(0, 15);
		expect(d.mix).toBeCloseTo(d.total, 15);
	});
});

describe('information (partials do not stack)', () => {
	const m: EvidenceMatrix = {
		hypotheses: [
			{ id: 'h1', weight: 3 },
			{ id: 'h2', weight: 2 }
		],
		cuts: [
			{ id: 'a', evidence: { h1: 1 } },
			{ id: 'b', evidence: { h1: 1 } },
			{ id: 'c', evidence: { h1: 2, h2: 1 } }
		]
	};
	it('two partial cuts resolve no more than one', () => {
		expect(information(m, ['a'])).toBe(1.5);
		expect(information(m, ['a', 'b'])).toBe(1.5);
		expect(information(m, ['c'])).toBe(4);
	});
	it('brute-forces the best in-budget set', () => {
		const b = analyseBudget(m, 2);
		expect(b.best).toBe(4);
		expect(b.bestSets.every((s) => s.includes('c'))).toBe(true);
	});
});

describe('question credit', () => {
	it('numeric: full, half, none and wrong sign', () => {
		const t = { kind: 'abs' as const, full: 3, half: 8 };
		expect(numericCredit(-47, -47, t)).toBe(1);
		expect(numericCredit(-44, -47, t)).toBe(1);
		expect(numericCredit(-40, -47, t)).toBe(0.5);
		expect(numericCredit(-30, -47, t)).toBe(0);
		expect(numericCredit(47, -47, t)).toBe(0);
		expect(numericCredit(1.9, 1, { kind: 'factor', full: 1.25, half: 2 })).toBe(0.5);
		expect(numericCredit(1010, 1000, { kind: 'rel', full: 0.015, half: 0.03 })).toBe(1);
	});
	it('ranking: perfect 1, one adjacent swap among five 0.8, reverse 0', () => {
		const key = ['a', 'b', 'c', 'd', 'e'];
		expect(rankingCredit(key, key)).toBe(1);
		expect(rankingCredit(['b', 'a', 'c', 'd', 'e'], key)).toBeCloseTo(0.8);
		expect(rankingCredit([...key].reverse(), key)).toBe(0);
		expect(rankingCredit(['b', 'a', 'c', 'd', 'e'], key, ['a', 'b'])).toBe(1);
	});
	it('parses numeric input', () => {
		expect(parseNumeric('−47')).toBe(-47);
		expect(parseNumeric(' 3,366 ')).toBe(3366);
		expect(parseNumeric('-0.5')).toBe(-0.5);
		expect(parseNumeric('47 bps')).toBeNull();
		expect(parseNumeric('1.2.3')).toBeNull();
	});
});

describe('text', () => {
	const facts = { 'cvr.before': { value: 0.1465, format: 'pct2' as const } };
	it('renders placeholders with default and explicit formats', () => {
		expect(render('from {{cvr.before}}', facts)).toBe('from 14.65%');
		expect(render('{{cvr.before|pct1}}', facts)).toBe('14.7%');
		const missing: string[] = [];
		render('{{nope}}', facts, missing);
		expect(missing).toEqual(['nope']);
	});
	it('flags bare numerals but not placeholders or allowed phrases', () => {
		expect(bareNumerals('fell {{cvr.before}} on 3-D Secure', ['3-D Secure'])).toEqual([]);
		expect(bareNumerals('fell 54 bps')).toHaveLength(2);
	});
});

describe('rng', () => {
	it('is deterministic and capped', () => {
		expect(z(1, 'k')).toBe(z(1, 'k'));
		expect(z(1, 'k')).not.toBe(z(2, 'k'));
		for (let i = 0; i < 2000; i++) expect(Math.abs(z(7, `k${i}`))).toBeLessThanOrEqual(2.5);
	});
});

describe('nullPaths (YAML comma truncation)', async () => {
	const { nullPaths } = await import('../src/lib/case-kit/validate.ts');
	const { parse } = await import('yaml');
	it('finds the key a comma split off an unquoted flow-mapping string', () => {
		expect(nullPaths(parse('h: [{ id: a, text: Mix shifted, so it fell., weight: 3 }]'))).toEqual(['h.0.so it fell.']);
		expect(nullPaths(parse('h: [{ id: a, text: "Mix shifted, so it fell.", weight: 3 }]'))).toEqual([]);
	});
});
