// Case 0013: food order cancellations rose in one city (RCA, ride-hailing and food delivery).
//
// Story: one injected effect on an otherwise steady week.
//   payCut   a new courier pay plan trims the lunchtime boost in two zones (East and South).
//            At lunch there, couriers accept fewer offers, so more orders time out with
//            "no courier found". Nothing else moves.
// Decoys, all flat by construction: restaurant prep times (a weight-2 decoy that would also
// show up as "no courier found", since couriers turn down slow kitchens), the weather, and a
// cluster of new restaurants in Central (they cancel a little more, but always have, and they
// are a small share).
// Everything except the kitchen tiles and the weather trend is a roll-up of one cell table;
// attribution is "world with vs without the pay cut".

import {
	decompose,
	draw,
	isDown,
	isFlat,
	seDiff,
	uniform,
	z,
	type BarsData,
	type CaseModel,
	type Displayed,
	type Fact,
	type ModelBuild,
	type ModelCheck,
	type Row,
	type TableData,
	type TilesData,
	type TrendData
} from '../../src/lib/case-kit/index.ts';

const ZONES = ['central', 'north', 'east', 'south'] as const;
const PARTS = ['lunch', 'other'] as const;
const COHORTS = ['new', 'established'] as const;
const PERIODS = ['before', 'after'] as const;
type Zone = (typeof ZONES)[number];
type Part = (typeof PARTS)[number];
type Cohort = (typeof COHORTS)[number];
type Period = (typeof PERIODS)[number];

const ZONE_LABEL: Record<Zone, string> = { central: 'Central', north: 'North', east: 'East', south: 'South' };
const AFFECTED: Zone[] = ['east', 'south'];

interface World {
	payCut: boolean;
}

interface Cell {
	period: Period;
	zone: Zone;
	part: Part;
	cohort: Cohort;
	placed: number;
	offers: number;
	accepted: number;
	cancelCustomer: number;
	cancelRestaurant: number;
	cancelNoCourier: number;
	cancelled: number;
	completed: number;
}
const MEASURES = ['placed', 'offers', 'accepted', 'cancelCustomer', 'cancelRestaurant', 'cancelNoCourier', 'cancelled', 'completed'] as const;
type Measure = (typeof MEASURES)[number];

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const zw = { central: j('zw.c', 0.3, 0.015), north: j('zw.n', 0.22, 0.012), east: j('zw.e', 0.25, 0.012), south: j('zw.s', 0.23, 0.012) };
	const zs = zw.central + zw.north + zw.east + zw.south;
	return {
		placed0: Math.round(j('placed0', 168_000, 9_000)),
		zoneShare: { central: zw.central / zs, north: zw.north / zs, east: zw.east / zs, south: zw.south / zs },
		lunchShare: j('lunchShare', 0.32, 0.015),
		/** Share of Central's orders at restaurants that joined in the last four weeks. */
		newShare: { before: j('new.before', 0.1, 0.01), after: j('new.after', 0.12, 0.01) },
		growth: j('growth', 1.008, 0.006),
		growthJitter: 0.01,
		// Per-order cancellation rates by reason (no courier found depends on acceptance).
		customer: { lunch: j('cust.l', 0.025, 0.002), other: j('cust.o', 0.023, 0.002) },
		restaurant: { new: 0.022, established: j('rest.e', 0.013, 0.0015) },
		noCourierBase: j('nc.base', 0.011, 0.0015),
		acceptance: {
			central: j('acc.c', 0.79, 0.02),
			north: j('acc.n', 0.77, 0.02),
			east: j('acc.e', 0.78, 0.02),
			south: j('acc.s', 0.78, 0.02),
			otherHours: 0.03 // other hours accept a little better than lunch
		},
		/** The pay cut multiplies lunch acceptance in East and South by this. */
		cutAcceptance: j('cutAcc', 0.76, 0.015),
		/** No-courier rate scales with (1 − acceptance) to this power. */
		gamma: 3.2,
		boostCut: 1.5 // dollars of lunchtime boost per delivery removed in East and South
	};
}
type Params = ReturnType<typeof params>;

function acceptanceOf(p: Params, w: World, period: Period, zone: Zone, part: Part): { base: number; now: number } {
	const base = Math.min(0.92, p.acceptance[zone] + (part === 'other' ? p.acceptance.otherHours : 0));
	const cut = w.payCut && period === 'after' && part === 'lunch' && AFFECTED.includes(zone);
	return { base, now: cut ? base * p.cutAcceptance : base };
}

function generate(seed: number, p: Params, w: World): Cell[] {
	const cells: Cell[] = [];
	for (const period of PERIODS) {
		for (const zone of ZONES) {
			for (const part of PARTS) {
				for (const cohort of COHORTS) {
					if (cohort === 'new' && zone !== 'central') continue;
					const k = `${period}|${zone}|${part}|${cohort}`;
					const zonePart = p.placed0 * p.zoneShare[zone] * (part === 'lunch' ? p.lunchShare : 1 - p.lunchShare);
					const cohortShare = zone !== 'central' ? 1 : cohort === 'new' ? p.newShare[period] : 1 - p.newShare[period];
					const growth = period === 'after' ? p.growth * (1 + p.growthJitter * z(seed, `${zone}|${part}|growth`)) : 1;
					const placed = Math.round(zonePart * cohortShare * growth * (1 + 0.004 * z(seed, k + '|placed')));
					const acc = acceptanceOf(p, w, period, zone, part);
					// More offers go out per order when couriers turn them down.
					const offers = Math.round((placed * 0.985) / acc.now);
					const accepted = draw(seed, k + '|accepted', offers, acc.now);
					const ncRate = p.noCourierBase * ((1 - acc.now) / (1 - acc.base)) ** p.gamma * ((1 - acc.base) / 0.22);
					const cancelNoCourier = draw(seed, k + '|nc', placed, ncRate);
					const cancelRestaurant = draw(seed, k + '|rest', placed, p.restaurant[cohort]);
					const cancelCustomer = draw(seed, k + '|cust', placed, p.customer[part]);
					const cancelled = cancelNoCourier + cancelRestaurant + cancelCustomer;
					cells.push({ period, zone, part, cohort, placed, offers, accepted, cancelCustomer, cancelRestaurant, cancelNoCourier, cancelled, completed: placed - cancelled });
				}
			}
		}
	}
	return cells;
}

type Filter = Partial<Pick<Cell, 'period' | 'zone' | 'part' | 'cohort'>> & { zones?: Zone[] };
function sum(cells: Cell[], m: Measure, f: Filter = {}): number {
	let t = 0;
	for (const c of cells) {
		if (f.period && c.period !== f.period) continue;
		if (f.zone && c.zone !== f.zone) continue;
		if (f.zones && !f.zones.includes(c.zone)) continue;
		if (f.part && c.part !== f.part) continue;
		if (f.cohort && c.cohort !== f.cohort) continue;
		t += c[m];
	}
	return t;
}

// Non-roll-up series for the rule-out cuts: flat by construction, with stated noise.
function series(seed: number) {
	const SD = { prep: 0.012, pickup: 0.02, readyLate: 0.025, online: 0.008, rain: 1.6, rainHours: 1.1 };
	const flatPair = (key: string, base: number, sd: number) => ({
		before: base * (1 + sd * z(seed, key + '|before')),
		after: base * (1 + sd * z(seed, key + '|after')),
		sd: base * sd
	});
	const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
	const rainBase = 2.4 + uniform(seed, 'rainBase', -0.4, 0.4);
	const rain = PERIODS.flatMap((period) => days.map((d, i) => ({ x: d, period, value: Math.max(0, rainBase + SD.rain * z(seed, `rain|${period}|${i}`)) })));
	const rainHours = PERIODS.flatMap((period) =>
		days.map((d, i) => ({ x: d, period, value: Math.max(0, 2.2 + SD.rainHours * z(seed, `rainHours|${period}|${i}`)) }))
	);
	return {
		SD,
		prep: flatPair('prep', 14.6 + uniform(seed, 'prepBase', -0.8, 0.8), SD.prep),
		pickup: flatPair('pickup', 4.1 + uniform(seed, 'pickupBase', -0.3, 0.3), SD.pickup),
		readyLate: flatPair('readyLate', 0.118, SD.readyLate),
		online: flatPair('online', 1_460 + uniform(seed, 'onlineBase', -60, 60), SD.online),
		rain,
		rainHours
	};
}

function build(seed: number): ModelBuild {
	const p = params(seed);
	const all = generate(seed, p, { payCut: true });
	const none = generate(seed, p, { payCut: false });
	const S = series(seed);
	const B = { period: 'before' } as const;
	const A = { period: 'after' } as const;
	const rate = (cells: Cell[], m: Measure, f: Filter) => sum(cells, m, f) / sum(cells, 'placed', f);
	const hit = { part: 'lunch', zones: AFFECTED } as const;

	// ── cut: cancellations by zone and time of day (8 rows)
	const ROWS: { id: string; label: string; f: Filter }[] = ZONES.flatMap((zone) =>
		PARTS.map((part) => ({
			id: `${zone}-${part}`,
			label: `${ZONE_LABEL[zone]}, ${part === 'lunch' ? 'lunch (11:00–14:00)' : 'other hours'}`,
			f: { zone, part }
		}))
	);
	const totalB = sum(all, 'placed', B);
	const totalA = sum(all, 'placed', A);
	const zoneRow = (id: string, label: string, f: Filter, isTotal = false): Row => {
		const pb = sum(all, 'placed', { ...B, ...f });
		const pa = sum(all, 'placed', { ...A, ...f });
		const cb = sum(all, 'cancelled', { ...B, ...f });
		const ca = sum(all, 'cancelled', { ...A, ...f });
		return {
			id,
			label,
			values: {
				placedB: pb,
				placedA: pa,
				shareB: isTotal ? null : pb / totalB,
				shareA: isTotal ? null : pa / totalA,
				cancelB: cb,
				cancelA: ca,
				rateB: cb / pb,
				rateA: ca / pa,
				change: (ca / pa - cb / pb) * 10_000
			}
		};
	};
	const zonesCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'placedB', label: 'Last week', group: 'Orders placed', format: 'int' },
			{ id: 'placedA', label: 'This week', group: 'Orders placed', format: 'int' },
			{ id: 'shareB', label: 'Share, last week', group: 'Orders placed', format: 'pct1', share: true },
			{ id: 'shareA', label: 'Share, this week', group: 'Orders placed', format: 'pct1', share: true },
			{ id: 'cancelB', label: 'Last week', group: 'Cancelled', format: 'int' },
			{ id: 'cancelA', label: 'This week', group: 'Cancelled', format: 'int' },
			{ id: 'rateB', label: 'Last week', group: 'Cancellation rate', format: 'pct2', rate: { num: 'cancelB', den: 'placedB' } },
			{ id: 'rateA', label: 'This week', group: 'Cancellation rate', format: 'pct2', rate: { num: 'cancelA', den: 'placedA' } },
			{ id: 'change', label: 'Change', group: 'Cancellation rate', format: 'bps' }
		],
		rows: ROWS.map((r) => zoneRow(r.id, r.label, r.f)),
		total: zoneRow('total', 'Whole city', {}, true)
	};

	// ── cut: courier offers and acceptance at lunch by zone
	const courierRow = (id: string, label: string, f: Filter): Row => {
		const ob = sum(all, 'offers', { ...B, ...f });
		const oa = sum(all, 'offers', { ...A, ...f });
		const ab = sum(all, 'accepted', { ...B, ...f });
		const aa = sum(all, 'accepted', { ...A, ...f });
		return { id, label, values: { offersB: ob, offersA: oa, acceptedB: ab, acceptedA: aa, accB: ab / ob, accA: aa / oa } };
	};
	const couriersCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'offersB', label: 'Last week', group: 'Offers sent to couriers', format: 'int' },
			{ id: 'offersA', label: 'This week', group: 'Offers sent to couriers', format: 'int' },
			{ id: 'acceptedB', label: 'Last week', group: 'Offers accepted', format: 'int' },
			{ id: 'acceptedA', label: 'This week', group: 'Offers accepted', format: 'int' },
			{ id: 'accB', label: 'Last week', group: 'Acceptance rate', format: 'pct1', rate: { num: 'acceptedB', den: 'offersB' } },
			{ id: 'accA', label: 'This week', group: 'Acceptance rate', format: 'pct1', rate: { num: 'acceptedA', den: 'offersA' } }
		],
		rows: [
			...ZONES.map((zone) => courierRow(`${zone}-lunch`, `${ZONE_LABEL[zone]}, lunch`, { zone, part: 'lunch' })),
			courierRow('other', 'All zones, other hours', { part: 'other' })
		],
		total: courierRow('total', 'Whole city', {})
	};

	// ── cut: cancellations by reason (citywide)
	const reasonCut: BarsData = {
		view: 'bars',
		measure: 'Cancelled, share of orders placed',
		format: 'pct2',
		categories: (
			[
				['customer', 'Cancelled by the customer', 'cancelCustomer'],
				['restaurant', 'Cancelled by the restaurant', 'cancelRestaurant'],
				['no-courier', 'No courier found', 'cancelNoCourier']
			] as const
		).map(([id, label, m]) => ({ id, label, before: rate(all, m, B), after: rate(all, m, A), nBefore: totalB, nAfter: totalA }))
	};

	// ── cut: new restaurants against established
	const newrestCut: BarsData = {
		view: 'bars',
		measure: 'Cancellation rate',
		format: 'pct2',
		categories: [
			{ id: 'new', label: 'Restaurants that joined in the last four weeks', f: { cohort: 'new' } as Filter },
			{ id: 'established', label: 'Restaurants on Hustlebee longer', f: { cohort: 'established' } as Filter }
		].map(({ id, label, f }) => ({
			id,
			label,
			before: rate(all, 'cancelled', { ...B, ...f }),
			after: rate(all, 'cancelled', { ...A, ...f }),
			nBefore: sum(all, 'placed', { ...B, ...f }),
			nAfter: sum(all, 'placed', { ...A, ...f })
		}))
	};

	// ── rule-out cuts
	const kitchenCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'prep', label: 'Average prep time, minutes', format: 'idx1', before: S.prep.before, after: S.prep.after },
			{ id: 'pickup', label: 'Average courier wait at pickup, minutes', format: 'idx1', before: S.pickup.before, after: S.pickup.after },
			{ id: 'readyLate', label: 'Orders ready after the promised time', format: 'pct1', before: S.readyLate.before, after: S.readyLate.after },
			{ id: 'online', label: 'Restaurants online at lunch, daily average', format: 'int', before: S.online.before, after: S.online.after }
		]
	};
	const weatherCut: TrendData = {
		view: 'trend',
		format: 'idx1',
		series: [
			{ id: 'rain', label: 'Rainfall, millimetres', points: S.rain },
			{ id: 'rainHours', label: 'Hours with rain', points: S.rainHours }
		]
	};

	// ── decomposition by zone × time of day (identity check; the site's convention)
	const dec = decompose(
		ROWS.map((r) => ({
			id: r.id,
			before: { n: sum(all, 'placed', { ...B, ...r.f }), x: sum(all, 'cancelled', { ...B, ...r.f }) },
			after: { n: sum(all, 'placed', { ...A, ...r.f }), x: sum(all, 'cancelled', { ...A, ...r.f }) }
		}))
	);
	const hitRateBps = (AFFECTED.reduce((a, zn) => a + dec.bySegment[`${zn}-lunch`].rate, 0)) * 10_000;

	// ── world-diffs
	const completedA = (cells: Cell[]) => sum(cells, 'completed', A);
	const ordersLost = completedA(none) - completedA(all);
	const extraNoCourier = sum(all, 'cancelNoCourier', A) - sum(none, 'cancelNoCourier', A);
	const boostSaved = p.boostCut * sum(all, 'completed', { ...A, ...hit });

	// ── facts
	const cB = sum(all, 'cancelled', B);
	const cA = sum(all, 'cancelled', A);
	const crB = cB / totalB;
	const crA = cA / totalA;
	const accRate = (f: Filter) => sum(all, 'accepted', f) / sum(all, 'offers', f);
	const hitAccB = accRate({ ...B, ...hit });
	const hitAccA = accRate({ ...A, ...hit });
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const facts: Record<string, Fact> = {
		'cr.before': F(crB, 'pct2'),
		'cr.after': F(crA, 'pct2'),
		'cr.changeBps': F((crA - crB) * 10_000, 'bps'),
		'cr.changeRel': F(crA / crB - 1, 'rel1'),
		'cancelled.before': F(cB, 'int'),
		'cancelled.after': F(cA, 'int'),
		'cancelled.growth': F(cA / cB - 1, 'rel1'),
		'placed.before': F(totalB, 'int'),
		'placed.after': F(totalA, 'int'),
		'placed.growth': F(totalA / totalB - 1, 'rel1'),
		'completed.before': F(sum(all, 'completed', B), 'int'),
		'completed.after': F(sum(all, 'completed', A), 'int'),
		'completed.growth': F(sum(all, 'completed', A) / sum(all, 'completed', B) - 1, 'rel1'),
		'acc.before': F(accRate(B), 'pct1'),
		'acc.after': F(accRate(A), 'pct1'),
		'acc.changePp': F((accRate(A) - accRate(B)) * 100, 'pp1'),
		'hit.accBefore': F(hitAccB, 'pct1'),
		'hit.accAfter': F(hitAccA, 'pct1'),
		'hit.ncBefore': F(rate(all, 'cancelNoCourier', { ...B, ...hit }), 'pct1'),
		'hit.ncAfter': F(rate(all, 'cancelNoCourier', { ...A, ...hit }), 'pct1'),
		'hit.rateBefore': F(rate(all, 'cancelled', { ...B, ...hit }), 'pct1'),
		'hit.rateAfter': F(rate(all, 'cancelled', { ...A, ...hit }), 'pct1'),
		'hit.shareA': F(sum(all, 'placed', { ...A, ...hit }) / totalA, 'pct1'),
		'nc.before': F(rate(all, 'cancelNoCourier', B), 'pct2'),
		'nc.after': F(rate(all, 'cancelNoCourier', A), 'pct2'),
		'decomp.hitBps': F(hitRateBps, 'bps'),
		'decomp.restBps': F((crA - crB) * 10_000 - hitRateBps, 'bps'),
		'decomp.hitShare': F(hitRateBps / ((crA - crB) * 10_000), 'pct1'),
		'pay.ordersLost': F(ordersLost, 'int'),
		'pay.extraNoCourier': F(extraNoCourier, 'int'),
		'pay.boostCut': F(p.boostCut, 'usd0'),
		'pay.boostSaved': F(boostSaved, 'usdc'),
		'prep.before': F(S.prep.before, 'idx1'),
		'prep.after': F(S.prep.after, 'idx1')
	};
	// usd0 would show $2 for $1.50; keep the boost as a plain-text dollar figure.
	facts['pay.boostCut'] = F(`$${p.boostCut.toFixed(2)}`, 'text');

	// ── signals
	const up = (num: Measure, f: Filter) => isDown(sum(all, num, { ...A, ...f }), sum(all, 'placed', { ...A, ...f }), sum(all, num, { ...B, ...f }), sum(all, 'placed', { ...B, ...f }));
	const flat = (num: Measure, f: Filter) => isFlat(sum(all, num, { ...B, ...f }), sum(all, 'placed', { ...B, ...f }), sum(all, num, { ...A, ...f }), sum(all, 'placed', { ...A, ...f }));
	const accFlat = (f: Filter) => isFlat(sum(all, 'accepted', { ...B, ...f }), sum(all, 'offers', { ...B, ...f }), sum(all, 'accepted', { ...A, ...f }), sum(all, 'offers', { ...A, ...f }));
	const accDown = (f: Filter) =>
		isDown(sum(all, 'accepted', { ...B, ...f }), sum(all, 'offers', { ...B, ...f }), sum(all, 'accepted', { ...A, ...f }), sum(all, 'offers', { ...A, ...f })) &&
		accRate({ ...B, ...f }) - accRate({ ...A, ...f }) >= 0.1;
	const otherRows = ROWS.filter((r) => !(r.f.part === 'lunch' && AFFECTED.includes(r.f.zone!)));
	const pairFlat = (x: { before: number; after: number; sd: number }) => Math.abs(x.after - x.before) <= 4 * Math.SQRT2 * x.sd;
	const weekMean = (pts: { period: string; value: number }[], per: string) => {
		const v = pts.filter((q) => q.period === per).map((q) => q.value);
		return v.reduce((a, b) => a + b, 0) / v.length;
	};
	const newShareA = sum(all, 'placed', { ...A, cohort: 'new' }) / totalA;
	const signals: Record<string, boolean> = {
		noCourierUp: up('cancelNoCourier', {}),
		restaurantCustomerFlat: flat('cancelRestaurant', {}) && flat('cancelCustomer', {}),
		hitRowsUp: AFFECTED.every((zone) => up('cancelled', { zone, part: 'lunch' })),
		otherRowsFlat: otherRows.every((r) => flat('cancelled', r.f)),
		centralFlat: PARTS.every((part) => flat('cancelled', { zone: 'central', part })),
		hitAcceptanceDown: AFFECTED.every((zone) => accDown({ zone, part: 'lunch' })),
		otherAcceptanceFlat: accFlat({ zone: 'central', part: 'lunch' }) && accFlat({ zone: 'north', part: 'lunch' }) && accFlat({ part: 'other' }),
		kitchenFlat: pairFlat(S.prep) && pairFlat(S.pickup) && pairFlat(S.readyLate) && pairFlat(S.online),
		weatherFlat:
			Math.abs(weekMean(S.rain, 'after') - weekMean(S.rain, 'before')) <= 4 * S.SD.rain * Math.sqrt(2 / 7) &&
			Math.abs(weekMean(S.rainHours, 'after') - weekMean(S.rainHours, 'before')) <= 4 * S.SD.rainHours * Math.sqrt(2 / 7),
		newClusterFlat: flat('cancelled', { cohort: 'new' }),
		newClusterSmall: newShareA < 0.06,
		establishedUp: up('cancelled', { cohort: 'established' })
	};

	// ── identity checks (CONTENT.md §6, RCA)
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number, tol = 1e-9) => checks.push({ name, ok: Math.abs(a - b) <= tol, detail: `${a} vs ${b}` });
	eq('mix + rate = total change', dec.mix + dec.rate, dec.total, 1e-12);
	eq('decomposition total = KPI change', dec.total, crA - crB, 1e-12);
	eq('zones table total placed = KPI', zonesCut.total!.values.placedA as number, totalA);
	eq('zones table total cancelled = KPI', zonesCut.total!.values.cancelA as number, cA);
	eq('couriers table offers = cells', couriersCut.total!.values.offersA as number, sum(all, 'offers', A));
	eq('cancelled = customer + restaurant + no courier (all cells)', sum(all, 'cancelled'), sum(all, 'cancelCustomer') + sum(all, 'cancelRestaurant') + sum(all, 'cancelNoCourier'));
	eq('reasons sum to the cancellation rate (this week)', reasonCut.categories.reduce((a, c) => a + c.after, 0), crA, 1e-12);
	eq('cohort bars placed sum to KPI', newrestCut.categories.reduce((a, c) => a + (c.nAfter ?? 0), 0), totalA);
	eq('world-diff: orders lost = extra no-courier cancellations', ordersLost, extraNoCourier);
	const noneFlat = isFlat(sum(none, 'cancelled', B), sum(none, 'placed', B), sum(none, 'cancelled', A), sum(none, 'placed', A));
	checks.push({ name: 'with no pay cut the cancellation rate is flat (the story is the effect)', ok: noneFlat });
	const se = seDiff(crB, totalB, crA, totalA);
	checks.push({ name: 'headline change ≥ 3 × noise', ok: crA - crB >= 3 * se, detail: `${((crA - crB) / se).toFixed(1)} se` });
	checks.push({ name: 'lunch in East and South carries most of the rise', ok: hitRateBps / ((crA - crB) * 10_000) > 0.75 });

	// ── numeric question: the intended working from displayed figures, and wrong methods
	const hitRows = AFFECTED.map((zn) => `${zn}-lunch`);
	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: (d: Displayed) => 10_000 * hitRows.reduce((a, r) => a + d.cell('zones', r, 'shareA') * (d.cell('zones', r, 'rateA') - d.cell('zones', r, 'rateB')), 0),
			wrong: {
				'old-share': (d) => 10_000 * hitRows.reduce((a, r) => a + d.cell('zones', r, 'shareB') * (d.cell('zones', r, 'rateA') - d.cell('zones', r, 'rateB')), 0),
				unweighted: (d) => hitRows.reduce((a, r) => a + d.cell('zones', r, 'change'), 0),
				'one-zone': (d) => 10_000 * d.cell('zones', 'east-lunch', 'shareA') * (d.cell('zones', 'east-lunch', 'rateA') - d.cell('zones', 'east-lunch', 'rateB'))
			}
		}
	};

	const pct = (x: number) => (100 * x).toFixed(2) + '%';
	const report = [
		`cancellation rate ${pct(crB)} → ${pct(crA)}; lunch East+South rate part ${hitRateBps.toFixed(1)} bps of ${((crA - crB) * 10_000).toFixed(1)}; mix ${(dec.mix * 10_000).toFixed(2)} bps`,
		`lunch East+South acceptance ${pct(hitAccB)} → ${pct(hitAccA)}; no-courier there ${pct(rate(all, 'cancelNoCourier', { ...B, ...hit }))} → ${pct(rate(all, 'cancelNoCourier', { ...A, ...hit }))}`,
		`orders lost to the pay cut ${ordersLost}; boost saved ${Math.round(boostSaved)}; new-restaurant share ${pct(newShareA)}`
	];

	return {
		cuts: { reason: reasonCut, zones: zonesCut, couriers: couriersCut, kitchen: kitchenCut, weather: weatherCut, newrest: newrestCut },
		facts,
		signals,
		methods,
		checks,
		cells: all.map((c) => ({ ...c })),
		report
	};
}

const model: CaseModel = { build };
export default model;
