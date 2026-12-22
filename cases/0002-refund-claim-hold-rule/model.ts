// Case 0002: not-as-described claims jumped; set the refund hold rule (POL, e-commerce).
//
// Story: one month's refund claims, built claim by claim, against the month before.
//   ring       a group of linked new accounts (shared devices or delivery addresses) starts filing
//              abusive claims in electronics and sneakers, priced just under the $500 gate where
//              every claim is inspected anyway, and filed minutes after the delivery scan.
//   listings   a cohort of new sellers with poor listings (fewer than three photos) takes a bigger
//              share of electronics and sneakers orders; their buyers file more genuine claims.
//   decoys     orders grew too (but the claim rate rose); carriers, regions and a new returns
//              form changed nothing that matters.
// Every claim gets a risk score. The simulator holds claims under $500 scoring at or above a
// threshold for a check before any refund; its outcomes are counts over this month's claims, and
// its money is those counts times the per-claim values the brief states, so the optimum sits
// exactly where the marginal held claim stops paying (checked below).

import {
	display,
	draw,
	isDown,
	isFlat,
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

const CATS = ['electronics', 'sneakers', 'other'] as const;
const PHOTOS = ['few', 'many'] as const;
const SEGS = ['linked', 'new', 'established', 'loyal'] as const;
const PERIODS = ['before', 'after'] as const;
const REGIONS = ['north', 'south', 'east', 'west'] as const;
const TIMING = ['15m', '24h', '7d', 'later'] as const;
const BANDS = ['u100', 'u250', 'u500', 'o500'] as const;
type Cat = (typeof CATS)[number];
type Photos = (typeof PHOTOS)[number];
type Seg = (typeof SEGS)[number];
type Period = (typeof PERIODS)[number];
type Region = (typeof REGIONS)[number];
type Timing = (typeof TIMING)[number];
type Band = (typeof BANDS)[number];

interface Claim {
	period: Period;
	cat: Cat;
	photos: Photos;
	seg: Seg;
	abusive: boolean;
	value: number;
	band: Band;
	region: Region;
	timing: Timing;
	score: number;
}

const GATE = 500;
const GATE_LOWERED = 250;
const SCORE_MAX = 100;
/** Slider stops: hold claims scoring at or above each (31 stops). */
const STOPS = Array.from({ length: 31 }, (_, i) => 30 + 2 * i);
const CURRENT_THRESHOLD = 70;

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const focus = (c: Cat) => c !== 'other';
	return {
		focus,
		orders0: { electronics: Math.round(j('orders.e', 412_000, 12_000)), sneakers: Math.round(j('orders.s', 268_000, 9_000)), other: Math.round(j('orders.o', 1_310_000, 30_000)) },
		growth: { electronics: j('growth.e', 1.05, 0.01), sneakers: j('growth.s', 1.07, 0.01), other: j('growth.o', 1.02, 0.008) },
		// The new seller cohort: share of orders on listings with fewer than three photos.
		fewShare: { before: { focus: 0.12, other: 0.1 }, after: { focus: j('fewShare', 0.21, 0.01), other: 0.1 } },
		genuineRate: {
			few: { electronics: 0.021, sneakers: 0.018, other: 0.0065 },
			many: { electronics: 0.0062, sneakers: 0.0058, other: 0.0019 }
		},
		genuineSeg: { new: 0.14, established: 0.56, loyal: 0.3 },
		// Abusive claims per order, by segment, in electronics + sneakers / in other categories.
		abuseRate: {
			linked: { before: [0.00012, 0.00002], after: [j('ring', 0.0016, 0.0001), 0.00006] },
			new: { before: [0.0007, 0.00012], after: [0.00075, 0.00012] },
			established: { before: [0.0006, 0.00018], after: [0.0006, 0.00018] },
			loyal: { before: [0.00007, 0.00002], after: [0.00007, 0.00002] }
		},
		/** Linked accounts also file some genuine claims, per abusive one. */
		ringGenuine: 0.15,
		valueMedian: {
			genuine: { electronics: 170, sneakers: 140, other: 55 },
			abusive: { electronics: 200, sneakers: 160, other: 60 }
		},
		/** Abusive claims priced just under the gate, by segment (electronics and sneakers). */
		bunch: { linked: 0.78, new: 0.6, established: 0.5, loyal: 0.45 },
		regionW: [0.31, 0.26, 0.24, 0.19],
		timingW: {
			genuine: { before: [0.04, 0.38, 0.45, 0.13], after: [0.065, 0.37, 0.44, 0.125] },
			linked: [0.6, 0.3, 0.08, 0.02],
			abusive: [0.2, 0.42, 0.3, 0.08]
		},
		score: {
			genuine: { linked: [52, 12], new: [34, 14], established: [30, 14], loyal: [36, 14] },
			abusive: { linked: [74, 10], new: [64, 12], established: [60, 12], loyal: [58, 12] }
		},
		// Per-claim money, in whole dollars as the brief states them.
		cost: {
			check: Math.round(j('cost.check', 18, 1.5)),
			auth: Math.round(j('cost.auth', 30, 2)),
			heldOther: Math.round(j('cost.heldOther', 108, 6)),
			heldLoyal: Math.round(j('cost.heldLoyal', 290, 15))
		},
		catchRate: 0.9,
		chargebackRate: 0.14,
		chargebackFee: 40
	};
}
type Params = ReturnType<typeof params>;

function bandOf(v: number): Band {
	return v < 100 ? 'u100' : v < 250 ? 'u250' : v < GATE ? 'u500' : 'o500';
}

function pick<T>(items: readonly T[], weights: readonly number[], u: number): T {
	let acc = 0;
	for (let i = 0; i < items.length; i++) {
		acc += weights[i];
		if (u < acc) return items[i];
	}
	return items[items.length - 1];
}

function ordersOf(p: Params, period: Period, cat: Cat, photos: Photos): number {
	const total = p.orders0[cat] * (period === 'after' ? p.growth[cat] : 1);
	const few = p.fewShare[period][p.focus(cat) ? 'focus' : 'other'];
	return Math.round(total * (photos === 'few' ? few : 1 - few));
}

function generate(seed: number, p: Params): Claim[] {
	const claims: Claim[] = [];
	for (const period of PERIODS)
		for (const cat of CATS)
			for (const photos of PHOTOS) {
				const orders = ordersOf(p, period, cat, photos);
				const fi = p.focus(cat) ? 0 : 1;
				for (const seg of SEGS) {
					const abuseRate = p.abuseRate[seg][period][fi];
					const genuineRate = seg === 'linked' ? abuseRate * p.ringGenuine : p.genuineRate[photos][cat] * p.genuineSeg[seg];
					for (const abusive of [true, false]) {
						const k = `${period}|${cat}|${photos}|${seg}|${abusive ? 'a' : 'g'}`;
						const n = draw(seed, k, orders, abusive ? abuseRate : genuineRate);
						for (let i = 0; i < n; i++) {
							const ck = `${k}|${i}`;
							const median = p.valueMedian[abusive ? 'abusive' : 'genuine'][cat];
							const bunchP = abusive ? p.bunch[seg] * (p.focus(cat) ? 1 : 0.6) : 0;
							// Abusers price claims under the gate (claims at $500 or more are always
							// inspected): a priced-over claim lands in the band below it instead.
							// The new sellers' poorly photographed listings are mostly cheaper items.
							const cheap = !abusive && photos === 'few' ? 0.7 : 1;
							let value = Math.max(8, Math.round(cheap * median * Math.exp(0.7 * z(seed, ck + '|v'))));
							if (abusive && (value >= GATE || uniform(seed, ck + '|b', 0, 1) < bunchP)) value = Math.round(uniform(seed, ck + '|w', 250, 499.49));
							const tw = abusive ? (seg === 'linked' ? p.timingW.linked : p.timingW.abusive) : p.timingW.genuine[period];
							const [mu, sd] = p.score[abusive ? 'abusive' : 'genuine'][seg];
							claims.push({
								period,
								cat,
								photos,
								seg,
								abusive,
								value,
								band: bandOf(value),
								region: pick(REGIONS, p.regionW, uniform(seed, ck + '|r', 0, 1)),
								timing: pick(TIMING, tw, uniform(seed, ck + '|t', 0, 1)),
								score: Math.min(SCORE_MAX - 1, Math.max(0, Math.round(mu + sd * z(seed, ck + '|s'))))
							});
						}
					}
				}
			}
	return claims;
}

type Filter = Partial<Pick<Claim, 'period' | 'cat' | 'photos' | 'seg' | 'abusive' | 'band' | 'region' | 'timing'>>;
function count(claims: Claim[], f: Filter = {}): number {
	return select(claims, f).length;
}
function select(claims: Claim[], f: Filter = {}): Claim[] {
	const keys = Object.keys(f) as (keyof Filter)[];
	return claims.filter((c) => keys.every((k) => c[k] === f[k]));
}
const valueOf = (cs: Claim[]) => cs.reduce((a, c) => a + c.value, 0);

// ───────────────────────── The policy table ─────────────────────────

const TOGGLES = ['fasttrack', 'gate'] as const;
const COMPONENTS = ['stopped', 'checks', 'buyers', 'chargebacks'] as const;

interface Money {
	/** Saved per abusive claim held (the refund it would have paid × the catch rate). */
	saved: number;
	check: number;
	auth: number;
	/** Lost future margin per genuine buyer held (the stated cost less the chargeback part). */
	marginOther: number;
	marginLoyal: number;
	chargebackRate: number;
	chargebackFee: number;
}

/** Outcomes at one setting over the population (this month's claims under the gate). */
function outcome(pop: Claim[], m: Money, threshold: number, fasttrack: boolean, gate: boolean): PolicyOutcome {
	let tp = 0;
	let fp = 0;
	let fpLoyal = 0;
	let checks = 0;
	let auths = 0;
	let positives = 0;
	for (const c of pop) {
		if (c.abusive) positives++;
		// Fast-track refunds buyers of two years or more at once: never held, never inspected.
		if (fasttrack && c.seg === 'loyal') continue;
		const inspected = gate && c.value >= GATE_LOWERED;
		const held = inspected || c.score >= threshold;
		if (!held) continue;
		if (inspected) auths++;
		else checks++;
		if (c.abusive) tp++;
		else {
			fp++;
			if (c.seg === 'loyal') fpLoyal++;
		}
	}
	const fn = positives - tp;
	const tn = pop.length - positives - fp;
	const fpOther = fp - fpLoyal;
	const components = {
		stopped: { units: tp, money: tp * m.saved },
		checks: { units: checks + auths, money: -(checks * m.check + auths * m.auth) },
		buyers: { units: fp, money: -(fpOther * m.marginOther + fpLoyal * m.marginLoyal) },
		chargebacks: { units: Math.round(fp * m.chargebackRate), money: -fp * m.chargebackRate * m.chargebackFee }
	};
	const net = COMPONENTS.reduce((a, id) => a + components[id].money, 0);
	return {
		counts: { tp, fp, tn, fn },
		precision: tp + fp ? tp / (tp + fp) : 0,
		recall: positives ? tp / positives : 0,
		components,
		net
	};
}

function policyTable(pop: Claim[], m: Money): PolicyExport {
	const outcomes: PolicyOutcome[][] = [];
	for (let combo = 0; combo < 4; combo++)
		outcomes.push(STOPS.map((t) => outcome(pop, m, t, (combo & 1) !== 0, (combo & 2) !== 0)));
	return {
		stops: STOPS,
		stopFormat: 'int',
		moneyFormat: 'usdc',
		toggles: [...TOGGLES],
		outcomes,
		population: pop.length,
		current: { stop: STOPS.indexOf(CURRENT_THRESHOLD), toggles: { fasttrack: false, gate: false } }
	};
}

// ───────────────────────── Rule-out series (not roll-ups of the claims) ─────────────────────────

function carrierSeries(seed: number) {
	const SD = { damage: 0.015, onTime: 0.004, lost: 0.04, transit: 0.012 };
	const pair = (key: string, base: number, sd: number) => ({
		before: base * (1 + sd * z(seed, key + '|before')),
		after: base * (1 + sd * z(seed, key + '|after')),
		sd: base * sd
	});
	return {
		damage: pair('damage', 2.3, SD.damage),
		onTime: pair('onTime', 0.936, SD.onTime),
		lost: pair('lost', 0.0021, SD.lost),
		transit: pair('transit', 2.8, SD.transit)
	};
}

// ───────────────────────── Build ─────────────────────────

function build(seed: number): ModelBuild {
	const p = params(seed);
	const all = generate(seed, p);
	const B = { period: 'before' } as const;
	const A = { period: 'after' } as const;
	const orders = (period: Period, f: { cat?: Cat; photos?: Photos } = {}) =>
		CATS.filter((c) => !f.cat || c === f.cat).reduce(
			(a, cat) => a + PHOTOS.filter((ph) => !f.photos || ph === f.photos).reduce((b, ph) => b + ordersOf(p, period, cat, ph), 0),
			0
		);
	const cB = count(all, B);
	const cA = count(all, A);
	const oB = orders('before');
	const oA = orders('after');

	// ── cut: claims by category
	const catRow = (id: string, label: string, cat?: Cat): Row => {
		const ob = orders('before', { cat });
		const oa = orders('after', { cat });
		const cb = count(all, { ...B, ...(cat ? { cat } : {}) });
		const ca = count(all, { ...A, ...(cat ? { cat } : {}) });
		return { id, label, values: { ordersB: ob, ordersA: oa, claimsB: cb, claimsA: ca, rateB: cb / ob, rateA: ca / oa } };
	};
	const categoryCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'ordersB', label: 'Last month', group: 'Orders', format: 'int' },
			{ id: 'ordersA', label: 'This month', group: 'Orders', format: 'int' },
			{ id: 'claimsB', label: 'Last month', group: 'Claims', format: 'int' },
			{ id: 'claimsA', label: 'This month', group: 'Claims', format: 'int' },
			{ id: 'rateB', label: 'Last month', group: 'Claims per order', format: 'pct2', rate: { num: 'claimsB', den: 'ordersB' } },
			{ id: 'rateA', label: 'This month', group: 'Claims per order', format: 'pct2', rate: { num: 'claimsA', den: 'ordersA' } }
		],
		rows: [catRow('electronics', 'Electronics', 'electronics'), catRow('sneakers', 'Sneakers', 'sneakers'), catRow('other', 'Home, fashion and other', 'other')],
		total: catRow('total', 'All categories')
	};

	// ── cut: claims by account link and tenure
	const abusiveA = count(all, { ...A, abusive: true });
	const abusiveRefundA = valueOf(select(all, { ...A, abusive: true }));
	const linkRow = (id: string, label: string, seg?: Seg): Row => {
		const f = seg ? { seg } : {};
		const ca = count(all, { ...A, ...f });
		const ab = count(all, { ...A, ...f, abusive: true });
		const refund = valueOf(select(all, { ...A, ...f, abusive: true }));
		return {
			id,
			label,
			values: {
				claimsB: count(all, { ...B, ...f }),
				claimsA: ca,
				abusiveA: ab,
				abuseRate: ab / ca,
				abuseShare: seg ? ab / abusiveA : null,
				refundA: refund,
				refundShare: seg ? refund / abusiveRefundA : null
			}
		};
	};
	const linksCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'claimsB', label: 'Last month', group: 'Claims', format: 'int' },
			{ id: 'claimsA', label: 'This month', group: 'Claims', format: 'int' },
			{ id: 'abusiveA', label: 'This month', group: 'Abusive claims', format: 'int' },
			{ id: 'abuseRate', label: 'Share of the row’s claims', group: 'Abusive claims', format: 'pct1', rate: { num: 'abusiveA', den: 'claimsA' } },
			{ id: 'abuseShare', label: 'Share of all abusive', group: 'Abusive claims', format: 'pct1', share: true },
			{ id: 'refundA', label: 'This month', group: 'Refunds asked on abusive claims', format: 'usd0' },
			{ id: 'refundShare', label: 'Share', group: 'Refunds asked on abusive claims', format: 'pct1', share: true }
		],
		rows: [
			linkRow('linked', 'Linked to another claiming account', 'linked'),
			linkRow('new', 'New, under thirty days', 'new'),
			linkRow('established', 'Thirty days to two years', 'established'),
			linkRow('loyal', 'Two years or more', 'loyal')
		],
		total: linkRow('total', 'All buyers')
	};

	// ── cut: claims by listing photos
	const photoRow = (id: string, label: string, photos?: Photos): Row => {
		const f = photos ? { photos } : {};
		const ob = orders('before', f);
		const oa = orders('after', f);
		const cb = count(all, { ...B, ...f });
		const ca = count(all, { ...A, ...f });
		const ga = count(all, { ...A, ...f, abusive: false });
		return { id, label, values: { ordersB: ob, ordersA: oa, claimsB: cb, claimsA: ca, genuineA: ga, rateB: cb / ob, rateA: ca / oa, genuineShare: ga / ca } };
	};
	const listingsCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'ordersB', label: 'Last month', group: 'Orders', format: 'int' },
			{ id: 'ordersA', label: 'This month', group: 'Orders', format: 'int' },
			{ id: 'claimsB', label: 'Last month', group: 'Claims', format: 'int' },
			{ id: 'claimsA', label: 'This month', group: 'Claims', format: 'int' },
			{ id: 'genuineA', label: 'Genuine, this month', group: 'Claims', format: 'int' },
			{ id: 'rateB', label: 'Last month', group: 'Rates', format: 'pct2', rate: { num: 'claimsB', den: 'ordersB' } },
			{ id: 'rateA', label: 'This month', group: 'Rates', format: 'pct2', rate: { num: 'claimsA', den: 'ordersA' } },
			{ id: 'genuineShare', label: 'Genuine share, this month', group: 'Rates', format: 'pct1', rate: { num: 'genuineA', den: 'claimsA' } }
		],
		rows: [photoRow('few', 'Fewer than three photos', 'few'), photoRow('many', 'Three photos or more', 'many')],
		total: photoRow('total', 'All listings')
	};

	// ── cut: time from delivery scan to claim
	const TIMING_LABEL: Record<Timing, string> = { '15m': 'Within fifteen minutes', '24h': 'Fifteen minutes to a day', '7d': 'One to seven days', later: 'Later' };
	const timingCut: BarsData = {
		view: 'bars',
		measure: 'Share of claims',
		format: 'pct1',
		categories: TIMING.map((t) => ({
			id: t,
			label: TIMING_LABEL[t],
			before: count(all, { ...B, timing: t }) / cB,
			after: count(all, { ...A, timing: t }) / cA,
			nBefore: count(all, { ...B, timing: t }),
			nAfter: count(all, { ...A, timing: t })
		}))
	};

	// ── cut: claims by value band
	const BAND_LABEL: Record<Band, string> = { u100: 'Under $100', u250: '$100 to $249', u500: '$250 to $499', o500: '$500 and over' };
	const valueCut: BarsData = {
		view: 'bars',
		measure: 'Claims',
		format: 'int',
		categories: BANDS.map((b) => ({ id: b, label: BAND_LABEL[b], before: count(all, { ...B, band: b }), after: count(all, { ...A, band: b }) }))
	};

	// ── cut: parcel damage and delivery (rule-out)
	const S = carrierSeries(seed);
	const carrierCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'damage', label: 'Parcels scanned as damaged, per thousand', format: 'idx1', before: S.damage.before, after: S.damage.after },
			{ id: 'onTime', label: 'Delivered on the promised day', format: 'pct1', before: S.onTime.before, after: S.onTime.after },
			{ id: 'lost', label: 'Parcels lost in transit', format: 'pct2', before: S.lost.before, after: S.lost.after },
			{ id: 'transit', label: 'Average days in transit', format: 'idx1', before: S.transit.before, after: S.transit.after }
		]
	};

	// ── cut: claim rate by region (rule-out)
	const REGION_LABEL: Record<Region, string> = { north: 'North', south: 'South', east: 'East', west: 'West' };
	const regionOrders = (period: Period, i: number) => Math.round((period === 'before' ? oB : oA) * p.regionW[i]);
	const regionCut: BarsData = {
		view: 'bars',
		measure: 'Claims per order',
		format: 'pct2',
		categories: REGIONS.map((r, i) => ({
			id: r,
			label: REGION_LABEL[r],
			before: count(all, { ...B, region: r }) / regionOrders('before', i),
			after: count(all, { ...A, region: r }) / regionOrders('after', i),
			nBefore: regionOrders('before', i),
			nAfter: regionOrders('after', i)
		}))
	};

	// ── the policy (simulator): this month's claims under the gate
	const pop = select(all, A).filter((c) => c.value < GATE);
	const popAbusive = pop.filter((c) => c.abusive);
	const saved = Math.round((p.catchRate * valueOf(popAbusive)) / popAbusive.length);
	const cbPart = p.chargebackRate * p.chargebackFee;
	const money: Money = {
		saved,
		check: p.cost.check,
		auth: p.cost.auth,
		marginOther: p.cost.heldOther - cbPart,
		marginLoyal: p.cost.heldLoyal - cbPart,
		chargebackRate: p.chargebackRate,
		chargebackFee: p.chargebackFee
	};
	const policy = policyTable(pop, money);
	const net = (combo: number, stop: number) => policy.outcomes[combo][stop].net;
	const bestOf = (combo: number) => policy.outcomes[combo].reduce((b, o, i) => (o.net > policy.outcomes[combo][b].net ? i : b), 0);
	const FT = 1;
	const GT = 2;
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
	const bestOff = bestOf(0);
	// Break-even precision for a held claim from a buyer under two years (fast-track on).
	const breakEven = (p.cost.heldOther + p.cost.check) / (saved + p.cost.heldOther);
	const breakEvenLoyal = (p.cost.heldLoyal + p.cost.check) / (saved + p.cost.heldLoyal);
	const marginal = (combo: number, lo: number, hi: number) => {
		const a = policy.outcomes[combo][lo].counts;
		const b = policy.outcomes[combo][hi].counts;
		const dFlag = a.tp + a.fp - b.tp - b.fp;
		return dFlag ? (a.tp - b.tp) / dFlag : NaN;
	};
	const bo = policy.outcomes[best.combo][best.stop];
	const co = policy.outcomes[0][cur];
	const lowest = policy.outcomes[GT][0];

	// ── facts
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const band = (x: { sd: number }) => 4 * Math.SQRT2 * x.sd;
	const rowOf = (t: TableData, id: string) => (t.total?.id === id ? t.total : t.rows.find((r) => r.id === id)!).values;
	const extraFromOrders = CATS.reduce((a, cat) => a + (orders('after', { cat }) - orders('before', { cat })) * (count(all, { ...B, cat }) / orders('before', { cat })), 0);
	const few = rowOf(listingsCut, 'few');
	const many = rowOf(listingsCut, 'many');
	const linked = rowOf(linksCut, 'linked');
	const loyal = rowOf(linksCut, 'loyal');
	const facts: Record<string, Fact> = {
		'claims.before': F(cB, 'int'),
		'claims.after': F(cA, 'int'),
		'claims.growth': F(cA / cB - 1, 'rel1'),
		'claims.extra': F(cA - cB, 'int'),
		'rate.before': F(cB / oB, 'pct2'),
		'rate.after': F(cA / oA, 'pct2'),
		'rate.changeBps': F((cA / oA - cB / oB) * 10_000, 'bps'),
		'orders.before': F(oB, 'int'),
		'orders.after': F(oA, 'int'),
		'orders.growth': F(oA / oB - 1, 'rel1'),
		'value.before': F(valueOf(select(all, B)), 'usdc'),
		'value.after': F(valueOf(select(all, A)), 'usdc'),
		'value.growth': F(valueOf(select(all, A)) / valueOf(select(all, B)) - 1, 'rel1'),
		'rise.fromOrders': F(extraFromOrders, 'int'),
		'rise.fromRate': F(cA - cB - extraFromOrders, 'int'),
		'rise.fromOrdersShare': F(extraFromOrders / (cA - cB), 'pct1'),
		'linked.claimShare': F((linked.claimsA as number) / cA, 'pct1'),
		'linked.abuseRate': F(linked.abuseRate as number, 'pct1'),
		'linked.abuseShare': F(linked.abuseShare as number, 'pct1'),
		'linked.refundShare': F(linked.refundShare as number, 'pct1'),
		'loyal.abuseRate': F(loyal.abuseRate as number, 'pct1'),
		'loyal.claimShare': F((loyal.claimsA as number) / cA, 'pct1'),
		'abuse.after': F(abusiveA, 'int'),
		'abuse.share': F(abusiveA / cA, 'pct1'),
		'few.rateA': F(few.rateA as number, 'pct2'),
		'many.rateA': F(many.rateA as number, 'pct2'),
		'few.genuineShare': F(few.genuineShare as number, 'pct1'),
		'few.claimsGrowth': F((few.claimsA as number) / (few.claimsB as number) - 1, 'rel1'),
		'few.ordersShareBefore': F(orders('before', { photos: 'few' }) / oB, 'pct1'),
		'few.ordersShareAfter': F(orders('after', { photos: 'few' }) / oA, 'pct1'),
		'gate.current': F(GATE, 'usd0'),
		'gate.lowered': F(GATE_LOWERED, 'usd0'),
		'score.max': F(SCORE_MAX, 'int'),
		'cost.check': F(p.cost.check, 'usd0'),
		// The widest move between two ordinary months: the same band the flat signal tests against.
		'noise.damage': F(`${band(S.damage).toFixed(1)} per thousand`, 'text'),
		'noise.onTime': F(`${(100 * band(S.onTime)).toFixed(1)} points`, 'text'),
		'noise.lost': F(`${(100 * band(S.lost)).toFixed(2)} points`, 'text'),
		'noise.transit': F(`${band(S.transit).toFixed(1)} days`, 'text'),
		'cost.auth': F(p.cost.auth, 'usd0'),
		'cost.heldOther': F(p.cost.heldOther, 'usd0'),
		'cost.heldLoyal': F(p.cost.heldLoyal, 'usd0'),
		'value.caught': F(saved, 'usd0'),
		'policy.population': F(pop.length, 'int'),
		'policy.currentThreshold': F(CURRENT_THRESHOLD, 'int'),
		'policy.currentNet': F(curNet, 'usdc'),
		'policy.currentHeld': F(co.counts.tp + co.counts.fp, 'int'),
		'policy.currentPrecision': F(co.precision, 'pct1'),
		'policy.currentRecall': F(co.recall, 'pct1'),
		'policy.bestThreshold': F(STOPS[best.stop], 'int'),
		'policy.bestNet': F(bestNet, 'usdc'),
		'policy.gain': F(span, 'usdc'),
		'policy.bestHeld': F(bo.counts.tp + bo.counts.fp, 'int'),
		'policy.bestPrecision': F(bo.precision, 'pct1'),
		'policy.bestRecall': F(bo.recall, 'pct1'),
		'policy.bestLoyalHeldAvoided': F(policy.outcomes[0][best.stop].counts.fp - bo.counts.fp, 'int'),
		'policy.noFastTrackThreshold': F(STOPS[bestOff], 'int'),
		'policy.fastTrackGain': F(bestNet - net(0, bestOff), 'usdc'),
		'policy.gateCostAtBest': F(net(best.combo, best.stop) - net(best.combo | GT, best.stop), 'usdc'),
		'policy.lowestThreshold': F(STOPS[0], 'int'),
		'policy.lowestNet': F(lowest.net, 'usdc'),
		'policy.lowestStopped': F(lowest.counts.tp, 'int'),
		'policy.bestStopped': F(bo.counts.tp, 'int'),
		'policy.marginBelow': F(marginal(best.combo, best.stop - 1, best.stop), 'pct1'),
		'breakEven.pct': F(100 * breakEven, 'idx1'),
		'breakEven.loyalPct': F(100 * breakEvenLoyal, 'idx1')
	};

	// ── signals (the evidence claims, checked)
	const up = (xb: number, nb: number, xa: number, na: number) => isDown(xa, na, xb, nb);
	const catUp = (cat: Cat) => up(count(all, { ...B, cat }), orders('before', { cat }), count(all, { ...A, cat }), orders('after', { cat }));
	const catFlat = (cat: Cat) => isFlat(count(all, { ...B, cat }), orders('before', { cat }), count(all, { ...A, cat }), orders('after', { cat }));
	const rateA = (seg: Seg) => count(all, { ...A, seg, abusive: true }) / count(all, { ...A, seg });
	const bandGrowth = (b: Band) => count(all, { ...A, band: b }) / count(all, { ...B, band: b }) - 1;
	const pairFlat = (x: { before: number; after: number; sd: number }) => Math.abs(x.after - x.before) <= band(x);
	const overall = Math.log(cA / oA / (cB / oB));
	const regionEven = REGIONS.every((r, i) => {
		const xb = count(all, { ...B, region: r });
		const xa = count(all, { ...A, region: r });
		const lr = Math.log(xa / regionOrders('after', i) / (xb / regionOrders('before', i)));
		return Math.abs(lr - overall) <= 4 * Math.sqrt(1 / xa + 1 / xb);
	});
	const share15 = (per: Period) => count(all, { period: per, timing: '15m' }) / count(all, { period: per });
	const signals: Record<string, boolean> = {
		focusRateUp: catUp('electronics') && catUp('sneakers'),
		riseInFocus: catUp('electronics') && catUp('sneakers') && catFlat('other'),
		linkedAbuseHigh: rateA('linked') >= 0.75 && SEGS.every((s) => s === 'linked' || rateA('linked') >= 2 * rateA(s)),
		linkedShareOfAbuse: (linked.abuseShare as number) >= 0.35 && (linked.claimsA as number) / cA <= 0.15,
		loyalAbuseLow: rateA('loyal') <= 0.04,
		fewPhotoRateHigh: (few.rateA as number) >= 2 * (many.rateA as number),
		fewPhotoClaimsUp: (few.claimsA as number) >= 1.4 * (few.claimsB as number) && (few.genuineShare as number) >= 0.85,
		fastClaimsUp: share15('after') - share15('before') >= 0.05,
		// Just under the gate against the bands below it (the $500+ band is small and noisy).
		bunchUnderGate: bandGrowth('u500') >= 0.3 && bandGrowth('u500') >= 1.5 * Math.max(bandGrowth('u100'), bandGrowth('u250')),
		carrierFlat: pairFlat(S.damage) && pairFlat(S.onTime) && pairFlat(S.lost) && pairFlat(S.transit),
		regionsEven: regionEven
	};

	// ── identity checks (CONTENT.md §6, plus the story's claims about the simulator)
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number, tol = 1e-9) => checks.push({ name, ok: Math.abs(a - b) <= tol, detail: `${a} vs ${b}` });
	eq('category table total claims = KPI', categoryCut.total!.values.claimsA as number, cA);
	eq('category table total orders = KPI', categoryCut.total!.values.ordersA as number, oA);
	eq('links table total claims = KPI', linksCut.total!.values.claimsA as number, cA);
	eq('listings table total claims = KPI', listingsCut.total!.values.claimsB as number, cB);
	eq('value bands sum to the KPI (this month)', valueCut.categories.reduce((a, c) => a + c.after, 0), cA);
	eq('value bands sum to the KPI (last month)', valueCut.categories.reduce((a, c) => a + c.before, 0), cB);
	eq('timing shares sum to 1', timingCut.categories.reduce((a, c) => a + c.after, 0), 1, 1e-12);
	eq('timing counts sum to the KPI', timingCut.categories.reduce((a, c) => a + (c.nAfter ?? 0), 0), cA);
	eq('policy population = this month’s claims under the gate', pop.length, cA - count(all, { ...A, band: 'o500' }));
	eq('rise from orders + rise from rate = the rise', (facts['rise.fromOrders'].value as number) + (facts['rise.fromRate'].value as number), cA - cB);
	const se = seDiff(cB / oB, oB, cA / oA, oA);
	checks.push({ name: 'headline change in claim rate ≥ 3 × noise', ok: cA / oA - cB / oB >= 3 * se, detail: `${((cA / oA - cB / oB) / se).toFixed(1)} se` });
	checks.push({ name: 'the optimum is fast-track on, gate unchanged', ok: best.combo === FT, detail: `combo ${best.combo}` });
	// The money is counts × the brief's per-claim values, so the optimum sits where the marginal
	// held claim's precision crosses the break-even the why-question asks for.
	const mBelow = marginal(FT, best.stop - 1, best.stop);
	const mAbove = marginal(FT, best.stop, best.stop + 1);
	checks.push({
		name: 'at the optimum, claims added by one stop lower are below break-even; claims one stop higher are above it',
		ok: !(mBelow > breakEven) && !(mAbove < breakEven),
		detail: `${mBelow.toFixed(3)} < ${breakEven.toFixed(3)} < ${mAbove.toFixed(3)}`
	});
	checks.push({ name: 'fast-track lowers the best threshold', ok: STOPS[bestOf(FT)] < STOPS[bestOff] });
	checks.push({ name: 'lowering the gate loses money at the optimum', ok: net(best.combo | GT, best.stop) < bestNet });
	checks.push({ name: 'holding at the lowest threshold with the gate lowered earns no credit (regret ≥ 50%)', ok: regret(lowest.net) >= 0.5, detail: regret(lowest.net).toFixed(2) });
	checks.push({ name: 'the lowest threshold stops the most abuse', ok: lowest.counts.tp > bo.counts.tp });

	// ── numeric questions: working from displayed figures, and the named wrong methods
	const shown = (name: string) => round(facts[name].value as number, facts[name].format);
	const brief = { F: shown('cost.heldOther'), FL: shown('cost.heldLoyal'), c: shown('cost.check'), S: shown('value.caught') };
	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: (d) =>
				CATS.reduce((a, cat) => a + (d.cell('category', cat, 'ordersA') - d.cell('category', cat, 'ordersB')) * d.cell('category', cat, 'rateB'), 0),
			wrong: {
				'whole-rise': (d) => d.cell('category', 'total', 'claimsA') - d.cell('category', 'total', 'claimsB'),
				'new-rates': (d) =>
					CATS.reduce((a, cat) => a + (d.cell('category', cat, 'ordersA') - d.cell('category', cat, 'ordersB')) * d.cell('category', cat, 'rateA'), 0),
				blended: (d) => (d.cell('category', 'total', 'ordersA') - d.cell('category', 'total', 'ordersB')) * d.cell('category', 'total', 'rateB')
			}
		},
		q4: {
			fromDisplay: () => (100 * (brief.F + brief.c)) / (brief.S + brief.F),
			wrong: {
				'no-check-cost': () => (100 * brief.F) / (brief.S + brief.F),
				odds: () => (100 * (brief.F + brief.c)) / brief.S,
				'loyal-cost': () => (100 * (brief.FL + brief.c)) / (brief.S + brief.FL)
			}
		}
	};

	const usd = (x: number) => display(x, 'usdc');
	const report = [
		`population ${pop.length} claims under the gate, ${popAbusive.length} abusive; saved per held abusive claim $${saved}`,
		`optimum: threshold ${STOPS[best.stop]}, combo ${best.combo} (fast-track ${best.combo & FT ? 'on' : 'off'}, gate ${best.combo & GT ? 'lowered' : 'kept'}), net ${usd(bestNet)}; current ${CURRENT_THRESHOLD} net ${usd(curNet)}`,
		`best per combo: ${[0, 1, 2, 3].map((c) => `${c}: ${STOPS[bestOf(c)]} ${usd(net(c, bestOf(c)))}`).join(' · ')}`,
		`break-even ${(100 * breakEven).toFixed(1)}% (loyal ${(100 * breakEvenLoyal).toFixed(1)}%); marginal precision below/above the optimum ${(100 * mBelow).toFixed(1)}% / ${(100 * mAbove).toFixed(1)}%`,
		`regret: lowest threshold + gate ${(100 * regret(lowest.net)).toFixed(0)}%; best stop without fast-track ${(100 * regret(net(0, bestOff))).toFixed(0)}%`
	];

	return {
		cuts: { category: categoryCut, links: linksCut, listings: listingsCut, timing: timingCut, value: valueCut, carrier: carrierCut, region: regionCut },
		facts,
		signals,
		methods,
		checks,
		cells: all.map((c) => ({ ...c, abusive: c.abusive ? 1 : 0 })),
		report,
		policy: { q3: policy }
	};
}

const model: CaseModel = { build };
export default model;
