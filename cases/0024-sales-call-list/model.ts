// Case 0024: sales can call one lead in ten (POL, saas).
//
// Story: Tarnbeck doubled its sales team, yet contracts won hardly moved. The team calls leads
// scoring at or above a fixed cut, and too few leads reach it, so half the new time is idle.
// The score is in proportion to the chance of buying and ignores contract value: large firms score
// lower but are worth far more a call.
//   cut      list length at today's cut against what the team can call
//   value    expected margin per call = chance × contract value × margin, by firm size
//   decoys   the score still ranks, new reps close as well as the others, the lead mix by source
//            is as good as before, and calls are as prompt: all flat.
// Simulator: leads at or above the cut are the list. If the list is longer than the team can call,
// it works a random set of that size, so every outcome is the expected one (buyers × share called).
// If it is shorter, the spare time is idle and still paid. The team's cost is the same either way,
// so the best cut fills the team and no more. The toggle multiplies each score by the lead's
// contract value ÷ a medium firm's contract value.

import {
	display,
	draw,
	FLAT_K,
	isDown,
	isFlat,
	normalCdf,
	round,
	seDiff,
	uniform,
	z,
	type BarsData,
	type CaseModel,
	type Fact,
	type ModelBuild,
	type ModelCheck,
	type PolicyExport,
	type PolicyOutcome,
	type TableData,
	type TilesData
} from '../../src/lib/case-kit/index.ts';

const SIZES = ['small', 'medium', 'large'] as const;
type Size = (typeof SIZES)[number];
const SCORE_MAX = 100; // scores run 0–99
const CURRENT_CUT = 50;
const PROPOSED_CUT = 20;
const STOPS = Array.from({ length: 31 }, (_, i) => 10 + 2 * i); // 10, 12, … 70
const BANDS: [number, number][] = [
	[0, 9],
	[10, 19],
	[20, 29],
	[30, 39],
	[40, 49],
	[50, 59],
	[60, 69],
	[70, 99]
];
const REPS = { before: 4, after: 8 };
const POINT = 0.002; // chance of buying per score point

const sumOf = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Share n out over the weights in whole numbers (largest remainder; sums to n exactly). */
function allocate(n: number, w: number[]): number[] {
	const tot = sumOf(w);
	const raw = w.map((x) => (n * x) / tot);
	const out = raw.map(Math.floor);
	let left = n - sumOf(out);
	for (const [, i] of raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0])) {
		if (left <= 0) break;
		out[i]++;
		left--;
	}
	return out;
}

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	return {
		leads0: { small: Math.round(j('n.small', 6_300, 90)), medium: Math.round(j('n.medium', 4_270, 70)), large: Math.round(j('n.large', 1_160, 25)) } as Record<Size, number>,
		growth: j('growth', 1.045, 0.006),
		score: { small: [j('s.small', 28.5, 0.3), 13.5], medium: [j('s.medium', 26.5, 0.3), 13.5], large: [j('s.large', 22, 0.3), 14] } as Record<Size, [number, number]>,
		value: { small: 50 * Math.round(j('v.small', 30, 1)), medium: 100 * Math.round(j('v.medium', 42, 1)), large: 100 * Math.round(j('v.large', 96, 2)) } as Record<Size, number>,
		margin: 0.8,
		leadsPerRep: Math.round(j('perRep', 155, 2)),
		callCost: Math.round(j('callCost', 48, 2)),
		sample: Math.round(j('sample', 700, 20))
	};
}

/** Leads by score for one firm size: a discretised normal with a little unevenness. */
function leadsByScore(seed: number, key: string, n: number, [mean, sd]: [number, number]): number[] {
	const w = Array.from({ length: SCORE_MAX }, (_, s) => {
		const lo = s === 0 ? 0 : normalCdf((s - 0.5 - mean) / sd);
		const hi = s === SCORE_MAX - 1 ? 1 : normalCdf((s + 0.5 - mean) / sd);
		return (hi - lo) * (1 + 0.02 * z(seed, `${key}|${s}`));
	});
	return allocate(n, w);
}
/** Buyers by score, rounding carried from score to score so the totals stay true to the chances. */
function buyersByScore(leads: number[]): number[] {
	let expected = 0;
	let given = 0;
	const out = new Array<number>(SCORE_MAX).fill(0);
	for (let s = SCORE_MAX - 1; s >= 0; s--) {
		expected += leads[s] * s * POINT;
		out[s] = Math.min(leads[s], Math.round(expected) - given);
		given += out[s];
	}
	return out;
}

type Month = Record<Size, { leads: number[]; buyers: number[] }>;

function build(seed: number): ModelBuild {
	const p = params(seed);
	const month = (per: 'before' | 'after'): Month =>
		Object.fromEntries(
			SIZES.map((x) => {
				const leads = leadsByScore(seed, `${per}|${x}`, per === 'before' ? p.leads0[x] : Math.round(p.leads0[x] * p.growth), p.score[x]);
				return [x, { leads, buyers: buyersByScore(leads) }];
			})
		) as Month;
	const M0 = month('before');
	const M1 = month('after');
	const cap0 = REPS.before * p.leadsPerRep;
	const cap = REPS.after * p.leadsPerRep;
	const within = (m: Month, k: 'leads' | 'buyers', lo: number, hi: number, sizes: readonly Size[] = SIZES) => sumOf(sizes.map((x) => sumOf(m[x][k].slice(lo, hi + 1))));
	const n0 = within(M0, 'leads', 0, 99);
	const n1 = within(M1, 'leads', 0, 99);

	/** Everything a rule gives, for a month and a team size. */
	const run = (m: Month, capacity: number, t: number, weighted: boolean) => {
		let list = 0;
		let buyers = 0;
		let value = 0;
		for (const x of SIZES) {
			const k = weighted ? p.value[x] / p.value.medium : 1;
			for (let s = 0; s < SCORE_MAX; s++)
				if (s * k >= t) {
					list += m[x].leads[s];
					buyers += m[x].buyers[s];
					value += m[x].buyers[s] * p.value[x];
				}
		}
		const called = Math.min(list, capacity);
		const share = list ? called / list : 0;
		return { list, buyers, called, share, won: buyers * share, value: value * share };
	};
	const now0 = run(M0, cap0, CURRENT_CUT, false);
	const now1 = run(M1, cap, CURRENT_CUT, false);
	const won0 = Math.round(now0.won);
	const won1 = now1.won;

	// ── cuts
	const bandLabel = ([lo, hi]: [number, number]) => (hi === 99 ? `${lo} or more` : `${lo} to ${hi}`);
	const bandsCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'nB', label: 'Before hires', group: 'Leads', format: 'int' },
			{ id: 'nA', label: 'This month', group: 'Leads', format: 'int' },
			{ id: 'sB', label: 'Before hires', group: 'Share of leads', format: 'pct1', share: true },
			{ id: 'sA', label: 'This month', group: 'Share of leads', format: 'pct1', share: true }
		],
		rows: BANDS.map((b) => {
			const a = within(M0, 'leads', ...b);
			const c = within(M1, 'leads', ...b);
			return { id: `s${b[0]}`, label: bandLabel(b), values: { nB: a, nA: c, sB: a / n0, sA: c / n1 } };
		}),
		total: { id: 'total', label: 'All leads', values: { nB: n0, nA: n1, sB: null, sA: null } }
	};

	const SIZE_LABEL: Record<Size, string> = { small: 'Small', medium: 'Medium', large: 'Large' };
	const GROUPS = SIZES.flatMap((x) =>
		(
			[
				['high', 50, 99, '50 or more'],
				['low', 20, 49, '20 to 49']
			] as const
		).map(([g, lo, hi, text]) => {
			const n = within(M1, 'leads', lo, hi, [x]);
			const b = within(M1, 'buyers', lo, hi, [x]);
			return { id: `${x}-${g}`, size: x, label: `${SIZE_LABEL[x]}, ${text}`, n, b, earns: (b / n) * p.value[x] * p.margin };
		})
	);
	const sizeCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'leads', label: 'This month', group: 'Leads', format: 'int' },
			{ id: 'buyers', label: 'Would buy', group: 'If all were called', format: 'int' },
			{ id: 'rate', label: 'Buying rate', group: 'If all were called', format: 'pct1', rate: { num: 'buyers', den: 'leads' } },
			{ id: 'value', label: 'Average', group: 'Contract value', format: 'usd0' }
		],
		rows: GROUPS.map((g) => ({ id: g.id, label: g.label, values: { leads: g.n, buyers: g.b, rate: g.b / g.n, value: p.value[g.size] } }))
	};
	const G = Object.fromEntries(GROUPS.map((g) => [g.id, g]));

	const SAMPLE_BANDS: [number, number, string][] = [
		[0, 19, '0 to 19'],
		[20, 34, '20 to 34'],
		[35, 49, '35 to 49'],
		[50, 99, '50 or more']
	];
	const sampleRows = SAMPLE_BANDS.map(([lo, hi, label]) => {
		const r = within(M1, 'buyers', lo, hi) / within(M1, 'leads', lo, hi);
		// Half the usual sampling noise, so a flat band also passes an ordinary two-sample test.
		const bought = (per: string, rate: number) => Math.round((draw(seed, `sample|${per}|${lo}`, p.sample, rate) + p.sample * rate) / 2);
		return { id: `b${lo}`, label, n: p.sample, xb: bought('b', r), xa: bought('a', r) };
	});
	const buyrateCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'n', label: 'Each quarter', group: 'Leads called', format: 'int' },
			{ id: 'xB', label: 'Before hires', group: 'Bought', format: 'int' },
			{ id: 'xA', label: 'Since hires', group: 'Bought', format: 'int' },
			{ id: 'rB', label: 'Before hires', group: 'Buying rate', format: 'pct1', rate: { num: 'xB', den: 'n' } },
			{ id: 'rA', label: 'Since hires', group: 'Buying rate', format: 'pct1', rate: { num: 'xA', den: 'n' } }
		],
		rows: sampleRows.map((r) => ({ id: r.id, label: r.label, values: { n: r.n, xB: r.xb, xA: r.xa, rB: r.xb / r.n, rA: r.xa / r.n } }))
	};

	const attempts = (k: string) => 5.1 * (1 + uniform(seed, `attempts|${k}`, -0.015, 0.015));
	const attB = attempts('b');
	const attA = attempts('a');
	const timeCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'reps', label: 'Sales reps', format: 'int', before: REPS.before, after: REPS.after },
			{ id: 'capacity', label: 'Leads the team has time to call', format: 'int', before: cap0, after: cap },
			{ id: 'called', label: 'Leads called', format: 'int', before: now0.called, after: now1.called },
			{ id: 'attempts', label: 'Calls made per lead', format: 'idx1', before: attB, after: attA }
		]
	};

	const oldCalls = Math.round(now1.called * 0.51);
	const newCalls = now1.called - oldCalls;
	const oldWon = draw(seed, 'reps|old', oldCalls, won1 / now1.called);
	const newWon = won1 - oldWon;
	const repsCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'called', label: 'This month', group: 'Leads called', format: 'int' },
			{ id: 'won', label: 'This month', group: 'Contracts won', format: 'int' },
			{ id: 'rate', label: 'This month', group: 'Close rate', format: 'pct1', rate: { num: 'won', den: 'called' } }
		],
		rows: [
			{ id: 'old', label: 'Reps from before', values: { called: oldCalls, won: oldWon, rate: oldWon / oldCalls } },
			{ id: 'new', label: 'New reps', values: { called: newCalls, won: newWon, rate: newWon / newCalls } }
		],
		total: { id: 'total', label: 'All reps', values: { called: now1.called, won: won1, rate: won1 / now1.called } }
	};

	const SOURCES = ['Website', 'Partners', 'Trade shows'];
	const srcW = { before: [0.62, 0.24, 0.14], after: [0.595, 0.235, 0.17] };
	const over = { before: within(M0, 'leads', 50, 99), after: within(M1, 'leads', 50, 99) };
	const src = (['before', 'after'] as const).map((per) => {
		const n = allocate(per === 'before' ? n0 : n1, srcW[per]);
		const hi = allocate(over[per], n.map((x, i) => x * (1 + 0.04 * uniform(seed, `src|${per}|${i}`, -1, 1))));
		return { n, hi };
	});
	const sourceCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'nB', label: 'Before hires', group: 'Leads', format: 'int' },
			{ id: 'nA', label: 'This month', group: 'Leads', format: 'int' },
			{ id: 'hB', label: 'Before hires', group: 'Scoring 50+', format: 'int' },
			{ id: 'hA', label: 'This month', group: 'Scoring 50+', format: 'int' },
			{ id: 'rB', label: 'Before hires', group: 'Share scoring 50+', format: 'pct1', rate: { num: 'hB', den: 'nB' } },
			{ id: 'rA', label: 'This month', group: 'Share scoring 50+', format: 'pct1', rate: { num: 'hA', den: 'nA' } }
		],
		rows: SOURCES.map((label, i) => ({
			id: `src${i}`,
			label,
			values: { nB: src[0].n[i], nA: src[1].n[i], hB: src[0].hi[i], hA: src[1].hi[i], rB: src[0].hi[i] / src[0].n[i], rA: src[1].hi[i] / src[1].n[i] }
		})),
		total: { id: 'total', label: 'All sources', values: { nB: n0, nA: n1, hB: over.before, hA: over.after, rB: over.before / n0, rA: over.after / n1 } }
	};

	const DELAYS = ['Same day', 'Next day', 'Two or three days', 'Four days or more'];
	const delay = (per: string, n: number) => allocate(n, [0.46, 0.31, 0.16, 0.07].map((w, i) => w * (1 + 0.05 * uniform(seed, `delay|${per}|${i}`, -1, 1))));
	const dB = delay('b', now0.called);
	const dA = delay('a', now1.called);
	const speedCut: BarsData = {
		view: 'bars',
		measure: 'Share of leads called',
		format: 'pct1',
		categories: DELAYS.map((label, i) => ({ id: `d${i}`, label, before: dB[i] / now0.called, after: dA[i] / now1.called, nBefore: now0.called, nAfter: now1.called }))
	};

	// ── the simulator
	const totalBuyers = within(M1, 'buyers', 0, 99);
	const runs = [false, true].map((w) => STOPS.map((t) => run(M1, cap, t, w)));
	const outcomes: PolicyOutcome[][] = runs.map((r) =>
		r.map((o) => {
			const components = {
				won: { units: o.won, money: o.value * p.margin },
				calling: { units: o.called, money: -o.called * p.callCost },
				idle: { units: cap - o.called, money: -(cap - o.called) * p.callCost }
			};
			return {
				counts: { tp: o.buyers, fp: o.list - o.buyers, fn: totalBuyers - o.buyers, tn: n1 - o.list - (totalBuyers - o.buyers) },
				precision: o.list ? o.buyers / o.list : 0,
				recall: totalBuyers ? o.buyers / totalBuyers : 0,
				components,
				net: components.won.money + components.calling.money + components.idle.money
			};
		})
	);
	const policy: PolicyExport = {
		stops: STOPS,
		stopFormat: 'int',
		moneyFormat: 'usdc',
		toggles: ['weight'],
		outcomes,
		population: n1,
		current: { stop: STOPS.indexOf(CURRENT_CUT), toggles: { weight: false } }
	};
	const net = (c: number, s: number) => outcomes[c][s].net;
	const bestOf = (c: number) => outcomes[c].reduce((b, o, i) => (o.net > outcomes[c][b].net ? i : b), 0);
	const b0 = bestOf(0);
	const b1 = bestOf(1);
	const curNet = net(0, STOPS.indexOf(CURRENT_CUT));
	const prop = STOPS.indexOf(PROPOSED_CUT);
	const bestNet = net(1, b1);
	const best = runs[1][b1];
	const smallCut = Math.ceil((STOPS[b1] * p.value.medium) / p.value.small);
	const list20 = within(M1, 'leads', PROPOSED_CUT, 99);

	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const facts: Record<string, Fact> = {
		'leads.before': F(n0, 'int'),
		'leads.after': F(n1, 'int'),
		'leads.growth': F(n1 / n0 - 1, 'rel1'),
		'reps.before': F(REPS.before, 'int'),
		'reps.after': F(REPS.after, 'int'),
		'reps.growth': F(REPS.after / REPS.before - 1, 'rel1'),
		'won.before': F(won0, 'int'),
		'won.after': F(won1, 'int'),
		'won.growth': F(won1 / won0 - 1, 'rel1'),
		'value.before': F(now0.value, 'usdc'),
		'value.after': F(now1.value, 'usdc'),
		'value.growth': F(now1.value / now0.value - 1, 'rel1'),
		'capacity.perRep': F(p.leadsPerRep, 'int'),
		'capacity.before': F(cap0, 'int'),
		'capacity.after': F(cap, 'int'),
		'called.before': F(now0.called, 'int'),
		'called.after': F(now1.called, 'int'),
		'idle.leads': F(cap - now1.called, 'int'),
		'idle.share': F(1 - now1.called / cap, 'pct1'),
		'cost.call': F(p.callCost, 'usd0'),
		'cost.team': F(cap * p.callCost, 'usdc'),
		'money.margin': F(p.margin, 'pct1'),
		'score.max': F(100, 'int'),
		'close.old': F(oldWon / oldCalls, 'pct1'),
		'close.new': F(newWon / newCalls, 'pct1'),
		'sample.size': F(p.sample, 'int'),
		'sample.lowNow': F(sampleRows[0].xa / p.sample, 'pct1'),
		'sample.highNow': F(sampleRows[3].xa / p.sample, 'pct1'),
		'sample.highBefore': F(sampleRows[3].xb / p.sample, 'pct1'),
		'over.shareBefore': F(over.before / n0, 'pct1'),
		'over.shareAfter': F(over.after / n1, 'pct1'),
		'earn.largeLow': F(G['large-low'].earns, 'usd0'),
		'earn.largeHigh': F(G['large-high'].earns, 'usd0'),
		'earn.mediumHigh': F(G['medium-high'].earns, 'usd0'),
		'earn.mediumLow': F(G['medium-low'].earns, 'usd0'),
		'earn.smallHigh': F(G['small-high'].earns, 'usd0'),
		'earn.smallLow': F(G['small-low'].earns, 'usd0'),
		'rate.largeLow': F(G['large-low'].b / G['large-low'].n, 'pct1'),
		'rate.smallHigh': F(G['small-high'].b / G['small-high'].n, 'pct1'),
		'size.mediumValue': F(p.value.medium, 'usd0'),
		'size.smallValue': F(p.value.small, 'usd0'),
		'size.largeValue': F(p.value.large, 'usd0'),
		'policy.currentCut': F(CURRENT_CUT, 'int'),
		'policy.proposedCut': F(PROPOSED_CUT, 'int'),
		'policy.currentNet': F(curNet, 'usdc'),
		'policy.bestCut': F(STOPS[b1], 'int'),
		'policy.bestList': F(best.list, 'int'),
		'policy.bestCalled': F(best.called, 'int'),
		'policy.bestWon': F(best.won, 'int'),
		'policy.bestNet': F(bestNet, 'usdc'),
		'policy.gain': F(bestNet - curNet, 'usdc'),
		'policy.chanceCut': F(STOPS[b0], 'int'),
		'policy.chanceList': F(runs[0][b0].list, 'int'),
		'policy.chanceCalled': F(runs[0][b0].called, 'int'),
		'policy.chanceWon': F(runs[0][b0].won, 'int'),
		'policy.chanceNet': F(net(0, b0), 'usdc'),
		'policy.weightGain': F(bestNet - net(0, b0), 'usdc'),
		'policy.proposedList': F(runs[0][prop].list, 'int'),
		'policy.proposedCalled': F(runs[0][prop].called, 'int'),
		'policy.proposedWon': F(runs[0][prop].won, 'int'),
		'policy.proposedNet': F(net(0, prop), 'usdc'),
		'policy.weightedProposedNet': F(net(1, prop), 'usdc'),
		'reach.pct': F((100 * cap) / list20, 'idx1'),
		'reach.leads': F((over.after * cap) / list20, 'int')
	};

	// ── signals
	const bandFlat = BANDS.every((b) => isFlat(within(M0, 'leads', ...b), n0, within(M1, 'leads', ...b), n1));
	const signals: Record<string, boolean> = {
		listShort: over.after <= 0.65 * cap && over.before >= 0.85 * cap0,
		teamIdle: now1.called <= 0.65 * cap,
		scoreSharesFlat: bandFlat,
		largeLowBeatsSmallHigh: G['large-low'].earns >= 1.5 * G['small-high'].earns && G['large-low'].b / G['large-low'].n < G['small-high'].b / G['small-high'].n,
		rateRisesWithScore: isDown(sampleRows[3].xb, p.sample, sampleRows[0].xb, p.sample, 2) && isDown(sampleRows[3].xa, p.sample, sampleRows[0].xa, p.sample, 2),
		sampleRatesFlat: sampleRows.every((r) => isFlat(r.xb, r.n, r.xa, r.n, 1.96)),
		newRepsCloseAsWell: isFlat(oldWon, oldCalls, newWon, newCalls),
		sourceQualityFlat: SOURCES.every((_, i) => isFlat(src[0].hi[i], src[0].n[i], src[1].hi[i], src[1].n[i])),
		speedFlat: DELAYS.every((_, i) => isFlat(dB[i], now0.called, dA[i], now1.called))
	};

	// ── checks
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number) => checks.push({ name, ok: Math.abs(a - b) < 1e-6, detail: `${a} vs ${b}` });
	const ok = (name: string, cond: boolean, detail?: string) => checks.push({ name, ok: cond, detail });
	const span = bestNet - curNet;
	eq('simulator today = this month’s leads called', outcomes[0][policy.current.stop].components.calling.units, now1.called);
	eq('simulator today = this month’s contracts', outcomes[0][policy.current.stop].components.won.units, won1);
	eq('score bands sum to this month’s leads', sumOf(bandsCut.rows.map((r) => r.values.nA as number)), n1);
	eq('sources sum to the list', sumOf(src[1].hi), now1.list);
	ok('leads grew by more than noise-level change in their mix, and contracts hardly moved', REPS.after / REPS.before === 2 && Math.abs(won1 / won0 - 1) < 0.2);
	ok('a quarter holds enough high scorers for the sample', 3 * over.before > 1.5 * p.sample && 3 * over.after > 1.5 * p.sample);
	ok('the weakest group still earns more than a call costs', Math.min(...GROUPS.map((g) => g.earns)) === G['small-low'].earns && G['small-low'].earns > 1.2 * p.callCost);
	ok('the team can call about one lead in ten', Math.abs(cap / n1 - 0.1) < 0.006, (cap / n1).toFixed(3));
	ok('large firms above the cut buy more often than those below it', G['large-high'].earns > 1.2 * G['large-low'].earns);
	ok('weighting wins fewer contracts than the best cut on the score alone', best.won < runs[0][b0].won);
	ok('weighting by value wins', bestNet > net(0, b0));
	ok('the best cut’s list fills the team closely', Math.abs(best.list / cap - 1) <= 0.13, `${best.list} vs ${cap}`);
	ok('the best cut is not today’s number', STOPS[b1] <= CURRENT_CUT - 4, String(STOPS[b1]));
	ok('the proposed cut still beats today', net(0, prop) > curNet);
	ok('the proposed cut scores zero on the score alone and little when weighted', (bestNet - net(0, prop)) / span >= 0.5 && (bestNet - net(1, prop)) / span >= 0.4, `${((bestNet - net(0, prop)) / span).toFixed(2)} ${((bestNet - net(1, prop)) / span).toFixed(2)}`);
	ok('no small firm clears the best weighted cut', smallCut > SCORE_MAX - 1, String(smallCut));
	ok('called leads’ close rate change is within noise', Math.abs(won1 / now1.called - won0 / now0.called) <= FLAT_K * seDiff(won0 / now0.called, now0.called, won1 / now1.called, now1.called));

	const capShown = round(facts['capacity.after'].value as number, 'int');
	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: (d) => capShown - ['s50', 's60', 's70'].reduce((a, r) => a + d.cell('bands', r, 'nA'), 0),
			wrong: {
				'one-band': (d) => capShown - d.cell('bands', 's50', 'nA'),
				'all-leads': (d) => d.cell('bands', 'total', 'nA') - capShown
			}
		},
		q4: {
			fromDisplay: (d) => (100 * capShown) / ['s20', 's30', 's40', 's50', 's60', 's70'].reduce((a, r) => a + d.cell('bands', r, 'nA'), 0),
			wrong: {
				'all-leads': (d) => (100 * capShown) / d.cell('bands', 'total', 'nA'),
				'list-share': (d) => (100 * ['s50', 's60', 's70'].reduce((a, r) => a + d.cell('bands', r, 'nA'), 0)) / ['s20', 's30', 's40', 's50', 's60', 's70'].reduce((a, r) => a + d.cell('bands', r, 'nA'), 0),
				'top-first': () => 100
			}
		}
	};

	const usd = (x: number) => display(x, 'usdc');
	return {
		cuts: { bands: bandsCut, size: sizeCut, buyrate: buyrateCut, time: timeCut, reps: repsCut, source: sourceCut, speed: speedCut },
		facts,
		signals,
		methods,
		checks,
		policy: { q3: policy },
		cells: SIZES.flatMap((x) => M1[x].leads.map((leads, score) => ({ firm_size: x, score, leads, buyers_if_called: M1[x].buyers[score], contract_value: p.value[x] }))),
		report: [
			`leads ${n1}, capacity ${cap}; at 50: ${now1.list} on the list (before: ${now0.list} of ${cap0}); won ${won0} → ${won1}`,
			`best weighted ${STOPS[b1]} list ${best.list} net ${usd(bestNet)}; best unweighted ${STOPS[b0]} list ${runs[0][b0].list} net ${usd(net(0, b0))}; today ${usd(curNet)}; cut 20 ${usd(net(0, prop))} / weighted ${usd(net(1, prop))}`,
			`earns per call: ${GROUPS.map((g) => `${g.id} $${g.earns.toFixed(0)}`).join(', ')}; small firms need ${smallCut}`,
			`weighted nets near best: ${[-2, -1, 0, 1, 2].map((k) => `${STOPS[b1 + k]}:${usd(net(1, b1 + k))}(${runs[1][b1 + k].list})`).join(' ')}`
		]
	};
}

export default { build } satisfies CaseModel;
