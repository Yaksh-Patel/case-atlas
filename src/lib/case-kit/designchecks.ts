// Identity checks for test plans, repeated looks, interactions, pre-period adjustment,
// difference-in-differences and pricing tables (CONTENT.md §6). Every figure is recomputed by
// `design.ts` from the exported inputs; a typed or stale number fails the build.
import { adjustForPrePeriod, crossingProbability, diffInDiff, interactionTest, preTrend, sampleSize } from './design.ts';
import type { ArmStats } from './stats.ts';
import type { DidExport, ExperimentExport, Fact, PlanExport, PolicyExport } from './types.ts';

type Fail = (m: string) => void;
type Facts = Record<string, Fact>;

const close = (a: number, b: number, tol = 1e-6) => a === b || Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));

function same(where: string, name: string, got: number, want: number, fail: Fail, tol?: number) {
	if (!close(got, want, tol)) fail(`${where}: ${name} is ${got}; computed it is ${want}`);
}
function linked(facts: Facts, name: string | undefined, want: number, where: string, fail: Fail) {
	if (!name) return;
	const f = facts[name];
	if (!f) fail(`${where}: no fact named ${name}`);
	else if (typeof f.value !== 'number' || !close(f.value, want)) fail(`${where}: fact ${name} = ${f.value}, but the computed value is ${want}`);
}

export function planChecks(id: string, p: PlanExport, facts: Facts, fail: Fail) {
	const at = `plan ${id}`;
	if (!(p.treatmentShare > 0 && p.treatmentShare < 1)) return fail(`${at}: the treatment share must be between 0 and 1`);
	if (!(p.mde !== 0 && p.unitsPerDay > 0)) return fail(`${at}: needs an effect and daily units above zero`);
	if (p.kind === 'mean' && !(p.sd && p.sd > 0)) return fail(`${at}: a mean metric needs its standard deviation`);
	const t = p.baseline + p.mde;
	if (p.kind === 'proportion' && !(p.baseline > 0 && p.baseline < 1 && t > 0 && t < 1)) return fail(`${at}: rates must stay between 0 and 1`);
	const v = (r: number) => (p.kind === 'mean' ? p.sd! ** 2 : r * (1 - r));
	const n = sampleSize({ varControl: v(p.baseline), varTreatment: v(t), mde: p.mde, alpha: p.alpha, power: p.power, treatmentShare: p.treatmentShare });
	same(at, 'total', p.total, n.total, fail);
	const days = Math.ceil(n.total / p.unitsPerDay);
	same(at, 'days', p.days, days, fail);
	linked(facts, p.facts?.total, n.total, at, fail);
	linked(facts, p.facts?.days, days, at, fail);
}

const sum = (xs: ArmStats[]): ArmStats => ({
	n: xs.reduce((a, s) => a + s.n, 0),
	x: xs.reduce((a, s) => a + (s.x ?? 0), 0),
	sum: xs.reduce((a, s) => a + (s.sum ?? 0), 0),
	sumSq: xs.reduce((a, s) => a + (s.sumSq ?? 0), 0)
});

export function designChecks(id: string, e: ExperimentExport, facts: Facts, fail: Fail) {
	const alpha = e.alpha ?? 0.05;
	for (const l of e.looks ?? []) {
		const at = `experiment ${id}/looks ${l.id}`;
		const ascending = l.fractions.every((t, i) => t > (i ? l.fractions[i - 1] : 0) && t <= 1);
		if (!l.fractions.length || !ascending) fail(`${at}: fractions must rise from above 0 to at most 1`);
		else if (l.bounds.length !== l.fractions.length || l.bounds.some((b) => !(b > 0))) fail(`${at}: needs one positive bound per look`);
		else {
			const p = crossingProbability(l.fractions, l.bounds);
			same(at, 'false-positive rate', l.falsePositive, p, fail);
			linked(facts, l.fact, p, at, fail);
		}
	}
	for (const x of e.interactions ?? []) {
		const at = `experiment ${id}/interaction ${x.metric} × ${x.segment}`;
		const m = e.metrics.find((k) => k.id === x.metric);
		const seg = m?.segments?.find((s) => s.id === x.segment);
		if (!m || !seg || m.segments!.length < 2) {
			fail(`${at}: no such metric and segment (with at least two segments)`);
			continue;
		}
		const others = m.segments!.filter((s) => s !== seg);
		const r = interactionTest(m.kind, seg, { control: sum(others.map((s) => s.control)), treatment: sum(others.map((s) => s.treatment)) }, alpha);
		for (const k of ['segment', 'rest', 'diff', 'z', 'p'] as const) same(at, k, x.result[k], r[k], fail);
		same(at, 'ci low', x.result.ci[0], r.ci[0], fail);
		same(at, 'ci high', x.result.ci[1], r.ci[1], fail);
		if (x.comparisons < m.segments!.length) fail(`${at}: ${x.comparisons} comparisons declared, but the metric shows ${m.segments!.length} segments`);
		const pc = Math.min(1, r.p * x.comparisons);
		same(at, 'corrected p', x.pCorrected, pc, fail);
		linked(facts, x.facts?.diff, r.diff, at, fail);
		linked(facts, x.facts?.p, r.p, at, fail);
		linked(facts, x.facts?.pCorrected, pc, at, fail);
	}
	for (const a of e.adjusted ?? []) {
		const at = `experiment ${id}/adjusted ${a.metric}`;
		const m = e.metrics.find((k) => k.id === a.metric);
		if (!m || m.kind !== 'mean') {
			fail(`${at}: no mean metric with this id`);
			continue;
		}
		for (const arm of ['control', 'treatment'] as const)
			if (a[arm].n !== m[arm].n || !close(a[arm].sum, m[arm].sum ?? NaN) || !close(a[arm].sumSq, m[arm].sumSq ?? NaN)) fail(`${at}: the ${arm} arm's outcome differs from the metric's`);
		const r = adjustForPrePeriod(a.control, a.treatment, alpha);
		for (const k of ['theta', 'rho', 'removed'] as const) same(at, k, a.result[k], r[k], fail);
		for (const k of ['diff', 'z', 'p'] as const) same(at, `adjusted ${k}`, a.result.adjusted[k], r.adjusted[k], fail);
		same(at, 'adjusted ci low', a.result.adjusted.ci[0], r.adjusted.ci[0], fail);
		same(at, 'adjusted ci high', a.result.adjusted.ci[1], r.adjusted.ci[1], fail);
		linked(facts, a.facts?.removed, r.removed, at, fail);
		linked(facts, a.facts?.diff, r.adjusted.diff, at, fail);
		linked(facts, a.facts?.ciLow, r.adjusted.ci[0], at, fail);
		linked(facts, a.facts?.ciHigh, r.adjusted.ci[1], at, fail);
		linked(facts, a.facts?.p, r.adjusted.p, at, fail);
	}
}

export function didChecks(id: string, d: DidExport, facts: Facts, fail: Fail) {
	const at = `did ${id}`;
	const { pre, treated, comparison } = d.series;
	if (treated.length !== comparison.length) return fail(`${at}: the two series have different lengths`);
	if (pre < 4 || pre >= treated.length) return fail(`${at}: needs at least four periods before the change and one after`);
	const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
	for (const [name, xs, g] of [['treated', treated, d.treated], ['comparison', comparison, d.comparison]] as const) {
		same(at, `${name} before`, g.before, mean(xs.slice(0, pre)), fail);
		same(at, `${name} after`, g.after, mean(xs.slice(pre)), fail);
	}
	const effect = diffInDiff(d.treated, d.comparison);
	same(at, 'effect', d.effect, effect, fail);
	linked(facts, d.facts?.effect, effect, at, fail);
	const t = preTrend(treated.slice(0, pre), comparison.slice(0, pre));
	if (t.parallel !== d.parallel) fail(`${at}: the pre-period is called ${d.parallel ? '' : 'not '}parallel, but the gap's slope is ${t.z.toFixed(2)} standard errors from zero`);
}

/** PRC (CONTENT.md §6): the trade behind every setting, on top of the shared policy checks. */
export function pricingChecks(id: string, p: PolicyExport, fail: Fail) {
	p.outcomes.forEach((row, c) => {
		const label = (s: number) => `${id} [combination ${c}, stop ${p.stops[s]}]`;
		row.forEach((o, s) => {
			const t = o.trade;
			if (!t) return fail(`${label(s)}: a PRC outcome needs its trade (price, volume, costs)`);
			if (![t.volume, t.displaced, t.extra].every((x) => Number.isInteger(x) && x >= 0)) fail(`${label(s)}: volume, displaced and extra must be whole and non-negative`);
			if (t.displaced + t.extra !== t.volume) fail(`${label(s)}: displaced + extra = ${t.displaced + t.extra}, not the volume ${t.volume}`);
			const net = (t.price - t.unitCost) * t.volume - t.fixed + t.other;
			if (!close(net, o.net)) fail(`${label(s)}: (price − unit cost) × volume − fixed + other = ${net}, but the net is ${o.net}`);
		});
		// Demand slopes down: the same toggles at a higher price never sell more.
		const byPrice = row.map((o, s) => ({ t: o.trade, s })).filter((x) => x.t).sort((a, b) => a.t!.price - b.t!.price);
		for (let i = 1; i < byPrice.length; i++)
			if (byPrice[i].t!.price > byPrice[i - 1].t!.price && byPrice[i].t!.volume > byPrice[i - 1].t!.volume) fail(`${label(byPrice[i].s)}: volume rises with the price (${byPrice[i - 1].t!.volume} → ${byPrice[i].t!.volume})`);
	});
}
