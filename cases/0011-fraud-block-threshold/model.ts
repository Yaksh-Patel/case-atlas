// Case 0011: confirmed fraud rose; set the fraud-block threshold (POL, payments).
//
// Story: two months of card payments at Corvelle's merchants, built as counts by merchant
// category, card history (first time Corvelle sees the card, or seen before) and fraud score.
//   ring     fraudsters with stolen cards hit digital-goods merchants (gift cards, top-ups) this
//            month. Their cards are new to Corvelle, and the score still gives them high scores,
//            so the threshold can catch them.
//   decoys   payments grew a little (fraud grew far more); the score still ranks fraud as well
//            as last month; disputes about real purchases (not received, not as described) are flat.
// The simulator blocks this month's payments scoring at or above a threshold. With step-up on,
// payments in the band just below the threshold get a 3-D Secure challenge instead of going
// through: most fraud fails it, and some genuine customers give up. Money is counts × the
// per-payment costs the brief states, so the best threshold without step-up sits exactly where
// the fraud share of the marginal payments crosses the break-even the why-question asks for.

import {
	display,
	draw,
	FLAT_K,
	isDown,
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
	type Row,
	type TableData,
	type TilesData
} from '../../src/lib/case-kit/index.ts';

const PERIODS = ['before', 'after'] as const;
const CATS = ['digital', 'goods', 'travel', 'services'] as const;
const HIST = ['new', 'seen'] as const;
type Period = (typeof PERIODS)[number];
type Cat = (typeof CATS)[number];
type Hist = (typeof HIST)[number];

const SCORE_MAX = 100; // scores run 0–99
const STOPS = Array.from({ length: 31 }, (_, i) => 40 + 2 * i); // block at or above: 40, 42, … 100
const CURRENT_THRESHOLD = 80;
const STEPUP_WIDTH = 10;
const BANDS: [number, number][] = [
	[0, 39],
	[40, 49],
	[50, 59],
	[60, 69],
	[70, 79],
	[80, 89],
	[90, 99]
];

interface Group {
	period: Period;
	cat: Cat;
	hist: Hist;
	payments: number;
	fraud: number;
	/** Largest possible noise in the fraud count (one capped draw, plus rounding). */
	bFraud: number;
	/** Counts by score 0–99. */
	genuineByScore: number[];
	fraudByScore: number[];
}

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	return {
		payments0: { digital: j('pay.digital', 330_000, 12_000), goods: j('pay.goods', 960_000, 25_000), travel: j('pay.travel', 220_000, 9_000), services: j('pay.services', 290_000, 10_000) } as Record<Cat, number>,
		growth: j('growth', 1.03, 0.008),
		newShare: { digital: 0.3, goods: 0.2, travel: 0.22, services: 0.18 } as Record<Cat, number>,
		// fraud per payment, by card history
		fraudRate: {
			digital: { new: 0.014, seen: 0.0018 },
			goods: { new: 0.0055, seen: 0.0007 },
			travel: { new: 0.008, seen: 0.001 },
			services: { new: 0.005, seen: 0.0006 }
		} as Record<Cat, Record<Hist, number>>,
		/** This month's fraud rate on new cards at digital-goods merchants (the ring). */
		ringRate: j('ringRate', 0.042, 0.003),
		score: { genuine: { new: [30, 14], seen: [22, 14] }, fraud: [j('score.fraudMean', 73, 1.5), 12] } as { genuine: Record<Hist, [number, number]>; fraud: [number, number] },
		amount: {
			genuine: { digital: 38, goods: 74, travel: 210, services: 65 } as Record<Cat, number>,
			fraud: { digital: j('amt.fd', 62, 4), goods: j('amt.fg', 135, 8), travel: j('amt.ft', 240, 12), services: j('amt.fs', 90, 6) } as Record<Cat, number>
		},
		// per-payment money, whole dollars as the brief states them
		fee: Math.round(j('fee', 22, 2.4)),
		margin: Math.round(j('margin', 11, 1.4)),
		future: Math.round(j('future', 12, 2.4)),
		/** 3-D Secure: share of fraudulent payments that fail the challenge; share of genuine customers who give up. */
		stepupFail: j('stepupFail', 0.85, 0.03),
		stepupAbandon: j('stepupAbandon', 0.11, 0.015),
		// disputes about real purchases, per payment (flat)
		reasons: { notReceived: 0.00021, notDescribed: 0.00016, other: 0.00009 },
		fraudChargebackShare: 0.8
	};
}
type Params = ReturnType<typeof params>;

/** A discretised normal over scores 0–99, with a little seeded unevenness, as weights. */
function scoreWeights(seed: number, key: string, mean: number, sd: number): number[] {
	const w: number[] = [];
	for (let s = 0; s < SCORE_MAX; s++) {
		const lo = s === 0 ? -Infinity : s - 0.5;
		const hi = s === SCORE_MAX - 1 ? Infinity : s + 0.5;
		const cdf = (x: number) => (x === Infinity ? 1 : x === -Infinity ? 0 : 0.5 * (1 + erf((x - mean) / (sd * Math.SQRT2))));
		w.push((cdf(hi) - cdf(lo)) * (1 + 0.03 * z(seed, `${key}|${s}`)));
	}
	return w;
}
function erf(x: number): number {
	// Abramowitz–Stegun 7.1.26
	const t = 1 / (1 + 0.3275911 * Math.abs(x));
	const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
	return x >= 0 ? y : -y;
}
/** Share n out over the weights, whole numbers, largest remainder (sums to n exactly). */
function allocate(n: number, w: number[]): number[] {
	const tot = w.reduce((a, b) => a + b, 0);
	const raw = w.map((x) => (n * x) / tot);
	const out = raw.map(Math.floor);
	let left = n - out.reduce((a, b) => a + b, 0);
	const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
	for (const [, i] of order) {
		if (left <= 0) break;
		out[i]++;
		left--;
	}
	return out;
}

function generate(seed: number, p: Params): Group[] {
	const groups: Group[] = [];
	for (const period of PERIODS)
		for (const cat of CATS)
			for (const hist of HIST) {
				const payments = Math.round(p.payments0[cat] * (period === 'after' ? p.growth : 1) * (hist === 'new' ? p.newShare[cat] : 1 - p.newShare[cat]));
				const r = period === 'after' && cat === 'digital' && hist === 'new' ? p.ringRate : p.fraudRate[cat][hist];
				const k = `${period}|${cat}|${hist}`;
				const fraud = draw(seed, k + '|fraud', payments, r);
				const [gm, gs] = p.score.genuine[hist];
				const [fm, fs] = p.score.fraud;
				groups.push({
					period,
					cat,
					hist,
					payments,
					fraud,
					bFraud: 2.5 * Math.sqrt(r * (1 - r) * payments) + 0.5,
					genuineByScore: allocate(payments - fraud, scoreWeights(seed, k + '|g', gm, gs)),
					fraudByScore: allocate(fraud, scoreWeights(seed, k + '|f', fm, fs))
				});
			}
	return groups;
}

type Filter = Partial<Pick<Group, 'period' | 'cat' | 'hist'>> & { cats?: Cat[] };
const pick = (gs: Group[], f: Filter) =>
	gs.filter((g) => (!f.period || g.period === f.period) && (!f.cat || g.cat === f.cat) && (!f.hist || g.hist === f.hist) && (!f.cats || f.cats.includes(g.cat)));
const total = (gs: Group[], m: 'payments' | 'fraud' | 'bFraud', f: Filter = {}) => pick(gs, f).reduce((a, g) => a + g[m], 0);
const byScore = (gs: Group[], which: 'genuineByScore' | 'fraudByScore', f: Filter = {}) => {
	const out = new Array(SCORE_MAX).fill(0);
	for (const g of pick(gs, f)) g[which].forEach((n, s) => (out[s] += n));
	return out;
};
const inBand = (xs: number[], lo: number, hi: number) => xs.slice(lo, hi + 1).reduce((a, b) => a + b, 0);

// ───────────────────────── The policy table ─────────────────────────

interface Money {
	/** Cost of a fraudulent payment let through: its average amount plus the chargeback fee. */
	fraud: number;
	/** Cost of a genuine payment blocked, or a genuine customer lost at the challenge. */
	genuine: number;
}

interface Population {
	g: number[];
	f: number[];
	/** Per score: fraudulent payments that would fail a challenge; genuine customers who would give up. */
	fail: number[];
	abandon: number[];
}

function outcome(pop: Population, m: Money, threshold: number, stepup: boolean): PolicyOutcome {
	let tp = 0;
	let blockedGenuine = 0;
	let abandoned = 0;
	const F = pop.f.reduce((a, b) => a + b, 0);
	const G = pop.g.reduce((a, b) => a + b, 0);
	for (let s = 0; s < SCORE_MAX; s++) {
		if (s >= threshold) {
			tp += pop.f[s];
			blockedGenuine += pop.g[s];
		} else if (stepup && s >= threshold - STEPUP_WIDTH) {
			tp += pop.fail[s];
			abandoned += pop.abandon[s];
		}
	}
	const fp = blockedGenuine + abandoned;
	const fn = F - tp;
	const tn = G - fp;
	const components = {
		passed: { units: fn, money: -fn * m.fraud },
		blocked: { units: blockedGenuine, money: -blockedGenuine * m.genuine },
		abandoned: { units: abandoned, money: -abandoned * m.genuine }
	};
	return {
		counts: { tp, fp, tn, fn },
		precision: tp + fp ? tp / (tp + fp) : 0,
		recall: F ? tp / F : 0,
		components,
		net: components.passed.money + components.blocked.money + components.abandoned.money
	};
}

function policyTable(pop: Population, m: Money): PolicyExport {
	const outcomes: PolicyOutcome[][] = [false, true].map((on) => STOPS.map((t) => outcome(pop, m, t, on)));
	return {
		stops: STOPS,
		stopFormat: 'int',
		moneyFormat: 'usdc',
		toggles: ['stepup'],
		outcomes,
		population: pop.g.reduce((a, b) => a + b, 0) + pop.f.reduce((a, b) => a + b, 0),
		current: { stop: STOPS.indexOf(CURRENT_THRESHOLD), toggles: { stepup: false } }
	};
}

// ───────────────────────── Build ─────────────────────────

function build(seed: number): ModelBuild {
	const p = params(seed);
	const all = generate(seed, p);
	const B = { period: 'before' } as const;
	const A = { period: 'after' } as const;
	const payB = total(all, 'payments', B);
	const payA = total(all, 'payments', A);
	const frB = total(all, 'fraud', B);
	const frA = total(all, 'fraud', A);

	// ── money (amounts)
	const valueOf = (f: Filter) =>
		pick(all, f).reduce((a, g) => a + (g.payments - g.fraud) * p.amount.genuine[g.cat] + g.fraud * p.amount.fraud[g.cat], 0);
	const fraudValueOf = (f: Filter) => pick(all, f).reduce((a, g) => a + g.fraud * p.amount.fraud[g.cat], 0);
	const valB = valueOf(B);
	const valA = valueOf(A);
	const fraudAmount = Math.round(fraudValueOf(A) / frA);
	const money: Money = { fraud: fraudAmount + p.fee, genuine: p.margin + p.future };

	// ── cut: fraud by merchant category
	const CAT_LABEL: Record<Cat, string> = { digital: 'Digital goods', goods: 'Physical goods', travel: 'Travel', services: 'Services' };
	const catRow = (id: string, label: string, f: Filter): Row => {
		const pb = total(all, 'payments', { ...B, ...f });
		const pa = total(all, 'payments', { ...A, ...f });
		const fb = total(all, 'fraud', { ...B, ...f });
		const fa = total(all, 'fraud', { ...A, ...f });
		return { id, label, values: { paymentsB: pb, paymentsA: pa, fraudB: fb, fraudA: fa, rateB: fb / pb, rateA: fa / pa } };
	};
	const categoryCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'paymentsB', label: 'Last month', group: 'Payments', format: 'int' },
			{ id: 'paymentsA', label: 'This month', group: 'Payments', format: 'int' },
			{ id: 'fraudB', label: 'Last month', group: 'Confirmed fraud', format: 'int' },
			{ id: 'fraudA', label: 'This month', group: 'Confirmed fraud', format: 'int' },
			{ id: 'rateB', label: 'Last month', group: 'Fraud rate', format: 'pct2', rate: { num: 'fraudB', den: 'paymentsB' } },
			{ id: 'rateA', label: 'This month', group: 'Fraud rate', format: 'pct2', rate: { num: 'fraudA', den: 'paymentsA' } }
		],
		rows: CATS.map((c) => catRow(c, CAT_LABEL[c], { cat: c })),
		total: catRow('total', 'All merchants', {})
	};

	// ── cut: fraud by score band
	const gA = byScore(all, 'genuineByScore', A);
	const fA = byScore(all, 'fraudByScore', A);
	const fB = byScore(all, 'fraudByScore', B);
	const bandRow = (lo: number, hi: number): Row => {
		const fr = inBand(fA, lo, hi);
		const pay = fr + inBand(gA, lo, hi);
		return {
			id: `s${lo}`,
			label: `${lo} to ${hi}`,
			values: { paymentsA: pay, fraudA: fr, fraudRateA: fr / pay, shareB: inBand(fB, lo, hi) / frB, shareA: fr / frA }
		};
	};
	const scoresCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'paymentsA', label: 'This month', group: 'Payments', format: 'int' },
			{ id: 'fraudA', label: 'This month', group: 'Confirmed fraud', format: 'int' },
			{ id: 'fraudRateA', label: 'Share of the band', group: 'Confirmed fraud', format: 'pct1', rate: { num: 'fraudA', den: 'paymentsA' } },
			{ id: 'shareB', label: 'Last month', group: 'Share of all fraud', format: 'pct1', share: true },
			{ id: 'shareA', label: 'This month', group: 'Share of all fraud', format: 'pct1', share: true }
		],
		rows: BANDS.map(([lo, hi]) => bandRow(lo, hi)),
		total: { id: 'total', label: 'All scores', values: { paymentsA: payA, fraudA: frA, fraudRateA: frA / payA, shareB: null, shareA: null } }
	};

	// ── cut: disputes by reason (per ten thousand payments)
	const reasonCount = (per: Period, key: keyof Params['reasons']) => draw(seed, `reason|${per}|${key}`, per === 'before' ? payB : payA, p.reasons[key]);
	// Only a payment that went through can be charged back: fraud scoring below today's threshold.
	const passedFraud = (per: Period) => inBand(per === 'before' ? fB : fA, 0, CURRENT_THRESHOLD - 1);
	const fraudCb = (per: Period) => draw(seed, `reason|${per}|fraud`, passedFraud(per), p.fraudChargebackShare);
	const REASONS = [
		['fraud', 'Fraud: cardholder did not make the payment'],
		['notReceived', 'Item or service not received'],
		['notDescribed', 'Not as described'],
		['other', 'Duplicate or other']
	] as const;
	const reasonN = (per: Period, id: (typeof REASONS)[number][0]) => (id === 'fraud' ? fraudCb(per) : reasonCount(per, id));
	const reasonsCut: BarsData = {
		view: 'bars',
		measure: 'Chargebacks per ten thousand payments',
		format: 'idx1',
		categories: REASONS.map(([id, label]) => ({
			id,
			label,
			before: (10_000 * reasonN('before', id)) / payB,
			after: (10_000 * reasonN('after', id)) / payA,
			nBefore: payB,
			nAfter: payA
		}))
	};

	// ── cut: fraud by card history
	const histRate = (per: Period, h: Hist) => total(all, 'fraud', { period: per, hist: h }) / total(all, 'payments', { period: per, hist: h });
	const newcardsCut: BarsData = {
		view: 'bars',
		measure: 'Fraud rate',
		format: 'pct2',
		categories: [
			{ id: 'new', label: 'Card new to Corvelle', before: histRate('before', 'new'), after: histRate('after', 'new'), nBefore: total(all, 'payments', { ...B, hist: 'new' }), nAfter: total(all, 'payments', { ...A, hist: 'new' }) },
			{ id: 'seen', label: 'Card seen before', before: histRate('before', 'seen'), after: histRate('after', 'seen'), nBefore: total(all, 'payments', { ...B, hist: 'seen' }), nAfter: total(all, 'payments', { ...A, hist: 'seen' }) }
		]
	};

	// ── cut: volume and value
	const volumeCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'payments', label: 'Payments', format: 'int', before: payB, after: payA },
			{ id: 'value', label: 'Payment value', format: 'usdc', before: valB, after: valA },
			{ id: 'fraud', label: 'Confirmed fraud payments', format: 'int', before: frB, after: frA },
			{ id: 'fraudBps', label: 'Fraud, basis points of payment value', format: 'idx1', before: (10_000 * fraudValueOf(B)) / valB, after: (10_000 * fraudValueOf(A)) / valA }
		]
	};

	// ── the policy (simulator): this month's payments
	const pop: Population = {
		g: gA,
		f: fA,
		fail: fA.map((n, s) => draw(seed, `stepup|fail|${s}`, n, p.stepupFail)),
		abandon: gA.map((n, s) => draw(seed, `stepup|abandon|${s}`, n, p.stepupAbandon))
	};
	const policy = policyTable(pop, money);
	const net = (c: number, s: number) => policy.outcomes[c][s].net;
	const bestOf = (c: number) => policy.outcomes[c].reduce((b, o, i) => (o.net > policy.outcomes[c][b].net ? i : b), 0);
	const best = [0, 1].map((c) => ({ combo: c, stop: bestOf(c) })).reduce((a, b) => (net(b.combo, b.stop) > net(a.combo, a.stop) ? b : a));
	const cur = policy.current.stop;
	const bestNet = net(best.combo, best.stop);
	const curNet = net(0, cur);
	const span = bestNet - curNet;
	const bestOff = bestOf(0);
	const breakEven = money.genuine / (money.fraud + money.genuine);
	const marginal = (c: number, lo: number, hi: number) => {
		const a = policy.outcomes[c][lo].counts;
		const b = policy.outcomes[c][hi].counts;
		const d = a.tp + a.fp - b.tp - b.fp;
		return d ? (a.tp - b.tp) / d : NaN;
	};
	const bo = policy.outcomes[best.combo][best.stop];
	const co = policy.outcomes[0][cur];
	const lowest = policy.outcomes[0][0];
	// The same sums without step-up on other populations: last month's payments, and this month's
	// with one threshold for digital goods and another for the rest.
	const bestNoStepup = (g: number[], f: number[]) => {
		const empty = new Array(SCORE_MAX).fill(0);
		const outs = STOPS.map((t) => outcome({ g, f, fail: empty, abandon: empty }, money, t, false));
		const i = outs.reduce((b, o, k) => (o.net > outs[b].net ? k : b), 0);
		return { stop: STOPS[i], cost: -outs[i].net };
	};
	const lastMonth = bestNoStepup(byScore(all, 'genuineByScore', B), fB);
	const others = CATS.filter((c) => c !== 'digital');
	const splitDigital = bestNoStepup(byScore(all, 'genuineByScore', { ...A, cat: 'digital' }), byScore(all, 'fraudByScore', { ...A, cat: 'digital' }));
	const splitOther = bestNoStepup(byScore(all, 'genuineByScore', { ...A, cats: others }), byScore(all, 'fraudByScore', { ...A, cats: others }));

	// ── facts
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const rowOf = (t: TableData, id: string) => (t.total?.id === id ? t.total : t.rows.find((r) => r.id === id)!).values;
	const dig = rowOf(categoryCut, 'digital');
	const high = (fs: number[], tot: number) => inBand(fs, 70, 99) / tot;
	const facts: Record<string, Fact> = {
		'fraud.before': F(frB, 'int'),
		'fraud.after': F(frA, 'int'),
		'fraud.growth': F(frA / frB - 1, 'rel1'),
		'payments.before': F(payB, 'int'),
		'payments.after': F(payA, 'int'),
		'payments.growth': F(payA / payB - 1, 'rel1'),
		'rate.before': F(frB / payB, 'pct2'),
		'rate.after': F(frA / payA, 'pct2'),
		'rate.changeBps': F((frA / payA - frB / payB) * 10_000, 'bps'),
		'fraudValue.before': F(fraudValueOf(B), 'usdc'),
		'fraudValue.after': F(fraudValueOf(A), 'usdc'),
		'fraudValue.growth': F(fraudValueOf(A) / fraudValueOf(B) - 1, 'rel1'),
		'digital.rateBefore': F(dig.rateB as number, 'pct2'),
		'digital.rateAfter': F(dig.rateA as number, 'pct2'),
		'digital.extraFraud': F((dig.fraudA as number) - (dig.fraudB as number), 'int'),
		'digital.shareOfRise': F(((dig.fraudA as number) - (dig.fraudB as number)) / (frA - frB), 'pct1'),
		'newcard.rateBefore': F(histRate('before', 'new'), 'pct2'),
		'newcard.rateAfter': F(histRate('after', 'new'), 'pct2'),
		'high.shareBefore': F(high(fB, frB), 'pct1'),
		'high.shareAfter': F(high(fA, frA), 'pct1'),
		'score.max': F(SCORE_MAX - 1, 'int'),
		'score.highFrom': F(70, 'int'),
		'cost.fraudAmount': F(fraudAmount, 'usd0'),
		'cost.fee': F(p.fee, 'usd0'),
		'cost.fraud': F(money.fraud, 'usd0'),
		'cost.margin': F(p.margin, 'usd0'),
		'cost.future': F(p.future, 'usd0'),
		'cost.genuine': F(money.genuine, 'usd0'),
		'stepup.width': F(STEPUP_WIDTH, 'int'),
		'stepup.fail': F(p.stepupFail, 'pct1'),
		'stepup.abandon': F(p.stepupAbandon, 'pct1'),
		'policy.population': F(policy.population, 'int'),
		'policy.currentThreshold': F(CURRENT_THRESHOLD, 'int'),
		'policy.currentNet': F(curNet, 'usdc'),
		'policy.currentCost': F(-curNet, 'usdc'),
		'policy.currentBlocked': F(co.counts.tp + co.counts.fp, 'int'),
		'policy.currentPassed': F(co.counts.fn, 'int'),
		'policy.currentGenuine': F(co.counts.fp, 'int'),
		'policy.bestThreshold': F(STOPS[best.stop], 'int'),
		'policy.bestBandLow': F(STOPS[best.stop] - STEPUP_WIDTH, 'int'),
		'policy.bestNet': F(bestNet, 'usdc'),
		'policy.bestCost': F(-bestNet, 'usdc'),
		'policy.gain': F(span, 'usdc'),
		'policy.bestPassed': F(bo.counts.fn, 'int'),
		'policy.bestGenuine': F(bo.counts.fp, 'int'),
		'policy.bestRecall': F(bo.recall, 'pct1'),
		'policy.currentRecall': F(co.recall, 'pct1'),
		'policy.noStepupThreshold': F(STOPS[bestOff], 'int'),
		'policy.noStepupCost': F(-net(0, bestOff), 'usdc'),
		'policy.stepupGain': F(bestNet - net(0, bestOff), 'usdc'),
		'policy.lastMonthThreshold': F(lastMonth.stop, 'int'),
		'policy.splitDigital': F(splitDigital.stop, 'int'),
		'policy.splitOther': F(splitOther.stop, 'int'),
		'policy.splitCost': F(splitDigital.cost + splitOther.cost, 'usdc'),
		'policy.marginBelow': F(marginal(0, bestOff - 1, bestOff), 'pct1'),
		'policy.marginAbove': F(marginal(0, bestOff, bestOff + 1), 'pct1'),
		'policy.lowestThreshold': F(STOPS[0], 'int'),
		'policy.lowestCost': F(-lowest.net, 'usdc'),
		'policy.lowestGenuine': F(lowest.counts.fp, 'int'),
		'breakEven.pct': F(100 * breakEven, 'idx1')
	};

	// ── signals (the evidence claims, checked)
	const flatFraud = (f: Filter) => {
		const xb = total(all, 'fraud', { ...B, ...f });
		const nb = total(all, 'payments', { ...B, ...f });
		const xa = total(all, 'fraud', { ...A, ...f });
		const na = total(all, 'payments', { ...A, ...f });
		// within 4 se, or within the largest change the capped draws behind the row can make
		const bound = total(all, 'bFraud', { ...B, ...f }) / nb + total(all, 'bFraud', { ...A, ...f }) / na;
		return Math.abs(xa / na - xb / nb) <= Math.max(FLAT_K * seDiff(xb / nb, nb, xa / na, na), bound);
	};
	const fraudUp = (f: Filter) => isDown(total(all, 'fraud', { ...A, ...f }), total(all, 'payments', { ...A, ...f }), total(all, 'fraud', { ...B, ...f }), total(all, 'payments', { ...B, ...f }));
	const bandRates = BANDS.map(([lo, hi]) => inBand(fA, lo, hi) / (inBand(fA, lo, hi) + inBand(gA, lo, hi)));
	const reasonFlat = (id: 'notReceived' | 'notDescribed' | 'other') => {
		const xb = reasonN('before', id);
		const xa = reasonN('after', id);
		return Math.abs(xa / payA - xb / payB) <= FLAT_K * seDiff(xb / payB, payB, xa / payA, payA);
	};
	const signals: Record<string, boolean> = {
		digitalFraudUp: fraudUp({ cat: 'digital' }) && (dig.rateA as number) >= 1.8 * (dig.rateB as number),
		otherCategoriesFlat: (['goods', 'travel', 'services'] as const).every((c) => flatFraud({ cat: c })),
		fraudRateUp: fraudUp({}) && frA / payA >= 1.4 * (frB / payB),
		fraudStillScoresHigh: high(fA, frA) >= 0.5 && Math.abs(high(fA, frA) - high(fB, frB)) <= 0.05 && bandRates.every((r, i) => i === 0 || r > bandRates[i - 1]),
		nonFraudReasonsFlat: reasonFlat('notReceived') && reasonFlat('notDescribed') && reasonFlat('other'),
		newCardFraudUp: fraudUp({ hist: 'new' }) && flatFraud({ hist: 'seen' }),
		fraudOutpacesPayments: frA / frB - 1 >= 0.3 && frA / frB - 1 >= 5 * (payA / payB - 1)
	};

	// ── identity checks
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number, tol = 1e-9) => checks.push({ name, ok: Math.abs(a - b) <= tol, detail: `${a} vs ${b}` });
	eq('category table total payments = KPI', categoryCut.total!.values.paymentsA as number, payA);
	eq('category table total fraud = KPI', categoryCut.total!.values.fraudA as number, frA);
	eq('score bands sum to this month’s payments', scoresCut.rows.reduce((a, r) => a + (r.values.paymentsA as number), 0), payA);
	eq('score bands sum to this month’s fraud', scoresCut.rows.reduce((a, r) => a + (r.values.fraudA as number), 0), frA);
	eq('policy population = this month’s payments', policy.population, payA);
	eq('card-history bars sum to payments', newcardsCut.categories.reduce((a, c) => a + (c.nAfter ?? 0), 0), payA);
	for (const g of all) eq(`scores sum to the group (${g.period} ${g.cat} ${g.hist})`, g.genuineByScore.reduce((a, b) => a + b, 0) + g.fraudByScore.reduce((a, b) => a + b, 0), g.payments);
	const se = seDiff(frB / payB, payB, frA / payA, payA);
	checks.push({ name: 'headline change in fraud rate ≥ 3 × noise', ok: frA / payA - frB / payB >= 3 * se, detail: `${((frA / payA - frB / payB) / se).toFixed(1)} se` });
	checks.push({ name: 'the optimum has step-up on', ok: best.combo === 1, detail: `combo ${best.combo}` });
	checks.push({ name: 'step-up moves the best threshold up', ok: STOPS[best.stop] > STOPS[bestOff] });
	// Money is counts × the brief's per-payment costs, so without step-up the best threshold sits
	// where the fraud share of the marginal payments crosses the break-even.
	const mBelow = marginal(0, bestOff - 1, bestOff);
	const mAbove = marginal(0, bestOff, bestOff + 1);
	checks.push({
		name: 'without step-up, payments one stop below the best threshold are below break-even; one stop above, above it',
		ok: !(mBelow > breakEven) && !(mAbove < breakEven),
		detail: `${mBelow.toFixed(3)} < ${breakEven.toFixed(3)} < ${mAbove.toFixed(3)}`
	});
	checks.push({ name: 'blocking at the lowest threshold earns no credit (regret ≥ 50%)', ok: (bestNet - lowest.net) / span >= 0.5, detail: ((bestNet - lowest.net) / span).toFixed(2) });
	checks.push({ name: 'today’s threshold lets through more fraud than the best rule', ok: co.counts.fn > bo.counts.fn });
	checks.push({ name: 'fraud chargebacks ≤ fraud let through today', ok: fraudCb('after') <= co.counts.fn && fraudCb('before') <= passedFraud('before'), detail: `${fraudCb('after')} vs ${co.counts.fn}` });
	checks.push({ name: 'last month’s best threshold was already well under today’s, and within three stops of this month’s', ok: lastMonth.stop <= CURRENT_THRESHOLD - 8 && Math.abs(lastMonth.stop - STOPS[bestOff]) <= 6, detail: `${lastMonth.stop} vs ${STOPS[bestOff]}` });
	checks.push({ name: 'a separate digital threshold is lower and costs less than one threshold', ok: splitDigital.stop < splitOther.stop && splitDigital.cost + splitOther.cost < -net(0, bestOff), detail: `${splitDigital.stop} / ${splitOther.stop}` });
	const riseShare = ((dig.fraudA as number) - (dig.fraudB as number)) / (frA - frB);
	checks.push({ name: 'digital goods carry all of the rise, give or take noise', ok: riseShare >= 0.9 && riseShare <= 1.1, detail: riseShare.toFixed(3) });

	// ── numeric question: working from the brief's figures, and the named wrong methods
	const shown = (name: string) => round(facts[name].value as number, facts[name].format);
	const c = { A: shown('cost.fraudAmount'), fee: shown('cost.fee'), m: shown('cost.margin'), v: shown('cost.future') };
	const methods: ModelBuild['methods'] = {
		q3: {
			fromDisplay: () => (100 * (c.m + c.v)) / (c.A + c.fee + c.m + c.v),
			wrong: {
				odds: () => (100 * (c.m + c.v)) / (c.A + c.fee),
				'no-fee': () => (100 * (c.m + c.v)) / (c.A + c.m + c.v),
				'margin-only': () => (100 * c.m) / (c.A + c.fee + c.m)
			}
		}
	};

	const usd = (x: number) => display(x, 'usdc');
	const report = [
		`population ${policy.population} payments, ${frA} fraud; cost per fraud let through $${money.fraud}, per genuine lost $${money.genuine}; break-even ${(100 * breakEven).toFixed(1)}%`,
		`optimum: block at ${STOPS[best.stop]}, step-up ${best.combo ? 'on' : 'off'}, net ${usd(bestNet)}; current ${CURRENT_THRESHOLD} off, net ${usd(curNet)}; without step-up best ${STOPS[bestOff]} net ${usd(net(0, bestOff))}`,
		`marginal fraud share without step-up below/above ${(100 * mBelow).toFixed(1)}% / ${(100 * mAbove).toFixed(1)}%; fraud share by band ${bandRates.map((r) => (100 * r).toFixed(1)).join(' / ')}`,
		`fraud ≥ 70: last month ${(100 * high(fB, frB)).toFixed(1)}%, this month ${(100 * high(fA, frA)).toFixed(1)}%; digital ${(100 * (dig.rateB as number)).toFixed(2)}% → ${(100 * (dig.rateA as number)).toFixed(2)}%`
	];

	return {
		cuts: { category: categoryCut, scores: scoresCut, newcards: newcardsCut, reasons: reasonsCut, volume: volumeCut },
		facts,
		signals,
		methods,
		checks,
		cells: all.flatMap((g) =>
			g.genuineByScore.flatMap((n, s) => [
				{ period: g.period, cat: g.cat, hist: g.hist, score: s, fraud: 0, payments: n },
				{ period: g.period, cat: g.cat, hist: g.hist, score: s, fraud: 1, payments: g.fraudByScore[s] }
			])
		),
		report,
		policy: { q2: policy }
	};
}

const model: CaseModel = { build };
export default model;
