// Case 0025: is the self-serve ads programme healthy? (MET, ads, medium).
//
// Story: in April Larkstile launched one-tap campaigns and doubled the share of result slots sold as
// ads in two trades. At quarter end adoption and ad revenue were up. Three months later the slow
// numbers are in, and what this quarter's advertisers went on to spend is lower than last quarter's.
//   one-tap  campaigns bring clicks that seldom become enquiries, so advertisers earn back little and
//            most don't spend again. The launch also drew past advertisers away from campaigns they
//            set up themselves, so next-quarter spend falls although more businesses advertise.
//   ad load  where slots were added, households send fewer enquiries; elsewhere nothing moved.
//   decoys   first-time advertisers who set up their own campaign come back as often as before (it's
//            the campaign, not the newcomer); household demand, click prices and listings are flat.
// Two cell tables: advertisers (period × set-up × history) and searches (period × month × trade).
// Metric tree: next-quarter spend = advertisers × repeat spend × spend per returning advertiser;
// advertisers = eligible businesses × adoption.

import {
	draw,
	isFlat,
	largestRemainder,
	uniform,
	z,
	type BarsData,
	type CaseModel,
	type Fact,
	type MetricExport,
	type ModelBuild,
	type ModelCheck,
	type Row,
	type TableData,
	type TilesData,
	type TrendData
} from '../../src/lib/case-kit/index.ts';

const PERIODS = ['before', 'after'] as const;
type Period = (typeof PERIODS)[number];
const MONTHS = [0, 1, 2] as const;
const MONTH_LABEL: Record<Period, string[]> = { before: ['Jan', 'Feb', 'Mar'], after: ['Apr', 'May', 'Jun'] };
type Setup = 'own' | 'tap';
type History = 'past' | 'first';
const GROUPS = [
	{ setup: 'own', history: 'past', label: 'Own campaign, had advertised before' },
	{ setup: 'own', history: 'first', label: 'Own campaign, first-time advertiser' },
	{ setup: 'tap', history: 'past', label: 'One-tap, had advertised before' },
	{ setup: 'tap', history: 'first', label: 'One-tap, first-time advertiser' }
] as const satisfies { setup: Setup; history: History; label: string }[];
const TRADES = [
	{ id: 'plumbing', label: 'Plumbing and heating', raised: true },
	{ id: 'electrical', label: 'Electrical', raised: true },
	{ id: 'building', label: 'Building work', raised: false },
	{ id: 'gardens', label: 'Gardens', raised: false },
	{ id: 'decorating', label: 'Decorating', raised: false }
] as const;
type TradeId = (typeof TRADES)[number]['id'];
const SLOTS = 22; // result slots shown per search
const RATE_SD = 0.004; // relative noise on prices and per-group money

interface AdCell {
	period: Period;
	setup: Setup;
	history: History;
	advertisers: number;
	spend: number;
	clicks: number;
	enquiries: number;
	jobValue: number;
	returned: number;
	nextSpend: number;
}
interface SearchCell {
	period: Period;
	month: number;
	trade: TradeId;
	searches: number;
	slots: number;
	sponsored: number;
	enquiries: number; // to any business, from organic and sponsored results
}

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	return {
		eligible: Math.round(j('eligible', 60_000, 1_200)),
		advertisers: {
			before: { 'own|past': Math.round(j('n.op0', 2_700, 50)), 'own|first': Math.round(j('n.of0', 1_500, 40)), 'tap|past': 0, 'tap|first': 0 },
			after: { 'own|past': Math.round(j('n.op1', 2_000, 40)), 'own|first': Math.round(j('n.of1', 950, 30)), 'tap|past': Math.round(j('n.tp1', 900, 30)), 'tap|first': Math.round(j('n.tf1', 2_500, 60)) }
		} as Record<Period, Record<string, number>>,
		spend: { 'own|past': j('s.op', 460, 8), 'own|first': j('s.of', 350, 8), 'tap|past': j('s.tp', 300, 6), 'tap|first': j('s.tf', 245, 5) } as Record<string, number>,
		cpc: j('cpc', 2.5, 0.08),
		toEnquiry: { own: j('enq.own', 0.121, 0.003), tap: j('enq.tap', 0.041, 0.002) } as Record<Setup, number>,
		past: 1.06, // past advertisers' clicks convert a little better than first-timers'
		jobValue: j('job', 84, 1.5), // value of jobs won per enquiry (one in ten won)
		repeat: { 'own|past': j('r.op', 0.66, 0.008), 'own|first': j('r.of', 0.5, 0.008), 'tap|past': j('r.tp', 0.22, 0.01), 'tap|first': j('r.tf', 0.185, 0.008) } as Record<string, number>,
		searches: Math.round(j('searches', 9_500_000, 150_000)),
		growth: j('growth', 1.05, 0.006),
		mix: { plumbing: 0.26, electrical: 0.18, building: 0.2, gardens: 0.2, decorating: 0.16 } as Record<TradeId, number>,
		rate: { plumbing: j('q.p', 0.104, 0.002), electrical: j('q.e', 0.096, 0.002), building: j('q.b', 0.088, 0.002), gardens: j('q.g', 0.092, 0.002), decorating: j('q.d', 0.084, 0.002) } as Record<TradeId, number>,
		load: { base: j('load0', 0.12, 0.004), raised: j('load1', 0.24, 0.006) },
		squeeze: { plumbing: j('sq.p', 0.82, 0.01), electrical: j('sq.e', 0.84, 0.01) } as Partial<Record<TradeId, number>>
	};
}
type Params = ReturnType<typeof params>;

function advertisers(seed: number, p: Params): AdCell[] {
	return PERIODS.flatMap((period) =>
		GROUPS.filter((g) => p.advertisers[period][`${g.setup}|${g.history}`] > 0).map((g) => {
			const key = `${g.setup}|${g.history}`;
			const k = `${period}|${key}`;
			const n = p.advertisers[period][key];
			const jig = (name: string) => 1 + RATE_SD * z(seed, `${k}|${name}`);
			const spend = Math.round(n * p.spend[key] * jig('spend'));
			const clicks = Math.round(spend / (p.cpc * (1 + RATE_SD * z(seed, `${period}|cpc`))));
			const enquiries = draw(seed, `${k}|enq`, clicks, p.toEnquiry[g.setup] * (g.history === 'past' ? p.past : 1));
			const returned = draw(seed, `${k}|ret`, n, p.repeat[key]);
			return { period, setup: g.setup, history: g.history, advertisers: n, spend, clicks, enquiries, jobValue: Math.round(enquiries * p.jobValue * jig('job')), returned, nextSpend: Math.round(returned * p.spend[key] * jig('next')) };
		})
	);
}

/** `raise` off = the same quarter had the extra sponsored slots never been added. */
function searches(seed: number, p: Params, raise = true): SearchCell[] {
	return PERIODS.flatMap((period) =>
		MONTHS.flatMap((month) =>
			TRADES.map((t) => {
				const k = `${period}|${month}|${t.id}`;
				const n = Math.round((p.searches / 3) * (period === 'after' ? p.growth : 1) * p.mix[t.id] * (1 + 0.006 * z(seed, `${k}|n`)));
				const on = raise && period === 'after' && t.raised;
				const slots = n * SLOTS;
				return {
					period,
					month,
					trade: t.id,
					searches: n,
					slots,
					sponsored: Math.round(slots * (on ? p.load.raised : p.load.base)),
					enquiries: draw(seed, `${k}|e`, n, p.rate[t.id] * (on ? p.squeeze[t.id]! : 1))
				};
			})
		)
	);
}

function build(seed: number): ModelBuild {
	const p = params(seed);
	const ads = advertisers(seed, p);
	const web = searches(seed, p);
	const webNoRaise = searches(seed, p, false);

	type AdF = { period?: Period; setup?: Setup; history?: History };
	const pick = (f: AdF) => ads.filter((c) => (!f.period || c.period === f.period) && (!f.setup || c.setup === f.setup) && (!f.history || c.history === f.history));
	const A = (f: AdF, m: 'advertisers' | 'spend' | 'clicks' | 'enquiries' | 'jobValue' | 'returned' | 'nextSpend') => pick(f).reduce((a, c) => a + c[m], 0);
	type WebF = { period?: Period; month?: number; trades?: readonly string[] };
	const W = (f: WebF, m: 'searches' | 'slots' | 'sponsored' | 'enquiries', cells = web) =>
		cells.filter((c) => (!f.period || c.period === f.period) && (f.month === undefined || c.month === f.month) && (!f.trades || f.trades.includes(c.trade))).reduce((a, c) => a + c[m], 0);

	const node = (period: Period, f: AdF = {}) => {
		const g = { ...f, period };
		const n = A(g, 'advertisers');
		return {
			advertisers: n,
			adoption: n / p.eligible,
			revenue: A(g, 'spend'),
			repeat: A(g, 'returned') / n,
			next: A(g, 'nextSpend'),
			nextPer: A(g, 'nextSpend') / A(g, 'returned'),
			roi: A(g, 'jobValue') / A(g, 'spend')
		};
	};
	const nb = node('before');
	const na = node('after');
	const veterans = node('after', { setup: 'own', history: 'past' });
	const per1000 = (f: WebF, cells = web) => (1000 * W(f, 'enquiries', cells)) / W(f, 'searches', cells);
	const enqB = per1000({ period: 'before' });
	const enqA = per1000({ period: 'after' });
	const RAISED = TRADES.filter((t) => t.raised).map((t) => t.id);
	const HELD = TRADES.filter((t) => !t.raised).map((t) => t.id);

	// ── metric tree, candidates and scenarios
	const vals = (k: keyof typeof nb) => ({ before: nb[k], after: na[k] });
	const metrics: MetricExport = {
		goal: 'next',
		goalGoodWhen: 'up',
		tree: [
			{ id: 'next', label: 'Next-quarter spend of the quarter’s advertisers', format: 'usdc', values: vals('next'), combine: 'product', children: ['advertisers', 'repeat', 'nextPer'] },
			{ id: 'advertisers', label: 'Active advertisers', format: 'int', values: vals('advertisers'), combine: 'product', children: ['eligible', 'adoption'] },
			{ id: 'eligible', label: 'Eligible listed businesses', format: 'int', values: { before: p.eligible, after: p.eligible } },
			{ id: 'adoption', label: 'Adoption', format: 'pct1', values: vals('adoption') },
			{ id: 'repeat', label: 'Repeat spend', format: 'pct1', values: vals('repeat') },
			{ id: 'nextPer', label: 'Next-quarter spend per returning advertiser', format: 'usd0', values: vals('nextPer') }
		],
		candidates: [
			{ id: 'next', label: 'Next-quarter spend of the quarter’s advertisers', role: 'north-star', goodWhen: 'up' },
			{ id: 'repeat', label: 'Repeat spend, by campaign set-up', role: 'input', goodWhen: 'up' },
			{ id: 'enquiries', label: 'Enquiries per thousand searches', role: 'guardrail', goodWhen: 'up' },
			{ id: 'revenue', label: 'Ad revenue in the quarter', role: 'bad', goodWhen: 'up' },
			{ id: 'adoption', label: 'Adoption', role: 'bad', goodWhen: 'up' },
			{ id: 'roi', label: 'Average advertiser return', role: 'bad', goodWhen: 'up' }
		],
		scenarios: [
			{ id: 'quarter-revenue', label: 'This quarter against last', candidate: 'revenue', candidateBefore: nb.revenue, candidateAfter: na.revenue, goal: 'next', goalBefore: nb.next, goalAfter: na.next },
			{ id: 'quarter-adoption', label: 'This quarter against last', candidate: 'adoption', candidateBefore: nb.adoption, candidateAfter: na.adoption, goal: 'next', goalBefore: nb.next, goalAfter: na.next },
			{ id: 'veterans-only', label: 'This quarter, admitting only past advertisers with their own campaigns', candidate: 'roi', candidateBefore: na.roi, candidateAfter: veterans.roi, goal: 'next', goalBefore: na.next, goalAfter: veterans.next }
		]
	};

	// ── helpers for before / after tables
	const cols = (group: string, id: string, format: 'int' | 'usd0' | 'pct1' | 'idx1') => [
		{ id: `${id}B`, label: 'Last quarter', group, format },
		{ id: `${id}A`, label: 'This quarter', group, format }
	];
	const nil = (f: AdF, period: Period) => pick({ ...f, period }).length === 0;

	// ── cut: advertisers and money by set-up
	const setupRow = (id: string, label: string, f: AdF): Row => {
		const v = (per: Period, m: 'advertisers' | 'spend' | 'nextSpend') => (nil(f, per) ? null : A({ ...f, period: per }, m));
		return { id, label, values: { nB: v('before', 'advertisers'), nA: v('after', 'advertisers'), sB: v('before', 'spend'), sA: v('after', 'spend'), xB: v('before', 'nextSpend'), xA: v('after', 'nextSpend') } };
	};
	const setupCut: TableData = {
		view: 'table',
		columns: [...cols('Advertisers', 'n', 'int'), ...cols('Spend in the quarter', 's', 'usd0'), ...cols('Same advertisers’ spend in the next quarter', 'x', 'usd0')],
		rows: [setupRow('own', 'Set up their own campaign', { setup: 'own' }), setupRow('tap', 'One-tap campaign', { setup: 'tap' })],
		total: setupRow('total', 'All advertisers', {})
	};

	// ── cut: repeat spend by set-up and history
	const repeatRow = (id: string, label: string, f: AdF): Row => {
		const v = (per: Period) => (nil(f, per) ? null : A({ ...f, period: per }, 'returned') / A({ ...f, period: per }, 'advertisers'));
		const n = (per: Period) => (nil(f, per) ? null : A({ ...f, period: per }, 'advertisers'));
		return { id, label, values: { nB: n('before'), nA: n('after'), rB: v('before'), rA: v('after') } };
	};
	const repeatCut: TableData = {
		view: 'table',
		columns: [...cols('Advertisers', 'n', 'int'), ...cols('Spent again in the next quarter', 'r', 'pct1')],
		rows: GROUPS.map((g) => repeatRow(`${g.setup}-${g.history}`, g.label, { setup: g.setup, history: g.history })),
		total: repeatRow('total', 'All advertisers', {})
	};

	// ── cut: what a click cost and brought back
	const clickRow = (id: string, label: string, f: AdF): Row => {
		const g = (per: Period) => ({ ...f, period: per });
		const on = (per: Period, x: () => number) => (nil(f, per) ? null : x());
		const cost = (per: Period) => on(per, () => (100 * A(g(per), 'spend')) / A(g(per), 'clicks'));
		const enq = (per: Period) => on(per, () => A(g(per), 'enquiries') / A(g(per), 'clicks'));
		const roi = (per: Period) => on(per, () => A(g(per), 'jobValue') / A(g(per), 'spend'));
		return { id, label, values: { cB: cost('before'), cA: cost('after'), eB: enq('before'), eA: enq('after'), rB: roi('before'), rA: roi('after') } };
	};
	const clicksRows = [clickRow('own', 'Set up their own campaign', { setup: 'own' }), clickRow('tap', 'One-tap campaign', { setup: 'tap' })];
	const all = clickRow('all', 'All advertisers', {});
	const clicksCut: TableData = {
		view: 'table',
		columns: [...cols('Cost of a hundred clicks, $', 'c', 'idx1'), ...cols('Clicks that became enquiries', 'e', 'pct1'), ...cols('Advertiser return', 'r', 'idx1')],
		rows: [...clicksRows, all]
	};

	// ── cut: searches, ad load and enquiries by trade
	const tradeRow = (id: string, label: string, trades?: readonly string[]): Row => {
		const g = (per: Period) => ({ period: per, trades });
		return {
			id,
			label,
			values: {
				lB: W(g('before'), 'sponsored') / W(g('before'), 'slots'),
				lA: W(g('after'), 'sponsored') / W(g('after'), 'slots'),
				eB: per1000(g('before')),
				eA: per1000(g('after')),
				nB: W(g('before'), 'searches'),
				nA: W(g('after'), 'searches')
			}
		};
	};
	const tradesCut: TableData = {
		view: 'table',
		columns: [...cols('Result slots that are sponsored', 'l', 'pct1'), ...cols('Enquiries per thousand searches', 'e', 'idx1'), ...cols('Searches', 'n', 'int')],
		rows: TRADES.map((t) => tradeRow(t.id, t.label, [t.id])),
		total: tradeRow('total', 'All trades')
	};

	// ── cut: enquiries by month, organic against sponsored
	const adMonths = (per: Period) => {
		const total = A({ period: per }, 'enquiries');
		const raw = MONTHS.map((m) => 1 + 0.02 * z(seed, `${per}|${m}|adMonth`));
		const t = raw.reduce((a, b) => a + b, 0);
		const first = raw.slice(0, 2).map((r) => Math.round((total * r) / t));
		return [...first, total - first[0] - first[1]];
	};
	const monthly = PERIODS.flatMap((per) => {
		const ad = adMonths(per);
		return MONTHS.map((m) => ({ per, m, searches: W({ period: per, month: m }, 'searches'), ad: ad[m], organic: W({ period: per, month: m }, 'enquiries') - ad[m] }));
	});
	const point = (k: 'ad' | 'organic') => monthly.map((q) => ({ x: MONTH_LABEL[q.per][q.m], period: q.per, value: (1000 * q[k]) / q.searches }));
	const monthsCut: TrendData = {
		view: 'trend',
		format: 'idx1',
		series: [
			{ id: 'organic', label: 'Enquiries from organic results, per thousand searches', points: point('organic') },
			{ id: 'ad', label: 'Enquiries from sponsored results, per thousand searches', points: point('ad') }
		]
	};
	const organic = (per: Period) => (1000 * (W({ period: per }, 'enquiries') - A({ period: per }, 'enquiries'))) / W({ period: per }, 'searches');
	const sponsored = (per: Period) => (1000 * A({ period: per }, 'enquiries')) / W({ period: per }, 'searches');

	// ── cuts: household demand, organic listings (rule-outs)
	const SAMPLE = 40_000;
	const share = (key: string, rate: number) => ({ before: draw(seed, `${key}|before`, SAMPLE, rate), after: draw(seed, `${key}|after`, SAMPLE, rate) });
	const soon = share('soon', 0.62);
	const repeatHome = share('home', 0.41);
	const phone = share('phone', 0.71);
	const reply = share('reply', 0.78);
	const reviewed = share('reviewed', 0.69);
	const photos = share('photos', 0.57);
	const tile = (id: string, label: string, s: { before: number; after: number }) => ({ id, label, format: 'pct1' as const, before: s.before / SAMPLE, after: s.after / SAMPLE });
	const demandCut: TilesData = {
		view: 'tiles',
		tiles: [tile('soon', 'Searches for a job wanted within a month', soon), tile('home', 'Searches by households that have used Larkstile before', repeatHome), tile('phone', 'Searches made on a phone', phone)]
	};
	const listingsCut: BarsData = {
		view: 'bars',
		measure: 'Share of organic listings shown',
		format: 'pct1',
		categories: [
			{ id: 'reply', label: 'Reply within a day', ...reply },
			{ id: 'reviewed', label: 'Have five or more reviews', ...reviewed },
			{ id: 'photos', label: 'Show photos of past jobs', ...photos }
		].map((c) => ({ id: c.id, label: c.label, before: c.before / SAMPLE, after: c.after / SAMPLE, nBefore: SAMPLE, nAfter: SAMPLE }))
	};

	// ── the two sized gaps
	const rr = (setup: Setup, history: History) => A({ period: 'after', setup, history }, 'returned') / A({ period: 'after', setup, history }, 'advertisers');
	const tapN = (h: History) => A({ period: 'after', setup: 'tap', history: h }, 'advertisers');
	const lostAdvertisers = (['past', 'first'] as const).reduce((a, h) => a + tapN(h) * (rr('own', h) - rr('tap', h)), 0);
	const lostEnquiries = RAISED.reduce((a, t) => a + (W({ period: 'after', trades: [t] }, 'searches') * (per1000({ period: 'before', trades: [t] }) - per1000({ period: 'after', trades: [t] }))) / 1000, 0);
	const worldLost = W({ period: 'after' }, 'enquiries', webNoRaise) - W({ period: 'after' }, 'enquiries');

	// First-timers' larger share alone, each history coming back at last quarter's rate.
	const historyMix = (['past', 'first'] as const).reduce((a, h) => {
		const n = (per: Period) => A({ period: per, history: h }, 'advertisers');
		return a + (n('after') / na.advertisers - n('before') / nb.advertisers) * (A({ period: 'before', history: h }, 'returned') / n('before'));
	}, 0);

	// ── facts
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const own = (per: Period) => node(per, { setup: 'own' });
	const tap = node('after', { setup: 'tap' });
	const load = (per: Period, trades?: readonly string[]) => W({ period: per, trades }, 'sponsored') / W({ period: per, trades }, 'slots');
	const facts: Record<string, Fact> = {
		'revenue.before': F(nb.revenue, 'usdc'),
		'revenue.after': F(na.revenue, 'usdc'),
		'revenue.growth': F(na.revenue / nb.revenue - 1, 'rel1'),
		'adoption.before': F(nb.adoption, 'pct1'),
		'adoption.after': F(na.adoption, 'pct1'),
		'adoption.changePp': F(100 * (na.adoption - nb.adoption), 'pp1'),
		'repeat.before': F(nb.repeat, 'pct1'),
		'repeat.after': F(na.repeat, 'pct1'),
		'repeat.changePp': F(100 * (na.repeat - nb.repeat), 'pp1'),
		'mix.changePp': F(100 * historyMix, 'pp1'),
		'enq.before': F(enqB, 'idx1'),
		'enq.after': F(enqA, 'idx1'),
		'enq.growth': F(enqA / enqB - 1, 'rel1'),
		'next.before': F(nb.next, 'usdc'),
		'next.after': F(na.next, 'usdc'),
		'next.growth': F(na.next / nb.next - 1, 'rel1'),
		'nextPer.before': F(nb.nextPer, 'usd0'),
		'nextPer.after': F(na.nextPer, 'usd0'),
		'advertisers.before': F(nb.advertisers, 'int'),
		'advertisers.after': F(na.advertisers, 'int'),
		'advertisers.growth': F(na.advertisers / nb.advertisers - 1, 'rel1'),
		'nextPer.growth': F(na.nextPer / nb.nextPer - 1, 'rel1'),
		'roi.before': F(nb.roi, 'idx1'),
		'roi.after': F(na.roi, 'idx1'),
		'roi.own': F(own('after').roi, 'idx1'),
		'roi.tap': F(tap.roi, 'idx1'),
		'own.before': F(own('before').advertisers, 'int'),
		'own.after': F(own('after').advertisers, 'int'),
		'tap.advertisers': F(tap.advertisers, 'int'),
		'tap.revenue': F(tap.revenue, 'usdc'),
		'tap.next': F(tap.next, 'usdc'),
		'tap.enq': F(A({ period: 'after', setup: 'tap' }, 'enquiries') / A({ period: 'after', setup: 'tap' }, 'clicks'), 'pct1'),
		'own.enq': F(A({ period: 'after', setup: 'own' }, 'enquiries') / A({ period: 'after', setup: 'own' }, 'clicks'), 'pct1'),
		'rr.own': F(own('after').repeat, 'pct1'),
		'rr.ownPast': F(rr('own', 'past'), 'pct1'),
		'rr.ownFirst': F(rr('own', 'first'), 'pct1'),
		'rr.tapPast': F(rr('tap', 'past'), 'pct1'),
		'rr.tapFirst': F(rr('tap', 'first'), 'pct1'),
		'rr.ownFirst0': F(A({ period: 'before', setup: 'own', history: 'first' }, 'returned') / A({ period: 'before', setup: 'own', history: 'first' }, 'advertisers'), 'pct1'),
		'lost.advertisers': F(lostAdvertisers, 'int'),
		'lost.enquiries': F(lostEnquiries, 'int'),
		'load.before': F(load('before', RAISED), 'pct1'),
		'load.after': F(load('after', RAISED), 'pct1'),
		'raised.before': F(per1000({ period: 'before', trades: RAISED }), 'idx1'),
		'raised.after': F(per1000({ period: 'after', trades: RAISED }), 'idx1'),
		'held.before': F(per1000({ period: 'before', trades: HELD }), 'idx1'),
		'held.after': F(per1000({ period: 'after', trades: HELD }), 'idx1'),
		'organic.before': F(organic('before'), 'idx1'),
		'organic.after': F(organic('after'), 'idx1'),
		'sponsored.before': F(sponsored('before'), 'idx1'),
		'sponsored.after': F(sponsored('after'), 'idx1'),
		'veterans.roi': F(veterans.roi, 'idx1'),
		'veterans.repeat': F(veterans.repeat, 'pct1'),
		'veterans.next': F(veterans.next, 'usdc')
	};

	// ── signals
	const flatShare = (s: { before: number; after: number }) => isFlat(s.before, SAMPLE, s.after, SAMPLE);
	const flatRepeat = (h: History) => {
		const f = (per: Period) => ({ period: per, setup: 'own' as const, history: h });
		return isFlat(A(f('before'), 'returned'), A(f('before'), 'advertisers'), A(f('after'), 'returned'), A(f('after'), 'advertisers'));
	};
	const flatTrade = (t: string) => isFlat(W({ period: 'before', trades: [t] }, 'enquiries'), W({ period: 'before', trades: [t] }, 'searches'), W({ period: 'after', trades: [t] }, 'enquiries'), W({ period: 'after', trades: [t] }, 'searches'));
	const cost = (per: Period) => A({ period: per }, 'spend') / A({ period: per }, 'clicks');
	const organicPts = monthsCut.series[0].points.map((q) => q.value);
	const signals: Record<string, boolean> = {
		tapSpendDoesNotLast: tap.next < 0.35 * tap.revenue && own('after').next > 0.5 * own('after').revenue,
		tapRepeatLowInBoth: rr('tap', 'past') < 0.5 * rr('own', 'past') && rr('tap', 'first') < 0.5 * rr('own', 'first'),
		ownRepeatHeld: flatRepeat('past') && flatRepeat('first'),
		tapReturnLow: tap.roi < 0.5 * own('after').roi,
		clickCostFlat: Math.abs(cost('after') / cost('before') - 1) <= 4 * Math.SQRT2 * RATE_SD,
		enquiriesFellWhereRaised: RAISED.every((t) => per1000({ period: 'after', trades: [t] }) < 0.9 * per1000({ period: 'before', trades: [t] })),
		enquiriesHeldElsewhere: HELD.every(flatTrade),
		organicStepDown: Math.max(...organicPts.slice(3)) < 0.97 * Math.min(...organicPts.slice(0, 3)),
		demandFlat: [soon, repeatHome, phone].every(flatShare),
		listingsFlat: [reply, reviewed, photos].every(flatShare)
	};

	// ── checks
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number, tol = 1e-6) => checks.push({ name, ok: Math.abs(a - b) <= tol, detail: `${a} vs ${b}` });
	eq('monthly organic + sponsored enquiries = all enquiries', monthly.reduce((a, q) => a + q.ad + q.organic, 0), W({}, 'enquiries'));
	eq('group shares of advertisers sum to one', largestRemainder(GROUPS.map((g) => A({ ...g, period: 'after' }, 'advertisers') / na.advertisers)).reduce((a, b) => a + b, 0), 1, 1e-9);
	checks.push({ name: 'fast signals up: revenue and adoption by at least 12%', ok: na.revenue > 1.12 * nb.revenue && na.adoption > 1.12 * nb.adoption });
	checks.push({ name: 'slow signals down: next-quarter spend by at least 5%', ok: na.next < 0.95 * nb.next, detail: (na.next / nb.next - 1).toFixed(3) });
	checks.push({ name: 'enquiries per thousand searches fell by at least 4%', ok: enqA < 0.96 * enqB, detail: (enqA / enqB - 1).toFixed(3) });
	checks.push({ name: 'enquiries lost (at last quarter’s rates) = world-diff within 4%', ok: Math.abs(lostEnquiries / worldLost - 1) < 0.04, detail: `${lostEnquiries.toFixed(0)} vs ${worldLost}` });
	checks.push({ name: 'more first-timers explain under a quarter of the fall in repeat spend', ok: historyMix < 0 && historyMix > 0.25 * (na.repeat - nb.repeat), detail: historyMix.toFixed(4) });
	checks.push({ name: 'veterans-only raises repeat spend too', ok: veterans.repeat > na.repeat });
	for (const per of PERIODS) {
		const ctr = A({ period: per }, 'clicks') / W({ period: per }, 'sponsored');
		checks.push({ name: `sponsored click-through is plausible (1–4%), ${per}`, ok: ctr > 0.01 && ctr < 0.04, detail: ctr.toFixed(4) });
	}

	// ── numeric questions
	const methods: ModelBuild['methods'] = {
		q2: {
			fromDisplay: (d) => (['past', 'first'] as const).reduce((a, h) => a + d.cell('repeat', `tap-${h}`, 'nA') * (d.cell('repeat', `own-${h}`, 'rA') - d.cell('repeat', `tap-${h}`, 'rA')), 0),
			wrong: {
				'no-history': (d) => {
					const n = d.cell('repeat', 'own-past', 'nA') + d.cell('repeat', 'own-first', 'nA');
					const ownAll = (d.cell('repeat', 'own-past', 'nA') * d.cell('repeat', 'own-past', 'rA') + d.cell('repeat', 'own-first', 'nA') * d.cell('repeat', 'own-first', 'rA')) / n;
					const m = d.cell('repeat', 'tap-past', 'nA') + d.cell('repeat', 'tap-first', 'nA');
					const tapAll = (d.cell('repeat', 'tap-past', 'nA') * d.cell('repeat', 'tap-past', 'rA') + d.cell('repeat', 'tap-first', 'nA') * d.cell('repeat', 'tap-first', 'rA')) / m;
					return m * (ownAll - tapAll);
				},
				'total-returning': (d) => (['past', 'first'] as const).reduce((a, h) => a + d.cell('repeat', `tap-${h}`, 'nA') * d.cell('repeat', `own-${h}`, 'rA'), 0),
				'first-timers-only': (d) => d.cell('repeat', 'tap-first', 'nA') * (d.cell('repeat', 'own-first', 'rA') - d.cell('repeat', 'tap-first', 'rA'))
			}
		},
		q3: {
			fromDisplay: (d) => RAISED.reduce((a, t) => a + (d.cell('trades', t, 'nA') * (d.cell('trades', t, 'eB') - d.cell('trades', t, 'eA'))) / 1000, 0),
			wrong: {
				'raw-count': (d) => RAISED.reduce((a, t) => a + (d.cell('trades', t, 'nB') * d.cell('trades', t, 'eB') - d.cell('trades', t, 'nA') * d.cell('trades', t, 'eA')) / 1000, 0),
				'one-trade': (d) => (d.cell('trades', 'plumbing', 'nA') * (d.cell('trades', 'plumbing', 'eB') - d.cell('trades', 'plumbing', 'eA'))) / 1000,
				'all-searches': (d) => RAISED.reduce((a, t) => a + (d.cell('trades', 'total', 'nA') * (d.cell('trades', t, 'eB') - d.cell('trades', t, 'eA'))) / 2000, 0)
			}
		}
	};

	const m = (x: number) => (x / 1e6).toFixed(3) + 'M';
	const report = [
		`revenue ${m(nb.revenue)} → ${m(na.revenue)}; next-quarter spend ${m(nb.next)} → ${m(na.next)} (${((na.next / nb.next - 1) * 100).toFixed(1)}%); one-tap ${m(tap.revenue)} then ${m(tap.next)}`,
		`return ${nb.roi.toFixed(2)} → ${na.roi.toFixed(2)} (own ${own('after').roi.toFixed(2)}, one-tap ${tap.roi.toFixed(2)}, veterans ${veterans.roi.toFixed(2)}); repeat ${nb.repeat.toFixed(3)} → ${na.repeat.toFixed(3)}`,
		`enquiries per 1,000 ${enqB.toFixed(1)} → ${enqA.toFixed(1)}; lost ${lostEnquiries.toFixed(0)}, world-diff ${worldLost}`
	];

	return {
		cuts: { setup: setupCut, repeat: repeatCut, clicks: clicksCut, trades: tradesCut, months: monthsCut, demand: demandCut, listings: listingsCut },
		facts,
		signals,
		methods,
		checks,
		report,
		metrics,
		cells: [...ads.map((c) => ({ table: 'advertisers', ...c })), ...web.map((c) => ({ table: 'searches', ...c }))]
	};
}

const model: CaseModel = { build };
export default model;
