// Case 0023: a quarter off the reminder add-on (PRC, saas).
//
// Story: Tarnbeck cut the price of its text-reminder add-on from the list price to an offer price
// for a month. More accounts took it and add-on revenue rose, but each account now leaves far less
// after its costs, which didn't fall with the price, so the add-on earned less in total.
//   price    attach follows one logit demand curve per plan; the offer moves along it. The price
//            test last quarter samples the same curves at seven prices, with sampling noise.
//   decoys   demand rising anyway (a held-back group at list price is flat), a shift in plan mix,
//            dearer accounts, and buyers who switch the add-on off again: all flat.
// The simulator doesn't use the true curves: it fits one logit curve to the seven displayed test
// groups, pinned to this month's attach rate at the offer price, so its "today" is this month's KPI. Net = (price − unit cost) × accounts.

import {
	display,
	draw,
	FLAT_K,
	isDown,
	isFlat,
	pricingOutcome,
	round,
	seDiff,
	uniform,
	type BarsData,
	type CaseModel,
	type Fact,
	type ModelBuild,
	type ModelCheck,
	type PolicyExport,
	type TableData,
	type TilesData
} from '../../src/lib/case-kit/index.ts';

const PLANS = ['solo', 'team', 'business'] as const;
type Plan = (typeof PLANS)[number];
const PLAN_LABEL: Record<Plan, string> = { solo: 'Solo', team: 'Team', business: 'Business' };

const LIST = 24;
const OFFER = 18;
const STOPS = Array.from({ length: 25 }, (_, i) => 12 + i); // $12 … $36
const TEST_PRICES = [12, 16, 20, 24, 28, 32, 36];

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	return {
		accounts0: { solo: Math.round(j('n.solo', 18_400, 500)), team: Math.round(j('n.team', 16_100, 450)), business: Math.round(j('n.business', 6_900, 250)) } as Record<Plan, number>,
		growth: j('growth', 1.008, 0.003),
		/** Attach rate at list price. */
		attach: { solo: j('a.solo', 0.142, 0.006), team: j('a.team', 0.228, 0.008), business: j('a.business', 0.294, 0.01) } as Record<Plan, number>,
		/** Logit slope: log-odds lost per dollar. */
		slope: j('slope', 0.0745, 0.0015),
		messaging: Math.round(j('messaging', 7, 1.4)),
		/** Billing and support, per account. */
		support: 2,
		testGroup: Math.round(j('testGroup', 1_600, 60)),
		heldBack: Math.round(j('heldBack', 4_150, 120)),
		dropRate: 0.085,
		messagesPer: j('messages', 172, 5)
	};
}

function build(seed: number): ModelBuild {
	const p = params(seed);
	const rate = (plan: Plan, price: number) => {
		const a = p.attach[plan];
		return 1 / (1 + Math.exp(-(Math.log(a / (1 - a)) - p.slope * (price - LIST))));
	};
	const N0 = p.accounts0;
	const N1 = Object.fromEntries(PLANS.map((x) => [x, Math.round(N0[x] * p.growth)])) as Record<Plan, number>;
	const sum = (f: (x: Plan) => number) => PLANS.reduce((a, x) => a + f(x), 0);
	const elB = sum((x) => N0[x]);
	const elA = sum((x) => N1[x]);
	const withB = Object.fromEntries(PLANS.map((x) => [x, Math.round(N0[x] * rate(x, LIST))])) as Record<Plan, number>;
	const withA = Object.fromEntries(PLANS.map((x) => [x, Math.round(N1[x] * rate(x, OFFER))])) as Record<Plan, number>;
	const accB = sum((x) => withB[x]);
	const accA = sum((x) => withA[x]);
	const unitCost = p.messaging + p.support;
	const mList = LIST - unitCost;
	const mOffer = OFFER - unitCost;
	const blend = (price: number) => sum((x) => N1[x] * rate(x, price)) / elA;

	// ── cuts
	const economics: TableData = {
		view: 'table',
		columns: [
			{ id: 'accB', label: 'Last month', group: 'Accounts with add-on', format: 'int' },
			{ id: 'accA', label: 'This month', group: 'Accounts with add-on', format: 'int' },
			{ id: 'revB', label: 'Last month', group: 'Revenue', format: 'usd0' },
			{ id: 'revA', label: 'This month', group: 'Revenue', format: 'usd0' },
			{ id: 'conB', label: 'Last month', group: 'Contribution', format: 'usd0' },
			{ id: 'conA', label: 'This month', group: 'Contribution', format: 'usd0' }
		],
		rows: PLANS.map((x) => ({
			id: x,
			label: PLAN_LABEL[x],
			values: { accB: withB[x], accA: withA[x], revB: withB[x] * LIST, revA: withA[x] * OFFER, conB: withB[x] * mList, conA: withA[x] * mOffer }
		})),
		total: { id: 'total', label: 'All plans', values: { accB, accA, revB: accB * LIST, revA: accA * OFFER, conB: accB * mList, conA: accA * mOffer } }
	};

	const testRows = TEST_PRICES.map((price) => {
		const n = p.testGroup;
		// A quarter of the usual sampling noise, so the table and the fitted curve agree within a point.
		const x = Math.round(n * blend(price) + (draw(seed, `test|${price}`, n, blend(price)) - n * blend(price)) / 4);
		return { price, n, x };
	});
	// The curve: log-odds fall by `fitted` per dollar from this month's rate at the offer price.
	// Maximum likelihood on the test groups (one parameter, so Newton's method settles at once).
	const pin = Math.log(accA / (elA - accA));
	const curveAt = (b: number, price: number) => 1 / (1 + Math.exp(-(pin - b * (price - OFFER))));
	let fitted = 0.07;
	for (let i = 0; i < 25; i++) {
		let g = 0;
		let h = 0;
		for (const r of testRows) {
			const q = curveAt(fitted, r.price);
			g -= (r.x - r.n * q) * (r.price - OFFER);
			h += r.n * q * (1 - q) * (r.price - OFFER) ** 2;
		}
		fitted += g / h;
	}
	const volume = (price: number) => Math.round(elA * curveAt(fitted, price));
	const testCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'accounts', label: 'In the group', group: 'Accounts', format: 'int' },
			{ id: 'with', label: 'With the add-on', group: 'Accounts', format: 'int' },
			{ id: 'rate', label: 'End of test', group: 'Attach rate', format: 'pct1', rate: { num: 'with', den: 'accounts' } }
		],
		rows: testRows.map((r) => ({ id: `p${r.price}`, label: `$${r.price} a month`, values: { accounts: r.n, with: r.x, rate: r.x / r.n } }))
	};

	const hb = p.heldBack;
	const hbB = draw(seed, 'held|before', hb, accB / elB);
	const hbA = draw(seed, 'held|after', hb, accB / elB);
	const heldCut: BarsData = {
		view: 'bars',
		measure: 'Attach rate',
		format: 'pct1',
		categories: [
			{ id: 'offer', label: 'Accounts given the offer', before: accB / elB, after: accA / elA, nBefore: elB, nAfter: elA },
			{ id: 'held', label: 'Held-back group, list price', before: hbB / hb, after: hbA / hb, nBefore: hb, nAfter: hb }
		]
	};

	const plansCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'nB', label: 'Last month', group: 'Eligible accounts', format: 'int' },
			{ id: 'nA', label: 'This month', group: 'Eligible accounts', format: 'int' },
			{ id: 'sB', label: 'Last month', group: 'Share of accounts', format: 'pct1', share: true },
			{ id: 'sA', label: 'This month', group: 'Share of accounts', format: 'pct1', share: true }
		],
		rows: PLANS.map((x) => ({ id: x, label: PLAN_LABEL[x], values: { nB: N0[x], nA: N1[x], sB: N0[x] / elB, sA: N1[x] / elA } })),
		total: { id: 'total', label: 'All plans', values: { nB: elB, nA: elA, sB: null, sA: null } }
	};

	const wobble = (key: string) => 1 + uniform(seed, key, -0.008, 0.008);
	const msgB = p.messagesPer * wobble('msg|b');
	const msgA = p.messagesPer * wobble('msg|a');
	const usageCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'messages', label: 'Messages sent per account', format: 'idx1', before: msgB, after: msgA },
			{ id: 'messaging', label: 'Messaging cost per account', format: 'usd0', before: p.messaging, after: p.messaging },
			{ id: 'support', label: 'Billing and support per account', format: 'usd0', before: p.support, after: p.support }
		]
	};

	const newB = Math.round(accB * 0.062);
	const newA = Math.round((accA - accB) * 0.62 + accB * 0.031);
	const drops = (per: string, plan: string, n: number) => Math.round(n * p.dropRate * (1 + uniform(seed, `drop|${per}|${plan}`, -0.05, 0.05)));
	const dropShare = { small: 0.58, large: 0.42 };
	const dropCats = (
		[
			['small', 'Solo plan'],
			['large', 'Team and Business plans']
		] as const
	).map(([id, label]) => {
		const nb = Math.round(newB * dropShare[id]);
		const na = Math.round(newA * dropShare[id]);
		return { id, label, nb, na, xb: drops('b', id, nb), xa: drops('a', id, na) };
	});
	const dropsCut: BarsData = {
		view: 'bars',
		measure: 'Switched off within fourteen days',
		format: 'pct1',
		categories: dropCats.map((c) => ({ id: c.id, label: c.label, before: c.xb / c.nb, after: c.xa / c.na, nBefore: c.nb, nAfter: c.na }))
	};

	// ── the simulator
	const atList = volume(LIST);
	const policy: PolicyExport = {
		stops: STOPS,
		stopFormat: 'usd0',
		moneyFormat: 'usdc',
		toggles: [],
		outcomes: [
			STOPS.map((price) => {
				const v = volume(price);
				const extra = Math.max(0, v - atList);
				return pricingOutcome(
					{ price, unitCost, volume: v, fixed: 0, displaced: v - extra, extra, other: 0 },
					{
						revenue: { units: v, money: v * price },
						messaging: { units: v, money: -v * p.messaging },
						support: { units: v, money: -v * p.support }
					}
				);
			})
		],
		population: 0,
		current: { stop: STOPS.indexOf(OFFER), toggles: {} }
	};
	const row = policy.outcomes[0];
	const best = row.reduce((b, o, i) => (o.net > row[b].net ? i : b), 0);
	const at = (price: number) => row[STOPS.indexOf(price)];
	const bestNet = row[best].net;
	const listNet = at(LIST).net;
	const offerNet = at(OFFER).net;
	const breakEven = mList / mOffer - 1;
	/** The best price with other per-account costs, on the same curve (q4). */
	const bestWith = (cost: number) => STOPS.reduce((b, price) => ((price - cost) * volume(price) > (b - cost) * volume(b) ? price : b), STOPS[0]);
	const FEE_RISE = 4;
	const bestAfterFee = bestWith(unitCost + FEE_RISE);
	const low = at(STOPS[0]);

	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const t24 = testRows.find((r) => r.price === 24)!;
	const t16 = testRows.find((r) => r.price === 16)!;
	/** Sampling error of contribution at list price, as read from the test, scaled to all accounts. */
	const listRate = t24.x / t24.n;
	const testError = Math.sqrt((listRate * (1 - listRate)) / t24.n) * mList * elA;
	const facts: Record<string, Fact> = {
		'fee.rise': F(FEE_RISE, 'usd0'),
		'fee.bestPrice': F(bestAfterFee, 'usd0'),
		'price.list': F(LIST, 'usd0'),
		'price.offer': F(OFFER, 'usd0'),
		'price.cut': F(LIST - OFFER, 'usd0'),
		'price.lowest': F(STOPS[0], 'usd0'),
		'price.highest': F(STOPS[STOPS.length - 1], 'usd0'),
		'price.discount': F(1 - OFFER / LIST, 'pct1'),
		'eligible.before': F(elB, 'int'),
		'eligible.after': F(elA, 'int'),
		'eligible.growth': F(elA / elB - 1, 'rel1'),
		'accounts.before': F(accB, 'int'),
		'accounts.after': F(accA, 'int'),
		'accounts.growth': F(accA / accB - 1, 'rel1'),
		'attach.before': F(accB / elB, 'pct1'),
		'attach.after': F(accA / elA, 'pct1'),
		'attach.changePp': F(100 * (accA / elA - accB / elB), 'pp1'),
		'revenue.before': F(accB * LIST, 'usdc'),
		'revenue.after': F(accA * OFFER, 'usdc'),
		'revenue.growth': F((accA * OFFER) / (accB * LIST) - 1, 'rel1'),
		'contribution.before': F(accB * mList, 'usdc'),
		'contribution.after': F(accA * mOffer, 'usdc'),
		'contribution.lost': F(accB * mList - accA * mOffer, 'usdc'),
		'cost.messaging': F(p.messaging, 'usd0'),
		'cost.support': F(p.support, 'usd0'),
		'cost.unit': F(unitCost, 'usd0'),
		'margin.list': F(mList, 'usd0'),
		'margin.offer': F(mOffer, 'usd0'),
		'margin.listPct': F(mList / LIST, 'pct1'),
		'margin.offerPct': F(mOffer / OFFER, 'pct1'),
		'breakEven.pct': F(100 * breakEven, 'idx1'),
		'breakEven.accounts': F(Math.ceil((accB * mList) / mOffer), 'int'),
		'revenueBreakEven.pct': F(100 * (LIST / OFFER - 1), 'idx1'),
		'split.extra': F(at(OFFER).trade!.extra, 'int'),
		'split.extraMargin': F(at(OFFER).trade!.extra * mOffer, 'usdc'),
		'split.anyway': F(atList, 'int'),
		'split.givenUp': F(atList * (LIST - OFFER), 'usdc'),
		'held.before': F(hbB / hb, 'pct1'),
		'held.after': F(hbA / hb, 'pct1'),
		'held.size': F(hb, 'int'),
		'test.group': F(p.testGroup, 'int'),
		'test.attachLow': F(t16.x / t16.n, 'pct1'),
		'test.attachList': F(t24.x / t24.n, 'pct1'),
		'test.priceLow': F(16, 'usd0'),
		'test.earnLow': F((100 * t16.x * (16 - unitCost)) / t16.n, 'usd0'),
		'test.earnList': F((100 * t24.x * mList) / t24.n, 'usd0'),
		'policy.bestPrice': F(STOPS[best], 'usd0'),
		'policy.bestAccounts': F(row[best].trade!.volume, 'int'),
		'policy.bestAttach': F(row[best].trade!.volume / elA, 'pct1'),
		'policy.bestMargin': F(STOPS[best] - unitCost, 'usd0'),
		'policy.bestNet': F(bestNet, 'usdc'),
		'policy.listAccounts': F(atList, 'int'),
		'policy.listAttach': F(atList / elA, 'pct1'),
		'policy.listNet': F(listNet, 'usdc'),
		'policy.offerNet': F(offerNet, 'usdc'),
		'policy.listGain': F(listNet - offerNet, 'usdc'),
		'policy.gain': F(bestNet - offerNet, 'usdc'),
		'policy.bestOverList': F(bestNet - listNet, 'usdc'),
		'policy.lowestAccounts': F(low.trade!.volume, 'int'),
		'policy.lowestNet': F(low.net, 'usdc')
	};

	const signals: Record<string, boolean> = {
		contributionDownRevenueUp: PLANS.every((x) => withA[x] * mOffer < withB[x] * mList) && accA * OFFER > accB * LIST * 1.01 && accA * mOffer < accB * mList * 0.95,
		testLowPriceEarnsLess: (t16.x * (16 - unitCost)) / t16.n < (t24.x * mList) / t24.n,
		heldBackFlat: isFlat(hbB, hb, hbA, hb),
		offerAttachUp: isDown(accA, elA, accB, elB),
		planMixFlat: PLANS.every((x) => Math.abs(N1[x] / elA - N0[x] / elB) < 0.002),
		costPerAccountFlat: Math.abs(msgA / msgB - 1) <= 0.02,
		dropsFlat: dropCats.every((c) => isFlat(c.xb, c.nb, c.xa, c.na, FLAT_K))
	};

	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number) => checks.push({ name, ok: Math.abs(a - b) < 1e-6, detail: `${a} vs ${b}` });
	const ok = (name: string, cond: boolean, detail?: string) => checks.push({ name, ok: cond, detail });
	eq('simulator at the offer price = this month’s accounts', at(OFFER).trade!.volume, accA);
	eq('simulator net at the offer price = this month’s contribution', offerNet, accA * mOffer);
	eq('extra margin − margin given up = offer net − list net', at(OFFER).trade!.extra * mOffer - atList * (LIST - OFFER), offerNet - listNet);
	ok('accounts grew past the revenue break-even but short of the true one', accA / accB - 1 > LIST / OFFER - 1 + 0.01 && accA / accB - 1 < breakEven - 0.05);
	ok('every test group sits within a point of the fitted curve', testRows.every((r) => Math.abs(r.x / r.n - volume(r.price) / elA) <= 0.01), testRows.map((r) => (100 * (r.x / r.n - volume(r.price) / elA)).toFixed(2)).join(' '));
	ok('the fitted curve at list price is within a point of last month', Math.abs(volume(LIST) / elA - accB / elB) <= 0.01);
	ok('the gain over list is well inside the test’s noise', bestNet - listNet < 0.5 * testError, `${(bestNet - listNet).toFixed(0)} vs ${testError.toFixed(0)}`);
	ok('a higher cost per account raises the best price', bestAfterFee > STOPS[best]);
	ok('headline attach change ≥ 3 × noise', accA / elA - accB / elB >= 3 * seDiff(accB / elB, elB, accA / elA, elA));
	ok('list price earns nearly all of the best', (bestNet - listNet) / (bestNet - offerNet) < 0.12, ((bestNet - listNet) / (bestNet - offerNet)).toFixed(3));
	ok('the best price is not below list', STOPS[best] >= LIST);

	const shown = (name: string) => round(facts[name].value as number, facts[name].format);
	const c = { list: shown('price.list'), offer: shown('price.offer'), cost: shown('cost.messaging') + shown('cost.support') };
	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: () => 100 * ((c.list - c.cost) / (c.offer - c.cost) - 1),
			wrong: {
				'margin-pct': () => 100 * (c.list / c.offer - 1),
				'old-margin': () => (100 * (c.list - c.offer)) / (c.list - c.cost),
				discount: () => 100 * (1 - c.offer / c.list)
			}
		}
	};

	const usd = (x: number) => display(x, 'usdc');
	return {
		cuts: { economics, test: testCut, heldback: heldCut, plans: plansCut, usage: usageCut, drops: dropsCut },
		facts,
		signals,
		methods,
		checks,
		policy: { q3: policy },
		cells: PLANS.flatMap((x) => [
			{ period: 'before', plan: x, eligible: N0[x], with_addon: withB[x], price: LIST, unit_cost: unitCost },
			{ period: 'after', plan: x, eligible: N1[x], with_addon: withA[x], price: OFFER, unit_cost: unitCost }
		]),
		report: [
			`unit cost $${unitCost}; margin $${mList} → $${mOffer}; accounts +${(100 * (accA / accB - 1)).toFixed(1)}% against break-even ${(100 * breakEven).toFixed(1)}%`,
			`net: offer ${usd(offerNet)}, list ${usd(listNet)}, best $${STOPS[best]} ${usd(bestNet)}`
		]
	};
}

export default { build } satisfies CaseModel;
