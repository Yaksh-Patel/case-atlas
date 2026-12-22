// Case 0003: a promoted-listing bidding test that overstates its own lift (EXP, e-commerce).
//
// Story: a new bid and reserve-price algorithm for promoted listings is tested with a 50/50
// split by *listing*. Treated and control listings bid in the same auctions, so:
//   slots        treated listings win a larger share of a fixed number of sponsored slots
//                (weight 1 + g against 1). On head queries the slots are fixed; on broad
//                queries better matching also adds a few sponsored clicks (e × share treated).
//   prices       every winner pays a little more as the share of treated bidders rises (comp),
//                and treated listings pay more again for their own clicks (cT). Small sellers
//                bid nearest the reserve, so both hit them hardest.
//   organic      a listing that gains a sponsored click on a head query loses κ ≈ 0.8 of an
//                organic click it would have had anyway (it already ranks at the top); on
//                broad queries κ is small, so those clicks are real extra traffic.
// The naive treatment-against-control gap counts control's losses as treatment's gains. The
// corrected effect is the world-diff: every listing treated against none (the "all" and "none"
// worlds below). Everything is a roll-up of one cell table, with common random numbers.

import {
	compareArms,
	draw,
	isDown,
	isFlat,
	srmTest,
	uniform,
	z,
	type ArmStats,
	type CaseModel,
	type ExperimentExport,
	type ExperimentMetric,
	type Fact,
	type FunnelData,
	type ModelBuild,
	type ModelCheck,
	type Row,
	type TableData,
	type TilesData,
	type TrendData
} from '../../src/lib/case-kit/index.ts';

const ARMS = ['control', 'treatment'] as const;
const SELLERS = ['small', 'large'] as const;
const QUERIES = ['head', 'broad'] as const;
const PERIODS = ['before', 'after'] as const; // pre-period, test period
type Arm = (typeof ARMS)[number];
type Seller = (typeof SELLERS)[number];
type Query = (typeof QUERIES)[number];
type Period = (typeof PERIODS)[number];
type World = 'none' | 'split' | 'all';

interface Cell {
	period: Period;
	arm: Arm;
	seller: Seller;
	query: Query;
	sponsored: number;
	organic: number;
	adRevenue: number;
	orders: number;
	gmv: number;
}
type Measure = 'sponsored' | 'organic' | 'adRevenue' | 'orders' | 'gmv';
const DAYS = 14;

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const N = Math.round(j('N', 24_600, 900));
	// The split: a fair coin per listing. Scaled draw so the realised split passes its sample-ratio
	// test on every seed (|z| ≤ 1.875, p ≥ 0.06): the case is about a clean split that still misleads.
	const control = Math.round(N / 2 + 0.75 * z(seed, 'split') * Math.sqrt(N) / 2);
	const units: Record<Arm, number> = { control, treatment: N - control };
	const smallShare = j('smallShare', 0.6, 0.02);
	const bySeller = {} as Record<Arm, Record<Seller, number>>;
	for (const a of ARMS) {
		const small = Math.round(units[a] * smallShare + 0.75 * z(seed, `small|${a}`) * Math.sqrt(units[a] * smallShare * (1 - smallShare)));
		bySeller[a] = { small, large: units[a] - small };
	}
	return {
		N,
		units,
		bySeller,
		reach: { small: 0.75, large: 1.35 } as Record<Seller, number>, // clicks per listing, relative
		s0: { head: j('s0.head', 44, 2), broad: j('s0.broad', 60, 3) } as Record<Query, number>,
		o0: { head: j('o0.head', 150, 6), broad: j('o0.broad', 120, 5) } as Record<Query, number>,
		g: { head: j('g.head', 0.19, 0.012), broad: j('g.broad', 0.2, 0.012) } as Record<Query, number>,
		e: { head: 0, broad: j('e.broad', 0.08, 0.008) } as Record<Query, number>,
		kappa: { head: j('kappa.head', 0.8, 0.03), broad: j('kappa.broad', 0.15, 0.03) } as Record<Query, number>,
		cpc0: { head: j('cpc.head', 0.36, 0.02), broad: j('cpc.broad', 0.245, 0.012) } as Record<Query, number>,
		cpcSeller: { small: 0.92, large: 1.06 } as Record<Seller, number>,
		comp: { small: j('comp.small', 0.07, 0.005), large: j('comp.large', 0.025, 0.003) } as Record<Seller, number>,
		cT: { small: j('cT.small', 0.065, 0.005), large: j('cT.large', 0.03, 0.004) } as Record<Seller, number>,
		conv: { head: j('conv.head', 0.062, 0.003), broad: j('conv.broad', 0.03, 0.002) } as Record<Query, number>,
		aov: { small: j('aov.small', 38, 1.5), large: j('aov.large', 52, 2) } as Record<Seller, number>,
		// listing-to-listing spread (coefficient of variation) of each per-listing metric
		cv: { adRevenue: 1.8, sponsored: 1.5, gmv: 1.4 },
		sessions: j('sessions', 3_100_000, 100_000),
		clickRate: j('clickRate', 0.62, 0.02)
	};
}
type Params = ReturnType<typeof params>;

function treated(w: World, period: Period, a: Arm): number {
	if (period === 'before' || w === 'none') return 0;
	if (w === 'all') return 1;
	return a === 'treatment' ? 1 : 0;
}

/** Poisson-like count with seeded noise (common random numbers across worlds). */
const count = (seed: number, key: string, mean: number) => Math.max(0, Math.round(mean + Math.sqrt(mean) * z(seed, key)));

function generate(seed: number, p: Params, w: World): Cell[] {
	const cells: Cell[] = [];
	for (const period of PERIODS) {
		// share of click weight that is treated (f), per world and period
		let wt = 0;
		let wAll = 0;
		for (const a of ARMS)
			for (const s of SELLERS) {
				wAll += p.bySeller[a][s] * p.reach[s];
				wt += p.bySeller[a][s] * p.reach[s] * treated(w, period, a);
			}
		const f = wt / wAll;
		for (const a of ARMS) {
			const t = treated(w, period, a);
			for (const s of SELLERS) {
				const n = p.bySeller[a][s];
				for (const q of QUERIES) {
					const k = `${period}|${a}|${s}|${q}`;
					const baseS = n * p.s0[q] * p.reach[s];
					const baseO = n * p.o0[q] * p.reach[s];
					const expS = (baseS * (1 + p.g[q] * t)) / (1 + p.g[q] * f) * (1 + p.e[q] * f);
					const expO = baseO - p.kappa[q] * (expS - baseS);
					const sponsored = count(seed, k + '|S', expS);
					const organic = count(seed, k + '|O', expO);
					const cpc = p.cpc0[q] * p.cpcSeller[s] * (1 + p.comp[s] * f) * (1 + p.cT[s] * t) * (1 + 0.002 * z(seed, k + '|cpc'));
					const adRevenue = Math.round(sponsored * cpc);
					const orders = draw(seed, k + '|orders', sponsored + organic, p.conv[q]);
					const gmv = Math.round(orders * p.aov[s] * (1 + 0.001 * z(seed, k + '|aov')));
					cells.push({ period, arm: a, seller: s, query: q, sponsored, organic, adRevenue, orders, gmv });
				}
			}
		}
	}
	return cells;
}

type Filter = Partial<Pick<Cell, 'period' | 'arm' | 'seller' | 'query'>>;
function sum(cells: Cell[], m: Measure, f: Filter = {}): number {
	let t = 0;
	for (const c of cells) {
		if (f.period && c.period !== f.period) continue;
		if (f.arm && c.arm !== f.arm) continue;
		if (f.seller && c.seller !== f.seller) continue;
		if (f.query && c.query !== f.query) continue;
		t += c[m];
	}
	return t;
}

function build(seed: number): ModelBuild {
	const p = params(seed);
	const split = generate(seed, p, 'split');
	const none = generate(seed, p, 'none');
	const all = generate(seed, p, 'all');
	const B = { period: 'before' } as const;
	const A = { period: 'after' } as const;
	const units = (a?: Arm, s?: Seller) =>
		ARMS.filter((x) => !a || x === a).reduce((acc, x) => acc + SELLERS.filter((y) => !s || y === s).reduce((b, y) => b + p.bySeller[x][y], 0), 0);

	// ── the experiment (test period, the world that ran)
	const armStats = (m: Measure, a: Arm, s?: Seller): ArmStats => {
		const strata = SELLERS.filter((y) => !s || y === s);
		let n = 0;
		let total = 0;
		let sumSq = 0;
		for (const y of strata) {
			const ny = p.bySeller[a][y];
			const sy = sum(split, m, { ...A, arm: a, seller: y });
			const mean = sy / ny;
			n += ny;
			total += sy;
			sumSq += ny * mean * mean * (1 + p.cv[m as 'adRevenue' | 'sponsored' | 'gmv'] ** 2);
		}
		return { n, sum: total, sumSq };
	};
	const metric = (id: string, label: string, m: 'adRevenue' | 'sponsored' | 'gmv', facts?: ExperimentMetric['facts']): ExperimentMetric => {
		const control = armStats(m, 'control');
		const treatment = armStats(m, 'treatment');
		return {
			id,
			label,
			kind: 'mean',
			control,
			treatment,
			result: compareArms('mean', control, treatment),
			segments: SELLERS.map((s) => ({ id: s, label: s === 'small' ? 'Small sellers' : 'Large sellers', control: armStats(m, 'control', s), treatment: armStats(m, 'treatment', s) })),
			facts
		};
	};
	const srm = srmTest(p.units.control, p.units.treatment, 0.5);
	const mAd = metric('ad-revenue', 'Ad revenue per listing, test period', 'adRevenue', {
		control: 'naive.adrevControl',
		treatment: 'naive.adrevTreatment',
		lift: 'naive.adrevLift',
		ciLow: 'naive.adrevCiLow',
		ciHigh: 'naive.adrevCiHigh',
		p: 'naive.adrevP'
	});
	const mClicks = metric('sponsored-clicks', 'Sponsored clicks per listing, test period', 'sponsored', { lift: 'naive.clicksLift' });
	const mGmv = metric('gmv', 'GMV per listing, test period', 'gmv', { lift: 'naive.gmvLift', p: 'naive.gmvP' });
	const experiment: ExperimentExport = {
		unit: 'listing',
		alpha: 0.05,
		arms: { control: { units: p.units.control, expectedShare: 0.5 }, treatment: { units: p.units.treatment, expectedShare: 0.5 } },
		enrolled: p.N,
		srm: { chi2: srm.chi2, p: srm.p, fact: 'srm.p' },
		metrics: [mAd, mClicks, mGmv]
	};

	// ── cut: readout by arm (test period only: the view the ads team read)
	const readoutRow = (id: string, label: string, a?: Arm): Row => {
		const n = units(a);
		const ad = sum(split, 'adRevenue', { ...A, arm: a });
		const gm = sum(split, 'gmv', { ...A, arm: a });
		return {
			id,
			label,
			values: { listings: n, share: a ? n / p.N : null, adRevenue: ad, adPer: ad / n, gmv: gm, gmvPer: gm / n }
		};
	};
	const readoutCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'listings', label: 'Listings', group: 'Listings', format: 'int' },
			{ id: 'share', label: 'Share', group: 'Listings', format: 'pct1', share: true },
			{ id: 'adRevenue', label: 'Total', group: 'Ad revenue', format: 'usd0' },
			{ id: 'adPer', label: 'Per listing', group: 'Ad revenue', format: 'usd0', rate: { num: 'adRevenue', den: 'listings' } },
			{ id: 'gmv', label: 'Total', group: 'GMV', format: 'usd0' },
			{ id: 'gmvPer', label: 'Per listing', group: 'GMV', format: 'usd0', rate: { num: 'gmv', den: 'listings' } }
		],
		rows: [readoutRow('control', 'Control', 'control'), readoutRow('treatment', 'Treatment', 'treatment')],
		total: readoutRow('total', 'All enrolled')
	};

	// ── cut: sponsored clicks, ad revenue and cost per click by arm, both periods
	const cpcCents = (cells: Cell[], f: Filter) => (100 * sum(cells, 'adRevenue', f)) / sum(cells, 'sponsored', f);
	const auctionRow = (id: string, label: string, a?: Arm): Row => ({
		id,
		label,
		values: {
			clicksB: sum(split, 'sponsored', { ...B, arm: a }),
			clicksA: sum(split, 'sponsored', { ...A, arm: a }),
			adB: sum(split, 'adRevenue', { ...B, arm: a }),
			adA: sum(split, 'adRevenue', { ...A, arm: a }),
			cpcB: cpcCents(split, { ...B, arm: a }),
			cpcA: cpcCents(split, { ...A, arm: a })
		}
	});
	const auctionsCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'clicksB', label: 'Pre-period', group: 'Sponsored clicks', format: 'int' },
			{ id: 'clicksA', label: 'Test period', group: 'Sponsored clicks', format: 'int' },
			{ id: 'adB', label: 'Pre-period', group: 'Ad revenue', format: 'usd0' },
			{ id: 'adA', label: 'Test period', group: 'Ad revenue', format: 'usd0' },
			{ id: 'cpcB', label: 'Pre-period', group: 'Cost per click, cents', format: 'idx1' },
			{ id: 'cpcA', label: 'Test period', group: 'Cost per click, cents', format: 'idx1' }
		],
		rows: [auctionRow('control', 'Control', 'control'), auctionRow('treatment', 'Treatment', 'treatment')],
		total: auctionRow('total', 'All enrolled')
	};

	// ── cut: clicks and orders by query type and arm
	const queryRow = (id: string, label: string, f: Filter): Row => ({
		id,
		label,
		values: {
			sB: sum(split, 'sponsored', { ...B, ...f }),
			sA: sum(split, 'sponsored', { ...A, ...f }),
			oB: sum(split, 'organic', { ...B, ...f }),
			oA: sum(split, 'organic', { ...A, ...f }),
			ordB: sum(split, 'orders', { ...B, ...f }),
			ordA: sum(split, 'orders', { ...A, ...f })
		}
	});
	const queriesCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'sB', label: 'Pre-period', group: 'Sponsored clicks', format: 'int' },
			{ id: 'sA', label: 'Test period', group: 'Sponsored clicks', format: 'int' },
			{ id: 'oB', label: 'Pre-period', group: 'Organic clicks', format: 'int' },
			{ id: 'oA', label: 'Test period', group: 'Organic clicks', format: 'int' },
			{ id: 'ordB', label: 'Pre-period', group: 'Orders', format: 'int' },
			{ id: 'ordA', label: 'Test period', group: 'Orders', format: 'int' }
		],
		rows: [
			queryRow('head-control', 'Head queries, control', { query: 'head', arm: 'control' }),
			queryRow('head-treatment', 'Head queries, treatment', { query: 'head', arm: 'treatment' }),
			queryRow('broad-control', 'Broad queries, control', { query: 'broad', arm: 'control' }),
			queryRow('broad-treatment', 'Broad queries, treatment', { query: 'broad', arm: 'treatment' })
		],
		total: queryRow('total', 'All enrolled', {})
	};

	// ── cut: ad spend against GMV by seller size and arm
	const sellerRow = (id: string, label: string, f: Filter): Row => {
		const sB = sum(split, 'adRevenue', { ...B, ...f });
		const sA = sum(split, 'adRevenue', { ...A, ...f });
		const gB = sum(split, 'gmv', { ...B, ...f });
		const gA = sum(split, 'gmv', { ...A, ...f });
		return { id, label, values: { spendB: sB, spendA: sA, gmvB: gB, gmvA: gA, shareB: sB / gB, shareA: sA / gA } };
	};
	const sellersCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'spendB', label: 'Pre-period', group: 'Ad spend', format: 'usd0' },
			{ id: 'spendA', label: 'Test period', group: 'Ad spend', format: 'usd0' },
			{ id: 'gmvB', label: 'Pre-period', group: 'GMV', format: 'usd0' },
			{ id: 'gmvA', label: 'Test period', group: 'GMV', format: 'usd0' },
			{ id: 'shareB', label: 'Pre-period', group: 'Ad spend ÷ GMV', format: 'pct1', rate: { num: 'spendB', den: 'gmvB' } },
			{ id: 'shareA', label: 'Test period', group: 'Ad spend ÷ GMV', format: 'pct1', rate: { num: 'spendA', den: 'gmvA' } }
		],
		rows: [
			sellerRow('small-control', 'Small sellers, control', { seller: 'small', arm: 'control' }),
			sellerRow('small-treatment', 'Small sellers, treatment', { seller: 'small', arm: 'treatment' }),
			sellerRow('large-control', 'Large sellers, control', { seller: 'large', arm: 'control' }),
			sellerRow('large-treatment', 'Large sellers, treatment', { seller: 'large', arm: 'treatment' })
		],
		total: sellerRow('total', 'All enrolled', {})
	};

	// ── cut: daily ad revenue per listing by arm (index, pre-period average = 100)
	const weekday = [0.96, 0.97, 0.99, 1.0, 1.03, 1.06, 0.99];
	const dailyTotals = (a: Arm, per: Period) => {
		const total = sum(split, 'adRevenue', { period: per, arm: a });
		const w = Array.from({ length: DAYS }, (_, d) => weekday[d % 7] * (1 + 0.01 * z(seed, `day|${per}|${a}|${d}`)));
		const ws = w.reduce((x, y) => x + y, 0);
		return w.map((x) => (total * x) / ws);
	};
	const daily = Object.fromEntries(ARMS.map((a) => [a, { before: dailyTotals(a, 'before'), after: dailyTotals(a, 'after') }])) as Record<Arm, Record<Period, number[]>>;
	const preBase = sum(split, 'adRevenue', B) / p.N / DAYS;
	const trendCut: TrendData = {
		view: 'trend',
		format: 'idx1',
		series: ARMS.map((a) => ({
			id: a,
			label: a === 'control' ? 'Control listings' : 'Treatment listings',
			points: PERIODS.flatMap((per) => daily[a][per].map((v, d) => ({ x: `Day ${d + 1}`, period: per, value: (100 * v) / p.units[a] / preBase })))
		}))
	};

	// ── cut: buyer search funnel (buyer-level series; the last step is the orders KPI)
	const sessions = { before: count(seed, 'sessions|before', p.sessions), after: count(seed, 'sessions|after', p.sessions) };
	const clicked = { before: draw(seed, 'clicked|before', sessions.before, p.clickRate), after: draw(seed, 'clicked|after', sessions.after, p.clickRate) };
	const ordersB = sum(split, 'orders', B);
	const ordersA = sum(split, 'orders', A);
	const buyersCut: FunnelData = {
		view: 'funnel',
		segments: [
			{
				id: 'all',
				label: 'All buyers',
				steps: [
					{ id: 'sessions', label: 'Search sessions in the test categories', before: sessions.before, after: sessions.after },
					{ id: 'clicked', label: 'Sessions with a click on an enrolled listing', before: clicked.before, after: clicked.after },
					{ id: 'orders', label: 'Orders', before: ordersB, after: ordersA }
				]
			}
		]
	};

	// ── cut: demand and prices (not a roll-up: flat by construction, with stated noise)
	const SD = { searches: 0.012, buyers: 0.005, price: 0.004, newListings: 0.01 };
	const flatPair = (key: string, base: number, sd: number) => ({ before: base * (1 + sd * z(seed, key + '|before')), after: base * (1 + sd * z(seed, key + '|after')), sd: base * sd });
	const D = {
		searches: flatPair('searches', 100 + uniform(seed, 'searches.base', -3, 3), SD.searches),
		buyers: flatPair('buyers', 2_140_000 + uniform(seed, 'buyers.base', -60_000, 60_000), SD.buyers),
		price: flatPair('price', 46 + uniform(seed, 'price.base', -2, 2), SD.price),
		newListings: flatPair('newListings', 3_900 + uniform(seed, 'newListings.base', -200, 200), SD.newListings)
	};
	const demandCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'searches', label: 'Home and kitchen searches, same fortnight last year = 100', format: 'idx1', before: D.searches.before, after: D.searches.after },
			{ id: 'buyers', label: 'Active buyers, whole marketplace', format: 'int', before: D.buyers.before, after: D.buyers.after },
			{ id: 'price', label: 'Average listed price, test categories', format: 'usd0', before: D.price.before, after: D.price.after },
			{ id: 'newListings', label: 'New listings in the test categories', format: 'int', before: D.newListings.before, after: D.newListings.after }
		]
	};

	// ── world-diffs (test period): every listing treated against none
	const wd = (m: Measure, f: Filter = {}) => sum(all, m, { ...A, ...f }) - sum(none, m, { ...A, ...f });
	const noneA = (m: Measure, f: Filter = {}) => sum(none, m, { ...A, ...f });
	const worldAdLift = wd('adRevenue') / noneA('adRevenue');
	const worldGmvLift = wd('gmv') / noneA('gmv');
	const worldClicksLift = wd('sponsored') / noneA('sponsored');
	const costShare = (cells: Cell[], s: Seller) => sum(cells, 'adRevenue', { ...A, seller: s }) / sum(cells, 'gmv', { ...A, seller: s });

	// ── figures read from the cuts
	const adB = sum(split, 'adRevenue', B);
	const adA = sum(split, 'adRevenue', A);
	const armChange = (m: Measure, a: Arm) => sum(split, m, { ...A, arm: a }) / sum(split, m, { ...B, arm: a }) - 1;
	const hT = { sB: sum(split, 'sponsored', { ...B, arm: 'treatment', query: 'head' }), sA: sum(split, 'sponsored', { ...A, arm: 'treatment', query: 'head' }), oB: sum(split, 'organic', { ...B, arm: 'treatment', query: 'head' }), oA: sum(split, 'organic', { ...A, arm: 'treatment', query: 'head' }) };
	const bT = { sB: sum(split, 'sponsored', { ...B, arm: 'treatment', query: 'broad' }), sA: sum(split, 'sponsored', { ...A, arm: 'treatment', query: 'broad' }), oB: sum(split, 'organic', { ...B, arm: 'treatment', query: 'broad' }), oA: sum(split, 'organic', { ...A, arm: 'treatment', query: 'broad' }) };
	const headPer100 = (100 * (hT.oB - hT.oA)) / (hT.sA - hT.sB);
	const broadPer100 = (100 * (bT.oB - bT.oA)) / (bT.sA - bT.sB);
	const cpcChange = (a: Arm) => cpcCents(split, { ...A, arm: a }) / cpcCents(split, { ...B, arm: a }) - 1;
	const shareOf = (f: Filter, per: Period) => sum(split, 'adRevenue', { ...f, period: per }) / sum(split, 'gmv', { ...f, period: per });
	const weekLift = (from: number, to: number) => {
		const avg = (a: Arm) => daily[a].after.slice(from, to).reduce((x, y) => x + y, 0) / p.units[a];
		return avg('treatment') / avg('control') - 1;
	};
	const lw1 = weekLift(0, 7);
	const lw2 = weekLift(7, 14);
	const r = mAd.result;

	// ── facts
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const band = (x: { sd: number }) => 4 * Math.SQRT2 * x.sd;
	const kpi = (m: Measure) => ({ b: sum(split, m, B), a: sum(split, m, A) });
	const S = kpi('sponsored');
	const O = kpi('organic');
	const ORD = kpi('orders');
	const G = kpi('gmv');
	const facts: Record<string, Fact> = {
		'exp.enrolled': F(p.N, 'int'),
		'exp.control': F(p.units.control, 'int'),
		'exp.treatment': F(p.units.treatment, 'int'),
		'exp.days': F(DAYS, 'int'),
		// The widest move between two ordinary fortnights: the same band the flat signal tests against.
		'noise.searches': F(`${band(D.searches).toFixed(1)} index points`, 'text'),
		'noise.buyers': F(Math.round(band(D.buyers)).toLocaleString('en-US'), 'text'),
		'noise.price': F(`$${band(D.price).toFixed(2)}`, 'text'),
		'noise.newListings': F(Math.round(band(D.newListings)).toLocaleString('en-US'), 'text'),
		'srm.p': F(srm.p, 'pct1'),
		'srm.controlShare': F(p.units.control / p.N, 'pct1'),
		'srm.treatmentShare': F(p.units.treatment / p.N, 'pct1'),
		'naive.adrevControl': F(r.control, 'usd0'),
		'naive.adrevTreatment': F(r.treatment, 'usd0'),
		'naive.adrevLift': F(r.lift, 'rel1'),
		'naive.adrevCiLow': F(r.ci[0], 'usd0'),
		'naive.adrevCiHigh': F(r.ci[1], 'usd0'),
		'naive.adrevCiLowRel': F(r.ci[0] / r.control, 'rel1'),
		'naive.adrevCiHighRel': F(r.ci[1] / r.control, 'rel1'),
		'naive.adrevP': F(r.p, 'pct2'),
		'naive.clicksLift': F(mClicks.result.lift, 'rel1'),
		'naive.gmvLift': F(mGmv.result.lift, 'rel1'),
		'naive.gmvP': F(mGmv.result.p, 'pct1'),
		'sponsored.before': F(S.b, 'int'),
		'sponsored.after': F(S.a, 'int'),
		'sponsored.change': F(S.a / S.b - 1, 'rel1'),
		'organic.before': F(O.b, 'int'),
		'organic.after': F(O.a, 'int'),
		'organic.change': F(O.a / O.b - 1, 'rel1'),
		'orders.before': F(ORD.b, 'int'),
		'orders.after': F(ORD.a, 'int'),
		'orders.change': F(ORD.a / ORD.b - 1, 'rel1'),
		'gmv.before': F(G.b, 'usdc'),
		'gmv.after': F(G.a, 'usdc'),
		'gmv.change': F(G.a / G.b - 1, 'rel1'),
		'market.adrevBefore': F(adB, 'usdc'),
		'market.adrevAfter': F(adA, 'usdc'),
		'market.adrevChange': F(adA / adB - 1, 'rel1'),
		'market.adrevChangePct': F(100 * (adA / adB - 1), 'idx1'),
		'control.adrevChange': F(armChange('adRevenue', 'control'), 'rel1'),
		'treatment.adrevChange': F(armChange('adRevenue', 'treatment'), 'rel1'),
		'control.clicksChange': F(armChange('sponsored', 'control'), 'rel1'),
		'treatment.clicksChange': F(armChange('sponsored', 'treatment'), 'rel1'),
		'control.cpcChange': F(cpcChange('control'), 'rel1'),
		'control.clicksDrop': F(-armChange('sponsored', 'control'), 'pct1'),
		'control.adrevDrop': F(-armChange('adRevenue', 'control'), 'pct1'),
		'treatment.cpcChange': F(cpcChange('treatment'), 'rel1'),
		'control.lossShare': F((sum(split, 'sponsored', { ...B, arm: 'control' }) - sum(split, 'sponsored', { ...A, arm: 'control' })) / (sum(split, 'sponsored', { ...A, arm: 'treatment' }) - sum(split, 'sponsored', { ...B, arm: 'treatment' })), 'pct1'),
		'cannibal.headPer100': F(headPer100, 'int'),
		'cannibal.broadPer100': F(broadPer100, 'int'),
		'small.shareTreatBefore': F(shareOf({ seller: 'small', arm: 'treatment' }, 'before'), 'pct1'),
		'small.shareTreatAfter': F(shareOf({ seller: 'small', arm: 'treatment' }, 'after'), 'pct1'),
		'large.shareTreatBefore': F(shareOf({ seller: 'large', arm: 'treatment' }, 'before'), 'pct1'),
		'large.shareTreatAfter': F(shareOf({ seller: 'large', arm: 'treatment' }, 'after'), 'pct1'),
		'world.adrevLift': F(worldAdLift, 'rel1'),
		'world.adrevGain': F(wd('adRevenue'), 'usdc'),
		'world.adrevHeadShare': F(wd('adRevenue', { query: 'head' }) / wd('adRevenue'), 'pct1'),
		'world.clicksLift': F(worldClicksLift, 'rel1'),
		'world.gmvLift': F(worldGmvLift, 'rel1'),
		'world.gmvGain': F(wd('gmv'), 'usdc'),
		'world.gmvBroad': F(wd('gmv', { query: 'broad' }), 'usdc'),
		'world.gmvHead': F(wd('gmv', { query: 'head' }), 'usdc'),
		'world.smallShareNone': F(costShare(none, 'small'), 'pct1'),
		'world.smallShareAll': F(costShare(all, 'small'), 'pct1'),
		'world.largeShareNone': F(costShare(none, 'large'), 'pct1'),
		'world.largeShareAll': F(costShare(all, 'large'), 'pct1'),
		'naive.overstate': F(r.lift / worldAdLift, 'idx1')
	};

	// ── signals
	const relDrop = (a: number, b: number) => (a - b) / a;
	const signals: Record<string, boolean> = {
		srmPasses: srm.p >= 0.05,
		gmvLiftSmall: mGmv.result.lift < 0.25 * r.lift,
		liftSteady: Math.abs(lw1 - lw2) <= 0.2 * r.lift,
		controlDropsAtLaunch: armChange('adRevenue', 'control') <= -0.025,
		controlClicksDown:
			sum(split, 'sponsored', { ...B, arm: 'control' }) - sum(split, 'sponsored', { ...A, arm: 'control' }) >
			4 * Math.sqrt(sum(split, 'sponsored', { ...B, arm: 'control' }) + sum(split, 'sponsored', { ...A, arm: 'control' })),
		controlCpcUp: cpcChange('control') >= 0.008,
		controlLossLarge: (facts['control.lossShare'].value as number) >= 0.4,
		headOrganicOffsets: headPer100 >= 50,
		broadIncremental: broadPer100 <= 35,
		treatedSpendOutpacesGmv: armChange('adRevenue', 'treatment') - armChange('gmv', 'treatment') >= 0.06,
		controlSpendDown: armChange('adRevenue', 'control') <= -0.025,
		buyerConversionHeld: !isDown(ordersB, sessions.before, ordersA, sessions.after),
		clickRateHeld: isFlat(clicked.before, sessions.before, clicked.after, sessions.after),
		sessionsFlat: Math.abs(sessions.after - sessions.before) <= 4 * Math.sqrt(sessions.after + sessions.before),
		demandFlat: (Object.keys(D) as (keyof typeof D)[]).every((k) => Math.abs(D[k].after - D[k].before) <= band(D[k]))
	};

	// ── identity checks (CONTENT.md §6, every case and EXP)
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number, tol = 1e-9) => checks.push({ name, ok: Math.abs(a - b) <= tol, detail: `${a} vs ${b}` });
	eq('arm units sum to enrolled', p.units.control + p.units.treatment, p.N);
	for (const a of ARMS) eq(`seller strata sum to the ${a} arm`, p.bySeller[a].small + p.bySeller[a].large, p.units[a]);
	eq('readout total ad revenue = auctions test-period total', readoutCut.total!.values.adRevenue as number, auctionsCut.total!.values.adA as number);
	eq('sellers total spend = auctions totals (pre)', sellersCut.total!.values.spendB as number, adB);
	eq('sellers total spend = auctions totals (test)', sellersCut.total!.values.spendA as number, adA);
	eq('readout total GMV = GMV KPI (test)', readoutCut.total!.values.gmv as number, G.a);
	eq('sellers total GMV = GMV KPI (pre)', sellersCut.total!.values.gmvB as number, G.b);
	eq('queries total sponsored = KPI (test)', queriesCut.total!.values.sA as number, S.a);
	eq('queries total organic = KPI (pre)', queriesCut.total!.values.oB as number, O.b);
	eq('queries total orders = funnel last step (test)', queriesCut.total!.values.ordA as number, buyersCut.segments[0].steps[2].after);
	for (const a of ARMS) {
		eq(`experiment ${a} ad revenue sum = readout`, mAd[a].sum!, sum(split, 'adRevenue', { ...A, arm: a }));
		for (const per of PERIODS) eq(`daily ad revenue sums to the ${a} total (${per})`, daily[a][per].reduce((x, y) => x + y, 0), sum(split, 'adRevenue', { period: per, arm: a }), 1e-6);
	}
	checks.push({ name: 'naive ad revenue lift significant (p < 0.001)', ok: r.p < 0.001, detail: `p ${r.p}` });
	checks.push({ name: 'headline (naive lift) ≥ 3 × noise', ok: Math.abs(r.z) >= 3, detail: `z ${r.z.toFixed(1)}` });
	checks.push({ name: 'naive lift overstates the world-diff by ≥ 1.4×', ok: r.lift >= 1.4 * worldAdLift, detail: `${r.lift} vs ${worldAdLift}` });
	checks.push({ name: 'world-diff ad revenue lift is positive', ok: worldAdLift > 0.03 });
	checks.push({ name: 'world-diff GMV comes from broad queries; head adds none', ok: wd('gmv', { query: 'broad' }) > 0 && Math.abs(wd('gmv', { query: 'head' })) < 0.1 * wd('gmv', { query: 'broad' }), detail: `${wd('gmv', { query: 'head' })} vs ${wd('gmv', { query: 'broad' })}` });
	const tbB = sum(split, 'orders', { ...B, arm: 'treatment', query: 'broad' });
	const tbA = sum(split, 'orders', { ...A, arm: 'treatment', query: 'broad' });
	checks.push({ name: 'treated listings’ broad-query orders rose (beyond 2 sd)', ok: tbA - tbB > 2 * Math.sqrt(tbA + tbB), detail: `${tbB} → ${tbA}` });
	checks.push({ name: 'GMV barely moved (|change| < 1.5%)', ok: Math.abs(G.a / G.b - 1) < 0.015 });
	checks.push({ name: 'small sellers’ ad cost share rises most under full rollout', ok: costShare(all, 'small') / costShare(none, 'small') > costShare(all, 'large') / costShare(none, 'large') });
	const noneAd = sum(none, 'adRevenue', A) / sum(none, 'adRevenue', B) - 1;
	checks.push({ name: 'with no treatment, ad revenue is flat pre → test (within 1%)', ok: Math.abs(noneAd) < 0.01, detail: noneAd.toFixed(4) });

	// ── numeric questions: working from displayed figures, and wrong methods
	const methods: ModelBuild['methods'] = {
		q2: {
			fromDisplay: (d) => 100 * (d.cell('auctions', 'total', 'adA') / d.cell('auctions', 'total', 'adB') - 1),
			wrong: {
				'naive-gap': (d) => 100 * (d.cell('readout', 'treatment', 'adPer') / d.cell('readout', 'control', 'adPer') - 1),
				'treatment-only': (d) => 100 * (d.cell('auctions', 'treatment', 'adA') / d.cell('auctions', 'treatment', 'adB') - 1),
				'diff-in-diff': (d) =>
					100 * (d.cell('auctions', 'treatment', 'adA') / d.cell('auctions', 'treatment', 'adB') - d.cell('auctions', 'control', 'adA') / d.cell('auctions', 'control', 'adB')),
				'control-only': (d) => 100 * (d.cell('auctions', 'control', 'adA') / d.cell('auctions', 'control', 'adB') - 1)
			}
		},
		q3: {
			fromDisplay: (d) =>
				(100 * (d.cell('queries', 'head-treatment', 'oB') - d.cell('queries', 'head-treatment', 'oA'))) /
				(d.cell('queries', 'head-treatment', 'sA') - d.cell('queries', 'head-treatment', 'sB')),
			wrong: {
				'all-queries': (d) => {
					const dO = (['head-treatment', 'broad-treatment'] as const).reduce((x, row) => x + d.cell('queries', row, 'oB') - d.cell('queries', row, 'oA'), 0);
					const dS = (['head-treatment', 'broad-treatment'] as const).reduce((x, row) => x + d.cell('queries', row, 'sA') - d.cell('queries', row, 'sB'), 0);
					return (100 * dO) / dS;
				},
				relative: (d) => {
					const row = 'head-treatment';
					const oDrop = 1 - d.cell('queries', row, 'oA') / d.cell('queries', row, 'oB');
					const sRise = d.cell('queries', row, 'sA') / d.cell('queries', row, 'sB') - 1;
					return (100 * oDrop) / sRise;
				},
				'broad-only': (d) =>
					(100 * (d.cell('queries', 'broad-treatment', 'oB') - d.cell('queries', 'broad-treatment', 'oA'))) /
					(d.cell('queries', 'broad-treatment', 'sA') - d.cell('queries', 'broad-treatment', 'sB'))
			}
		}
	};

	const pc = (x: number) => (100 * x).toFixed(1) + '%';
	const report = [
		`split ${p.units.control} / ${p.units.treatment} (SRM p ${srm.p.toFixed(3)}); naive ad revenue lift ${pc(r.lift)} (z ${r.z.toFixed(1)}), clicks ${pc(mClicks.result.lift)}, GMV ${pc(mGmv.result.lift)} (p ${mGmv.result.p.toFixed(3)})`,
		`market (both arms) pre → test: ad revenue ${pc(adA / adB - 1)}, GMV ${pc(G.a / G.b - 1)}, sponsored ${pc(S.a / S.b - 1)}; control ad revenue ${pc(armChange('adRevenue', 'control'))}, CPC ${pc(cpcChange('control'))}`,
		`world-diff (all vs none): ad revenue ${pc(worldAdLift)} (${(r.lift / worldAdLift).toFixed(2)}× overstated), sponsored ${pc(worldClicksLift)}, GMV ${pc(worldGmvLift)} (head ${wd('gmv', { query: 'head' })}, broad ${wd('gmv', { query: 'broad' })})`,
		`organic lost per 100 extra sponsored: head ${headPer100.toFixed(1)}, broad ${broadPer100.toFixed(1)}; weekly lift ${pc(lw1)} / ${pc(lw2)}`,
		`small sellers' ad cost share: none ${pc(costShare(none, 'small'))} → all ${pc(costShare(all, 'small'))}; large ${pc(costShare(none, 'large'))} → ${pc(costShare(all, 'large'))}`
	];

	return {
		cuts: { readout: readoutCut, trend: trendCut, auctions: auctionsCut, queries: queriesCut, sellers: sellersCut, buyers: buyersCut, demand: demandCut },
		facts,
		signals,
		methods,
		checks,
		cells: split.map((c) => ({ ...c })),
		report,
		experiments: { 'bid-test': experiment }
	};
}

const model: CaseModel = { build };
export default model;
