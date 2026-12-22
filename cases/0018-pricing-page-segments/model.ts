// Case 0018: a flat pricing-page test that "works" for one of twelve plan segments (EXP, saas, hard).
//
// Unit: a trial account, randomised once, on its first visit to the pricing page. Each account chose
// a plan and named its trade at sign-up, before the test, so three plans × four trades make twelve
// segments that the page can't have changed.
//
// True effect of the new page: none, in any segment. The case is about what noise looks like when it
// is cut twelve ways, so the arm totals are conditioned on the story: one segment (Team, cleaning)
// gets a lucky gap of about 2.4 standard errors, one (Team, plumbing) a gap of about 1.2, and the
// others ordinary noise. That is the pattern a solver would be shown *because* somebody went looking.
// Decoys: a real effect through the seat calculator (cleaners use it no more than others), losses
// elsewhere hiding the gain (none), a broken split in the segment, a gain that faded.
// Every interval, p-value and interaction comes from case-kit/stats.ts and design.ts.

import {
	anyFalsePositive,
	compareArms,
	draw,
	FLAT_K,
	interactionTest,
	isFlat,
	normalCdf,
	roundTo,
	sampleSize,
	seDiff,
	srmTest,
	uniform,
	z,
	type ArmStats,
	type BarsData,
	type CaseModel,
	type Column,
	type ExperimentExport,
	type Fact,
	type ModelBuild,
	type ModelCheck,
	type PlanExport,
	type TableData,
	type TilesData
} from '../../src/lib/case-kit/index.ts';

const PLANS = ['solo', 'team', 'business'] as const;
const TRADES = ['plumbing', 'cleaning', 'installation', 'garden'] as const;
type Plan = (typeof PLANS)[number];
type Trade = (typeof TRADES)[number];
const PLAN_LABEL: Record<Plan, string> = { solo: 'Solo', team: 'Team', business: 'Business' };
const TRADE_LABEL: Record<Trade, string> = { plumbing: 'Plumbing', cleaning: 'Cleaning', installation: 'Installation', garden: 'Garden care' };
const WEEKS = 16;
const BLOCKS = 4; // four-week blocks
const ALPHA = 0.05;
const NEEDED = 0.02; // the smallest overall gain that repays the new page
const FOLLOW_UP = 0.04; // the gain a separate test of one segment would look for
const WIN = 'team-cleaning';
const PAIR = 'team-plumbing';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const pool = (xs: ArmStats[]): ArmStats => ({ n: sum(xs.map((a) => a.n)), x: sum(xs.map((a) => a.x!)) });
const rate = (a: ArmStats) => a.x! / a.n;

/** Share n out over weights in whole numbers that sum to n. */
function allocate(n: number, w: number[]): number[] {
	const tot = sum(w);
	const raw = w.map((x) => (n * x) / tot);
	const out = raw.map(Math.floor);
	const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
	for (let k = 0, left = n - sum(out); k < left; k++) out[order[k][1]]++;
	return out;
}

interface Segment {
	id: string;
	plan: Plan;
	trade: Trade;
	control: ArmStats;
	treatment: ArmStats;
}

function segmentsOf(seed: number): Segment[] {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const total = j('accounts', 14_400, 250);
	const planShare: Record<Plan, number> = { solo: 0.41, team: 0.38, business: 0.21 };
	const tradeShare: Record<Trade, number> = { plumbing: 0.3, cleaning: 0.27, installation: 0.24, garden: 0.19 };
	const planRate: Record<Plan, number> = { solo: 0.145, team: 0.172, business: 0.205 };
	const tradeRate: Record<Trade, number> = { plumbing: 0.006, cleaning: -0.004, installation: 0.008, garden: -0.011 };
	const segs = PLANS.flatMap((plan) =>
		TRADES.map((trade) => {
			const id = `${plan}-${trade}`;
			const n = Math.round(total * planShare[plan] * tradeShare[trade] * j(`${id}|size`, 1, 0.03));
			const nT = draw(seed, `${id}|split`, n, 0.5);
			const p = planRate[plan] + tradeRate[trade] + j(`${id}|rate`, 0, 0.006);
			const se = seDiff(p, n - nT, p, nT);
			const luck = id === WIN ? j('luck', 2.42, 0.07) : id === PAIR ? j('pair', 1.2, 0.08) : Math.max(-1, Math.min(1, 0.7 * z(seed, `${id}|gap`)));
			return { id, plan, trade, n, nT, p, gap: luck * se };
		})
	);
	// Centre the ten ordinary segments so that all accounts outside the lucky one show next to no gap.
	const target = j('restGap', 0, 0.0005);
	const others = segs.filter((s) => s.id !== WIN);
	const isFree = (s: { id: string }) => s.id !== WIN && s.id !== PAIR;
	const freeShare = sum(others.filter(isFree).map((s) => s.n)) / sum(others.map((s) => s.n));
	// The pooled gap also moves with the arms' segment mix, so it is measured on the pooled arms.
	const pooledGap = (shift: number) => {
		const gapOf = (s: (typeof segs)[number]) => s.gap + (isFree(s) ? shift : 0);
		const t = sum(others.map((s) => s.nT * (s.p + gapOf(s) / 2))) / sum(others.map((s) => s.nT));
		const c = sum(others.map((s) => (s.n - s.nT) * (s.p - gapOf(s) / 2))) / sum(others.map((s) => s.n - s.nT));
		return t - c;
	};
	let shift = 0;
	for (let i = 0; i < 4; i++) shift += (target - pooledGap(shift)) / freeShare;
	return segs.map((s) => {
		const gap = isFree(s) ? s.gap + shift : s.gap;
		// Half the gap falls on each arm: luck doesn't only help the new page.
		const arm = (n: number, side: number): ArmStats => ({ n, x: Math.round(n * (s.p + side * gap)) });
		return { id: s.id, plan: s.plan, trade: s.trade, control: arm(s.n - s.nT, -0.5), treatment: arm(s.nT, 0.5) };
	});
}

/** Earlier tests, each read in twelve segments with no real segment effect: wins at the 5% bar. */
function earlierTests(seed: number) {
	const names = ['Shorter sign-up form', 'New home page', 'Trial reminder emails', 'Plan names on invoices', 'In-app upgrade banner', 'Live chat on the help page'];
	const p = (key: string) => 2 * (1 - normalCdf(Math.abs(z(seed, key))));
	// Take the first run of draws with three to six wins and none repeated: a typical history (about
	// 3.6 wins expected from 72 looks), never an empty or a freak one.
	for (let run = 0; ; run++) {
		const rows = names.map((label, t) => {
			const wins = TRADES.flatMap((_, i) => PLANS.map((_, k) => `earlier${run}|${t}|${i}|${k}`)).filter((key) => p(key) < ALPHA);
			return { id: `t${t + 1}`, label, looked: 12, wins: wins.length, held: wins.filter((key) => p(`${key}|repeat`) < ALPHA).length };
		});
		const wins = sum(rows.map((r) => r.wins));
		if (wins >= 3 && wins <= 6 && sum(rows.map((r) => r.held)) === 0) return rows;
	}
}

function build(seed: number): ModelBuild {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const segs = segmentsOf(seed);
	const byId = (id: string) => segs.find((s) => s.id === id)!;
	const C = pool(segs.map((s) => s.control));
	const T = pool(segs.map((s) => s.treatment));
	const overall = compareArms('proportion', C, T, ALPHA);
	const srm = srmTest(C.n, T.n);
	const tests = segs.map((s) => {
		const others = segs.filter((o) => o !== s);
		return { ...s, own: compareArms('proportion', s.control, s.treatment, ALPHA), inter: interactionTest('proportion', s, { control: pool(others.map((o) => o.control)), treatment: pool(others.map((o) => o.treatment)) }, ALPHA) };
	});
	const win = tests.find((t) => t.id === WIN)!;
	const mate = tests.find((t) => t.id === PAIR)!;
	const k = segs.length;
	/** The segment's share of accounts: its gap × this is the most it could add to the overall rate. */
	const winShare = (win.control.n + win.treatment.n) / (C.n + T.n);
	const corrected = (p: number) => Math.min(1, p * k);
	const pairTest = interactionTest('proportion', byId(WIN), byId(PAIR), ALPHA);

	// ── four-week blocks
	const weights = [1.02, 0.97, 0.99, 1.02];
	const blockOf = (arm: 'control' | 'treatment', a: ArmStats): ArmStats[] => {
		const n = allocate(a.n, weights);
		const x = allocate(a.x!, n.map((v, b) => v * (1 + 0.03 * z(seed, `${arm}|block${b}`))));
		return n.map((v, b) => ({ n: v, x: x[b] }));
	};
	const blocks = { control: blockOf('control', C), treatment: blockOf('treatment', T) };
	const blockLabel = (b: number) => `Weeks ${4 * b + 1} to ${4 * b + 4}`;

	const experiment: ExperimentExport = {
		unit: 'trial account',
		alpha: ALPHA,
		arms: { control: { units: C.n, expectedShare: 0.5 }, treatment: { units: T.n, expectedShare: 0.5 } },
		enrolled: C.n + T.n,
		srm: { chi2: srm.chi2, p: srm.p, fact: 'srm.p' },
		metrics: [
			{
				id: 'paid',
				label: 'Paid rate',
				kind: 'proportion',
				control: C,
				treatment: T,
				result: overall,
				segments: segs.map((s) => ({ id: s.id, label: `${PLAN_LABEL[s.plan]}, ${TRADE_LABEL[s.trade]}`, control: s.control, treatment: s.treatment })),
				daily: blocks.control.map((c, b) => ({ x: blockLabel(b), control: c, treatment: blocks.treatment[b] })),
				facts: { control: 'paid.current', treatment: 'paid.new', p: 'paid.p' }
			}
		],
		interactions: tests.map((t) => ({
			metric: 'paid',
			segment: t.id,
			result: t.inter,
			comparisons: k,
			pCorrected: corrected(t.inter.p),
			facts: t.id === WIN ? { p: 'win.interP', pCorrected: 'win.interPc' } : undefined
		}))
	};

	// A separate test of the one segment: how long would it take?
	const perDay = (win.control.n + win.treatment.n) / (WEEKS * 7);
	const base = win.own.control;
	const n = sampleSize({ varControl: base * (1 - base), varTreatment: (base + FOLLOW_UP) * (1 - base - FOLLOW_UP), mde: FOLLOW_UP, alpha: ALPHA, power: 0.8, treatmentShare: 0.5 });
	const followUp: PlanExport = { kind: 'proportion', baseline: base, mde: FOLLOW_UP, alpha: ALPHA, power: 0.8, treatmentShare: 0.5, unitsPerDay: perDay, total: n.total, days: Math.ceil(n.total / perDay), facts: { total: 'follow.total', days: 'follow.days' } };

	// ── seats per paying account
	const SEAT_NOISE = 0.006;
	const seats = { c: j('seats', 4.8, 0.2) * (1 + SEAT_NOISE * z(seed, 'seats|c')), t: 0 };
	seats.t = j('seats', 4.8, 0.2) * (1 + SEAT_NOISE * z(seed, 'seats|t'));

	// ── cut: the readout
	const armRow = (id: string, label: string, a: ArmStats) => ({ id, label, values: { n: a.n, x: a.x!, r: rate(a) } });
	const readoutCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'n', label: 'Accounts', format: 'int' },
			{ id: 'x', label: 'Started paying', format: 'int' },
			{ id: 'r', label: 'Paid rate', format: 'pct1', rate: { num: 'x', den: 'n' } }
		],
		rows: [armRow('current', 'Current page', C), armRow('new', 'New page', T)],
		total: armRow('total', 'Both pages', pool([C, T]))
	};

	// ── cuts: twelve segments as four trades × three plans, so all of them are on one screen
	const grid = (cols: { id: string; label: string; format: Fact['format']; of: (t: (typeof tests)[number]) => number }[]): TableData => ({
		view: 'table',
		columns: PLANS.flatMap((plan) => cols.map((c): Column => ({ id: `${plan}-${c.id}`, label: c.label, group: `${PLAN_LABEL[plan]} plan`, format: c.format }))),
		rows: TRADES.map((trade) => ({
			id: trade,
			label: TRADE_LABEL[trade],
			values: Object.fromEntries(PLANS.flatMap((plan) => cols.map((c) => [`${plan}-${c.id}`, c.of(tests.find((t) => t.plan === plan && t.trade === trade)!)])))
		}))
	});
	const segmentsCut = grid([
		{ id: 'c', label: 'Current', format: 'pct1', of: (t) => t.own.control },
		{ id: 't', label: 'New', format: 'pct1', of: (t) => t.own.treatment },
		{ id: 'p', label: 'p-value', format: 'pct1', of: (t) => t.own.p }
	]);
	const restCut = grid([
		{ id: 'd', label: 'Difference', format: 'pp1', of: (t) => 100 * t.inter.diff },
		{ id: 'p', label: 'p-value', format: 'pct2', of: (t) => t.inter.p }
	]);

	// ── cut: earlier tests
	const earlier = earlierTests(seed);
	const earlierWins = sum(earlier.map((r) => r.wins));
	const earlierLooks = sum(earlier.map((r) => r.looked));
	const earlierHeld = sum(earlier.map((r) => r.held));
	const earlierCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'looked', label: 'Looked at', group: 'Segments', format: 'int' },
			{ id: 'wins', label: 'p below 5%', group: 'Segments', format: 'int' },
			{ id: 'held', label: 'And again on repeat', group: 'Segments', format: 'int' }
		],
		rows: earlier.map((r) => ({ id: r.id, label: r.label, values: { looked: r.looked, wins: r.wins, held: r.held } })),
		total: { id: 'total', label: 'All six tests', values: { looked: earlierLooks, wins: earlierWins, held: earlierHeld } }
	};

	// ── cut: what accounts did on the new page
	const calcRate = j('calc', 0.31, 0.01);
	const annualRate = j('annual', 0.224, 0.008);
	const groups = [
		{ id: 'win', label: 'Team plan, cleaning', in: (s: Segment) => s.id === WIN },
		{ id: 'team', label: 'Team plan, other trades', in: (s: Segment) => s.plan === 'team' && s.id !== WIN },
		{ id: 'cleaning', label: 'Cleaning, other plans', in: (s: Segment) => s.trade === 'cleaning' && s.id !== WIN },
		{ id: 'others', label: 'All other accounts', in: (s: Segment) => s.plan !== 'team' && s.trade !== 'cleaning' }
	].map((g) => {
		const m = sum(segs.filter(g.in).map((s) => s.treatment.n));
		return { id: g.id, label: g.label, n: m, calc: draw(seed, `${g.id}|calc`, m, calcRate), annual: draw(seed, `${g.id}|annual`, m, annualRate) };
	});
	const useRow = (g: { id: string; label: string; n: number; calc: number; annual: number }) => ({ id: g.id, label: g.label, values: { n: g.n, calc: g.calc, calcRate: g.calc / g.n, annual: g.annual, annualRate: g.annual / g.n } });
	const useCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'n', label: 'On the new page', group: 'Accounts', format: 'int' },
			{ id: 'calc', label: 'Accounts', group: 'Used the seat calculator', format: 'int' },
			{ id: 'calcRate', label: 'Share', group: 'Used the seat calculator', format: 'pct1', rate: { num: 'calc', den: 'n' } },
			{ id: 'annual', label: 'Accounts', group: 'Opened annual prices', format: 'int' },
			{ id: 'annualRate', label: 'Share', group: 'Opened annual prices', format: 'pct1', rate: { num: 'annual', den: 'n' } }
		],
		rows: groups.map(useRow),
		total: useRow({ id: 'total', label: 'All accounts', n: sum(groups.map((g) => g.n)), calc: sum(groups.map((g) => g.calc)), annual: sum(groups.map((g) => g.annual)) })
	};

	// ── cut: the segment's accounts before they saw either page
	const setUp = j('setUp', 0.46, 0.01);
	const before = (['control', 'treatment'] as const).map((arm) => {
		const m = win[arm].n;
		return { m, done: draw(seed, `before|${arm}|done`, m, setUp), seats: j('beforeSeats', 5.4, 0.2) * (1 + (0.45 / Math.sqrt(m)) * z(seed, `before|${arm}|seats`)), day: j('beforeDay', 6.3, 0.2) * (1 + (0.5 / Math.sqrt(m)) * z(seed, `before|${arm}|day`)) };
	});
	const beforeCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'accounts', label: 'Accounts', format: 'int', before: before[0].m, after: before[1].m },
			{ id: 'done', label: 'Had finished set-up', format: 'pct1', before: before[0].done / before[0].m, after: before[1].done / before[1].m },
			{ id: 'seats', label: 'Average seats added', format: 'idx1', before: before[0].seats, after: before[1].seats },
			{ id: 'day', label: 'Average day of trial', format: 'idx1', before: before[0].day, after: before[1].day }
		]
	};

	// ── cut: by four-week block
	const weeksCut: BarsData = {
		view: 'bars',
		measure: 'Paid rate',
		format: 'pct1',
		categories: blocks.control.map((c, b) => ({ id: `b${b + 1}`, label: blockLabel(b), before: rate(c), after: rate(blocks.treatment[b]), nBefore: c.n, nAfter: blocks.treatment[b].n }))
	};

	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	/** Points between two rates as a reader subtracts them on screen. */
	const shown = (a: number, b: number) => 100 * (roundTo(b, 3) - roundTo(a, 3));
	const facts: Record<string, Fact> = {
		'accounts.total': F(C.n + T.n, 'int'),
		'paid.current': F(overall.control, 'pct1'),
		'paid.new': F(overall.treatment, 'pct1'),
		'paid.change': F(shown(overall.control, overall.treatment), 'pp1'),
		'paid.p': F(overall.p, 'pct1'),
		'paid.ciLow': F(100 * overall.ci[0], 'pp1'),
		'paid.ciHigh': F(100 * overall.ci[1], 'pp1'),
		'payers.current': F(C.x!, 'int'),
		'payers.new': F(T.x!, 'int'),
		'payers.change': F(T.x! / C.x! - 1, 'rel1'),
		'seats.current': F(seats.c, 'idx1'),
		'seats.new': F(seats.t, 'idx1'),
		'seats.change': F(roundTo(seats.t, 1) / roundTo(seats.c, 1) - 1, 'rel1'),
		'srm.p': F(srm.p, 'pct1'),
		'needed.pp': F(100 * NEEDED, 'int'),
		'test.weeks': F(WEEKS, 'int'),
		'segments.count': F(k, 'int'),
		'win.current': F(win.own.control, 'pct1'),
		'win.new': F(win.own.treatment, 'pct1'),
		'win.change': F(shown(win.own.control, win.own.treatment), 'pp1'),
		'win.p': F(win.own.p, 'pct1'),
		'win.interDiff': F(100 * win.inter.diff, 'pp1'),
		'win.interP': F(win.inter.p, 'pct2'),
		'win.interPc': F(corrected(win.inter.p), 'pct1'),
		'win.interPcPct': F(100 * corrected(win.inter.p), 'idx1'),
		'win.share': F(winShare, 'pct1'),
		'win.overallPp': F(100 * winShare * win.own.diff, 'pp1'),
		'win.calc': F(groups[0].calc / groups[0].n, 'pct1'),
		'win.calcOthers': F(sum(groups.slice(1).map((g) => g.calc)) / sum(groups.slice(1).map((g) => g.n)), 'pct1'),
		'mate.change': F(shown(mate.own.control, mate.own.treatment), 'pp1'),
		'mate.p': F(mate.own.p, 'pct1'),
		'pair.p': F(pairTest.p, 'pct1'),
		'luck.any': F(anyFalsePositive(k, ALPHA), 'pct1'),
		'luck.anyPct': F(100 * anyFalsePositive(k, ALPHA), 'idx1'),
		'luck.bar': F(ALPHA / k, 'pct2'),
		'earlier.looked': F(earlierLooks, 'int'),
		'earlier.wins': F(earlierWins, 'int'),
		'earlier.expected': F(earlierLooks * ALPHA, 'idx1'),
		'follow.pp': F(100 * FOLLOW_UP, 'int'),
		'follow.total': F(followUp.total, 'int'),
		'follow.days': F(followUp.days, 'int')
	};

	const otherTests = tests.filter((t) => t.id !== WIN);
	const half = (from: number, to: number) => {
		const c = pool(blocks.control.slice(from, to));
		const t = pool(blocks.treatment.slice(from, to));
		return { gap: rate(t) - rate(c), se: seDiff(rate(c), c.n, rate(t), t.n) };
	};
	const early = half(0, 2);
	const late = half(2, 4);
	const rel = (a: number, b: number) => Math.abs(b / a - 1);
	const signals: Record<string, boolean> = {
		overallFlat: !overall.significant && overall.p > 0.2,
		usefulGainRuledOut: overall.ci[1] < 0.95 * NEEDED,
		oneOfTwelveBelowBar: win.own.p < 0.025 && win.own.diff > 0 && otherTests.every((t) => t.own.p > 0.08),
		noSegmentClearlyWorse: tests.every((t) => t.own.diff > 0 || t.own.p > 0.08),
		differenceFailsCorrection: win.inter.p > 0.01 && corrected(win.inter.p) > 0.1 && otherTests.every((t) => t.inter.p > 0.05),
		earlierWinsAtChanceRate: earlierWins <= 6 && earlierWins >= 3,
		earlierWinsNotRepeated: earlierHeld === 0,
		calculatorUsedAlike: isFlat(groups[0].calc, groups[0].n, sum(groups.slice(1).map((g) => g.calc)), sum(groups.slice(1).map((g) => g.n))),
		annualOpenedAlike: isFlat(groups[0].annual, groups[0].n, sum(groups.slice(1).map((g) => g.annual)), sum(groups.slice(1).map((g) => g.n))),
		segmentSplitEven: srmTest(win.control.n, win.treatment.n).p > 0.01,
		segmentArmsAlike:
			isFlat(before[0].done, before[0].m, before[1].done, before[1].m) &&
			rel(before[0].seats, before[1].seats) <= FLAT_K * 0.45 * Math.sqrt(1 / before[0].m + 1 / before[1].m) &&
			rel(before[0].day, before[1].day) <= FLAT_K * 0.5 * Math.sqrt(1 / before[0].m + 1 / before[1].m),
		noFade: Math.abs(late.gap - early.gap) <= FLAT_K * Math.hypot(early.se, late.se) && early.gap < 2 * early.se,
		everyBlockSmall: blocks.control.every((c, b) => isFlat(c.x!, c.n, blocks.treatment[b].x!, blocks.treatment[b].n, 2.5))
	};

	const checks: ModelCheck[] = [
		{ name: "the segment's whole gap is far below the overall gain needed", ok: winShare * win.own.diff < 0.4 * NEEDED },
		{ name: 'the sample ratio is fine', ok: srm.p > 0.001, detail: `p ${srm.p}` },
		{ name: 'twelve segments', ok: k === 12 },
		{ name: 'Team plumbing on its own is not significant', ok: mate.own.diff > 0 && mate.own.p > 0.15 },
		{ name: 'the two Team segments do not differ', ok: pairTest.p > 0.2, detail: `p ${pairTest.p}` },
		{ name: 'cleaning and plumbing gaps both favour the new page, cleaning more', ok: win.own.diff > mate.own.diff },
		{ name: 'new-page accounts add up', ok: sum(groups.map((g) => g.n)) === T.n },
		{ name: 'the follow-up test takes longer than this one', ok: followUp.days > WEEKS * 7 }
	];

	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: () => 100 * (1 - (1 - ALPHA) ** k),
			wrong: { added: () => 100 * k * ALPHA, 'one-look': () => 100 * ALPHA, 'none-instead': () => 100 * (1 - ALPHA) ** k }
		},
		q4: {
			fromDisplay: (d) => 100 * k * d.cell('rest', 'cleaning', 'team-p'),
			wrong: {
				uncorrected: (d) => 100 * d.cell('rest', 'cleaning', 'team-p'),
				'own-p': (d) => 100 * k * d.cell('segments', 'cleaning', 'team-p'),
				'plans-only': (d) => 100 * PLANS.length * d.cell('rest', 'cleaning', 'team-p')
			}
		}
	};

	return {
		cuts: { readout: readoutCut, segments: segmentsCut, rest: restCut, earlier: earlierCut, use: useCut, before: beforeCut, weeks: weeksCut },
		facts,
		signals,
		methods,
		checks,
		cells: segs.flatMap((s) => [{ plan: s.plan, trade: s.trade, page: 'current', accounts: s.control.n, paid: s.control.x! }, { plan: s.plan, trade: s.trade, page: 'new', accounts: s.treatment.n, paid: s.treatment.x! }]),
		report: [
			`overall ${(100 * overall.diff).toFixed(2)} pp, CI ${overall.ci.map((x) => (100 * x).toFixed(2)).join(' to ')}, p ${overall.p.toFixed(3)}; SRM p ${srm.p.toFixed(3)}`,
			...tests.map((t) => `${t.id}: n ${t.control.n}/${t.treatment.n}, ${(100 * t.own.diff).toFixed(1)} pp, p ${t.own.p.toFixed(3)}; against the rest p ${t.inter.p.toFixed(3)}, corrected ${corrected(t.inter.p).toFixed(3)}`),
			`Team cleaning − Team plumbing ${(100 * pairTest.diff).toFixed(1)} pp, p ${pairTest.p.toFixed(3)}; follow-up ${followUp.total} accounts, ${followUp.days} days`
		],
		experiments: { pricing: experiment },
		plans: { followUp }
	};
}

const model: CaseModel = { build };
export default model;
