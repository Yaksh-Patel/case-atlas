// Case 0008: set the approval score cut-off (POL, lending, medium).
//
// Story: a month of completed applications, each matched by the risk team to the outcome of past
// applicants like it (good: repaid; bad: charged off). History below today's cut-off comes
// from a small test group that was approved anyway, so the whole score range is known.
// Every approved applicant is counted as taking the loan (the definitions say so), so the
// simulator's loans are its approvals.
//   marginal   loans just above today's cut-off go bad more often than the break-even rate
//              (margin ÷ (margin + loss)), so the cut-off is too low.
//   thin file  applicants with little credit history get low scores that overstate their risk:
//              at the same score they go bad far less often. Manual review recovers many of them.
//   decoys     the score has not drifted (band bad rates are stable across quarters); smaller
//              loans don't go bad less often within a band (so counter-offers can't fix risk);
//              fraud is flat.
// Applicants are binned by score (ten-point bins aligned with the slider), so the simulator's
// money is counts × the per-loan values the brief states, and the optimum sits exactly where the
// marginal bin's bad rate crosses the break-even (checked below).

import {
	display,
	draw,
	isFlat,
	normalCdf,
	round,
	uniform,
	z,
	type CaseModel,
	type Fact,
	type FunnelData,
	type ModelBuild,
	type ModelCheck,
	type PolicyExport,
	type PolicyOutcome,
	type Row,
	type TableData,
	type TilesData
} from '../../src/lib/case-kit/index.ts';

const SEGS = ['thick', 'thin'] as const;
const PERIODS = ['before', 'after'] as const;
type Seg = (typeof SEGS)[number];
type Period = (typeof PERIODS)[number];

const BIN = 10;
const SCORE_MIN = 300;
const SCORE_MAX = 1000;
/** Slider stops: approve applicants scoring at or above each (31 stops). */
const STOPS = Array.from({ length: 31 }, (_, i) => 450 + 10 * i);
const CURRENT_CUTOFF = 600;
const COUNTER_WIDTH = 40;
const SMALL_LOAN = 4_000;
const AVG_LOAN = 9_000;
const TOGGLES = ['review', 'counter'] as const;
const COMPONENTS = ['repaid', 'defaulted', 'reviews'] as const;

/** Score bands used by the tables (lower bound inclusive). */
const BANDS: { id: string; label: string; lo: number; hi: number }[] = [
	{ id: 'u500', label: 'Under 500', lo: SCORE_MIN, hi: 500 },
	{ id: 'b500', label: '500 to 549', lo: 500, hi: 550 },
	{ id: 'b550', label: '550 to 599', lo: 550, hi: 600 },
	{ id: 'b600', label: '600 to 649', lo: 600, hi: 650 },
	{ id: 'b650', label: '650 to 699', lo: 650, hi: 700 },
	{ id: 'b700', label: '700 to 749', lo: 700, hi: 750 },
	{ id: 'o750', label: '750 and over', lo: 750, hi: SCORE_MAX }
];

interface Bin {
	period: Period;
	seg: Seg;
	lo: number;
	n: number;
	bad: number;
	good: number;
	/** Under manual review: good and bad applicants the underwriter would pass. */
	goodPass: number;
	badPass: number;
}

const logistic = (x: number) => 1 / (1 + Math.exp(-x));
const logit = (p: number) => Math.log(p / (1 - p));
const round10 = (x: number) => Math.round(x / 10) * 10;
const round5 = (x: number) => Math.round(x / 5) * 5;

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	return {
		apps: { before: Math.round(j('apps.before', 29_000, 800)), after: Math.round(j('apps.after', 30_500, 800)) } as Record<Period, number>,
		thinShare: j('thinShare', 0.09, 0.008),
		score: { thick: [j('score.thick', 605, 6), 90], thin: [j('score.thin', 555, 6), 48] } as Record<Seg, [number, number]>,
		// Probability of going bad: logit-linear in score; thin files are flatter (the score knows less).
		pd: {
			thick: { at: 600, p: j('pd.thick', 0.25, 0.005), slope: j('pd.slope', 1.15, 0.03) },
			thin: { at: 560, p: j('pd.thin', 0.12, 0.008), slope: 0.45 }
		} as Record<Seg, { at: number; p: number; slope: number }>,
		review: { passGood: 0.92, passBad: 0.4 },
		money: {
			margin: round10(j('margin', 1_050, 30)),
			loss: round10(j('loss', 5_400, 120)),
			marginSmall: round10(j('marginSmall', 300, 20)),
			lossSmall: round10(j('lossSmall', 2_400, 80)),
			review: round5(j('review', 110, 8))
		}
	};
}
type Params = ReturnType<typeof params>;

const pdOf = (p: Params, seg: Seg, score: number) => {
	const q = p.pd[seg];
	return logistic(logit(q.p) - (q.slope * (score - q.at)) / 100);
};

function generate(seed: number, p: Params): Bin[] {
	const bins: Bin[] = [];
	for (const period of PERIODS)
		for (const seg of SEGS) {
			const total = p.apps[period] * (seg === 'thin' ? p.thinShare : 1 - p.thinShare);
			const [mu, sd] = p.score[seg];
			// Mass outside the score range is folded into the end bins.
			for (let lo = SCORE_MIN; lo < SCORE_MAX; lo += BIN) {
				const a = lo === SCORE_MIN ? 0 : normalCdf((lo - mu) / sd);
				const b = lo + BIN >= SCORE_MAX ? 1 : normalCdf((lo + BIN - mu) / sd);
				const k = `${period}|${seg}|${lo}`;
				const n = Math.round(total * (b - a) * (1 + 0.02 * z(seed, k + '|n')));
				const bad = draw(seed, k + '|bad', n, pdOf(p, seg, lo + BIN / 2));
				const good = n - bad;
				bins.push({ period, seg, lo, n, bad, good, goodPass: draw(seed, k + '|gp', good, p.review.passGood), badPass: draw(seed, k + '|bp', bad, p.review.passBad) });
			}
		}
	return bins;
}

type Filter = { period?: Period; seg?: Seg; lo?: number; hi?: number };
function sum(bins: Bin[], m: 'n' | 'bad' | 'good', f: Filter = {}): number {
	let t = 0;
	for (const b of bins) {
		if (f.period && b.period !== f.period) continue;
		if (f.seg && b.seg !== f.seg) continue;
		if (f.lo !== undefined && b.lo < f.lo) continue;
		if (f.hi !== undefined && b.lo >= f.hi) continue;
		t += b[m];
	}
	return t;
}

// ───────────────────────── The policy table ─────────────────────────

interface Money {
	margin: number;
	loss: number;
	marginSmall: number;
	lossSmall: number;
	review: number;
}

function outcome(pop: Bin[], m: Money, cutoff: number, review: boolean, counter: boolean): PolicyOutcome {
	let goodFull = 0;
	let badFull = 0;
	let goodSmall = 0;
	let badSmall = 0;
	let reviewed = 0;
	let goods = 0;
	let bads = 0;
	for (const b of pop) {
		goods += b.good;
		bads += b.bad;
		if (review && b.seg === 'thin') {
			// Every thin-file applicant goes to an underwriter; the score is not used.
			reviewed += b.n;
			goodFull += b.goodPass;
			badFull += b.badPass;
		} else if (b.lo >= cutoff) {
			goodFull += b.good;
			badFull += b.bad;
		} else if (counter && b.lo >= cutoff - COUNTER_WIDTH) {
			goodSmall += b.good;
			badSmall += b.bad;
		}
	}
	const tp = goodFull + goodSmall;
	const fp = badFull + badSmall;
	const components = {
		repaid: { units: tp, money: goodFull * m.margin + goodSmall * m.marginSmall },
		defaulted: { units: fp, money: -(badFull * m.loss + badSmall * m.lossSmall) },
		reviews: { units: reviewed, money: -reviewed * m.review }
	};
	return {
		counts: { tp, fp, tn: bads - fp, fn: goods - tp },
		precision: tp + fp ? tp / (tp + fp) : 0,
		recall: goods ? tp / goods : 0,
		components,
		net: COMPONENTS.reduce((a, id) => a + components[id].money, 0)
	};
}

function policyTable(pop: Bin[], m: Money): PolicyExport {
	const outcomes: PolicyOutcome[][] = [];
	for (let combo = 0; combo < 4; combo++) outcomes.push(STOPS.map((c) => outcome(pop, m, c, (combo & 1) !== 0, (combo & 2) !== 0)));
	return {
		stops: STOPS,
		stopFormat: 'int',
		moneyFormat: 'usdc',
		toggles: [...TOGGLES],
		outcomes,
		population: pop.reduce((a, b) => a + b.n, 0),
		current: { stop: STOPS.indexOf(CURRENT_CUTOFF), toggles: { review: false, counter: false } }
	};
}

// ───────────────────────── History that is not this month's population ─────────────────────────

const HIST_BANDS = [
	{ id: 'b600', label: '600 to 649', mid: 625 },
	{ id: 'b650', label: '650 to 699', mid: 675 },
	{ id: 'b700', label: '700 to 749', mid: 725 },
	{ id: 'o750', label: '750 and over', mid: 790 }
];
const QUARTERS = [
	{ id: 'q1', label: 'Jan to Mar' },
	{ id: 'q2', label: 'Apr to Jun' },
	{ id: 'q3', label: 'Jul to Sep' },
	{ id: 'q4', label: 'Oct to Dec' }
];
const SIZES = [
	{ id: 'small', label: 'Under $5,000', share: 0.3 },
	{ id: 'mid', label: '$5,000 to $9,999', share: 0.42 },
	{ id: 'large', label: '$10,000 or more', share: 0.28 }
];
/** Share of a loan's lifetime bad outcomes already visible at twelve months. */
const AT_TWELVE = 0.55;

function history(seed: number, p: Params) {
	const loansPerBand: Record<string, number> = { b600: 2_300, b650: 2_100, b700: 1_600, o750: 1_400 };
	const pd12 = (mid: number) => AT_TWELVE * pdOf(p, 'thick', mid);
	// One table of last year's loans (band × quarter × loan size); both history cuts roll it up,
	// so they cannot disagree. Loan size does not change the bad rate within a band.
	const cells = HIST_BANDS.map((b) =>
		QUARTERS.map((q) =>
			SIZES.map((s) => {
				const k = `hist|${b.id}|${q.id}|${s.id}`;
				const n = Math.round(loansPerBand[b.id] * 3 * s.share * (1 + 0.03 * z(seed, k + '|n')));
				return { n, bad: draw(seed, k + '|bad', n, pd12(b.mid)) };
			})
		)
	);
	const add = (xs: { n: number; bad: number }[]) => xs.reduce((a, x) => ({ n: a.n + x.n, bad: a.bad + x.bad }), { n: 0, bad: 0 });
	const vint = cells.map((qs) => qs.map((ss) => add(ss)));
	const sizeBands = [
		{ id: 'b600', label: '600 to 649', bands: ['b600'] },
		{ id: 'b650', label: '650 to 699', bands: ['b650'] },
		{ id: 'o700', label: '700 and over', bands: ['b700', 'o750'] }
	];
	const sizes = SIZES.map((_, si) =>
		sizeBands.map((sb) => add(HIST_BANDS.flatMap((b, bi) => (sb.bands.includes(b.id) ? cells[bi].map((ss) => ss[si]) : []))))
	);
	const SD = { fpd: 0.03, idFail: 0.03, flagged: 0.03, fraudLoss: 0.03 };
	const pair = (key: string, base: number, sd: number) => ({
		before: base * (1 + sd * z(seed, key + '|before')),
		after: base * (1 + sd * z(seed, key + '|after')),
		sd: base * sd
	});
	return {
		vint,
		sizeBands,
		sizes,
		fraud: {
			fpd: pair('fpd', 0.0062, SD.fpd),
			idFail: pair('idFail', 0.0115, SD.idFail),
			flagged: pair('flagged', 0.021, SD.flagged),
			fraudLoss: pair('fraudLoss', 0.034, SD.fraudLoss)
		}
	};
}

// ───────────────────────── Build ─────────────────────────

function build(seed: number): ModelBuild {
	const p = params(seed);
	const all = generate(seed, p);
	const pop = all.filter((b) => b.period === 'after');
	const H = history(seed, p);
	const m: Money = p.money;
	const breakEven = m.margin / (m.margin + m.loss);
	const breakEvenSmall = m.marginSmall / (m.marginSmall + m.lossSmall);
	const A = { period: 'after' } as const;

	// ── cut: applicants and outcomes by score band (this month)
	const bandRow = (id: string, label: string, f: Filter): Row => {
		const n = sum(all, 'n', { ...A, ...f });
		const bad = sum(all, 'bad', { ...A, ...f });
		return { id, label, values: { n, share: f.lo !== undefined ? n / sum(all, 'n', A) : null, good: n - bad, bad, rate: bad / n } };
	};
	const bandsCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'n', label: 'Applicants', group: 'Applicants', format: 'int' },
			{ id: 'share', label: 'Share', group: 'Applicants', format: 'pct1', share: true },
			{ id: 'good', label: 'Repaid', group: 'Outcome', format: 'int' },
			{ id: 'bad', label: 'Charged off', group: 'Outcome', format: 'int' },
			{ id: 'rate', label: 'Bad rate', group: 'Bad rate', format: 'pct1', rate: { num: 'bad', den: 'n' } }
		],
		rows: BANDS.map((b) => bandRow(b.id, b.label, { lo: b.lo, hi: b.hi })),
		total: bandRow('total', 'All applicants', {})
	};

	// ── cut: thin against thick files (this month)
	const TF_BANDS = [
		{ id: 'u550', label: 'Under 550', lo: SCORE_MIN, hi: 550 },
		{ id: 'b550', label: '550 to 599', lo: 550, hi: 600 },
		{ id: 'b600', label: '600 to 649', lo: 600, hi: 650 },
		{ id: 'o650', label: '650 and over', lo: 650, hi: SCORE_MAX }
	];
	const tfRow = (id: string, label: string, f: Filter): Row => {
		const v: Record<string, number> = {};
		for (const seg of SEGS) {
			const n = sum(all, 'n', { ...A, ...f, seg });
			const bad = sum(all, 'bad', { ...A, ...f, seg });
			v[`n_${seg}`] = n;
			v[`bad_${seg}`] = bad;
			v[`rate_${seg}`] = bad / n;
		}
		return { id, label, values: v };
	};
	const thinCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'n_thick', label: 'Thick file', group: 'Applicants', format: 'int' },
			{ id: 'n_thin', label: 'Thin file', group: 'Applicants', format: 'int' },
			{ id: 'bad_thick', label: 'Thick file', group: 'Charged off', format: 'int' },
			{ id: 'bad_thin', label: 'Thin file', group: 'Charged off', format: 'int' },
			{ id: 'rate_thick', label: 'Thick file', group: 'Bad rate', format: 'pct1', rate: { num: 'bad_thick', den: 'n_thick' } },
			{ id: 'rate_thin', label: 'Thin file', group: 'Bad rate', format: 'pct1', rate: { num: 'bad_thin', den: 'n_thin' } }
		],
		rows: TF_BANDS.map((b) => tfRow(b.id, b.label, { lo: b.lo, hi: b.hi })),
		total: tfRow('total', 'All scores', {})
	};

	// ── cut: bad rate at twelve months by band, four quarters of past loans
	const vintCut: TableData = {
		view: 'table',
		columns: [
			...QUARTERS.map((q) => ({ id: `n_${q.id}`, label: q.label, group: 'Loans funded last year', format: 'int' as const })),
			...QUARTERS.map((q) => ({ id: `r_${q.id}`, label: q.label, group: 'Bad at twelve months', format: 'pct1' as const }))
		],
		rows: HIST_BANDS.map((b, i) => ({
			id: b.id,
			label: b.label,
			values: Object.fromEntries(QUARTERS.flatMap((q, k) => [[`n_${q.id}`, H.vint[i][k].n], [`r_${q.id}`, H.vint[i][k].bad / H.vint[i][k].n]]))
		}))
	};

	// ── cut: bad rate at twelve months by loan size within band
	const sizeCut: TableData = {
		view: 'table',
		columns: [
			...H.sizeBands.map((b) => ({ id: `n_${b.id}`, label: `Score ${b.label}`, group: 'Loans funded last year', format: 'int' as const })),
			...H.sizeBands.map((b) => ({ id: `r_${b.id}`, label: `Score ${b.label}`, group: 'Bad at twelve months', format: 'pct1' as const }))
		],
		rows: SIZES.map((s, i) => ({
			id: s.id,
			label: s.label,
			values: Object.fromEntries(H.sizeBands.flatMap((b, k) => [[`n_${b.id}`, H.sizes[i][k].n], [`r_${b.id}`, H.sizes[i][k].bad / H.sizes[i][k].n]]))
		}))
	};

	// ── cut: fraud indicators (rule-out)
	const fraudCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'fpd', label: 'Loans that missed their very first payment', format: 'pct2', before: H.fraud.fpd.before, after: H.fraud.fpd.after },
			{ id: 'idFail', label: 'Applications failing the identity check', format: 'pct2', before: H.fraud.idFail.before, after: H.fraud.idFail.after },
			{ id: 'flagged', label: 'Applications referred for suspected fraud', format: 'pct2', before: H.fraud.flagged.before, after: H.fraud.flagged.after },
			{ id: 'fraudLoss', label: 'Share of charge-offs confirmed as fraud', format: 'pct1', before: H.fraud.fraudLoss.before, after: H.fraud.fraudLoss.after }
		]
	};

	// ── cut: application funnel under today's rule, by file type
	const funnelFor = (period: Period, seg?: Seg) => {
		const f: Filter = { period, ...(seg ? { seg } : {}) };
		const apps = sum(all, 'n', f);
		const approved = sum(all, 'n', { ...f, lo: CURRENT_CUTOFF });
		return { apps, approved };
	};
	const funnelSeg = (id: string, label: string, seg?: Seg) => {
		const b = funnelFor('before', seg);
		const a = funnelFor('after', seg);
		return {
			id,
			label,
			steps: [
				{ id: 'apps', label: 'Applications completed', before: b.apps, after: a.apps },
				{ id: 'approved', label: 'Approved', before: b.approved, after: a.approved }
			]
		};
	};
	const funnelCut: FunnelData = {
		view: 'funnel',
		segments: [funnelSeg('all', 'All applicants'), funnelSeg('thick', 'Thick file', 'thick'), funnelSeg('thin', 'Thin file', 'thin')]
	};

	// ── the policy (simulator)
	const policy = policyTable(pop, m);
	const net = (combo: number, stop: number) => policy.outcomes[combo][stop].net;
	const bestOf = (combo: number) => policy.outcomes[combo].reduce((b, o, i) => (o.net > policy.outcomes[combo][b].net ? i : b), 0);
	const RV = 1;
	const CO = 2;
	let best = { combo: 0, stop: 0 };
	for (let c = 0; c < 4; c++) {
		const s = bestOf(c);
		if (net(c, s) > net(best.combo, best.stop)) best = { combo: c, stop: s };
	}
	const cur = policy.current.stop;
	const bestNet = net(best.combo, best.stop);
	const curNet = net(0, cur);
	const span = bestNet - curNet;
	const regret = (v: number) => (bestNet - v) / span;
	const bo = policy.outcomes[best.combo][best.stop];
	const co = policy.outcomes[0][cur];
	const bestNoReview = bestOf(0);
	const bestCounter = bestOf(RV | CO);
	// Bad rate of the thick-file applicants one bin below / above a cut-off.
	const binRate = (lo: number) => {
		const b = pop.find((x) => x.seg === 'thick' && x.lo === lo)!;
		return b.bad / b.n;
	};
	const cutoffBest = STOPS[best.stop];

	// ── facts
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const approvedAt = (period: Period) => sum(all, 'n', { period, lo: CURRENT_CUTOFF });
	const badApprovedAt = (period: Period) => sum(all, 'bad', { period, lo: CURRENT_CUTOFF });
	const netAt = (period: Period) => outcome(all.filter((b) => b.period === period), m, CURRENT_CUTOFF, false, false).net;
	const appsB = sum(all, 'n', { period: 'before' });
	const appsA = sum(all, 'n', A);
	const rateRow = (id: string) => bandsCut.rows.find((r) => r.id === id)!.values.rate as number;
	const lowRate = rateRow('b600');
	const tf = (id: string, seg: Seg) => thinCut.rows.find((r) => r.id === id)!.values[`rate_${seg}`] as number;
	const thinApprovalA = sum(all, 'n', { ...A, seg: 'thin', lo: CURRENT_CUTOFF }) / sum(all, 'n', { ...A, seg: 'thin' });
	const thickApprovalA = sum(all, 'n', { ...A, seg: 'thick', lo: CURRENT_CUTOFF }) / sum(all, 'n', { ...A, seg: 'thick' });
	const facts: Record<string, Fact> = {
		'apps.before': F(appsB, 'int'),
		'apps.after': F(appsA, 'int'),
		'apps.growth': F(appsA / appsB - 1, 'rel1'),
		'approval.before': F(approvedAt('before') / appsB, 'pct1'),
		'approval.after': F(approvedAt('after') / appsA, 'pct1'),
		'approval.changePp': F(100 * (approvedAt('after') / appsA - approvedAt('before') / appsB), 'pp1'),
		'badRate.before': F(badApprovedAt('before') / approvedAt('before'), 'pct1'),
		'badRate.after': F(badApprovedAt('after') / approvedAt('after'), 'pct1'),
		'badRate.changePp': F(100 * (badApprovedAt('after') / approvedAt('after') - badApprovedAt('before') / approvedAt('before')), 'pp1'),
		'net.before': F(netAt('before'), 'usdc'),
		'net.after': F(netAt('after'), 'usdc'),
		'net.growth': F(netAt('after') / netAt('before') - 1, 'rel1'),
		'money.margin': F(m.margin, 'usd0'),
		'money.loss': F(m.loss, 'usd0'),
		'money.marginSmall': F(m.marginSmall, 'usd0'),
		'money.lossSmall': F(m.lossSmall, 'usd0'),
		'money.review': F(m.review, 'usd0'),
		'loan.avg': F(AVG_LOAN, 'usd0'),
		'loan.small': F(SMALL_LOAN, 'usd0'),
		'counter.width': F(COUNTER_WIDTH, 'int'),
		'review.passGood': F(p.review.passGood, 'pct1'),
		'review.catchBad': F(1 - p.review.passBad, 'pct1'),
		'score.max': F(SCORE_MAX, 'int'),
		'thin.share': F(sum(all, 'n', { ...A, seg: 'thin' }) / appsA, 'pct1'),
		'thin.approval': F(thinApprovalA, 'pct1'),
		'thick.approval': F(thickApprovalA, 'pct1'),
		'thin.rateLow': F(tf('b550', 'thin'), 'pct1'),
		'thin.rateBottom': F(tf('u550', 'thin'), 'pct1'),
		'thin.rateMid': F(tf('b600', 'thin'), 'pct1'),
		'thick.rateBottom': F(tf('u550', 'thick'), 'pct1'),
		'thick.rateMid': F(tf('b600', 'thick'), 'pct1'),
		'thick.rateLow': F(tf('b550', 'thick'), 'pct1'),
		'band.lowRate': F(lowRate, 'pct1'),
		'band.nextRate': F(rateRow('b650'), 'pct1'),
		'band.lowValue': F(100 * (m.margin - lowRate * (m.margin + m.loss)), 'usd0'),
		'breakEven.pct': F(100 * breakEven, 'idx1'),
		'breakEven.smallPct': F(100 * breakEvenSmall, 'idx1'),
		'policy.population': F(policy.population, 'int'),
		'policy.currentCutoff': F(CURRENT_CUTOFF, 'int'),
		'policy.currentNet': F(curNet, 'usdc'),
		'policy.currentApproved': F(co.counts.tp + co.counts.fp, 'int'),
		'policy.currentBadRate': F(1 - co.precision, 'pct1'),
		'policy.bestCutoff': F(cutoffBest, 'int'),
		'policy.bestNet': F(bestNet, 'usdc'),
		'policy.gain': F(span, 'usdc'),
		'policy.bestApproved': F(bo.counts.tp + bo.counts.fp, 'int'),
		'policy.bestBadRate': F(1 - bo.precision, 'pct1'),
		'policy.bestReviews': F(bo.components.reviews.units, 'int'),
		'policy.noReviewCutoff': F(STOPS[bestNoReview], 'int'),
		'policy.reviewGain': F(bestNet - net(0, bestNoReview), 'usdc'),
		'policy.counterCost': F(bestNet - net(best.combo | CO, best.stop), 'usdc'),
		'policy.counterBestNet': F(net(RV | CO, bestCounter), 'usdc'),
		'policy.marginBelow': F(binRate(cutoffBest - BIN), 'pct1'),
		'policy.marginAbove': F(binRate(cutoffBest), 'pct1'),
		'policy.reviewAtCurrent': F(net(RV, cur), 'usdc'),
		'policy.lowestCutoff': F(STOPS[0], 'int'),
		'policy.lowestNet': F(net(CO, 0), 'usdc')
	};

	// ── signals (the evidence claims, checked)
	const pairFlat = (x: { before: number; after: number; sd: number }) => Math.abs(x.after - x.before) <= 4 * Math.SQRT2 * x.sd;
	const thinBetter = (id: string) => {
		const r = thinCut.rows.find((x) => x.id === id)!.values as Record<string, number>;
		const se = Math.sqrt((r.rate_thin * (1 - r.rate_thin)) / r.n_thin + (r.rate_thick * (1 - r.rate_thick)) / r.n_thick);
		return r.rate_thick - r.rate_thin > 4 * se;
	};
	// Each figure is a sum of several capped cell draws, so (as in case 0007) flat means within 5 se.
	const vintStable = H.vint.every((qs) => qs.every((a, i) => qs.every((b, k) => k <= i || isFlat(a.bad, a.n, b.bad, b.n, 5))));
	const sizeFlat = H.sizeBands.every((_, k) => H.sizes.every((a, i) => H.sizes.every((b, l) => l <= i || isFlat(a[k].bad, a[k].n, b[k].bad, b[k].n, 5))));
	const tfThickLow = thinCut.rows.find((x) => x.id === 'b600')!.values;
	const signals: Record<string, boolean> = {
		lowBandAboveBreakEven: lowRate >= breakEven + 0.005 && (rateRow('b650') as number) <= breakEven - 0.005,
		thickLowBandAboveBreakEven: (tfThickLow.rate_thick as number) >= breakEven + 0.005,
		thinBetterAtLowScores: thinBetter('u550') && thinBetter('b550'),
		thinApprovalLow: thinApprovalA <= 0.5 * thickApprovalA,
		vintagesStable: vintStable,
		sizeFlatWithinBand: sizeFlat,
		fraudFlat: pairFlat(H.fraud.fpd) && pairFlat(H.fraud.idFail) && pairFlat(H.fraud.flagged) && pairFlat(H.fraud.fraudLoss)
	};

	// ── identity checks
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number, tol = 1e-9) => checks.push({ name, ok: Math.abs(a - b) <= tol, detail: `${a} vs ${b}` });
	eq('band table total = population', bandsCut.total!.values.n as number, policy.population);
	eq('thin/thick table totals = population', (thinCut.total!.values.n_thick as number) + (thinCut.total!.values.n_thin as number), policy.population);
	eq('funnel applications (this month) = population', funnelCut.segments[0].steps[0].after, policy.population);
	eq('funnel approved (this month) = today’s approvals in the simulator', funnelCut.segments[0].steps[1].after, co.counts.tp + co.counts.fp);
	eq('funnel thick + thin = total (approved, this month)', funnelCut.segments[1].steps[1].after + funnelCut.segments[2].steps[1].after, funnelCut.segments[0].steps[1].after);
	// Both history cuts are roll-ups of one table: loans and bad loans by band agree.
	const colSum = (t: { n: number; bad: number }[][], k: number, m: 'n' | 'bad') => t.reduce((a, r) => a + r[k][m], 0);
	const rowSum = (r: { n: number; bad: number }[], m: 'n' | 'bad') => r.reduce((a, x) => a + x[m], 0);
	for (const m of ['n', 'bad'] as const) {
		eq(`history: sizes = vintages, 600 to 649 (${m})`, colSum(H.sizes, 0, m), rowSum(H.vint[0], m));
		eq(`history: sizes = vintages, 650 to 699 (${m})`, colSum(H.sizes, 1, m), rowSum(H.vint[1], m));
		eq(`history: sizes = vintages, 700 and over (${m})`, colSum(H.sizes, 2, m), rowSum(H.vint[2], m) + rowSum(H.vint[3], m));
	}
	checks.push({ name: 'the optimum is review on, counter-offers off', ok: best.combo === RV, detail: `combo ${best.combo}` });
	// The money is counts × the brief's per-loan values, so with review on (the slider then moves
	// thick files only) the optimum sits where the marginal bin's bad rate crosses break-even.
	const below = binRate(cutoffBest - BIN);
	const above = binRate(cutoffBest);
	checks.push({ name: 'thick-file bin just below the optimum is above break-even; the bin at the optimum is below it', ok: below >= breakEven && above <= breakEven, detail: `${below.toFixed(3)} > ${breakEven.toFixed(3)} > ${above.toFixed(3)}` });
	checks.push({ name: 'the optimum cut-off is above today’s', ok: cutoffBest > CURRENT_CUTOFF });
	checks.push({ name: 'counter-offers lose money at the optimum', ok: net(best.combo | CO, best.stop) < bestNet });
	checks.push({ name: 'review alone at today’s cut-off earns no full credit (regret > 20%)', ok: regret(net(RV, cur)) > 0.2, detail: regret(net(RV, cur)).toFixed(2) });
	checks.push({ name: 'the best cut-off alone (no review) earns no full credit (regret > 20%)', ok: regret(net(0, bestNoReview)) > 0.2, detail: regret(net(0, bestNoReview)).toFixed(2) });
	checks.push({ name: 'today’s policy makes money overall', ok: curNet > 0 });

	// ── numeric questions: working from displayed figures, and the named wrong methods
	const shown = (name: string) => round(facts[name].value as number, facts[name].format);
	const M = shown('money.margin');
	const L = shown('money.loss');
	const Ms = shown('money.marginSmall');
	const Ls = shown('money.lossSmall');
	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: (d) => 100 * (M - d.cell('bands', 'b600', 'rate') * (M + L)),
			wrong: {
				'loss-only': (d) => -100 * d.cell('bands', 'b600', 'rate') * L,
				'margin-on-all': (d) => 100 * (M - d.cell('bands', 'b600', 'rate') * L)
			}
		},
		q4: {
			fromDisplay: () => (100 * M) / (M + L),
			wrong: {
				odds: () => (100 * M) / L,
				'small-loan': () => (100 * Ms) / (Ms + Ls),
				'double-count': () => (100 * 2 * M) / (2 * M + L)
			}
		}
	};

	const usd = (x: number) => display(x, 'usdc');
	const report = [
		`population ${policy.population}; break-even ${(100 * breakEven).toFixed(1)}% (small ${(100 * breakEvenSmall).toFixed(1)}%); money m ${m.margin} L ${m.loss} ms ${m.marginSmall} Ls ${m.lossSmall} review ${m.review}`,
		`optimum: cut-off ${cutoffBest}, combo ${best.combo}, net ${usd(bestNet)}; current ${CURRENT_CUTOFF} net ${usd(curNet)}; span ${usd(span)}`,
		`best per combo: ${[0, 1, 2, 3].map((c) => `${c}: ${STOPS[bestOf(c)]} ${usd(net(c, bestOf(c)))}`).join(' · ')}`,
		`band (combo ${best.combo}): ${analyseBand(policy.outcomes[best.combo], bestNet, curNet)}; regret review-at-current ${(100 * regret(net(RV, cur))).toFixed(0)}%, best-no-review ${(100 * regret(net(0, bestNoReview))).toFixed(0)}%, counter at best ${(100 * regret(net(best.combo | CO, best.stop))).toFixed(0)}%`,
		`marginal thick bad rate below/at optimum ${(100 * below).toFixed(1)}% / ${(100 * above).toFixed(1)}%; 600–649 band ${(100 * lowRate).toFixed(1)}%`
	];

	return {
		cuts: { bands: bandsCut, thin: thinCut, vintages: vintCut, sizes: sizeCut, fraud: fraudCut, funnel: funnelCut },
		facts,
		signals,
		methods,
		checks,
		cells: all.map((b) => ({ ...b })),
		report,
		policy: { q3: policy }
	};
}

function analyseBand(row: PolicyOutcome[], best: number, current: number): string {
	const stops = row.flatMap((o, i) => ((best - o.net) / (best - current) <= 0.05 ? [STOPS[i]] : []));
	return `${stops.length} stops (${stops.join(', ')})`;
}

const model: CaseModel = { build };
export default model;
