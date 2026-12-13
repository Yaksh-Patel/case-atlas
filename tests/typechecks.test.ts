// The EXP / MET / SIZ identity checks (CONTENT.md §6) and the experiment statistics behind them.
// Each check is shown passing on a small hand-built export, then failing on a named mutation.
import { describe, expect, it } from 'vitest';
import { compareArms, compareMeans, compareProportions, normalQuantile, srmTest, twoSidedP } from '../src/lib/case-kit/stats.ts';
import { experimentChecks, metricChecks, requiredExports, sizingChecks } from '../src/lib/case-kit/typechecks.ts';
import type { CaseSpec, ExperimentExport, Fact, MetricExport, ModelBuild, SizingExport } from '../src/lib/case-kit/types.ts';

const run = (fn: (fail: (m: string) => void) => void) => {
	const out: string[] = [];
	fn((m) => out.push(m));
	return out.join('\n');
};

describe('experiment statistics', () => {
	it('normal tails and quantiles', () => {
		expect(twoSidedP(1.959963985)).toBeCloseTo(0.05, 6);
		expect(normalQuantile(0.975)).toBeCloseTo(1.959963985, 7);
		expect(normalQuantile(0.025)).toBeCloseTo(-1.959963985, 7);
		expect(twoSidedP(0)).toBe(1);
	});
	it('two proportions: pooled z, unpooled interval', () => {
		const r = compareProportions({ n: 10000, x: 1000 }, { n: 10000, x: 1100 });
		expect(r.diff).toBeCloseTo(0.01, 12);
		expect(r.lift).toBeCloseTo(0.1, 12);
		expect(r.z).toBeCloseTo(2.3066, 3);
		expect(r.p).toBeCloseTo(0.02108, 4);
		expect(r.significant).toBe(true);
		expect(r.ci[0]).toBeGreaterThan(0);
	});
	it('two means from sums and sums of squares', () => {
		// control: values 1..4 repeated; treatment: shifted by 0.5
		const arm = (shift: number, reps: number) => {
			const xs = Array.from({ length: 4 * reps }, (_, i) => (i % 4) + 1 + shift);
			return { n: xs.length, sum: xs.reduce((a, b) => a + b, 0), sumSq: xs.reduce((a, b) => a + b * b, 0) };
		};
		const r = compareMeans(arm(0, 500), arm(0.5, 500));
		expect(r.control).toBeCloseTo(2.5, 12);
		expect(r.diff).toBeCloseTo(0.5, 12);
		expect(r.significant).toBe(true);
	});
	it('sample-ratio test', () => {
		expect(srmTest(5000, 5000).p).toBe(1);
		const r = srmTest(5000, 5300);
		expect(r.chi2).toBeCloseTo((2 * 150 ** 2) / 5150, 9);
		expect(r.p).toBeLessThan(0.01);
	});
});

function experiment(): { e: ExperimentExport; facts: Record<string, Fact> } {
	const c = { n: 20000, x: 2400 };
	const t = { n: 20100, x: 2580 };
	const result = compareArms('proportion', c, t);
	const srm = srmTest(20000, 20100, 0.5);
	return {
		e: {
			unit: 'buyer',
			arms: { control: { units: 20000, expectedShare: 0.5 }, treatment: { units: 20100, expectedShare: 0.5 } },
			enrolled: 40100,
			srm: { ...srm, fact: 'srm.p' },
			metrics: [
				{
					id: 'conv',
					label: 'Conversion',
					kind: 'proportion',
					control: c,
					treatment: t,
					result,
					segments: [
						{ id: 'new', label: 'New', control: { n: 8000, x: 700 }, treatment: { n: 8100, x: 760 } },
						{ id: 'repeat', label: 'Repeat', control: { n: 12000, x: 1700 }, treatment: { n: 12000, x: 1820 } }
					],
					daily: [
						{ x: 'Mon', control: { n: 10000, x: 1250 }, treatment: { n: 10050, x: 1300 } },
						{ x: 'Tue', control: { n: 10000, x: 1150 }, treatment: { n: 10050, x: 1280 } }
					],
					facts: { lift: 'conv.lift', p: 'conv.p' }
				}
			]
		},
		facts: { 'srm.p': { value: srm.p, format: 'pct1' }, 'conv.lift': { value: result.lift, format: 'rel1' }, 'conv.p': { value: result.p, format: 'pct1' } }
	};
}

describe('EXP checks', () => {
	it('pass on a consistent export', () => {
		const { e, facts } = experiment();
		expect(run((f) => experimentChecks('x', e, facts, f))).toBe('');
	});
	const broken = (fn: (e: ExperimentExport, facts: Record<string, Fact>) => void) => {
		const { e, facts } = experiment();
		fn(e, facts);
		return run((f) => experimentChecks('x', e, facts, f));
	};
	it('arm units that do not sum to the enrolled total', () => {
		expect(broken((e) => (e.enrolled += 1))).toMatch(/arm units sum to 40100, not the enrolled 40101/);
	});
	it('a typed sample-ratio p-value', () => {
		expect(broken((e) => (e.srm.p = 0.5))).toMatch(/sample-ratio test says/);
	});
	it('a typed lift', () => {
		expect(broken((e) => (e.metrics[0].result.lift = 0.1))).toMatch(/lift is 0\.1; computed from the counts/);
	});
	it('"significant" that disagrees with p', () => {
		expect(broken((e) => (e.metrics[0].result.significant = false))).toMatch(/"significant" is false but p =/);
	});
	it('a fact that quotes a different lift', () => {
		expect(broken((_, facts) => (facts['conv.lift'] = { value: 0.2, format: 'rel1' }))).toMatch(/fact conv\.lift = 0\.2/);
	});
	it('segments that do not sum to the totals', () => {
		expect(broken((e) => (e.metrics[0].segments![0].treatment.x! += 5))).toMatch(/segments don't sum to the treatment totals/);
	});
	it('a daily series that does not sum to the totals', () => {
		expect(broken((e) => (e.metrics[0].daily![1].control.n -= 1))).toMatch(/daily series don't sum to the control totals/);
	});
	it('a per-unit metric whose n is not the arm size', () => {
		expect(broken((e) => (e.arms.control.units = 19999))).toMatch(/control n 20000 ≠ control units 19999/);
	});
});

function metrics(): MetricExport {
	return {
		goal: 'profit',
		goalGoodWhen: 'up',
		tree: [
			{ id: 'profit', label: 'Profit', format: 'usd0', values: { before: 600, after: 560 }, combine: 'difference', children: ['revenue', 'cost'] },
			{ id: 'revenue', label: 'Revenue', format: 'usd0', values: { before: 1000, after: 1080 }, combine: 'product', children: ['orders', 'aov'] },
			{ id: 'orders', label: 'Orders', format: 'int', values: { before: 50, after: 54 } },
			{ id: 'aov', label: 'Order value', format: 'usd0', values: { before: 20, after: 20 } },
			{ id: 'cost', label: 'Cost', format: 'usd0', values: { before: 400, after: 520 } }
		],
		candidates: [
			{ id: 'profit', label: 'Profit', role: 'north-star', goodWhen: 'up' },
			{ id: 'orders', label: 'Orders', role: 'bad', goodWhen: 'up' },
			{ id: 'cost', label: 'Cost', role: 'guardrail', goodWhen: 'down' }
		],
		scenarios: [{ id: 'discount', label: 'Deep discounts', candidate: 'orders', candidateBefore: 50, candidateAfter: 54, goal: 'profit', goalBefore: 600, goalAfter: 560 }]
	};
}

describe('MET checks', () => {
	it('pass on a consistent tree', () => {
		expect(run((f) => metricChecks(metrics(), f))).toBe('');
	});
	const broken = (fn: (m: MetricExport) => void) => {
		const m = metrics();
		fn(m);
		return run((f) => metricChecks(m, f));
	};
	it('a parent that is not its children combined', () => {
		expect(broken((m) => (m.tree[1].values.after = 1100))).toMatch(/revenue \[after\] = 1100, but product of its children = 1080/);
	});
	it('a bad metric with no breaking scenario', () => {
		expect(broken((m) => (m.scenarios = []))).toMatch(/candidate orders is called bad but no scenario/);
	});
	it('a scenario where the goal does not get worse', () => {
		expect(broken((m) => (m.scenarios[0].goalAfter = 650))).toMatch(/the goal does not get worse/);
	});
	it('a scenario where the candidate does not improve', () => {
		expect(broken((m) => (m.scenarios[0].candidateAfter = 48))).toMatch(/orders does not improve/);
	});
	it('an unknown child and a goal that is not the root', () => {
		expect(broken((m) => m.tree[0].children!.push('ghost'))).toMatch(/difference\) needs exactly two children|unknown child ghost/);
		expect(broken((m) => (m.goal = 'revenue'))).toMatch(/goal revenue must be the root/);
	});
	it('no north star', () => {
		expect(broken((m) => (m.candidates[0].role = 'input'))).toMatch(/none is the north star/);
	});
});

function sizing(): { z: SizingExport; spec: CaseSpec; facts: Record<string, Fact> } {
	const td = [{ id: 'households', label: 'Households', value: 400000, format: 'int' as const, fact: 'hh' }, { id: 'share', label: 'Share who order', value: 0.2, format: 'pct1' as const }, { id: 'freq', label: 'Orders a year', value: 12, format: 'int' as const }];
	const bu = [
		[{ id: 'couriers', label: 'Couriers', value: 300, format: 'int' as const }, { id: 'perCourier', label: 'Deliveries a courier a year', value: 3200, format: 'int' as const }],
		[{ id: 'lockers', label: 'Locker pickups', value: 40000, format: 'int' as const }]
	];
	const tdv = 400000 * 0.2 * 12;
	const buv = 300 * 3200 + 40000;
	return {
		z: {
			answer: 'size',
			routes: [
				{ id: 'demand', label: 'Demand', kind: 'top-down', terms: [td], value: tdv },
				{ id: 'supply', label: 'Supply', kind: 'bottom-up', terms: bu, value: buv }
			],
			bounds: [{ id: 'ceiling', label: 'Every household weekly', lo: 0, hi: 400000 * 52 }]
		},
		spec: { questions: [{ id: 'q1', type: 'numeric', key: 'size', unit: 'orders', prompt: '', why: '', tolerance: { kind: 'factor', full: 1.25, half: 2 } }] } as unknown as CaseSpec,
		facts: { size: { value: Math.sqrt(tdv * buv), format: 'int' }, hh: { value: 400000, format: 'int' } }
	};
}

describe('SIZ checks', () => {
	it('pass on consistent routes', () => {
		const { z, spec, facts } = sizing();
		expect(run((f) => sizingChecks(z, spec, facts, f))).toBe('');
	});
	const broken = (fn: (z: SizingExport, spec: CaseSpec, facts: Record<string, Fact>) => void) => {
		const { z, spec, facts } = sizing();
		fn(z, spec, facts);
		return run((f) => sizingChecks(z, spec, facts, f));
	};
	it('a route value that is not its factors multiplied out', () => {
		expect(broken((z) => (z.routes[0].value *= 1.1))).toMatch(/route demand: value .* ≠ the sum of its factor products/);
	});
	it('routes that disagree by more than ×1.5', () => {
		expect(
			broken((z) => {
				z.routes[1].terms[1][0].value = 900000;
				z.routes[1].value = 300 * 3200 + 900000;
			})
		).toMatch(/routes disagree by ×1\.94/);
	});
	it('no bottom-up route', () => {
		expect(broken((z) => (z.routes[1].kind = 'top-down'))).toMatch(/needs a bottom-up route/);
	});
	it('a sanity bound the answer breaks', () => {
		expect(broken((z) => (z.bounds[0].hi = 500000))).toMatch(/bound ceiling: the answer .* is outside/);
	});
	it('a factor whose quoted fact differs', () => {
		expect(broken((_, __, facts) => (facts.hh = { value: 410000, format: 'int' }))).toMatch(/fact hh = 410000/);
	});
	it('an estimate asked with a non-factor tolerance', () => {
		expect(broken((_, spec) => ((spec.questions[0] as { tolerance: { kind: string } }).tolerance.kind = 'rel'))).toMatch(/must use a factor tolerance/);
	});
});

describe('required exports by type', () => {
	it('EXP, MET and SIZ cases must export their structures', () => {
		const b = { cuts: {}, facts: {}, signals: {}, methods: {}, checks: [] } as ModelBuild;
		expect(run((f) => requiredExports({ type: 'EXP' } as CaseSpec, b, f))).toMatch(/must export at least one experiment/);
		expect(run((f) => requiredExports({ type: 'MET' } as CaseSpec, b, f))).toMatch(/metric tree/);
		expect(run((f) => requiredExports({ type: 'SIZ' } as CaseSpec, b, f))).toMatch(/sizing routes/);
		expect(run((f) => requiredExports({ type: 'RCA' } as CaseSpec, b, f))).toBe('');
	});
});
