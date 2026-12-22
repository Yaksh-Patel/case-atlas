// Case 0020: self-checkout opened in one region only (EXP without random assignment, retail, hard).
//
// Story: three regions, twelve weeks before and twelve after every North store got self-checkout.
// Cells are region × week × basket size; every cut is a roll-up of them, shown per store.
//   season    the later weeks are busier in every region by the same number of baskets a store.
//   opening   in North, shorter queues bring in extra small baskets; shrink rises too.
//   slide     East loses a few baskets a store every week, before the change and after it. Its
//             reading therefore counts the slide as a gain. West moves in step with North.
// The readings are difference-in-differences on baskets per store per week, one per comparison
// region. Decoys, flat by construction: rival stores and prices near North, visits per card.
// Week-to-week noise is redrawn until West's gap to North has no trend before the change: the
// story is about a region that was in step, and one draw in a hundred would not be.

import {
	compareArms,
	diffInDiff,
	display,
	preTrend,
	round,
	uniform,
	z,
	type ArmStats,
	type BarsData,
	type CaseModel,
	type DidExport,
	type Fact,
	type ModelBuild,
	type ModelCheck,
	type TableData,
	type TilesData,
	type TrendData
} from '../../src/lib/case-kit/index.ts';

const REGIONS = ['north', 'east', 'west'] as const;
type Region = (typeof REGIONS)[number];
const LABEL: Record<Region, string> = { north: 'North', east: 'East', west: 'West' };
const PRE = 12;
const WEEKS = 24;
const BANDS = ['s', 'm', 'l', 'xl'] as const;
type Band = (typeof BANDS)[number];
const BAND_LABEL: Record<Band, string> = { s: '1 to 5 items', m: '6 to 12 items', l: '13 to 25 items', xl: '26 items or more' };

interface Cell {
	region: Region;
	week: number;
	band: Band;
	baskets: number;
	sales: number;
}

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	return {
		stores: { north: 24, east: 24, west: 15 } as Record<Region, number>,
		base: { north: j('base.n', 13_000, 200), east: j('base.e', 13_050, 150), west: j('base.w', 11_900, 200) } as Record<Region, number>,
		mix: { north: [0.35, 0.33, 0.22, 0.1], east: [0.35, 0.33, 0.22, 0.1], west: [0.37, 0.33, 0.21, 0.09] } as Record<Region, number[]>,
		value: { s: j('v.s', 9.5, 0.4), m: j('v.m', 24, 0.8), l: j('v.l', 52, 1.5), xl: j('v.xl', 104, 3) } as Record<Band, number>,
		season: j('season', 390, 30),
		lift: j('lift', 780, 40),
		liftMix: [0.76, 0.24, 0, 0],
		slide: j('slide', 40, 3),
		noise: 25,
		shrink0: { north: j('sh.n', 0.016, 0.0005), east: j('sh.e', 0.0163, 0.0005), west: j('sh.w', 0.0175, 0.0005) } as Record<Region, number>,
		shrinkSeason: j('sh.season', 0.0018, 0.0001),
		shrinkLift: j('sh.lift', 0.0036, 0.0002),
		cardShare: 0.64,
		visits: { north: 1.58, east: 1.55, west: 1.6 } as Record<Region, number>,
		queue0: { north: 4.8, east: 4.7, west: 4.5 } as Record<Region, number>,
		queueCut: j('queueCut', 1.9, 0.15),
		margin: Math.round(1000 * j('margin', 0.27, 0.006)) / 1000,
		hours: Math.round(j('hours', 200, 6)),
		wage: Math.round(j('wage', 19, 0.4)),
		lease: 10 * Math.round(j('lease', 105, 5))
	};
}
type Params = ReturnType<typeof params>;

/** Baskets a store in one week, before rounding, for one basket size. */
function generate(seed: number, p: Params, attempt: number, opened: boolean): Cell[] {
	const out: Cell[] = [];
	for (let w = 0; w < WEEKS; w++) {
		const after = w >= PRE;
		// The weather and the calendar move every region together.
		const shared = (after ? p.season : 0) + 110 * z(seed, `shared|${w}`);
		for (const r of REGIONS) {
			const own = p.noise * z(seed, `own|${attempt}|${r}|${w}`) - (r === 'east' ? p.slide * (w - (PRE - 1) / 2) : 0);
			BANDS.forEach((b, i) => {
				// Shared moves use one mix, so they add the same baskets of each size in every region.
				const perStore = p.base[r] * p.mix[r][i] + (shared + own) * p.mix.north[i] + (opened && after && r === 'north' ? p.lift * p.liftMix[i] : 0);
				const baskets = Math.round(perStore * p.stores[r]);
				out.push({ region: r, week: w, band: b, baskets, sales: baskets * p.value[b] });
			});
		}
	}
	return out;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const statsOf = (xs: number[]): ArmStats => ({ n: xs.length, sum: xs.reduce((a, b) => a + b, 0), sumSq: xs.reduce((a, b) => a + b * b, 0) });

function build(seed: number): ModelBuild {
	const p = params(seed);
	const weekly = (cs: Cell[], r: Region) =>
		Array.from({ length: WEEKS }, (_, w) => cs.reduce((a, c) => a + (c.region === r && c.week === w ? c.baskets : 0), 0) / p.stores[r]);
	let attempt = 0;
	let cells = generate(seed, p, attempt, true);
	while (attempt < 50 && Math.abs(preTrend(weekly(cells, 'north').slice(0, PRE), weekly(cells, 'west').slice(0, PRE)).z) > 1.5) cells = generate(seed, p, ++attempt, true);
	const without = generate(seed, p, attempt, false);

	type Per = 'before' | 'after';
	const inPer = (w: number, per: Per) => (per === 'before' ? w < PRE : w >= PRE);
	/** Average per store per week. */
	const avg = (r: Region, per: Per, m: 'baskets' | 'sales', band?: Band, cs = cells) =>
		cs.reduce((a, c) => a + (c.region === r && inPer(c.week, per) && (!band || c.band === band) ? c[m] : 0), 0) / p.stores[r] / PRE;
	const dd = (f: (r: Region, per: Per) => number, comp: Region) => diffInDiff({ before: f('north', 'before'), after: f('north', 'after') }, { before: f(comp, 'before'), after: f(comp, 'after') });

	// ── the readings, one per comparison region
	const series = Object.fromEntries(REGIONS.map((r) => [r, weekly(cells, r)])) as Record<Region, number[]>;
	const halves = (xs: number[]) => ({ before: mean(xs.slice(0, PRE)), after: mean(xs.slice(PRE)) });
	const reading = (comp: Region, parallel: boolean): DidExport => {
		const treated = halves(series.north);
		const comparison = halves(series[comp]);
		return { treated, comparison, effect: diffInDiff(treated, comparison), series: { pre: PRE, treated: series.north, comparison: series[comp] }, parallel, facts: { effect: `did.${comp}` } };
	};
	const did = { west: reading('west', true), east: reading('east', false) };
	const trend = (r: Region) => preTrend(series.north.slice(0, PRE), series[r].slice(0, PRE));
	const tW = trend('west');
	const tE = trend('east');
	// East's reading with its earlier drift carried forward: the periods' midpoints are PRE weeks apart.
	const eastAdjusted = did.east.effect - tE.gapSlope * PRE;
	const gap = series.north.map((y, i) => y - series.west[i]);
	const range = compareArms('mean', statsOf(gap.slice(0, PRE)), statsOf(gap.slice(PRE)));
	// The same reading in per cent: North's start grown at West's rate, instead of by West's baskets.
	const relative = did.west.treated.after - (did.west.treated.before * did.west.comparison.after) / did.west.comparison.before;
	const truth = avg('north', 'after', 'baskets') - avg('north', 'after', 'baskets', undefined, without);

	// ── shrink, per store per week, at cost
	const shrinkWeek = (r: Region, w: number) => {
		const sales = cells.reduce((a, c) => a + (c.region === r && c.week === w ? c.sales : 0), 0) / p.stores[r];
		const rate = p.shrink0[r] + (w >= PRE ? p.shrinkSeason + (r === 'north' ? p.shrinkLift : 0) : 0) + 0.0002 * z(seed, `shrink|${r}|${w}`);
		return sales * rate;
	};
	const whole = (r: Region, per: Per) => {
		const weeks = Array.from({ length: WEEKS }, (_, w) => w).filter((w) => inPer(w, per));
		return { sales: Math.round(avg(r, per, 'sales')), shrink: Math.round(mean(weeks.map((w) => shrinkWeek(r, w)))) };
	};
	const S = Object.fromEntries(REGIONS.map((r) => [r, { before: whole(r, 'before'), after: whole(r, 'after') }])) as Record<Region, Record<Per, { sales: number; shrink: number }>>;
	const rate = (r: Region, per: Per) => S[r][per].shrink / S[r][per].sales;

	// ── cuts
	const x = (w: number) => `W${w + 1}`;
	const line = (r: Region) => ({ id: r, label: LABEL[r], points: series[r].map((value, w) => ({ x: x(w), period: (w < PRE ? 'before' : 'after') as Per, value })) });
	const eastCut: TrendData = { view: 'trend', format: 'int', series: [line('north'), line('east')] };
	const westCut: TrendData = { view: 'trend', format: 'int', series: [line('north'), line('west')] };

	const two = (id: string, group: string, format: 'int' | 'usd0' | 'pct2') => [
		{ id: `${id}B`, label: 'Before', group, format },
		{ id: `${id}A`, label: 'After', group, format }
	];
	const regionsCut: TableData = {
		view: 'table',
		columns: [{ id: 'stores', label: 'Stores', group: 'Stores', format: 'int' }, ...two('baskets', 'Baskets', 'int'), ...two('sales', 'Sales', 'usd0')],
		rows: REGIONS.map((r) => ({
			id: r,
			label: LABEL[r],
			values: { stores: p.stores[r], basketsB: avg(r, 'before', 'baskets'), basketsA: avg(r, 'after', 'baskets'), salesB: S[r].before.sales, salesA: S[r].after.sales }
		}))
	};
	const sizeRow = (id: string, label: string, b?: Band) => ({
		id,
		label,
		values: { northB: avg('north', 'before', 'baskets', b), northA: avg('north', 'after', 'baskets', b), westB: avg('west', 'before', 'baskets', b), westA: avg('west', 'after', 'baskets', b) }
	});
	const sizesCut: TableData = {
		view: 'table',
		columns: [...two('north', 'North', 'int'), ...two('west', 'West', 'int')],
		rows: BANDS.map((b) => sizeRow(b, BAND_LABEL[b], b)),
		total: sizeRow('all', 'All baskets')
	};
	const shrinkCut: TableData = {
		view: 'table',
		columns: [
			...two('sales', 'Sales', 'usd0'),
			...two('shrink', 'Shrink', 'usd0'),
			{ id: 'rateB', label: 'Before', group: 'Shrink rate', format: 'pct2', rate: { num: 'shrinkB', den: 'salesB' } },
			{ id: 'rateA', label: 'After', group: 'Shrink rate', format: 'pct2', rate: { num: 'shrinkA', den: 'salesA' } }
		],
		rows: REGIONS.map((r) => ({
			id: r,
			label: LABEL[r],
			values: { salesB: S[r].before.sales, salesA: S[r].after.sales, shrinkB: S[r].before.shrink, shrinkA: S[r].after.shrink, rateB: rate(r, 'before'), rateA: rate(r, 'after') }
		}))
	};
	const visits100 = (r: Region, per: Per) => 100 * p.visits[r] * (1 + 0.002 * z(seed, `visits|${r}|${per}`));
	const cards = (r: Region, per: Per) => (avg(r, per, 'baskets') * p.cardShare * 100) / visits100(r, per);
	const cardsCut: TableData = {
		view: 'table',
		columns: [...two('cards', 'Cards seen', 'int'), ...two('visits', 'Visits per hundred cards', 'int')],
		rows: REGIONS.map((r) => ({ id: r, label: LABEL[r], values: { cardsB: cards(r, 'before'), cardsA: cards(r, 'after'), visitsB: visits100(r, 'before'), visitsA: visits100(r, 'after') } }))
	};
	const queue = (r: Region, per: Per) => p.queue0[r] + 0.05 * z(seed, `queue|${r}|${per}`) + (per === 'after' ? 0.2 - (r === 'north' ? p.queueCut : 0) : 0);
	const queuesCut: BarsData = {
		view: 'bars',
		measure: 'Average queue, minutes',
		format: 'idx1',
		categories: REGIONS.map((r) => ({ id: r, label: LABEL[r], before: queue(r, 'before'), after: queue(r, 'after') }))
	};
	const rivals = Math.round(uniform(seed, 'rivals', 37, 45));
	const index = (per: Per) => 101.2 + 0.15 * z(seed, `price|${per}`);
	const leaflets = (per: Per) => 6 + 0.1 * z(seed, `leaflet|${per}`);
	const rivalsCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'rivals', label: 'Rival supermarkets near North stores', format: 'int', before: rivals, after: rivals },
			{ id: 'price', label: 'North shelf prices, rivals = 100', format: 'idx1', before: index('before'), after: index('after') },
			{ id: 'offers', label: 'Leaflet offers a week in North', format: 'idx1', before: leaflets('before'), after: leaflets('after') }
		]
	};

	// ── money, per North store per week, read against West
	const extraSales = dd((r, per) => S[r][per].sales, 'west');
	const shrinkBps = 1e4 * dd(rate, 'west');
	const money = { margin: extraSales * p.margin, shrink: (shrinkBps / 1e4) * S.north.after.sales, staff: p.hours * p.wage, lease: p.lease };
	const net = money.margin + money.staff - money.shrink - money.lease;
	const eastNet = dd((r, per) => S[r][per].sales, 'east') * p.margin + money.staff - 1 * dd(rate, 'east') * S.north.after.sales - money.lease;

	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const nb = did.west.treated.before;
	const na = did.west.treated.after;
	const small = dd((r, per) => avg(r, per, 'baskets', 's'), 'west');
	const facts: Record<string, Fact> = {
		'weeks.each': F('twelve', 'text'),
		'stores.north': F(p.stores.north, 'int'),
		'stores.east': F(p.stores.east, 'int'),
		'stores.west': F(p.stores.west, 'int'),
		'north.before': F(nb, 'int'),
		'north.after': F(na, 'int'),
		'north.rise': F(na - nb, 'int'),
		'north.risePct': F(na / nb - 1, 'rel1'),
		'west.before': F(did.west.comparison.before, 'int'),
		'west.after': F(did.west.comparison.after, 'int'),
		'west.rise': F(did.west.comparison.after - did.west.comparison.before, 'int'),
		'east.before': F(did.east.comparison.before, 'int'),
		'east.after': F(did.east.comparison.after, 'int'),
		'east.rise': F(did.east.comparison.after - did.east.comparison.before, 'int'),
		'did.west': F(did.west.effect, 'int'),
		'did.westPct': F(did.west.effect / (na - did.west.effect), 'rel1'),
		'did.westRelative': F(relative, 'int'),
		'did.westLow': F(range.ci[0], 'int'),
		'did.westHigh': F(range.ci[1], 'int'),
		'did.east': F(did.east.effect, 'int'),
		'did.overstated': F(did.east.effect - did.west.effect, 'int'),
		'did.eastAdjusted': F(eastAdjusted, 'int'),
		'east.slide': F(tE.gapSlope, 'int'),
		'small.extra': F(small, 'int'),
		'small.share': F(small / did.west.effect, 'pct1'),
		'sales.before': F(S.north.before.sales, 'usd0'),
		'sales.after': F(S.north.after.sales, 'usd0'),
		'sales.change': F(S.north.after.sales / S.north.before.sales - 1, 'rel1'),
		'sales.extra': F(extraSales, 'usd0'),
		'shrink.before': F(rate('north', 'before'), 'pct2'),
		'shrink.after': F(rate('north', 'after'), 'pct2'),
		'shrink.rawBps': F(1e4 * (rate('north', 'after') - rate('north', 'before')), 'bps'),
		'shrink.westBps': F(1e4 * (rate('west', 'after') - rate('west', 'before')), 'bps'),
		'shrink.did': F(shrinkBps, 'bps'),
		'queue.before': F(queue('north', 'before'), 'idx1'),
		'queue.after': F(queue('north', 'after'), 'idx1'),
		'cost.margin': F(p.margin, 'pct1'),
		'cost.hours': F(p.hours, 'int'),
		'cost.wage': F(p.wage, 'usd0'),
		'money.margin': F(money.margin, 'usd0'),
		'money.shrink': F(money.shrink, 'usd0'),
		'money.staff': F(money.staff, 'usd0'),
		'money.lease': F(money.lease, 'usd0'),
		'money.net': F(net, 'usd0'),
		'money.shrinkShare': F(money.shrink / money.margin, 'pct1'),
		'money.eastNet': F(eastNet, 'usd0')
	};

	const rise = (r: Region) => avg(r, 'after', 'baskets') - avg(r, 'before', 'baskets');
	const bandDd = (b: Band) => dd((r, per) => avg(r, per, 'baskets', b), 'west');
	const signals: Record<string, boolean> = {
		eastSliding: !tE.parallel && tE.gapSlope > 20,
		westInStep: tW.parallel,
		westRoseLess: rise('west') > 0 && rise('west') <= 0.5 * rise('north'),
		othersRoseLess: Math.max(rise('west'), rise('east')) <= 0.5 * rise('north'),
		smallBasketsUp: bandDd('s') >= 0.6 * did.west.effect && bandDd('m') > 0,
		bigBasketsFlat: Math.abs(bandDd('l')) + Math.abs(bandDd('xl')) <= 0.1 * did.west.effect,
		shrinkUp: shrinkBps >= 25 && dd(rate, 'east') >= 0.0025,
		moreCards: dd(cards, 'west') >= 0.03 * cards('north', 'before'),
		visitsFlat: REGIONS.every((r) => Math.abs(visits100(r, 'after') - visits100(r, 'before')) <= 2.5),
		queueShorter: queue('north', 'after') <= 0.75 * queue('north', 'before') && queue('west', 'after') >= 0.95 * queue('west', 'before') && queue('east', 'after') >= 0.95 * queue('east', 'before'),
		rivalsFlat: Math.abs(index('after') - index('before')) <= 0.8 && Math.abs(leaflets('after') - leaflets('before')) <= 0.6
	};

	const checks: ModelCheck[] = [];
	const ck = (name: string, ok: boolean, detail = '') => checks.push({ name, ok, detail });
	ck('West reading matches the world without the opening (within 15%)', Math.abs(did.west.effect - truth) <= 0.15 * truth, `${did.west.effect.toFixed(0)} vs ${truth.toFixed(0)}`);
	ck('reading West in per cent instead of baskets moves the gain by less than 10%', Math.abs(relative / did.west.effect - 1) < 0.1, relative.toFixed(0));
	ck('East reading overstates by at least 40%', did.east.effect >= 1.4 * did.west.effect, `${did.east.effect.toFixed(0)} vs ${did.west.effect.toFixed(0)}`);
	ck('carrying East’s drift forward closes at least half the difference', Math.abs(eastAdjusted - did.west.effect) <= 0.5 * (did.east.effect - did.west.effect), eastAdjusted.toFixed(0));
	ck('the West interval excludes zero and holds the true effect to within noise', range.ci[0] > 0 && Math.abs(range.diff - did.west.effect) < 1e-6);
	ck('basket sizes add up to the region averages', Math.abs((sizesCut.total!.values.northA as number) - na) < 1e-6);
	ck('extra baskets earn more than the extra shrink costs', money.margin > money.shrink, `${money.margin.toFixed(0)} vs ${money.shrink.toFixed(0)}`);
	ck('net gain a store is positive, and East’s reading inflates it by half or more', net > 0 && eastNet >= 1.5 * net, `${net.toFixed(0)} vs ${eastNet.toFixed(0)}`);
	ck('North’s rise is at least three times the noise in a period mean', na - nb >= 3 * Math.sqrt((2 * (110 ** 2 + p.noise ** 2)) / PRE));

	const methods: ModelBuild['methods'] = {
		q2: {
			fromDisplay: (d) => d.cell('regions', 'north', 'basketsA') - d.cell('regions', 'north', 'basketsB') - (d.cell('regions', 'west', 'basketsA') - d.cell('regions', 'west', 'basketsB')),
			wrong: {
				'before-after': (d) => d.cell('regions', 'north', 'basketsA') - d.cell('regions', 'north', 'basketsB'),
				east: (d) => d.cell('regions', 'north', 'basketsA') - d.cell('regions', 'north', 'basketsB') - (d.cell('regions', 'east', 'basketsA') - d.cell('regions', 'east', 'basketsB')),
				'after-only': (d) => d.cell('regions', 'north', 'basketsA') - d.cell('regions', 'west', 'basketsA')
			}
		},
		q3: {
			fromDisplay: (d) => 1e4 * (d.cell('shrink', 'north', 'rateA') - d.cell('shrink', 'north', 'rateB') - (d.cell('shrink', 'west', 'rateA') - d.cell('shrink', 'west', 'rateB'))),
			wrong: {
				'before-after': (d) => 1e4 * (d.cell('shrink', 'north', 'rateA') - d.cell('shrink', 'north', 'rateB')),
				'after-only': (d) => 1e4 * (d.cell('shrink', 'north', 'rateA') - d.cell('shrink', 'west', 'rateA'))
			}
		}
	};

	const usd = (v: number) => display(v, 'usd0');
	return {
		cuts: { east: eastCut, west: westCut, regions: regionsCut, sizes: sizesCut, shrink: shrinkCut, cards: cardsCut, queues: queuesCut, rivals: rivalsCut },
		facts,
		signals,
		methods,
		checks,
		did,
		cells: cells.map((c) => ({ ...c, week: c.week + 1 })),
		report: [
			`baskets a store: North ${round(nb, 'int')} → ${round(na, 'int')}; vs West ${did.west.effect.toFixed(0)} [${range.ci.map((v) => v.toFixed(0)).join(', ')}], vs East ${did.east.effect.toFixed(0)} (drift carried forward ${eastAdjusted.toFixed(0)}); world-diff ${truth.toFixed(0)}`,
			`pre-trend z: West ${tW.z.toFixed(2)}, East ${tE.z.toFixed(2)} (gap ${tE.gapSlope.toFixed(1)} a week); redraws ${attempt}`,
			`a store a week: staff ${usd(money.staff)}, margin ${usd(money.margin)}, shrink ${usd(money.shrink)}, lease ${usd(money.lease)}, net ${usd(net)}; net read against East ${usd(eastNet)}; shrink ${shrinkBps.toFixed(1)} bps`
		]
	};
}

const model: CaseModel = { build };
export default model;
