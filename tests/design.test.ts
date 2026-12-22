// Test planning, repeated looks, interactions, pre-period adjustment, difference-in-differences
// and pricing tables: the statistics against published values or a direct calculation, then each
// check passing on a consistent export and failing on a named mutation.
import { describe, expect, it } from 'vitest';
import { adjustForPrePeriod, benjaminiHochberg, bonferroni, crossingProbability, diffInDiff, interactionTest, plannedBounds, powerFor, preTrend, sampleSize, slope, type PairedArm } from '../src/lib/case-kit/design.ts';
import { designChecks, didChecks, planChecks, pricingChecks } from '../src/lib/case-kit/designchecks.ts';
import { pricingOutcome } from '../src/lib/case-kit/policy.ts';
import { compareMeans } from '../src/lib/case-kit/stats.ts';
import type { DidExport, ExperimentExport, Fact, PlanExport, PolicyExport } from '../src/lib/case-kit/types.ts';

const run = (fn: (fail: (m: string) => void) => void) => {
	const out: string[] = [];
	fn((m) => out.push(m));
	return out.join('\n');
};

describe('design statistics', () => {
	it('sample size: 10% → 12%, 80% power, 5% two-sided', () => {
		const n = sampleSize({ varControl: 0.09, varTreatment: 0.1056, mde: 0.02, alpha: 0.05, power: 0.8, treatmentShare: 0.5 });
		expect(n.control).toBe(3839); // the textbook unpooled answer is 3,838.1 an arm
		expect(powerFor(0.02, n.control, n.treatment, 0.09, 0.1056)).toBeCloseTo(0.8, 3);
	});
	it('an uneven split costs 1 / (4 s (1 − s)) as many units', () => {
		const at = (s: number) => sampleSize({ varControl: 1, varTreatment: 1, mde: 0.01, alpha: 0.05, power: 0.8, treatmentShare: s }).total;
		expect(at(0.1) / at(0.5)).toBeCloseTo(1 / (4 * 0.1 * 0.9), 4);
	});
	it('repeated looks at 1.96 (published: 2 → 8.3%, 5 → 14.2%, 10 → 19.3%)', () => {
		const p = (k: number) => crossingProbability(Array.from({ length: k }, (_, i) => (i + 1) / k), Array(k).fill(1.959964));
		expect(p(1)).toBeCloseTo(0.05, 5);
		expect(p(2)).toBeCloseTo(0.083, 3);
		expect(p(5)).toBeCloseTo(0.142, 3);
		expect(p(10)).toBeCloseTo(0.193, 3);
	});
	it('planned bounds for five looks (published: Pocock 2.413, O’Brien–Fleming 2.040 at the end)', () => {
		const f = [0.2, 0.4, 0.6, 0.8, 1];
		expect(plannedBounds(f, 0.05, 'pocock')[0]).toBeCloseTo(2.413, 2);
		const obf = plannedBounds(f, 0.05, 'obrien-fleming');
		expect(obf[4]).toBeCloseTo(2.04, 2);
		expect(obf[0]).toBeCloseTo(4.562, 1);
	});
	it('corrections for many tests', () => {
		expect(bonferroni([0.01, 0.4])).toEqual([0.02, 0.8]);
		const bh = benjaminiHochberg([0.01, 0.04, 0.03, 0.2]);
		[0.04, 0.16 / 3, 0.16 / 3, 0.2].forEach((x, i) => expect(bh[i]).toBeCloseTo(x, 12));
	});
	it('pre-period adjustment matches a unit-by-unit calculation', () => {
		const units = (shift: number, salt: number) =>
			Array.from({ length: 400 }, (_, i) => {
				const x = 10 + ((i * 37 + salt) % 100) / 10;
				return { x, y: 2 * x + shift + (((i * 53 + salt) % 41) - 20) / 10 };
			});
		const c = units(0, 3);
		const t = units(0.3, 11);
		const arm = (u: { x: number; y: number }[]): PairedArm => u.reduce((a, { x, y }) => ({ n: a.n + 1, sum: a.sum + y, sumSq: a.sumSq + y * y, sumX: a.sumX + x, sumXX: a.sumXX + x * x, sumXY: a.sumXY + x * y }), { n: 0, sum: 0, sumSq: 0, sumX: 0, sumXX: 0, sumXY: 0 });
		const r = adjustForPrePeriod(arm(c), arm(t));
		const xbar = [...c, ...t].reduce((a, u) => a + u.x, 0) / 800;
		const direct = (u: typeof c) => u.map((k) => k.y - r.theta * (k.x - xbar)).reduce((a, w) => ({ n: a.n + 1, sum: a.sum + w, sumSq: a.sumSq + w * w }), { n: 0, sum: 0, sumSq: 0 });
		const want = compareMeans(direct(c), direct(t));
		expect(r.adjusted.diff).toBeCloseTo(want.diff, 8);
		expect(r.adjusted.z).toBeCloseTo(want.z, 5);
		const width = (x: { ci: [number, number] }) => x.ci[1] - x.ci[0];
		expect((width(r.adjusted) / width(r.raw)) ** 2).toBeCloseTo(1 - r.removed, 2);
	});
	it('slopes and pre-trends', () => {
		expect(slope([1, 3, 5, 7]).slope).toBeCloseTo(2, 12);
		const base = [100, 103, 99, 104, 101, 102];
		expect(preTrend(base.map((x, i) => x + 5 + (i % 2)), base).parallel).toBe(true);
		expect(preTrend(base.map((x, i) => x + 4 * i + (i % 2)), base).parallel).toBe(false);
	});
});

function experiment(): ExperimentExport {
	const seg = { id: 'a', label: 'A', control: { n: 1000, x: 100 }, treatment: { n: 1000, x: 140 } };
	const rest = { id: 'b', label: 'B', control: { n: 9000, x: 900 }, treatment: { n: 9000, x: 905 } };
	const r = interactionTest('proportion', seg, rest);
	const c: PairedArm = { n: 100, sum: 1000, sumSq: 10400, sumX: 900, sumXX: 8500, sumXY: 9300 };
	const t: PairedArm = { n: 100, sum: 1050, sumSq: 11425, sumX: 905, sumXX: 8590, sumXY: 9800 };
	return {
		metrics: [
			{ id: 'conv', kind: 'proportion', segments: [seg, rest] },
			{ id: 'spend', kind: 'mean', control: { ...c }, treatment: { ...t } }
		],
		looks: [{ id: 'daily', fractions: [0.5, 1], bounds: [1.96, 1.96], falsePositive: crossingProbability([0.5, 1], [1.96, 1.96]), fact: 'fp' }],
		interactions: [{ metric: 'conv', segment: 'a', result: r, comparisons: 2, pCorrected: Math.min(1, 2 * r.p) }],
		adjusted: [{ metric: 'spend', control: c, treatment: t, result: adjustForPrePeriod(c, t) }]
	} as unknown as ExperimentExport;
}
const fp: Record<string, Fact> = { fp: { value: crossingProbability([0.5, 1], [1.96, 1.96]), format: 'pct1' } };
const plan = (): PlanExport => {
	const { total } = sampleSize({ varControl: 0.09, varTreatment: 0.1056, mde: 0.02, alpha: 0.05, power: 0.8, treatmentShare: 0.5 });
	return { kind: 'proportion', baseline: 0.1, mde: 0.02, alpha: 0.05, power: 0.8, treatmentShare: 0.5, unitsPerDay: 500, total, days: Math.ceil(total / 500) };
};
const did = (): DidExport => {
	const comparison = [100, 102, 99, 101, 104, 104];
	const treated = [110, 113, 109, 112, 125, 127];
	const g = (xs: number[]) => ({ before: (xs[0] + xs[1] + xs[2] + xs[3]) / 4, after: (xs[4] + xs[5]) / 2 });
	return { treated: g(treated), comparison: g(comparison), effect: diffInDiff(g(treated), g(comparison)), series: { pre: 4, treated, comparison }, parallel: true };
};

describe('design checks', () => {
	const e = (fn: (x: ExperimentExport) => void, facts = fp) => {
		const x = structuredClone(experiment());
		fn(x);
		return run((f) => designChecks('x', x, facts, f));
	};
	it('pass on consistent exports', () => {
		expect(e(() => {})).toBe('');
		expect(run((f) => planChecks('p', plan(), {}, f))).toBe('');
		expect(run((f) => didChecks('d', did(), {}, f))).toBe('');
	});
	it('a typed false-positive rate, or a fact that quotes another', () => {
		expect(e((x) => (x.looks![0].falsePositive = 0.05))).toMatch(/false-positive rate is 0\.05/);
		expect(e(() => {}, { fp: { value: 0.1, format: 'pct1' } })).toMatch(/fact fp = 0\.1/);
	});
	it('looks out of order', () => expect(e((x) => (x.looks![0].fractions = [1, 0.5]))).toMatch(/fractions must rise/));
	it('a typed interaction, and too few comparisons', () => {
		expect(e((x) => (x.interactions![0].result.diff = 0.1))).toMatch(/diff is 0\.1/);
		expect(e((x) => (x.interactions![0].comparisons = 1))).toMatch(/1 comparisons declared, but the metric shows 2/);
	});
	it('an adjusted outcome that is not the metric’s', () => expect(e((x) => (x.adjusted![0].control.sum += 5))).toMatch(/control arm's outcome differs/));
	it('a typed variance reduction', () => expect(e((x) => (x.adjusted![0].result.removed = 0.9))).toMatch(/removed is 0\.9/));
	it('a plan with a typed total or length', () => {
		expect(run((f) => planChecks('p', { ...plan(), total: 5000 }, {}, f))).toMatch(/total is 5000/);
		expect(run((f) => planChecks('p', { ...plan(), days: 3 }, {}, f))).toMatch(/days is 3/);
	});
	it('a typed effect, and a drifting comparison called parallel', () => {
		expect(run((f) => didChecks('d', { ...did(), effect: 1 }, {}, f))).toMatch(/effect is 1/);
		const d = did();
		d.series.comparison = [80, 87, 94, 102, 104, 104];
		d.comparison = { before: (80 + 87 + 94 + 102) / 4, after: 104 };
		d.effect = diffInDiff(d.treated, d.comparison);
		expect(run((f) => didChecks('d', d, {}, f))).toMatch(/called parallel/);
	});
});

describe('PRC checks', () => {
	const table = (): PolicyExport => {
		const stops = [10, 11, 12];
		return {
			stops, stopFormat: 'usd0', moneyFormat: 'usd0', toggles: [], population: 0, current: { stop: 0, toggles: {} },
			outcomes: [stops.map((price, i) => {
				const volume = 100 - 10 * i;
				return pricingOutcome({ price, unitCost: 6, volume, fixed: 50, displaced: volume - 20, extra: 20, other: 5 }, { sales: { units: volume, money: price * volume }, costs: { units: volume, money: -6 * volume - 45 } });
			})]
		};
	};
	const p = (fn: (x: PolicyExport) => void) => {
		const x = table();
		fn(x);
		return run((f) => pricingChecks('q', x, f));
	};
	it('pass on a consistent table', () => expect(p(() => {})).toBe(''));
	it('a missing trade', () => expect(p((x) => delete x.outcomes[0][1].trade)).toMatch(/needs its trade/));
	it('volume that rises with the price', () => {
		expect(p((x) => { const t = x.outcomes[0][2].trade!; t.volume = 95; t.displaced = 75; x.outcomes[0][2].net = 6 * 95 - 45; })).toMatch(/volume rises with the price/);
	});
	it('displaced and extra that do not make the volume', () => expect(p((x) => (x.outcomes[0][0].trade!.extra += 1))).toMatch(/not the volume/));
	it('a net that is not the trade’s', () => expect(p((x) => (x.outcomes[0][0].net += 1))).toMatch(/but the net is/));
});
