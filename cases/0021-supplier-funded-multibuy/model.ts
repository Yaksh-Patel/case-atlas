// Case 0021: was the supplier-funded multi-buy worth repeating? (PRC, retail, medium)
//
// Story: for four weeks one line of juice cartons was sold only as banded pairs at a discount, with
// the supplier paying half of it. Every count is measured against an expectation built one way:
// last year's same weeks × this year's growth over the eight weeks before the deal.
//   season    the line sells more in the promotion weeks every year, so part of the jump was due.
//   pull      regular buyers stock up; the eight weeks after sell below expectation.
//   cannibal  shoppers switch from Hethersedge's other juice lines during the deal.
//   new       some new shoppers come back later, and are worth something, but there are few.
// Uplift = pulled forward + switched + truly extra, exactly, from those measured counts.
//
// The simulator sets the discount for a repeat. The outcome at the depth that ran is the measured
// one; other depths follow a response curve from past juice promotions: small discounts are
// barely noticed, big ones mostly add stocking up. Money is against running no deal.

import {
	display,
	pricingOutcome,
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

const STORES = 63;
const RAN = 25; // the discount that ran, percent off
const STOPS = Array.from({ length: 21 }, (_, i) => 5 + 2 * i); // 5, 7, … 45
const BUYERS = ['regular', 'other', 'new'] as const;
type Buyer = (typeof BUYERS)[number];
const LINES = [
	['own', 'Own-label long-life juice', 150_000, 0.55],
	['chilled', 'Chilled juice', 105_000, 0.28],
	['drinks', 'Juice drinks', 85_000, 0.12],
	['smoothies', 'Smoothies', 52_000, 0.05]
] as const;

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	return {
		weekly: j('weekly', 25_000, 1_200), // last year's cartons a week, all stores, in the eight weeks before
		growth: j('growth', 1.1, 0.008),
		seasonPromo: j('season.promo', 1.15, 0.01),
		seasonAfter: j('season.after', 1.1, 0.01),
		uplift: j('uplift', 1.2, 0.05), // of the expected cartons, at the depth that ran
		pulled: j('pulled', 0.325, 0.012), // shares of the uplift
		switched: j('switched', 0.27, 0.012),
		shelf: 3.2 + 0.04 * Math.round(uniform(seed, 'shelf', -2.49, 2.49)),
		margin: 1.25 + 0.05 * Math.round(uniform(seed, 'margin', -0.49, 1.49)),
		funding: 0.5,
		newWorth: Math.round(j('newWorth', 9, 1)),
		backRate: { regular: 0.71, other: 0.2, new: j('back.new', 0.12, 0.008) } as Record<Buyer, number>,
		perShopper: { regular: 5.2, other: 3.1, new: 2.8 } as Record<Buyer, number>,
		curve: { mid: 13, width: 4 },
		pullBase: 0.1,
		pullSlope: 0.009
	};
}
type Params = ReturnType<typeof params>;

/** How far shoppers respond to a discount, relative to none: barely at first, then fast, then flat. */
const response = (p: Params, d: number) => 1 / (1 + Math.exp(-(d - p.curve.mid) / p.curve.width)) - 1 / (1 + Math.exp(p.curve.mid / p.curve.width));
const cents = (v: number) => `$${v.toFixed(2)}`;

function build(seed: number): ModelBuild {
	const p = params(seed);
	const noisy = (key: string, v: number, sd: number) => Math.round(v * (1 + sd * z(seed, key)));

	// ── this year against last year, and the expectation built from them
	const ly = {
		before: noisy('ly.before', p.weekly * 8, 0.004),
		promo: noisy('ly.promo', p.weekly * 4 * p.seasonPromo, 0.005),
		after: [0, 1, 2, 3].map((i) => noisy(`ly.after|${i}`, p.weekly * 2 * p.seasonAfter * (1.02 - 0.015 * i), 0.006))
	};
	const tyBefore = noisy('ty.before', p.weekly * 8 * p.growth, 0.004);
	const growth = tyBefore / ly.before;
	const base = Math.round(ly.promo * growth);
	const sold = 2 * Math.round((base * (1 + p.uplift)) / 2); // sold in pairs
	const uplift = sold - base;
	const dip = [0.42, 0.3, 0.18, 0.1].map((w, i) => {
		const expected = Math.round(ly.after[i] * growth);
		return { expected, sold: expected - noisy(`dip|${i}`, uplift * p.pulled * w, 0.03) };
	});
	const pulled = dip.reduce((a, r) => a + r.expected - r.sold, 0);
	const range = LINES.map(([id, label, n, w]) => {
		const expected = noisy(`line|${id}`, n, 0.02);
		return { id, label, expected, sold: expected - noisy(`switch|${id}`, uplift * p.switched * w, 0.03) };
	});
	const switched = range.reduce((a, r) => a + r.expected - r.sold, 0);
	const extra = uplift - pulled - switched;

	// ── who bought (every buyer is matched by loyalty or payment card)
	const cartons = { regular: Math.round(0.9 * base + pulled + 0.1 * extra), other: Math.round(0.07 * base + switched + 0.35 * extra), new: 0 } as Record<Buyer, number>;
	cartons.new = sold - cartons.regular - cartons.other;
	const buyers = Object.fromEntries(
		BUYERS.map((b) => {
			const shoppers = noisy(`shoppers|${b}`, cartons[b] / p.perShopper[b], 0.01);
			return [b, { shoppers, cartons: cartons[b], back: noisy(`back|${b}`, shoppers * p.backRate[b], 0.01) }];
		})
	) as Record<Buyer, { shoppers: number; cartons: number; back: number }>;

	// ── the simulator: money against running no deal
	const outcomeAt = (d: number): PolicyOutcome => {
		const r = response(p, d) / response(p, RAN);
		const pull = (p.pullBase + p.pullSlope * d) / (p.pullBase + p.pullSlope * RAN);
		const up = Math.round(uplift * r);
		const pf = Math.round(pulled * r * pull);
		const sw = Math.round(switched * r);
		const ex = up - pf - sw;
		const back = Math.round((buyers.new.back * ex) / extra);
		const volume = base + up;
		const off = (p.shelf * d) / 100;
		const displaced = base + pf + sw;
		const other = p.funding * off * volume - displaced * p.margin + back * p.newWorth;
		return pricingOutcome(
			{ price: p.shelf - off, unitCost: p.shelf - p.margin, volume, fixed: 0, displaced, extra: ex, other },
			{
				uplift: { units: up, money: up * p.margin },
				pulled: { units: pf, money: -pf * p.margin },
				switched: { units: sw, money: -sw * p.margin },
				discount: { units: volume, money: -(1 - p.funding) * off * volume },
				newcomers: { units: back, money: back * p.newWorth }
			}
		);
	};
	const outcomes = STOPS.map(outcomeAt);
	const policy: PolicyExport = {
		stops: STOPS,
		stopFormat: 'int',
		moneyFormat: 'usdc',
		toggles: [],
		outcomes: [outcomes],
		population: 0,
		current: { stop: STOPS.indexOf(RAN), toggles: {} }
	};
	const ran = outcomes[policy.current.stop];
	const bestStop = outcomes.reduce((b, o, i) => (o.net > outcomes[b].net ? i : b), 0);
	const best = outcomes[bestStop];
	const off = (p.shelf * RAN) / 100;
	const given = off * sold;
	const chainShare = -ran.components.discount.money;

	// ── cuts
	const weeksCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'last', label: 'Last year', group: 'Cartons sold', format: 'int' },
			{ id: 'this', label: 'This year', group: 'Cartons sold', format: 'int' }
		],
		rows: [
			{ id: 'before', label: 'Eight weeks before', values: { last: ly.before, this: tyBefore } },
			{ id: 'promo', label: 'Four promotion weeks', values: { last: ly.promo, this: sold } }
		]
	};
	const expectedSold = [
		{ id: 'expected', label: 'Expected', group: 'Cartons', format: 'int' as const },
		{ id: 'sold', label: 'Sold', group: 'Cartons', format: 'int' as const },
		{ id: 'diff', label: 'Sold less expected', group: 'Cartons', format: 'int' as const }
	];
	const es = (id: string, label: string, r: { expected: number; sold: number }) => ({ id, label, values: { expected: r.expected, sold: r.sold, diff: r.sold - r.expected } });
	const add = (rs: { expected: number; sold: number }[]) => ({ expected: rs.reduce((a, r) => a + r.expected, 0), sold: rs.reduce((a, r) => a + r.sold, 0) });
	const afterCut: TableData = {
		view: 'table',
		columns: expectedSold,
		rows: dip.map((r, i) => es(`w${2 * i + 1}`, `Weeks ${2 * i + 1} and ${2 * i + 2} after`, r)),
		total: es('total', 'Eight weeks after', add(dip))
	};
	const rangeCut: TableData = { view: 'table', columns: expectedSold, rows: range.map((r) => es(r.id, r.label, r)), total: es('total', 'All other juice', add(range)) };
	const BUYER_LABEL: Record<Buyer, string> = { regular: 'Already bought the line', other: 'Usually bought other juice', new: 'New to juice at Hethersedge' };
	const buyerRow = (id: string, label: string, b: { shoppers: number; cartons: number; back: number }) => ({
		id,
		label,
		values: { cartons: b.cartons, shoppers: b.shoppers, back: b.back, rate: b.back / b.shoppers }
	});
	const all = BUYERS.reduce((a, b) => ({ shoppers: a.shoppers + buyers[b].shoppers, cartons: a.cartons + buyers[b].cartons, back: a.back + buyers[b].back }), { shoppers: 0, cartons: 0, back: 0 });
	const shoppersCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'cartons', label: 'Cartons', group: 'Promotion weeks', format: 'int' },
			{ id: 'shoppers', label: 'Shoppers', group: 'Promotion weeks', format: 'int' },
			{ id: 'back', label: 'Shoppers', group: 'Bought the line again after', format: 'int' },
			{ id: 'rate', label: 'Share of shoppers', group: 'Bought the line again after', format: 'pct1', rate: { num: 'back', den: 'shoppers' } }
		],
		rows: BUYERS.map((b) => buyerRow(b, BUYER_LABEL[b], buyers[b])),
		total: buyerRow('all', 'All buyers', all)
	};
	const fund = (id: string, label: string, k: number) => ({ id, label, values: { base: k * off * base, up: k * off * uplift, all: k * given } });
	const fundingCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'base', label: 'On expected cartons', group: 'Promotion weeks', format: 'usd0' },
			{ id: 'up', label: 'On cartons above expected', group: 'Promotion weeks', format: 'usd0' },
			{ id: 'all', label: 'On all cartons', group: 'Promotion weeks', format: 'usd0' }
		],
		rows: [fund('given', 'Discount off the shelf price', 1), fund('supplier', 'Paid by the supplier', p.funding), fund('chain', 'Paid by Hethersedge', 1 - p.funding)]
	};
	const habit = [
		['weekly', 'Most weeks', 1.9, 0.3],
		['fortnight', 'About every two weeks', 0.8, 0.4],
		['monthly', 'About once a month', 0.36, 0.3]
	] as const;
	const perWeek = { before: (0.9 * tyBefore) / 8 / buyers.regular.shoppers, after: buyers.regular.cartons / 4 / buyers.regular.shoppers };
	const scale = habit.reduce((a, [, , r, w]) => a + r * w, 0);
	const regularsCut: BarsData = {
		view: 'bars',
		measure: 'Cartons per shopper a week',
		format: 'idx1',
		categories: habit.map(([id, label, r, w]) => ({
			id,
			label,
			before: (perWeek.before * r) / scale,
			after: (perWeek.after * r) / scale,
			nBefore: Math.round(buyers.regular.shoppers * w),
			nAfter: Math.round(buyers.regular.shoppers * w)
		}))
	};
	const steady = (key: string, v: number, per: string) => v * (1 + 0.002 * z(seed, `${key}|${per}`));
	const basketCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'items', label: 'Other items in the same basket', format: 'idx1', before: steady('items', 13.4, 'b'), after: steady('items', 13.4, 'a') },
			{ id: 'spend', label: 'Spent on other goods in the same basket', format: 'usd0', before: steady('spend', 34.4, 'b'), after: steady('spend', 34.4, 'a') },
			{ id: 'baskets', label: 'Baskets per store a week, all shoppers', format: 'int', before: steady('baskets', 12_840, 'b'), after: steady('baskets', 12_840, 'a') }
		]
	};

	// ── facts
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const weekB = tyBefore / 8;
	const weekA = sold / 4;
	const unitAfter = p.margin - (1 - p.funding) * off;
	const money = (o: PolicyOutcome, id: string) => Math.abs(o.components[id].money);
	const facts: Record<string, Fact> = {
		stores: F(STORES, 'int'),
		'week.before': F(weekB, 'int'),
		'week.after': F(weekA, 'int'),
		'week.change': F(weekA / weekB - 1, 'rel1'),
		'sales.before': F(weekB * p.shelf, 'usd0'),
		'sales.after': F(weekA * (p.shelf - off), 'usd0'),
		'sales.change': F((weekA * (p.shelf - off)) / (weekB * p.shelf) - 1, 'rel1'),
		'gm.before': F(weekB * p.margin, 'usd0'),
		'gm.after': F(weekA * unitAfter, 'usd0'),
		'gm.change': F((weekA * unitAfter) / (weekB * p.margin) - 1, 'rel1'),
		'price.shelf': F(cents(p.shelf), 'text'),
		'price.pair': F(cents(2 * (p.shelf - off)), 'text'),
		'price.margin': F(cents(p.margin), 'text'),
		'price.off': F(cents(off), 'text'),
		'price.cost': F(cents(p.shelf - p.margin), 'text'),
		'price.deal': F(cents(p.shelf - off), 'text'),
		'new.worth': F(p.newWorth, 'usd0'),
		'line.growth': F(growth - 1, 'rel1'),
		'line.season': F(ly.promo / 4 / (ly.before / 8) - 1, 'rel1'),
		'units.sold': F(sold, 'int'),
		'units.base': F(base, 'int'),
		'units.uplift': F(uplift, 'int'),
		'units.upliftPct': F(uplift / base, 'rel1'),
		'units.pulled': F(pulled, 'int'),
		'units.switched': F(switched, 'int'),
		'units.extra': F(extra, 'int'),
		'units.extraPct': F((100 * extra) / uplift, 'idx1'),
		'units.extraShare': F(extra / uplift, 'pct1'),
		'units.dipPct': F(pulled / add(dip).expected, 'pct1'),
		'buyers.new': F(buyers.new.shoppers, 'int'),
		'buyers.newBack': F(buyers.new.back, 'int'),
		'buyers.newRate': F(buyers.new.back / buyers.new.shoppers, 'pct1'),
		'funding.given': F(given, 'usdc'),
		'funding.chain': F(chainShare, 'usdc'),
		'funding.baseShare': F(base / sold, 'pct1'),
		'ran.depth': F(RAN, 'int'),
		'ran.extraMoney': F(extra * p.margin, 'usdc'),
		'ran.newMoney': F(money(ran, 'newcomers'), 'usdc'),
		'ran.loss': F(-ran.net, 'usdc'),
		'best.depth': F(STOPS[bestStop], 'int'),
		'best.net': F(best.net, 'usdc'),
		'best.gain': F(best.net - ran.net, 'usdc'),
		'best.extra': F(best.trade!.extra, 'int'),
		'best.extraMoney': F(best.trade!.extra * p.margin, 'usdc'),
		'best.extraShare': F(best.trade!.extra / best.components.uplift.units, 'pct1'),
		'best.chain': F(money(best, 'discount'), 'usdc'),
		'best.newMoney': F(money(best, 'newcomers'), 'usdc'),
		'best.pair': F(cents(2 * best.trade!.price), 'text'),
		'step.discount': F(money(ran, 'discount') - money(best, 'discount'), 'usdc'),
		'step.extraMoney': F((extra - best.trade!.extra) * p.margin, 'usdc')
	};

	const tile = (i: number) => basketCut.tiles[i];
	const signals: Record<string, boolean> = {
		seasonTooSmall: base / 4 / weekB - 1 > 0.05 && uplift >= 5 * (base - tyBefore / 2),
		dipAfter: dip.every((r) => r.sold < r.expected) && pulled >= 0.12 * add(dip).expected,
		dipFades: dip.every((r, i) => i === 0 || 1 - r.sold / r.expected < 1 - dip[i - 1].sold / dip[i - 1].expected),
		otherJuiceDown: range.every((r) => r.sold < r.expected) && switched >= 0.07 * add(range).expected,
		manySwitchers: buyers.other.cartons >= 0.15 * sold,
		fewNewReturn: buyers.new.back / buyers.new.shoppers <= 0.15 && money(ran, 'newcomers') <= 0.25 * chainShare,
		chainPaysHalf: chainShare > extra * p.margin + money(ran, 'newcomers'),
		regularsBoughtMore: regularsCut.categories.every((c) => c.after >= 1.4 * c.before),
		basketsFlat: basketCut.tiles.every((t) => Math.abs(t.after / t.before - 1) <= 0.0101) && tile(0).before > 0
	};

	// ── checks
	const checks: ModelCheck[] = [];
	const ck = (name: string, ok: boolean, detail = '') => checks.push({ name, ok, detail });
	ck('expected + pulled forward + switched + extra = cartons sold', base + pulled + switched + extra === sold && extra > 0);
	ck('the simulator at the depth that ran gives the measured deal', ran.trade!.volume === sold && ran.trade!.extra === extra && ran.components.newcomers.units === buyers.new.back);
	ck('buyers’ cartons add up to the cartons sold', all.cartons === sold && cartons.new > 0);
	ck('the deal as run lost money; the best depth makes some', ran.net < 0 && best.net > 0, `${ran.net.toFixed(0)}, ${best.net.toFixed(0)}`);
	ck('the best depth is shallower than the one that ran', STOPS[bestStop] < RAN, `${STOPS[bestStop]}`);
	ck('most of the uplift was not extra', extra / uplift < 0.5);
	ck('the deal price stays above cost at the depth that ran', p.shelf - off > p.shelf - p.margin);
	ck('from the best depth to the one that ran, Hethersedge’s discount grows by over twice the margin on added extra cartons', money(ran, 'discount') - money(best, 'discount') > 2 * (extra - best.trade!.extra) * p.margin);
	ck('most cartons added between the best depth and the one that ran are not extra', extra - best.trade!.extra < 0.5 * (uplift - best.components.uplift.units));
	ck('deeper cuts sell more cartons at every step', outcomes.every((o, i) => i === 0 || o.trade!.volume > outcomes[i - 1].trade!.volume));

	const expected = (d: Parameters<ModelBuild['methods'][string]['fromDisplay']>[0]) => (d.cell('weeks', 'promo', 'last') * d.cell('weeks', 'before', 'this')) / d.cell('weeks', 'before', 'last');
	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: (d) => d.cell('weeks', 'promo', 'this') - expected(d),
			wrong: {
				'no-season': (d) => d.cell('weeks', 'promo', 'this') - d.cell('weeks', 'before', 'this') / 2,
				'no-growth': (d) => d.cell('weeks', 'promo', 'this') - d.cell('weeks', 'promo', 'last'),
				'all-sales': (d) => d.cell('weeks', 'promo', 'this')
			}
		},
		q2: {
			fromDisplay: (d) => {
				const up = d.cell('weeks', 'promo', 'this') - expected(d);
				return (100 * (up + d.cell('after', 'total', 'diff') + d.cell('range', 'total', 'diff'))) / up;
			},
			wrong: {
				'no-dip': (d) => 100 * (1 + d.cell('range', 'total', 'diff') / (d.cell('weeks', 'promo', 'this') - expected(d))),
				'no-switch': (d) => 100 * (1 + d.cell('after', 'total', 'diff') / (d.cell('weeks', 'promo', 'this') - expected(d))),
				'of-all-sales': (d) => (100 * (d.cell('weeks', 'promo', 'this') - expected(d) + d.cell('after', 'total', 'diff') + d.cell('range', 'total', 'diff'))) / d.cell('weeks', 'promo', 'this')
			}
		}
	};

	const usd = (v: number) => display(v, 'usdc');
	return {
		cuts: { weeks: weeksCut, after: afterCut, range: rangeCut, shoppers: shoppersCut, funding: fundingCut, regulars: regularsCut, basket: basketCut },
		facts,
		signals,
		methods,
		checks,
		policy: { q3: policy },
		cells: [
			{ line: 'promoted', weeks: 'before', year: 'last', cartons: ly.before },
			{ line: 'promoted', weeks: 'before', year: 'this', cartons: tyBefore },
			{ line: 'promoted', weeks: 'promotion', year: 'last', cartons: ly.promo },
			{ line: 'promoted', weeks: 'promotion', year: 'this', cartons: sold },
			...dip.map((r, i) => ({ line: 'promoted', weeks: `after ${2 * i + 1}-${2 * i + 2}`, year: 'this', cartons: r.sold })),
			...range.map((r) => ({ line: r.id, weeks: 'promotion', year: 'this', cartons: r.sold }))
		],
		report: [
			`sold ${sold} = expected ${base} + pulled ${pulled} + switched ${switched} + extra ${extra} (${((100 * extra) / uplift).toFixed(1)}% of the uplift)`,
			`ran ${RAN}% off: ${usd(ran.net)}; best ${STOPS[bestStop]}% off: ${usd(best.net)}`,
			`net by depth: ${outcomes.map((o, i) => `${STOPS[i]}: ${usd(o.net)}`).join(', ')}`
		]
	};
}

const model: CaseModel = { build };
export default model;
