// Case 0001: checkout conversion slipped while orders grew (RCA, e-commerce).
//
// Story: two injected effects on an otherwise steady week.
//   campaign    an Android push campaign lifts Android checkout sessions. Campaign shoppers
//               behave exactly like other Android shoppers (so "low intent" is false), but
//               Android converts lowest, so the blended rate falls: a mix shift.
//   regression  an Android build released on Thursday makes 3-D Secure challenges time out far
//               more often. Challenges are mandatory over $150 and common for new buyers (no
//               saved card), so the loss concentrates there: a real rate drop.
// Everything below is a roll-up of one cell table; attribution is "world with vs without".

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
	type FunnelData,
	type ModelBuild,
	type ModelCheck,
	type Row,
	type TableData,
	type TilesData,
	type TrendData
} from '../../src/lib/case-kit/index.ts';

const PLATFORMS = ['desktop', 'ios', 'android'] as const;
const BUYERS = ['new', 'repeat'] as const;
const TIERS = ['under-50', '50-150', 'over-150'] as const;
const PERIODS = ['before', 'after'] as const;
type Platform = (typeof PLATFORMS)[number];
type Buyer = (typeof BUYERS)[number];
type Tier = (typeof TIERS)[number];
type Period = (typeof PERIODS)[number];
type Build = 'web' | 'ios-app' | 'android-old' | 'android-new';

interface World {
	campaign: boolean;
	regression: boolean;
	/** Action: send Android-new payments over $150 to web checkout (handoff loses some). */
	route?: boolean;
}

interface Cell {
	period: Period;
	platform: Platform;
	build: Build;
	buyer: Buyer;
	tier: Tier;
	sessions: number;
	address: number;
	submitted: number;
	challenged: number;
	timeouts: number;
	declined: number;
	authorised: number;
	orders: number;
	gmv: number;
}

const MEASURES = ['sessions', 'address', 'submitted', 'challenged', 'timeouts', 'declined', 'authorised', 'orders', 'gmv'] as const;
type Measure = (typeof MEASURES)[number];

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const share0Raw = { desktop: j('share.desktop', 0.38, 0.015), ios: j('share.ios', 0.28, 0.015), android: j('share.android', 0.34, 0.015) };
	const s = share0Raw.desktop + share0Raw.ios + share0Raw.android;
	return {
		sessions0: Math.round(j('sessions0', 824_000, 24_000)),
		share0: { desktop: share0Raw.desktop / s, ios: share0Raw.ios / s, android: share0Raw.android / s },
		growth: { desktop: j('growth.desktop', 1.012, 0.006), ios: j('growth.ios', 1.035, 0.006), android: j('growth.android', 1.02, 0.006) },
		campaignLift: j('campaignLift', 1.5, 0.03),
		adoption: j('adoption', 0.58, 0.04), // share of this week's Android sessions on the new build
		newShare: { desktop: j('new.desktop', 0.3, 0.02), ios: j('new.ios', 0.28, 0.02), android: j('new.android', 0.34, 0.02) },
		tierMix: { 'under-50': 0.42, '50-150': 0.36, 'over-150': 0.22 },
		address: { desktop: 0.58, ios: 0.52, android: 0.45 },
		submit: { desktop: 0.36, ios: 0.3, android: 0.255 },
		buyerAdj: { new: { address: 0.9, submit: 0.88 }, repeat: { address: 1.05, submit: 1.06 } },
		tierAdj: { 'under-50': { address: 1.04, submit: 1.0 }, '50-150': { address: 1.0, submit: 1.0 }, 'over-150': { address: 0.92, submit: 0.95 } },
		challenge: { new: j('challenge.new', 0.6, 0.03), repeat: j('challenge.repeat', 0.08, 0.01) },
		timeoutBase: 0.021,
		timeoutRegressed: j('timeoutRegressed', 0.38, 0.02),
		decline: 0.075,
		confirm: 0.985,
		aov: { 'under-50': j('aov.u50', 31, 1.5), '50-150': j('aov.mid', 86, 3), 'over-150': j('aov.o150', 242, 8) },
		handoffLoss: 0.06,
		releaseDay: 'Thursday'
	};
}
type Params = ReturnType<typeof params>;

function builds(platform: Platform, period: Period): Build[] {
	if (platform === 'desktop') return ['web'];
	if (platform === 'ios') return ['ios-app'];
	return period === 'before' ? ['android-old'] : ['android-old', 'android-new'];
}

function generate(seed: number, p: Params, w: World): Cell[] {
	const cells: Cell[] = [];
	for (const period of PERIODS) {
		for (const platform of PLATFORMS) {
			let total = p.sessions0 * p.share0[platform];
			if (period === 'after') {
				total *= p.growth[platform];
				if (platform === 'android' && w.campaign) total *= p.campaignLift;
			}
			for (const build of builds(platform, period)) {
				const buildShare = build === 'android-new' ? p.adoption : build === 'android-old' && period === 'after' ? 1 - p.adoption : 1;
				for (const buyer of BUYERS) {
					const buyerShare = buyer === 'new' ? p.newShare[platform] : 1 - p.newShare[platform];
					for (const tier of TIERS) {
						const k = `${period}|${build}|${buyer}|${tier}`;
						const sessions = Math.round(total * buildShare * buyerShare * p.tierMix[tier]);
						const address = draw(seed, k + '|address', sessions, p.address[platform] * p.buyerAdj[buyer].address * p.tierAdj[tier].address);
						let submitted = draw(seed, k + '|submit', address, p.submit[platform] * p.buyerAdj[buyer].submit * p.tierAdj[tier].submit);
						const routed = !!w.route && period === 'after' && build === 'android-new' && tier === 'over-150';
						if (routed) submitted -= draw(seed, k + '|handoff', submitted, p.handoffLoss);
						const challenged = draw(seed, k + '|challenge', submitted, tier === 'over-150' ? 1 : p.challenge[buyer]);
						const regressed = w.regression && build === 'android-new' && !routed;
						const timeouts = draw(seed, k + '|timeout', challenged, regressed ? p.timeoutRegressed : p.timeoutBase);
						const declined = draw(seed, k + '|decline', submitted - timeouts, p.decline);
						const authorised = submitted - timeouts - declined;
						const orders = draw(seed, k + '|confirm', authorised, p.confirm);
						const gmv = Math.round(orders * p.aov[tier] * (1 + 0.01 * z(seed, k + '|aov')));
						cells.push({ period, platform, build, buyer, tier, sessions, address, submitted, challenged, timeouts, declined, authorised, orders, gmv });
					}
				}
			}
		}
	}
	return cells;
}

type Filter = Partial<Pick<Cell, 'period' | 'platform' | 'build' | 'buyer' | 'tier'>>;
function sum(cells: Cell[], m: Measure, f: Filter = {}): number {
	let t = 0;
	for (const c of cells) {
		if (f.period && c.period !== f.period) continue;
		if (f.platform && c.platform !== f.platform) continue;
		if (f.build && c.build !== f.build) continue;
		if (f.buyer && c.buyer !== f.buyer) continue;
		if (f.tier && c.tier !== f.tier) continue;
		t += c[m];
	}
	return t;
}
const cvr = (cells: Cell[], f: Filter = {}) => sum(cells, 'orders', f) / sum(cells, 'sessions', f);

// Non-roll-up series for the rule-out cuts: flat by construction, with stated noise.
function series(seed: number) {
	const SD = { inStock: 0.004, onTime: 0.005, promiseDays: 0.02, sellers: 0.006, demand: 0.02 };
	const flatPair = (key: string, base: number, sd: number) => ({
		before: base * (1 + sd * z(seed, key + '|before')),
		after: base * (1 + sd * z(seed, key + '|after')),
		sd: base * sd
	});
	const weekday = [0.97, 0.98, 1.0, 1.01, 1.04, 1.03, 0.97];
	const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
	const demand = PERIODS.flatMap((period) =>
		days.map((d, i) => ({ x: d, period, value: 100 * weekday[i] * (1 + SD.demand * z(seed, `demand|${period}|${i}`)) }))
	);
	const promos = PERIODS.flatMap((period) =>
		days.map((d, i) => ({ x: d, period, value: Math.round(3 + 1.2 * z(seed, `promos|${period}|${i}`)) }))
	);
	return {
		SD,
		inStock: flatPair('inStock', 0.962, SD.inStock),
		onTime: flatPair('onTime', 0.931, SD.onTime),
		promiseDays: flatPair('promiseDays', 3.4, SD.promiseDays),
		sellers: flatPair('sellers', 18_400, SD.sellers),
		demand,
		promos
	};
}

function build(seed: number): ModelBuild {
	const p = params(seed);
	const all = generate(seed, p, { campaign: true, regression: true });
	const none = generate(seed, p, { campaign: false, regression: false });
	const onlyCampaign = generate(seed, p, { campaign: true, regression: false });
	const onlyRegression = generate(seed, p, { campaign: false, regression: true });
	const routed = generate(seed, p, { campaign: true, regression: true, route: true });
	const S = series(seed);
	const B = { period: 'before' } as const;
	const A = { period: 'after' } as const;
	const ordersAfter = (cells: Cell[]) => sum(cells, 'orders', A);
	const gmvAfter = (cells: Cell[]) => sum(cells, 'gmv', A);

	// ── decomposition by platform
	const dec = decompose(
		PLATFORMS.map((pl) => ({
			id: pl,
			before: { n: sum(all, 'sessions', { ...B, platform: pl }), x: sum(all, 'orders', { ...B, platform: pl }) },
			after: { n: sum(all, 'sessions', { ...A, platform: pl }), x: sum(all, 'orders', { ...A, platform: pl }) }
		}))
	);

	// ── cut: platform
	const platformRow = (id: string, label: string, f: Filter): Row => {
		const sb = sum(all, 'sessions', { ...B, ...f });
		const sa = sum(all, 'sessions', { ...A, ...f });
		const ob = sum(all, 'orders', { ...B, ...f });
		const oa = sum(all, 'orders', { ...A, ...f });
		return {
			id,
			label,
			values: {
				sessionsB: sb,
				sessionsA: sa,
				shareB: f.platform ? sb / sum(all, 'sessions', B) : null,
				shareA: f.platform ? sa / sum(all, 'sessions', A) : null,
				ordersB: ob,
				ordersA: oa,
				cvrB: ob / sb,
				cvrA: oa / sa,
				change: (oa / sa - ob / sb) * 10_000
			}
		};
	};
	const platformCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'sessionsB', label: 'Last week', group: 'Checkout sessions', format: 'int' },
			{ id: 'sessionsA', label: 'This week', group: 'Checkout sessions', format: 'int' },
			{ id: 'shareB', label: 'Share, last week', group: 'Checkout sessions', format: 'pct1', share: true },
			{ id: 'shareA', label: 'Share, this week', group: 'Checkout sessions', format: 'pct1', share: true },
			{ id: 'ordersB', label: 'Last week', group: 'Orders', format: 'int' },
			{ id: 'ordersA', label: 'This week', group: 'Orders', format: 'int' },
			{ id: 'cvrB', label: 'Last week', group: 'Conversion', format: 'pct2', rate: { num: 'ordersB', den: 'sessionsB' } },
			{ id: 'cvrA', label: 'This week', group: 'Conversion', format: 'pct2', rate: { num: 'ordersA', den: 'sessionsA' } },
			{ id: 'change', label: 'Change', group: 'Conversion', format: 'bps' }
		],
		rows: [
			platformRow('desktop', 'Desktop web', { platform: 'desktop' }),
			platformRow('ios', 'iOS app', { platform: 'ios' }),
			platformRow('android', 'Android app', { platform: 'android' })
		],
		total: platformRow('total', 'All platforms', {})
	};

	// ── cut: funnel by platform
	const STEPS = [
		['sessions', 'Checkout started'],
		['address', 'Address and delivery done'],
		['submitted', 'Payment submitted'],
		['authorised', 'Payment authorised'],
		['orders', 'Order confirmed']
	] as const;
	const funnelSeg = (id: string, label: string, f: Filter) => ({
		id,
		label,
		steps: STEPS.map(([m, l]) => ({ id: m, label: l, before: sum(all, m, { ...B, ...f }), after: sum(all, m, { ...A, ...f }) }))
	});
	const funnelCut: FunnelData = {
		view: 'funnel',
		segments: [
			funnelSeg('all', 'All platforms', {}),
			funnelSeg('desktop', 'Desktop web', { platform: 'desktop' }),
			funnelSeg('ios', 'iOS app', { platform: 'ios' }),
			funnelSeg('android', 'Android app', { platform: 'android' })
		]
	};

	// ── cut: gateway logs by client build
	const gwRow = (id: string, label: string, f: Filter): Row => {
		const v = (m: Measure, per: Period) => {
			const fb = { ...f, period: per };
			const n = sum(all, 'sessions', fb);
			return n === 0 ? null : sum(all, m, fb);
		};
		const ratio = (a: number | null, b: number | null) => (a == null || b == null ? null : a / b);
		return {
			id,
			label,
			values: {
				submittedB: v('submitted', 'before'),
				submittedA: v('submitted', 'after'),
				challengedB: v('challenged', 'before'),
				challengedA: v('challenged', 'after'),
				timeoutsB: v('timeouts', 'before'),
				timeoutsA: v('timeouts', 'after'),
				rateB: ratio(v('timeouts', 'before'), v('challenged', 'before')),
				rateA: ratio(v('timeouts', 'after'), v('challenged', 'after'))
			}
		};
	};
	const gatewayCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'submittedB', label: 'Last week', group: 'Payments submitted', format: 'int' },
			{ id: 'submittedA', label: 'This week', group: 'Payments submitted', format: 'int' },
			{ id: 'challengedB', label: 'Challenged, last week', group: '3-D Secure', format: 'int' },
			{ id: 'challengedA', label: 'Challenged, this week', group: '3-D Secure', format: 'int' },
			{ id: 'timeoutsB', label: 'Timed out, last week', group: '3-D Secure', format: 'int' },
			{ id: 'timeoutsA', label: 'Timed out, this week', group: '3-D Secure', format: 'int' },
			{ id: 'rateB', label: 'Last week', group: 'Timeout rate', format: 'pct1', rate: { num: 'timeoutsB', den: 'challengedB' } },
			{ id: 'rateA', label: 'This week', group: 'Timeout rate', format: 'pct1', rate: { num: 'timeoutsA', den: 'challengedA' } }
		],
		rows: [
			gwRow('web', 'Web checkout', { build: 'web' }),
			gwRow('ios-app', 'iOS app 8.3', { build: 'ios-app' }),
			gwRow('android-old', 'Android app 6.41', { build: 'android-old' }),
			gwRow('android-new', 'Android app 6.42', { build: 'android-new' })
		],
		total: gwRow('total', 'All clients', {})
	};

	// ── cuts: buyer type, order-value tier
	const bars = (measure: string, cats: { id: string; label: string; f: Filter }[]): BarsData => ({
		view: 'bars',
		measure,
		format: 'pct2',
		categories: cats.map(({ id, label, f }) => ({
			id,
			label,
			before: cvr(all, { ...B, ...f }),
			after: cvr(all, { ...A, ...f }),
			nBefore: sum(all, 'sessions', { ...B, ...f }),
			nAfter: sum(all, 'sessions', { ...A, ...f })
		}))
	});
	const buyersCut = bars('Checkout conversion', [
		{ id: 'new', label: 'New and returning-after-a-year buyers', f: { buyer: 'new' } },
		{ id: 'repeat', label: 'Repeat buyers', f: { buyer: 'repeat' } }
	]);
	const tiersCut = bars('Checkout conversion', [
		{ id: 'under-50', label: 'Basket under $50', f: { tier: 'under-50' } },
		{ id: '50-150', label: 'Basket $50 to $150', f: { tier: '50-150' } },
		{ id: 'over-150', label: 'Basket over $150', f: { tier: 'over-150' } }
	]);

	// ── rule-out cuts
	const supplyCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'inStock', label: 'Viewed listings in stock', format: 'pct1', before: S.inStock.before, after: S.inStock.after },
			{ id: 'onTime', label: 'Orders dispatched on the promised day', format: 'pct1', before: S.onTime.before, after: S.onTime.after },
			{ id: 'promiseDays', label: 'Average promised delivery, days', format: 'idx1', before: S.promiseDays.before, after: S.promiseDays.after },
			{ id: 'sellers', label: 'Sellers with live listings', format: 'int', before: S.sellers.before, after: S.sellers.after }
		]
	};
	const demandCut: TrendData = {
		view: 'trend',
		format: 'idx1',
		series: [
			{ id: 'demand', label: 'Category demand index (searches, last year = 100)', points: S.demand },
			{ id: 'promos', label: 'Competitor promotions live', points: S.promos }
		]
	};

	// ── world-diffs
	const lostToRegression = ordersAfter(onlyCampaign) - ordersAfter(all);
	const gmvLostToRegression = gmvAfter(onlyCampaign) - gmvAfter(all);
	const campaignOrders = ordersAfter(all) - ordersAfter(onlyRegression);
	const campaignGmv = gmvAfter(all) - gmvAfter(onlyRegression);
	const routeGain = ordersAfter(routed) - ordersAfter(all);
	const lostHigh = sum(onlyCampaign, 'orders', { ...A, tier: 'over-150' }) - sum(all, 'orders', { ...A, tier: 'over-150' });
	const dOrders = (w: Cell[]) => ordersAfter(w) - sum(w, 'orders', B);
	const eCampaign = dOrders(onlyCampaign) - dOrders(none);
	const eRegression = dOrders(onlyRegression) - dOrders(none);
	const interaction = dOrders(all) - dOrders(none) - eCampaign - eRegression;

	// ── gateway figures (Q3)
	const chNewA = sum(all, 'challenged', { ...A, build: 'android-new' });
	const rateNewA = sum(all, 'timeouts', { ...A, build: 'android-new' }) / chNewA;
	const rateOldA = sum(all, 'timeouts', { ...A, build: 'android-old' }) / sum(all, 'challenged', { ...A, build: 'android-old' });
	const excessTimeouts = chNewA * (rateNewA - rateOldA);

	// ── facts
	const sB = sum(all, 'sessions', B);
	const sA = sum(all, 'sessions', A);
	const oB = sum(all, 'orders', B);
	const oA = sum(all, 'orders', A);
	const gB = sum(all, 'gmv', B);
	const gA = sum(all, 'gmv', A);
	const androidB = sum(all, 'sessions', { ...B, platform: 'android' });
	const androidA = sum(all, 'sessions', { ...A, platform: 'android' });
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const band = (x: { sd: number }) => 4 * Math.SQRT2 * x.sd;
	const facts: Record<string, Fact> = {
		'cvr.before': F(oB / sB, 'pct2'),
		'cvr.after': F(oA / sA, 'pct2'),
		'cvr.changeBps': F((oA / sA - oB / sB) * 10_000, 'bps'),
		'cvr.changeRel': F(oA / sA / (oB / sB) - 1, 'rel1'),
		'sessions.before': F(sB, 'int'),
		'sessions.after': F(sA, 'int'),
		'sessions.growth': F(sA / sB - 1, 'rel1'),
		'orders.before': F(oB, 'int'),
		'orders.after': F(oA, 'int'),
		'orders.growth': F(oA / oB - 1, 'rel1'),
		'gmv.before': F(gB, 'usdc'),
		'gmv.after': F(gA, 'usdc'),
		'gmv.growth': F(gA / gB - 1, 'rel1'),
		'android.shareBefore': F(androidB / sB, 'pct1'),
		'android.shareAfter': F(androidA / sA, 'pct1'),
		'android.sessionsGrowth': F(androidA / androidB - 1, 'rel1'),
		'android.cvrBefore': F(cvr(all, { ...B, platform: 'android' }), 'pct2'),
		'android.cvrAfter': F(cvr(all, { ...A, platform: 'android' }), 'pct2'),
		'release.day': F(p.releaseDay, 'text'),
		// The widest move between two ordinary weeks: the same band the flat signals test against.
		'noise.inStock': F(`${(100 * band(S.inStock)).toFixed(1)} points`, 'text'),
		'noise.onTime': F(`${(100 * band(S.onTime)).toFixed(1)} points`, 'text'),
		'noise.promiseDays': F(`${band(S.promiseDays).toFixed(1)} days`, 'text'),
		'noise.sellers': F(Math.round(band(S.sellers)).toLocaleString('en-US'), 'text'),
		'tier.low': F(50, 'usd0'),
		'tier.high': F(150, 'usd0'),
		'decomp.totalBps': F(dec.total * 10_000, 'bps'),
		'decomp.mixBps': F(dec.mix * 10_000, 'bps'),
		'decomp.rateBps': F(dec.rate * 10_000, 'bps'),
		'decomp.mixShare': F(dec.mix / dec.total, 'pct1'),
		'decomp.androidRateBps': F(dec.bySegment.android.rate * 10_000, 'bps'),
		'gateway.rateNew': F(rateNewA, 'pct1'),
		'gateway.rateOld': F(rateOldA, 'pct1'),
		'gateway.challengedNew': F(chNewA, 'int'),
		'gateway.excessTimeouts': F(excessTimeouts, 'int'),
		'regression.ordersLost': F(lostToRegression, 'int'),
		'regression.gmvLost': F(gmvLostToRegression, 'usdc'),
		'regression.highTierShare': F(lostHigh / lostToRegression, 'pct1'),
		'campaign.incrementalOrders': F(campaignOrders, 'int'),
		'campaign.incrementalGmv': F(campaignGmv, 'usdc'),
		'action.hotfix': F(lostToRegression, 'int'),
		'action.route': F(routeGain, 'int'),
		'action.nothing': F(0, 'int'),
		'action.pause': F(-campaignOrders, 'int')
	};

	// ── signals (the evidence claims, checked)
	const flatCvr = (f: Filter) =>
		isFlat(sum(all, 'orders', { ...B, ...f }), sum(all, 'sessions', { ...B, ...f }), sum(all, 'orders', { ...A, ...f }), sum(all, 'sessions', { ...A, ...f }));
	const flatStep = (num: Measure, den: Measure, f: Filter) =>
		isFlat(sum(all, num, { ...B, ...f }), sum(all, den, { ...B, ...f }), sum(all, num, { ...A, ...f }), sum(all, den, { ...A, ...f }));
	const downStep = (num: Measure, den: Measure, f: Filter) =>
		isDown(sum(all, num, { ...B, ...f }), sum(all, den, { ...B, ...f }), sum(all, num, { ...A, ...f }), sum(all, den, { ...A, ...f }));
	const flatTimeouts = (f: Filter) => flatStep('timeouts', 'challenged', f);
	const relDrop = (f: Filter) => 1 - cvr(all, { ...A, ...f }) / cvr(all, { ...B, ...f });
	const bpsDrop = (f: Filter) => (cvr(all, { ...B, ...f }) - cvr(all, { ...A, ...f })) * 10_000;
	// Flat = within 4 sd of the difference (draws are capped at ±2.5 sd, so a no-change pair can't fail).
	const pairFlat = (x: { before: number; after: number; sd: number }) => Math.abs(x.after - x.before) <= band(x);
	const weekMean = (pts: { period: string; value: number }[], per: string) => {
		const v = pts.filter((q) => q.period === per).map((q) => q.value);
		return v.reduce((a, b) => a + b, 0) / v.length;
	};
	const demandSdOfMeanDiff = 100 * S.SD.demand * Math.sqrt(2 / 7);
	const signals: Record<string, boolean> = {
		androidShareUp: androidA / sA - androidB / sB >= 0.05,
		androidConvertsLowest: PLATFORMS.every((pl) => pl === 'android' || cvr(all, { ...B, platform: pl }) > cvr(all, { ...B, platform: 'android' })),
		desktopIosRatesFlat: flatCvr({ platform: 'desktop' }) && flatCvr({ platform: 'ios' }),
		androidRateDown: downStep('orders', 'sessions', { platform: 'android' }),
		androidAuthStepDrops: downStep('authorised', 'submitted', { platform: 'android' }),
		androidEarlyStepsFlat: flatStep('address', 'sessions', { platform: 'android' }) && flatStep('submitted', 'address', { platform: 'android' }),
		otherPlatformsFunnelFlat: (['desktop', 'ios'] as const).every((pl) =>
			STEPS.slice(1).every(([m], i) => flatStep(m, STEPS[i][0], { platform: pl }))
		),
		newBuildTimeoutSpike: rateNewA >= 4 * rateOldA && isDown(sum(all, 'timeouts', { ...A, build: 'android-new' }), chNewA, sum(all, 'timeouts', { ...A, build: 'android-old' }), sum(all, 'challenged', { ...A, build: 'android-old' })),
		otherBuildsTimeoutsFlat: flatTimeouts({ build: 'android-old' }) && flatTimeouts({ build: 'web' }) && flatTimeouts({ build: 'ios-app' }),
		newBuyerDropLarger: relDrop({ buyer: 'new' }) >= 1.08 * relDrop({ buyer: 'repeat' }),
		// relative, because the tiers convert at different levels
		highTierDropLargest: relDrop({ tier: 'over-150' }) >= 1.2 * Math.max(relDrop({ tier: 'under-50' }), relDrop({ tier: '50-150' })),
		supplyFlat: pairFlat(S.inStock) && pairFlat(S.onTime) && pairFlat(S.promiseDays) && pairFlat(S.sellers),
		demandFlat: Math.abs(weekMean(S.demand, 'after') - weekMean(S.demand, 'before')) <= 4 * demandSdOfMeanDiff,
		promosFlat: Math.abs(weekMean(S.promos, 'after') - weekMean(S.promos, 'before')) <= 4 * 1.2 * Math.sqrt(2 / 7)
	};

	// ── identity checks (CONTENT.md §6, RCA)
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number, tol = 1e-9) =>
		checks.push({ name, ok: Math.abs(a - b) <= tol, detail: `${a} vs ${b}` });
	eq('mix + rate = total change', dec.mix + dec.rate, dec.total, 1e-12);
	eq('blended before = KPI', dec.before, oB / sB, 1e-15);
	eq('platform table total sessions = KPI', platformCut.total!.values.sessionsA as number, sA);
	eq('platform table total orders = KPI', platformCut.total!.values.ordersA as number, oA);
	const segSum = (m: Measure, per: Period) =>
		funnelCut.segments.slice(1).reduce((a, s) => a + s.steps.find((x) => x.id === m)![per], 0);
	for (const [m] of STEPS)
		for (const per of PERIODS) eq(`funnel segments sum to total: ${m} ${per}`, segSum(m, per), funnelCut.segments[0].steps.find((x) => x.id === m)![per]);
	for (const per of PERIODS) {
		const steps = funnelCut.segments[0].steps;
		const product = steps.slice(1).reduce((a, s, i) => a * (s[per] / steps[i][per]), 1);
		eq(`funnel step rates multiply to conversion (${per})`, product, steps[4][per] / steps[0][per], 1e-12);
		eq(`funnel last step = orders KPI (${per})`, steps[4][per], per === 'before' ? oB : oA);
	}
	eq('gateway submitted (this week) = funnel submitted', gatewayCut.total!.values.submittedA as number, sum(all, 'submitted', A));
	eq('buyer bars sessions sum to KPI', buyersCut.categories.reduce((a, c) => a + (c.nAfter ?? 0), 0), sA);
	eq('tier bars sessions sum to KPI', tiersCut.categories.reduce((a, c) => a + (c.nAfter ?? 0), 0), sA);
	eq('authorised = submitted − timeouts − declined (all cells)', sum(all, 'authorised'), sum(all, 'submitted') - sum(all, 'timeouts') - sum(all, 'declined'));
	eq('world-diff: effects + interaction = total change in orders', eCampaign + eRegression + interaction + dOrders(none), dOrders(all));
	const noneSteady = isFlat(sum(none, 'orders', B), sum(none, 'sessions', B), sum(none, 'orders', A), sum(none, 'sessions', A));
	checks.push({ name: 'with no effects the blended rate is flat (the story is the effects)', ok: noneSteady });
	const se = seDiff(oB / sB, sB, oA / sA, sA);
	checks.push({ name: 'headline change ≥ 3 × noise', ok: Math.abs(oA / sA - oB / sB) >= 3 * se, detail: `${((oA / sA - oB / sB) / se).toFixed(1)} se` });
	checks.push({ name: 'orders still grew', ok: oA > oB });
	checks.push({ name: 'campaign is incremental (pausing loses orders)', ok: campaignOrders > 0 });
	const q3vsWorld = excessTimeouts / lostToRegression;
	checks.push({ name: 'Q3 shortcut (excess timeouts) within 20% of the world-diff orders lost', ok: q3vsWorld > 1 && q3vsWorld < 1.2, detail: q3vsWorld.toFixed(3) });
	checks.push({ name: 'routing over-$150 Android payments to web recovers less than the hotfix', ok: routeGain > 0 && routeGain < lostToRegression });

	// ── numeric questions: the intended working from displayed figures, and wrong methods
	const shareRows = (d: Displayed) =>
		PLATFORMS.map((pl) => ({
			sb: d.cell('platform', pl, 'shareB'),
			sa: d.cell('platform', pl, 'shareA'),
			rb: d.cell('platform', pl, 'cvrB'),
			ra: d.cell('platform', pl, 'cvrA')
		}));
	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: (d) => 10_000 * shareRows(d).reduce((a, r) => a + (r.sa - r.sb) * r.rb, 0),
			wrong: {
				'new-rates': (d) => 10_000 * shareRows(d).reduce((a, r) => a + (r.sa - r.sb) * r.ra, 0),
				'whole-drop': (d) => d.cell('platform', 'total', 'change'),
				'rate-effect': (d) => 10_000 * shareRows(d).reduce((a, r) => a + r.sa * (r.ra - r.rb), 0)
			}
		},
		q3: {
			fromDisplay: (d) => d.cell('gateway', 'android-new', 'challengedA') * (d.cell('gateway', 'android-new', 'rateA') - d.cell('gateway', 'android-old', 'rateA')),
			wrong: {
				'last-week-baseline': (d) =>
					d.cell('gateway', 'android-new', 'challengedA') * (d.cell('gateway', 'android-new', 'rateA') - d.cell('gateway', 'android-old', 'rateB')),
				'all-timeouts': (d) => d.cell('gateway', 'android-new', 'timeoutsA'),
				'per-payment': (d) =>
					d.cell('gateway', 'android-new', 'submittedA') * (d.cell('gateway', 'android-new', 'rateA') - d.cell('gateway', 'android-old', 'rateA'))
			}
		}
	};

	const pct = (x: number) => (100 * x).toFixed(2) + '%';
	const report = [
		`world-diff (orders, this week vs last): total ${dOrders(all)}, no-effects drift ${dOrders(none)}, campaign ${eCampaign}, regression ${eRegression}, interaction ${interaction}`,
		`Android CVR ${pct(cvr(all, { ...B, platform: 'android' }))} → ${pct(cvr(all, { ...A, platform: 'android' }))}; new-build timeout rate ${pct(rateNewA)} vs old ${pct(rateOldA)}`,
		`relative drop new ${pct(relDrop({ buyer: 'new' }))} vs repeat ${pct(relDrop({ buyer: 'repeat' }))}; tier drops (bps) ${TIERS.map((t) => bpsDrop({ tier: t }).toFixed(1)).join(' / ')}`,
		`Q3 shortcut / world-diff = ${q3vsWorld.toFixed(3)}; route gain ${routeGain} vs hotfix ${lostToRegression}; pause −${campaignOrders}`
	];

	return {
		cuts: { platform: platformCut, funnel: funnelCut, gateway: gatewayCut, buyers: buyersCut, tiers: tiersCut, supply: supplyCut, demand: demandCut },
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
