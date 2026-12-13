// Case 0010: Corvelle's authorisation rate fell week on week (RCA, payments).
//
// Story: two injected effects on an otherwise steady week of first-attempt authorisations.
//   expansion  a large outdoor-gear merchant began selling abroad. Its new payments are
//              cross-border, and cross-border cards have always authorised lower than domestic
//              ones, so the blended rate falls with no segment getting worse: a mix shift.
//   routing    from Wednesday, Issuer C's cards were moved from the North acquiring connection to
//              the cheaper South connection. Issuer C declines payments arriving that way far more
//              often, coded "do not honour": a real rate drop at one issuer on one route.
// Decoys: a card-testing attack (suspected-fraud declines and attempts per card are flat), a
// network outage (technical declines and gateway health are flat), issuers tightening across the
// board (every other issuer is flat), Issuer C tightening its own rules (its cards still on the
// North connection approve as before).
// Everything below is a roll-up of one cell table; attribution is "world with vs without".

import {
	decompose,
	display,
	draw,
	FLAT_K,
	isDown,
	isFlat,
	seDiff,
	uniform,
	z,
	type CaseModel,
	type Displayed,
	type Fact,
	type ModelBuild,
	type ModelCheck,
	type Row,
	type TableData,
	type TilesData
} from '../../src/lib/case-kit/index.ts';

const PERIODS = ['before', 'after'] as const;
const ISSUERS = ['A', 'B', 'C', 'other', 'abroad'] as const;
const MERCHANTS = ['outdoor', 'rest'] as const;
const ROUTES = ['north', 'south'] as const;
type Period = (typeof PERIODS)[number];
type Issuer = (typeof ISSUERS)[number];
type Merchant = (typeof MERCHANTS)[number];
type Route = (typeof ROUTES)[number];
type Region = 'domestic' | 'cross';

interface World {
	expansion: boolean;
	routing: boolean;
	/** Action: send Issuer C back to the North connection for the whole week. */
	revert?: boolean;
}

interface Cell {
	period: Period;
	region: Region;
	issuer: Issuer;
	merchant: Merchant;
	route: Route;
	attempts: number;
	funds: number;
	dnh: number;
	fraud: number;
	technical: number;
	approved: number;
	value: number;
	/** Largest possible noise in each count (capped draws plus rounding): flatness is judged against it. */
	bApproved: number;
	bFraud: number;
	bTechnical: number;
	bDnh: number;
}

const MEASURES = ['attempts', 'funds', 'dnh', 'fraud', 'technical', 'approved', 'value', 'bApproved', 'bFraud', 'bTechnical', 'bDnh'] as const;
type Measure = (typeof MEASURES)[number];

/** Days of this week on which Issuer C still went through North (Monday and Tuesday). */
const DAYS_BEFORE_CHANGE = 2;

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const issuerRaw = { A: j('share.A', 0.31, 0.015), B: j('share.B', 0.22, 0.012), C: j('share.C', 0.24, 0.012), other: j('share.other', 0.23, 0.012) };
	const s = issuerRaw.A + issuerRaw.B + issuerRaw.C + issuerRaw.other;
	return {
		// weekly first attempts, all merchants except the outdoor merchant
		domestic0: Math.round(j('domestic0', 1_960_000, 50_000)),
		abroad0: Math.round(j('abroad0', 395_000, 15_000)),
		outdoorDomestic0: Math.round(j('outdoorDomestic0', 172_000, 8_000)),
		/** The outdoor merchant's new cross-border attempts this week. */
		outdoorAbroad: Math.round(j('outdoorAbroad', 330_000, 15_000)),
		growth: { domestic: j('growth.domestic', 1.012, 0.005), abroad: j('growth.abroad', 1.01, 0.006), outdoor: j('growth.outdoor', 1.0, 0.006) },
		issuerShare: { A: issuerRaw.A / s, B: issuerRaw.B / s, C: issuerRaw.C / s, other: issuerRaw.other / s },
		northShare: j('northShare', 0.56, 0.03),
		// first-attempt decline probabilities by code
		decline: {
			A: { funds: 0.034, dnh: 0.033, fraud: 0.011, technical: 0.006 },
			B: { funds: 0.038, dnh: 0.044, fraud: 0.012, technical: 0.006 },
			C: { funds: 0.035, dnh: 0.039, fraud: 0.011, technical: 0.006 },
			other: { funds: 0.043, dnh: 0.05, fraud: 0.013, technical: 0.007 },
			abroad: { funds: 0.044, dnh: j('abroad.dnh', 0.128, 0.006), fraud: 0.058, technical: 0.013 }
		} as Record<Issuer, { funds: number; dnh: number; fraud: number; technical: number }>,
		/** Extra "do not honour" probability for Issuer C cards on the South connection. */
		routingDnh: j('routingDnh', 0.068, 0.006),
		avgPayment: { domestic: { outdoor: j('avg.od', 91, 3), rest: j('avg.rd', 63, 2) }, cross: { outdoor: j('avg.oc', 104, 4), rest: j('avg.rc', 96, 3) } },
		changeDay: 'Wednesday'
	};
}
type Params = ReturnType<typeof params>;

// One draw per (week, issuer, connection): the issuer's decision doesn't depend on the merchant, so
// each count is split between the outdoor merchant and the rest in proportion to their attempts.
// Declines are drawn once (so the approval count's noise is one capped draw), then shared out by code.
function generate(seed: number, p: Params, w: World): Cell[] {
	const cells: Cell[] = [];
	const CAP = 2.5;
	for (const period of PERIODS) {
		for (const issuer of ISSUERS) {
			const region: Region = issuer === 'abroad' ? 'cross' : 'domestic';
			const base: Record<Merchant, number> = { outdoor: 0, rest: 0 };
			for (const merchant of MERCHANTS) {
				let total: number;
				if (merchant === 'rest') total = region === 'domestic' ? p.domestic0 * p.issuerShare[issuer as Exclude<Issuer, 'abroad'>] : p.abroad0;
				else total = region === 'domestic' ? p.outdoorDomestic0 * p.issuerShare[issuer as Exclude<Issuer, 'abroad'>] : 0;
				if (period === 'after') {
					if (merchant === 'rest') total *= region === 'domestic' ? p.growth.domestic : p.growth.abroad;
					else total = region === 'domestic' ? total * p.growth.outdoor : w.expansion ? p.outdoorAbroad : 0;
				}
				base[merchant] = total;
			}
			for (const route of ROUTES) {
				// Issuer C always went North until the change; from Wednesday it goes South.
				let routeShare: number;
				if (issuer === 'C') {
					const moved = period === 'after' && w.routing && !w.revert ? 1 - DAYS_BEFORE_CHANGE / 7 : 0;
					routeShare = route === 'north' ? 1 - moved : moved;
				} else routeShare = route === 'north' ? p.northShare : 1 - p.northShare;
				const att = { outdoor: Math.round(base.outdoor * routeShare), rest: Math.round(base.rest * routeShare) };
				const attempts = att.outdoor + att.rest;
				const k = `${period}|${issuer}|${route}`;
				const d = p.decline[issuer];
				const dnhP = d.dnh + (issuer === 'C' && route === 'south' ? p.routingDnh : 0);
				const P = d.funds + d.fraud + d.technical + dnhP;
				const declined = draw(seed, k + '|declined', attempts, P);
				const sdD = Math.sqrt(P * (1 - P) * attempts);
				const split = (code: string, q: number) => {
					const n = draw(seed, k + '|' + code, declined, q);
					const bound = q * (CAP * sdD + 0.5) + CAP * Math.sqrt(q * (1 - q) * declined) + 0.5;
					return { n, bound };
				};
				const funds = split('funds', d.funds / P);
				const fraud = split('fraud', d.fraud / P);
				const technical = split('tech', d.technical / P);
				const dnh = declined - funds.n - fraud.n - technical.n;
				const total = {
					attempts,
					funds: funds.n,
					fraud: fraud.n,
					technical: technical.n,
					dnh,
					approved: attempts - declined,
					bApproved: CAP * sdD + 0.5,
					bFraud: fraud.bound,
					bTechnical: technical.bound,
					bDnh: (dnhP / P) * (CAP * sdD + 0.5) + funds.bound + fraud.bound + technical.bound
				};
				// Share every count between the merchants in proportion to attempts.
				const out = attempts ? att.outdoor / attempts : 0;
				const parts: Record<Merchant, Record<string, number>> = { outdoor: {}, rest: {} };
				for (const m of ['funds', 'fraud', 'technical', 'dnh'] as const) {
					parts.outdoor[m] = Math.round(total[m] * out);
					parts.rest[m] = total[m] - parts.outdoor[m];
				}
				for (const merchant of MERCHANTS) {
					const q = parts[merchant];
					const a = att[merchant];
					const approved = a - q.funds - q.fraud - q.technical - q.dnh;
					const sh = merchant === 'outdoor' ? out : 1 - out;
					const value = Math.round(approved * p.avgPayment[region][merchant] * (1 + 0.01 * z(seed, `${k}|${merchant}|value`)));
					cells.push({
						period, region, issuer, merchant, route,
						attempts: a, funds: q.funds, fraud: q.fraud, technical: q.technical, dnh: q.dnh, approved, value,
						bApproved: sh * total.bApproved, bFraud: sh * total.bFraud, bTechnical: sh * total.bTechnical, bDnh: sh * total.bDnh
					});
				}
			}
		}
	}
	return cells;
}

type Filter = Partial<Pick<Cell, 'period' | 'region' | 'issuer' | 'merchant' | 'route'>> & { issuers?: Issuer[] };
function sum(cells: Cell[], m: Measure, f: Filter = {}): number {
	let t = 0;
	for (const c of cells) {
		if (f.period && c.period !== f.period) continue;
		if (f.region && c.region !== f.region) continue;
		if (f.issuer && c.issuer !== f.issuer) continue;
		if (f.issuers && !f.issuers.includes(c.issuer)) continue;
		if (f.merchant && c.merchant !== f.merchant) continue;
		if (f.route && c.route !== f.route) continue;
		t += c[m];
	}
	return t;
}
const rate = (cells: Cell[], f: Filter = {}) => sum(cells, 'approved', f) / sum(cells, 'attempts', f);

// Gateway and network health: not a roll-up of the cells; flat by construction, with stated noise.
function healthSeries(seed: number) {
	const pair = (key: string, base: number, sd: number) => ({
		before: base * (1 + sd * z(seed, key + '|before')),
		after: base * (1 + sd * z(seed, key + '|after')),
		sd: base * sd
	});
	return {
		uptime: pair('uptime', 0.9996, 0.00015),
		response: pair('response', 412, 0.012),
		errors: pair('errors', 3.1, 0.04),
		timeouts: pair('timeouts', 5.4, 0.035)
	};
}

function build(seed: number): ModelBuild {
	const p = params(seed);
	const all = generate(seed, p, { expansion: true, routing: true });
	const none = generate(seed, p, { expansion: false, routing: false });
	const onlyExpansion = generate(seed, p, { expansion: true, routing: false });
	const onlyRouting = generate(seed, p, { expansion: false, routing: true });
	const B = { period: 'before' } as const;
	const A = { period: 'after' } as const;
	const H = healthSeries(seed);

	const attB = sum(all, 'attempts', B);
	const attA = sum(all, 'attempts', A);
	const appB = sum(all, 'approved', B);
	const appA = sum(all, 'approved', A);
	const valB = sum(all, 'value', B);
	const valA = sum(all, 'value', A);

	// ── decomposition by region (the site's one convention)
	const dec = decompose(
		(['domestic', 'cross'] as const).map((r) => ({
			id: r,
			before: { n: sum(all, 'attempts', { ...B, region: r }), x: sum(all, 'approved', { ...B, region: r }) },
			after: { n: sum(all, 'attempts', { ...A, region: r }), x: sum(all, 'approved', { ...A, region: r }) }
		}))
	);

	// ── cut: region
	const regionRow = (id: string, label: string, f: Filter): Row => {
		const ab = sum(all, 'attempts', { ...B, ...f });
		const aa = sum(all, 'attempts', { ...A, ...f });
		const pb = sum(all, 'approved', { ...B, ...f });
		const pa = sum(all, 'approved', { ...A, ...f });
		return {
			id,
			label,
			values: {
				attemptsB: ab,
				attemptsA: aa,
				shareB: f.region ? ab / attB : null,
				shareA: f.region ? aa / attA : null,
				approvedB: pb,
				approvedA: pa,
				rateB: pb / ab,
				rateA: pa / aa,
				change: (pa / aa - pb / ab) * 10_000
			}
		};
	};
	const regionCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'attemptsB', label: 'Last week', group: 'First attempts', format: 'int' },
			{ id: 'attemptsA', label: 'This week', group: 'First attempts', format: 'int' },
			{ id: 'shareB', label: 'Share, last week', group: 'First attempts', format: 'pct1', share: true },
			{ id: 'shareA', label: 'Share, this week', group: 'First attempts', format: 'pct1', share: true },
			{ id: 'approvedB', label: 'Last week', group: 'Approved', format: 'int' },
			{ id: 'approvedA', label: 'This week', group: 'Approved', format: 'int' },
			{ id: 'rateB', label: 'Last week', group: 'Authorisation rate', format: 'pct2', rate: { num: 'approvedB', den: 'attemptsB' } },
			{ id: 'rateA', label: 'This week', group: 'Authorisation rate', format: 'pct2', rate: { num: 'approvedA', den: 'attemptsA' } },
			{ id: 'change', label: 'Change', group: 'Authorisation rate', format: 'bps' }
		],
		rows: [regionRow('domestic', 'Domestic cards', { region: 'domestic' }), regionRow('cross', 'Cross-border cards', { region: 'cross' })],
		total: regionRow('total', 'All cards', {})
	};

	// ── cut: issuer
	const ISSUER_LABEL: Record<Issuer, string> = { A: 'Issuer A', B: 'Issuer B', C: 'Issuer C', other: 'Other domestic issuers', abroad: 'Issuers abroad' };
	const issuerRow = (id: string, label: string, f: Filter): Row => {
		const r = regionRow(id, label, f);
		const v = r.values;
		return { id, label, values: { attemptsB: v.attemptsB, attemptsA: v.attemptsA, approvedB: v.approvedB, approvedA: v.approvedA, rateB: v.rateB, rateA: v.rateA, change: v.change } };
	};
	const issuerCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'attemptsB', label: 'Last week', group: 'First attempts', format: 'int' },
			{ id: 'attemptsA', label: 'This week', group: 'First attempts', format: 'int' },
			{ id: 'approvedB', label: 'Last week', group: 'Approved', format: 'int' },
			{ id: 'approvedA', label: 'This week', group: 'Approved', format: 'int' },
			{ id: 'rateB', label: 'Last week', group: 'Authorisation rate', format: 'pct2', rate: { num: 'approvedB', den: 'attemptsB' } },
			{ id: 'rateA', label: 'This week', group: 'Authorisation rate', format: 'pct2', rate: { num: 'approvedA', den: 'attemptsA' } },
			{ id: 'change', label: 'Change', group: 'Authorisation rate', format: 'bps' }
		],
		rows: ISSUERS.map((i) => issuerRow(i, ISSUER_LABEL[i], { issuer: i })),
		total: issuerRow('total', 'All issuers', {})
	};

	// ── cut: routing (acquiring connection × card group)
	const OTHER_DOM: Issuer[] = ['A', 'B', 'other'];
	const routeRow = (id: string, label: string, f: Filter): Row => {
		const v = (m: Measure, per: Period) => sum(all, m, { ...f, period: per });
		const ab = v('attempts', 'before');
		const aa = v('attempts', 'after');
		return {
			id,
			label,
			values: {
				attemptsB: ab,
				attemptsA: aa,
				approvedB: v('approved', 'before'),
				approvedA: v('approved', 'after'),
				rateB: ab ? v('approved', 'before') / ab : null,
				rateA: aa ? v('approved', 'after') / aa : null
			}
		};
	};
	const routingCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'attemptsB', label: 'Last week', group: 'First attempts', format: 'int' },
			{ id: 'attemptsA', label: 'This week', group: 'First attempts', format: 'int' },
			{ id: 'approvedB', label: 'Last week', group: 'Approved', format: 'int' },
			{ id: 'approvedA', label: 'This week', group: 'Approved', format: 'int' },
			{ id: 'rateB', label: 'Last week', group: 'Authorisation rate', format: 'pct2', rate: { num: 'approvedB', den: 'attemptsB' } },
			{ id: 'rateA', label: 'This week', group: 'Authorisation rate', format: 'pct2', rate: { num: 'approvedA', den: 'attemptsA' } }
		],
		rows: [
			routeRow('north-c', 'North: Issuer C', { route: 'north', issuer: 'C' }),
			routeRow('south-c', 'South: Issuer C', { route: 'south', issuer: 'C' }),
			routeRow('north-dom', 'North: other domestic cards', { route: 'north', issuers: OTHER_DOM }),
			routeRow('south-dom', 'South: other domestic cards', { route: 'south', issuers: OTHER_DOM }),
			routeRow('north-cross', 'North: cross-border cards', { route: 'north', issuer: 'abroad' }),
			routeRow('south-cross', 'South: cross-border cards', { route: 'south', issuer: 'abroad' })
		],
		total: routeRow('total', 'All cards', {})
	};

	// ── cut: outcomes by decline code, domestic and cross-border
	const CODES = [
		['approved', 'Approved'],
		['funds', 'Declined: insufficient funds'],
		['dnh', 'Declined: do not honour'],
		['fraud', 'Declined: suspected fraud'],
		['technical', 'Declined: technical']
	] as const;
	const share = (m: Measure, f: Filter) => sum(all, m, f) / sum(all, 'attempts', f);
	const declinesCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'domB', label: 'Last week', group: 'Domestic cards', format: 'pct2', share: true },
			{ id: 'domA', label: 'This week', group: 'Domestic cards', format: 'pct2', share: true },
			{ id: 'crossB', label: 'Last week', group: 'Cross-border cards', format: 'pct2', share: true },
			{ id: 'crossA', label: 'This week', group: 'Cross-border cards', format: 'pct2', share: true }
		],
		rows: CODES.map(([m, label]) => ({
			id: m,
			label,
			values: {
				domB: share(m, { ...B, region: 'domestic' }),
				domA: share(m, { ...A, region: 'domestic' }),
				crossB: share(m, { ...B, region: 'cross' }),
				crossA: share(m, { ...A, region: 'cross' })
			}
		}))
	};

	// ── cut: merchants
	const merchRow = (id: string, label: string, f: Filter): Row => {
		const ab = sum(all, 'attempts', { ...B, ...f });
		const aa = sum(all, 'attempts', { ...A, ...f });
		const cb = sum(all, 'attempts', { ...B, ...f, region: 'cross' });
		const ca = sum(all, 'attempts', { ...A, ...f, region: 'cross' });
		return {
			id,
			label,
			values: { attemptsB: ab, attemptsA: aa, crossB: cb, crossA: ca, crossShareB: cb / ab, crossShareA: ca / aa, rateB: rate(all, { ...B, ...f }), rateA: rate(all, { ...A, ...f }) }
		};
	};
	const merchantCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'attemptsB', label: 'Last week', group: 'First attempts', format: 'int' },
			{ id: 'attemptsA', label: 'This week', group: 'First attempts', format: 'int' },
			{ id: 'crossB', label: 'Last week', group: 'Cross-border', format: 'int' },
			{ id: 'crossA', label: 'This week', group: 'Cross-border', format: 'int' },
			{ id: 'crossShareB', label: 'Share, last week', group: 'Cross-border', format: 'pct1', rate: { num: 'crossB', den: 'attemptsB' } },
			{ id: 'crossShareA', label: 'Share, this week', group: 'Cross-border', format: 'pct1', rate: { num: 'crossA', den: 'attemptsA' } },
			{ id: 'rateB', label: 'Last week', group: 'Authorisation rate', format: 'pct2' },
			{ id: 'rateA', label: 'This week', group: 'Authorisation rate', format: 'pct2' }
		],
		rows: [merchRow('outdoor', 'Outdoor-gear merchant', { merchant: 'outdoor' }), merchRow('rest', 'All other merchants', { merchant: 'rest' })],
		total: merchRow('total', 'All merchants', {})
	};

	// ── cut: gateway and network health (rule-out)
	const healthCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'uptime', label: 'Gateway uptime', format: 'pct2', before: H.uptime.before, after: H.uptime.after },
			{ id: 'response', label: 'Median network response, milliseconds', format: 'int', before: H.response.before, after: H.response.after },
			{ id: 'errors', label: 'Gateway errors per ten thousand attempts', format: 'idx1', before: H.errors.before, after: H.errors.after },
			{ id: 'timeouts', label: 'Network timeouts per ten thousand attempts', format: 'idx1', before: H.timeouts.before, after: H.timeouts.after }
		]
	};

	// ── world-diffs (approvals this week)
	const approvedAfter = (cells: Cell[]) => sum(cells, 'approved', A);
	const valueAfter = (cells: Cell[]) => sum(cells, 'value', A);
	const routingLost = approvedAfter(onlyExpansion) - approvedAfter(all);
	const routingValueLost = valueAfter(onlyExpansion) - valueAfter(all);
	const expansionApprovals = approvedAfter(all) - approvedAfter(onlyRouting);
	const dApproved = (w: Cell[]) => approvedAfter(w) - sum(w, 'approved', B);
	const eExpansion = dApproved(onlyExpansion) - dApproved(none);
	const eRouting = dApproved(onlyRouting) - dApproved(none);
	const interaction = dApproved(all) - dApproved(none) - eExpansion - eRouting;
	// The rate in basis points: the routing effect alone (world-diff on the blended rate).
	const rateOf = (w: Cell[], per: Period) => sum(w, 'approved', { period: per }) / sum(w, 'attempts', { period: per });
	const routingBps = (rateOf(onlyExpansion, 'after') - rateOf(all, 'after')) * 10_000;

	// ── routing figures (Q3)
	const southCA = sum(all, 'attempts', { ...A, route: 'south', issuer: 'C' });
	const rNorthCA = rate(all, { ...A, route: 'north', issuer: 'C' });
	const rNorthCB = rate(all, { ...B, route: 'north', issuer: 'C' });
	const rSouthCA = rate(all, { ...A, route: 'south', issuer: 'C' });
	const excessDeclines = southCA * (rNorthCA - rSouthCA);

	// ── facts
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const crossB = sum(all, 'attempts', { ...B, region: 'cross' });
	const crossA = sum(all, 'attempts', { ...A, region: 'cross' });
	const outB = sum(all, 'attempts', { ...B, merchant: 'outdoor' });
	const outA = sum(all, 'attempts', { ...A, merchant: 'outdoor' });
	const dnhDom = (per: Period) => share('dnh', { period: per, region: 'domestic' });
	const facts: Record<string, Fact> = {
		'auth.before': F(appB / attB, 'pct2'),
		'auth.after': F(appA / attA, 'pct2'),
		'auth.changeBps': F((appA / attA - appB / attB) * 10_000, 'bps'),
		'attempts.before': F(attB, 'int'),
		'attempts.after': F(attA, 'int'),
		'attempts.growth': F(attA / attB - 1, 'rel1'),
		'approved.before': F(appB, 'int'),
		'approved.after': F(appA, 'int'),
		'approved.growth': F(appA / appB - 1, 'rel1'),
		'value.before': F(valB, 'usdc'),
		'value.after': F(valA, 'usdc'),
		'value.growth': F(valA / valB - 1, 'rel1'),
		'cross.shareBefore': F(crossB / attB, 'pct1'),
		'cross.shareAfter': F(crossA / attA, 'pct1'),
		'cross.rateBefore': F(rate(all, { ...B, region: 'cross' }), 'pct2'),
		'cross.rateAfter': F(rate(all, { ...A, region: 'cross' }), 'pct2'),
		'domestic.rateBefore': F(rate(all, { ...B, region: 'domestic' }), 'pct2'),
		'domestic.rateAfter': F(rate(all, { ...A, region: 'domestic' }), 'pct2'),
		'outdoor.growth': F(outA / outB - 1, 'rel1'),
		'outdoor.crossAttempts': F(sum(all, 'attempts', { ...A, merchant: 'outdoor', region: 'cross' }), 'int'),
		'outdoor.incrementalApprovals': F(expansionApprovals, 'int'),
		'routing.day': F(p.changeDay, 'text'),
		'decomp.totalBps': F(dec.total * 10_000, 'bps'),
		'decomp.mixBps': F(dec.mix * 10_000, 'bps'),
		'decomp.rateBps': F(dec.rate * 10_000, 'bps'),
		'decomp.mixShare': F(dec.mix / dec.total, 'pct1'),
		'decomp.domesticRateBps': F(dec.bySegment.domestic.rate * 10_000, 'bps'),
		'issuerC.rateBefore': F(rate(all, { ...B, issuer: 'C' }), 'pct2'),
		'issuerC.rateAfter': F(rate(all, { ...A, issuer: 'C' }), 'pct2'),
		'route.northC': F(rNorthCA, 'pct2'),
		'route.northCBefore': F(rNorthCB, 'pct2'),
		'route.southC': F(rSouthCA, 'pct2'),
		'route.southCAttempts': F(southCA, 'int'),
		'route.excessDeclines': F(excessDeclines, 'int'),
		'dnh.domBefore': F(dnhDom('before'), 'pct2'),
		'dnh.domAfter': F(dnhDom('after'), 'pct2'),
		'routing.approvalsLost': F(routingLost, 'int'),
		'routing.valueLost': F(routingValueLost, 'usdc'),
		'routing.bps': F(-routingBps, 'bps')
	};

	// ── signals (the evidence claims, checked)
	// Flat = within 4 standard errors, or within the largest change the model's capped draws can make
	// when a row adds up several draws (one draw a side can't pass 3.54 se; several can).
	const BOUND: Partial<Record<Measure, Measure>> = { approved: 'bApproved', fraud: 'bFraud', technical: 'bTechnical', dnh: 'bDnh' };
	const flatIn = (cells: Cell[], m: Measure, f: Filter) => {
		const xb = sum(cells, m, { ...B, ...f });
		const nb = sum(cells, 'attempts', { ...B, ...f });
		const xa = sum(cells, m, { ...A, ...f });
		const na = sum(cells, 'attempts', { ...A, ...f });
		const bound = sum(cells, BOUND[m]!, { ...B, ...f }) / nb + sum(cells, BOUND[m]!, { ...A, ...f }) / na;
		return Math.abs(xa / na - xb / nb) <= Math.max(FLAT_K * seDiff(xb / nb, nb, xa / na, na), bound);
	};
	const flatRate = (f: Filter) => flatIn(all, 'approved', f);
	const downRate = (f: Filter) => isDown(sum(all, 'approved', { ...B, ...f }), sum(all, 'attempts', { ...B, ...f }), sum(all, 'approved', { ...A, ...f }), sum(all, 'attempts', { ...A, ...f }));
	const flatCode = (m: Measure, f: Filter) => flatIn(all, m, f);
	const pairFlat = (x: { before: number; after: number; sd: number }) => Math.abs(x.after - x.before) <= 4 * Math.SQRT2 * x.sd;
	const northCB = { ...B, route: 'north', issuer: 'C' } as const;
	const northCA = { ...A, route: 'north', issuer: 'C' } as const;
	const southCAf = { ...A, route: 'south', issuer: 'C' } as const;
	const signals: Record<string, boolean> = {
		crossShareUp: crossA / attA - crossB / attB >= 0.05,
		crossAuthLower: rate(all, { ...B, region: 'cross' }) <= rate(all, { ...B, region: 'domestic' }) - 0.08,
		crossRateFlat: flatRate({ region: 'cross' }),
		abroadAttemptsUp: crossA / crossB - 1 >= 0.4,
		issuerCDown: downRate({ issuer: 'C' }) && rate(all, { ...B, issuer: 'C' }) - rate(all, { ...A, issuer: 'C' }) >= 0.025,
		otherIssuersFlat: (['A', 'B', 'other', 'abroad'] as const).every((i) => flatRate({ issuer: i })),
		southCLow:
			rNorthCA - rSouthCA >= 0.04 &&
			isDown(sum(all, 'approved', northCA), sum(all, 'attempts', northCA), sum(all, 'approved', southCAf), sum(all, 'attempts', southCAf)),
		northCFlat: isFlat(sum(all, 'approved', northCB), sum(all, 'attempts', northCB), sum(all, 'approved', northCA), sum(all, 'attempts', northCA)),
		southOthersFlat: flatRate({ route: 'south', issuers: OTHER_DOM }) && flatRate({ route: 'south', issuer: 'abroad' }),
		fraudFlatByRegion: flatCode('fraud', { region: 'domestic' }) && flatCode('fraud', { region: 'cross' }),
		technicalFlatByRegion: flatCode('technical', { region: 'domestic' }) && flatCode('technical', { region: 'cross' }),
		domesticDnhUp:
			dnhDom('after') - dnhDom('before') >= 0.005 &&
			isDown(sum(all, 'dnh', { ...A, region: 'domestic' }), sum(all, 'attempts', { ...A, region: 'domestic' }), sum(all, 'dnh', { ...B, region: 'domestic' }), sum(all, 'attempts', { ...B, region: 'domestic' })),
		healthFlat: pairFlat(H.uptime) && pairFlat(H.response) && pairFlat(H.errors) && pairFlat(H.timeouts),
		outdoorCrossUp: sum(all, 'attempts', { ...B, merchant: 'outdoor', region: 'cross' }) === 0 && sum(all, 'attempts', { ...A, merchant: 'outdoor', region: 'cross' }) / outA >= 0.5
	};

	// ── identity checks (CONTENT.md §6, RCA)
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number, tol = 1e-9) => checks.push({ name, ok: Math.abs(a - b) <= tol, detail: `${a} vs ${b}` });
	eq('mix + rate = total change', dec.mix + dec.rate, dec.total, 1e-12);
	eq('blended before = KPI', dec.before, appB / attB, 1e-15);
	for (const [name, t] of [['region', regionCut], ['issuer', issuerCut], ['routing', routingCut], ['merchant', merchantCut]] as const) {
		eq(`${name} table total attempts (this week) = KPI`, t.total!.values.attemptsA as number, attA);
		eq(`${name} table total attempts (last week) = KPI`, t.total!.values.attemptsB as number, attB);
	}
	eq('region table total approved = KPI', regionCut.total!.values.approvedA as number, appA);
	eq('issuer table total approved = KPI', issuerCut.total!.values.approvedA as number, appA);
	eq('routing table total approved = KPI', routingCut.total!.values.approvedA as number, appA);
	eq('segment contributions sum to the total', dec.bySegment.domestic.mix + dec.bySegment.domestic.rate + dec.bySegment.cross.mix + dec.bySegment.cross.rate, dec.total, 1e-12);
	eq('approved = attempts − every decline (all cells)', sum(all, 'approved'), sum(all, 'attempts') - sum(all, 'funds') - sum(all, 'dnh') - sum(all, 'fraud') - sum(all, 'technical'));
	eq('world-diff: effects + interaction = total change in approvals', eExpansion + eRouting + interaction + dApproved(none), dApproved(all));
	const noneSteady = flatIn(none, 'approved', {});
	checks.push({ name: 'with no effects the blended rate is flat (the story is the effects)', ok: noneSteady });
	const se = seDiff(appB / attB, attB, appA / attA, attA);
	checks.push({ name: 'headline change ≥ 3 × noise', ok: Math.abs(appA / attA - appB / attB) >= 3 * se, detail: `${((appA / attA - appB / attB) / se).toFixed(1)} se` });
	checks.push({ name: 'approvals still grew', ok: appA > appB });
	checks.push({ name: 'the expansion adds approvals (it is not a problem to fix)', ok: expansionApprovals > 0 });
	const mixShare = dec.mix / dec.total;
	checks.push({ name: 'mix and rate parts are well apart (mix 50–80% of the change)', ok: mixShare >= 0.5 && mixShare <= 0.8, detail: mixShare.toFixed(3) });
	const q3vsWorld = excessDeclines / routingLost;
	checks.push({ name: 'Q3 shortcut within 5% of the world-diff approvals lost', ok: q3vsWorld > 0.95 && q3vsWorld < 1.05, detail: q3vsWorld.toFixed(3) });

	// ── numeric questions: working from displayed figures, and named wrong methods
	const shareRows = (d: Displayed) =>
		(['domestic', 'cross'] as const).map((r) => ({
			sb: d.cell('region', r, 'shareB'),
			sa: d.cell('region', r, 'shareA'),
			rb: d.cell('region', r, 'rateB'),
			ra: d.cell('region', r, 'rateA')
		}));
	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: (d) => 10_000 * shareRows(d).reduce((a, r) => a + (r.sa - r.sb) * r.rb, 0),
			wrong: {
				'new-rates': (d) => 10_000 * shareRows(d).reduce((a, r) => a + (r.sa - r.sb) * r.ra, 0),
				'whole-drop': (d) => d.cell('region', 'total', 'change'),
				'rate-effect': (d) => 10_000 * shareRows(d).reduce((a, r) => a + r.sa * (r.ra - r.rb), 0)
			}
		},
		q3: {
			fromDisplay: (d) => d.cell('routing', 'south-c', 'attemptsA') * (d.cell('routing', 'north-c', 'rateA') - d.cell('routing', 'south-c', 'rateA')),
			wrong: {
				'last-week-baseline': (d) => d.cell('routing', 'south-c', 'attemptsA') * (d.cell('routing', 'north-c', 'rateB') - d.cell('routing', 'south-c', 'rateA')),
				'all-declines': (d) => d.cell('routing', 'south-c', 'attemptsA') - d.cell('routing', 'south-c', 'approvedA'),
				'all-issuer-c': (d) =>
					(d.cell('routing', 'south-c', 'attemptsA') + d.cell('routing', 'north-c', 'attemptsA')) * (d.cell('routing', 'north-c', 'rateA') - d.cell('routing', 'south-c', 'rateA'))
			}
		}
	};

	const pct = (x: number) => (100 * x).toFixed(2) + '%';
	const report = [
		`decomposition: mix ${(dec.mix * 1e4).toFixed(1)} bps + rate ${(dec.rate * 1e4).toFixed(1)} bps = ${(dec.total * 1e4).toFixed(1)} bps (mix share ${(100 * mixShare).toFixed(1)}%)`,
		`world-diff (approvals, this week vs last): total ${dApproved(all)}, drift ${dApproved(none)}, expansion ${eExpansion}, routing ${eRouting}, interaction ${interaction}`,
		`Issuer C: North this week ${pct(rNorthCA)} (last week ${pct(rNorthCB)}), South ${pct(rSouthCA)}; Q3 shortcut ${excessDeclines.toFixed(0)} vs world-diff ${routingLost} (×${q3vsWorld.toFixed(3)})`,
		`routing cost ${display(routingValueLost, 'usdc')} of approved value; expansion added ${expansionApprovals} approvals`
	];

	return {
		cuts: { region: regionCut, issuer: issuerCut, routing: routingCut, declines: declinesCut, merchant: merchantCut, health: healthCut },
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
