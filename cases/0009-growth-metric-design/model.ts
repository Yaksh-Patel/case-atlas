// Case 0009: approval rate and volume up, risk-adjusted margin down (MET, lending, medium).
//
// Story: the growth team is measured on approval rate and loans funded. This quarter it widened
// approvals in score bands D and E, and marketing lifted applications evenly across bands.
//   cut-off    bands D and E are approved far more often. Their loans earn less in interest and
//              fees than they are expected to lose plus the cost of funding them, so every extra
//              loan there lowers risk-adjusted margin (RAM). Approval rate and volume rise; RAM falls.
//   decoys     applicants did not get weaker (the band mix of applications is flat); prices were
//              not cut (interest and fees per $100 lent are flat within every band, and the blended
//              figure even rises); funding costs are flat.
// The metric tree: RAM = principal × RAM per dollar; principal = loans × average loan;
// loans = applications × approval rate × take-up; RAM per dollar = yield − (loss rate + funding rate).
// Every figure is a roll-up of one cell table (period × month × band).

import {
	draw,
	isFlat,
	round,
	uniform,
	z,
	type BarsData,
	type CaseModel,
	type Fact,
	type FunnelData,
	type MetricExport,
	type ModelBuild,
	type ModelCheck,
	type Row,
	type TableData,
	type TilesData,
	type TrendData
} from '../../src/lib/case-kit/index.ts';

const BANDS = ['A', 'B', 'C', 'D', 'E'] as const;
const PERIODS = ['before', 'after'] as const;
const MONTHS = [0, 1, 2] as const;
type Band = (typeof BANDS)[number];
type Period = (typeof PERIODS)[number];
const MONTH_LABEL: Record<Period, string[]> = { before: ['Jan', 'Feb', 'Mar'], after: ['Apr', 'May', 'Jun'] };

interface Cell {
	period: Period;
	month: number;
	band: Band;
	apps: number;
	approved: number;
	funded: number;
	principal: number;
	income: number;
	loss: number;
	funding: number;
	late: number;
}
const MEASURES = ['apps', 'approved', 'funded', 'principal', 'income', 'loss', 'funding', 'late'] as const;
type Measure = (typeof MEASURES)[number];

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const mixRaw = { A: j('mix.A', 0.2, 0.01), B: j('mix.B', 0.25, 0.01), C: j('mix.C', 0.25, 0.01), D: j('mix.D', 0.18, 0.01), E: j('mix.E', 0.12, 0.008) };
	const t = BANDS.reduce((a, b) => a + mixRaw[b], 0);
	return {
		apps: Math.round(j('apps', 90_000, 2_500)),
		appsGrowth: j('appsGrowth', 1.12, 0.015),
		mix: Object.fromEntries(BANDS.map((b) => [b, mixRaw[b] / t])) as Record<Band, number>,
		approval: {
			before: { A: 0.7, B: 0.5, C: 0.3, D: j('appr.D0', 0.08, 0.01), E: j('appr.E0', 0.012, 0.003) },
			after: { A: 0.7, B: 0.5, C: 0.3, D: j('appr.D1', 0.45, 0.02), E: j('appr.E1', 0.22, 0.015) }
		} as Record<Period, Record<Band, number>>,
		takeUp: { A: 0.55, B: 0.62, C: 0.68, D: 0.72, E: 0.76 } as Record<Band, number>,
		avgLoan: { A: 11_500, B: 10_200, C: 9_000, D: 7_600, E: 6_400 } as Record<Band, number>,
		// Lifetime interest and fees, expected loss and funding cost, each per dollar lent.
		yield: { A: j('y.A', 0.105, 0.003), B: j('y.B', 0.155, 0.003), C: j('y.C', 0.215, 0.004), D: j('y.D', 0.27, 0.005), E: j('y.E', 0.33, 0.005) } as Record<Band, number>,
		lossRate: { A: j('l.A', 0.015, 0.001), B: j('l.B', 0.036, 0.002), C: j('l.C', 0.076, 0.003), D: j('l.D', 0.25, 0.008), E: j('l.E', 0.43, 0.01) } as Record<Band, number>,
		fundingRate: j('funding', 0.06, 0.002),
		// 30+ DPD at month 3, by band.
		dpd: { A: 0.012, B: 0.022, C: 0.041, D: 0.09, E: 0.16 } as Record<Band, number>,
		/** Noise on per-dollar rates between periods (relative sd). */
		rateSd: 0.004
	};
}
type Params = ReturnType<typeof params>;

/** A what-if: which bands are approved at all, and at which period's approval rates. */
interface World {
	approvalFrom: Record<Period, Period>;
	only?: readonly Band[];
}

function generate(seed: number, p: Params, w: World = { approvalFrom: { before: 'before', after: 'after' } }): Cell[] {
	const cells: Cell[] = [];
	for (const period of PERIODS) {
		const appsQ = p.apps * (period === 'after' ? p.appsGrowth : 1);
		for (const month of MONTHS)
			for (const band of BANDS) {
				const k = `${period}|${month}|${band}`;
				const apps = draw(seed, k + '|apps', Math.round(appsQ / 3), p.mix[band]);
				const rate = w.only && !w.only.includes(band) ? 0 : p.approval[w.approvalFrom[period]][band];
				const approved = draw(seed, k + '|appr', apps, rate);
				const funded = draw(seed, k + '|take', approved, p.takeUp[band]);
				const principal = Math.round(funded * p.avgLoan[band] * (1 + 0.01 * z(seed, k + '|amt')));
				const rr = (base: number, key: string) => base * (1 + p.rateSd * z(seed, `${period}|${band}|${key}`));
				const income = Math.round(principal * rr(p.yield[band], 'y'));
				const loss = Math.round(principal * rr(p.lossRate[band], 'l'));
				const funding = Math.round(principal * p.fundingRate * (1 + p.rateSd * z(seed, `${period}|funding`)));
				const late = draw(seed, k + '|late', funded, p.dpd[band]);
				cells.push({ period, month, band, apps, approved, funded, principal, income, loss, funding, late });
			}
	}
	return cells;
}

type Filter = { period?: Period; month?: number; bands?: readonly Band[] };
function sum(cells: Cell[], m: Measure, f: Filter = {}): number {
	let t = 0;
	for (const c of cells) {
		if (f.period && c.period !== f.period) continue;
		if (f.month !== undefined && c.month !== f.month) continue;
		if (f.bands && !f.bands.includes(c.band)) continue;
		t += c[m];
	}
	return t;
}
const ram = (cells: Cell[], f: Filter = {}) => sum(cells, 'income', f) - sum(cells, 'loss', f) - sum(cells, 'funding', f);

function series(seed: number) {
	const SD = { servicing: 0.01, fundingLine: 0.004, acquisition: 0.012, ops: 0.01 };
	const pair = (key: string, base: number, sd: number) => ({
		before: base * (1 + sd * z(seed, key + '|before')),
		after: base * (1 + sd * z(seed, key + '|after')),
		sd: base * sd
	});
	return {
		// Running costs sit outside risk-adjusted margin; kept small enough that the book still pays after them.
		servicing: pair('servicing', 24, SD.servicing),
		acquisition: pair('acquisition', 45, SD.acquisition),
		ops: pair('ops', 6, SD.ops)
	};
}

function build(seed: number): ModelBuild {
	const p = params(seed);
	const all = generate(seed, p);
	// What-if worlds for the metric scenarios and the report.
	const keepCutoff = generate(seed, p, { approvalFrom: { before: 'before', after: 'before' } });
	const onlyA = generate(seed, p, { approvalFrom: { before: 'before', after: 'after' }, only: ['A'] });
	const S = series(seed);
	const B = { period: 'before' } as const;
	const A = { period: 'after' } as const;
	const WEAK = ['D', 'E'] as const;
	const STRONG = ['A', 'B', 'C'] as const;

	// ── the metric tree, on the model's numbers
	const node = (cells: Cell[], per: Period) => {
		const f = { period: per };
		const apps = sum(cells, 'apps', f);
		const approved = sum(cells, 'approved', f);
		const funded = sum(cells, 'funded', f);
		const principal = sum(cells, 'principal', f);
		const income = sum(cells, 'income', f);
		const loss = sum(cells, 'loss', f);
		const funding = sum(cells, 'funding', f);
		return {
			ram: income - loss - funding,
			principal,
			marginRate: (income - loss - funding) / principal,
			loans: funded,
			avgLoan: principal / funded,
			apps,
			approval: approved / apps,
			takeUp: funded / approved,
			yield: income / principal,
			costRate: (loss + funding) / principal,
			lossRate: loss / principal,
			fundingRate: funding / principal,
			late: sum(cells, 'late', f),
			dpd: sum(cells, 'late', f) / funded
		};
	};
	const nb = node(all, 'before');
	const na = node(all, 'after');
	const vals = (k: keyof typeof nb) => ({ before: nb[k], after: na[k] });
	const metrics: MetricExport = {
		goal: 'ram',
		goalGoodWhen: 'up',
		tree: [
			{ id: 'ram', label: 'Risk-adjusted margin on new loans', format: 'usdc', values: vals('ram'), combine: 'product', children: ['principal', 'marginRate'] },
			{ id: 'principal', label: 'Principal funded', format: 'usdc', values: vals('principal'), combine: 'product', children: ['loans', 'avgLoan'] },
			{ id: 'loans', label: 'Loans funded', format: 'int', values: vals('loans'), combine: 'product', children: ['apps', 'approval', 'takeUp'] },
			{ id: 'apps', label: 'Applications completed', format: 'int', values: vals('apps') },
			{ id: 'approval', label: 'Approval rate', format: 'pct1', values: vals('approval') },
			{ id: 'takeUp', label: 'Take-up', format: 'pct1', values: vals('takeUp') },
			{ id: 'avgLoan', label: 'Average loan', format: 'usd0', values: vals('avgLoan') },
			{ id: 'marginRate', label: 'Risk-adjusted margin per dollar lent', format: 'pct2', values: vals('marginRate'), combine: 'difference', children: ['yield', 'costRate'] },
			{ id: 'yield', label: 'Interest and fees per dollar lent', format: 'pct2', values: vals('yield') },
			{ id: 'costRate', label: 'Expected loss and funding per dollar lent', format: 'pct2', values: vals('costRate'), combine: 'sum', children: ['lossRate', 'fundingRate'] },
			{ id: 'lossRate', label: 'Expected loss per dollar lent', format: 'pct2', values: vals('lossRate') },
			{ id: 'fundingRate', label: 'Funding cost per dollar lent', format: 'pct2', values: vals('fundingRate') }
		],
		candidates: [
			{ id: 'ram', label: 'Risk-adjusted margin on new loans', role: 'north-star', goodWhen: 'up' },
			{ id: 'apps', label: 'Applications completed', role: 'input', goodWhen: 'up' },
			{ id: 'marginRate', label: 'Risk-adjusted margin per dollar lent, by band', role: 'input', goodWhen: 'up' },
			{ id: 'dpd', label: '30+ DPD at month 3 on new vintages', role: 'guardrail', goodWhen: 'down' },
			{ id: 'approval', label: 'Approval rate', role: 'bad', goodWhen: 'up' },
			{ id: 'loans', label: 'Loans funded', role: 'bad', goodWhen: 'up' },
			{ id: 'lossRate', label: 'Expected loss per dollar lent', role: 'bad', goodWhen: 'down' }
		],
		scenarios: []
	};
	const nOnlyA = node(onlyA, 'after');
	metrics.scenarios = [
		{ id: 'this-quarter-approval', label: 'This quarter against last: approvals widened in bands D and E', candidate: 'approval', candidateBefore: nb.approval, candidateAfter: na.approval, goal: 'ram', goalBefore: nb.ram, goalAfter: na.ram },
		{ id: 'this-quarter-loans', label: 'This quarter against last: approvals widened in bands D and E', candidate: 'loans', candidateBefore: nb.loans, candidateAfter: na.loans, goal: 'ram', goalBefore: nb.ram, goalAfter: na.ram },
		{ id: 'band-a-only', label: 'This quarter, approving band A only', candidate: 'lossRate', candidateBefore: na.lossRate, candidateAfter: nOnlyA.lossRate, goal: 'ram', goalBefore: na.ram, goalAfter: nOnlyA.ram }
	];

	// ── cut: loans, approval and margin per loan by band
	// Margin per loan is a ratio, not a count: the total row leaves it blank (rows don't add to it).
	const bandRow = (id: string, label: string, f: Filter, isTotal = false): Row => {
		const v = (per: Period) => {
			const g = { ...f, period: per };
			return { loans: sum(all, 'funded', g), appr: sum(all, 'approved', g) / sum(all, 'apps', g), perLoan: ram(all, g) / sum(all, 'funded', g) };
		};
		const b = v('before');
		const a = v('after');
		return { id, label, values: { loansB: b.loans, loansA: a.loans, apprB: b.appr, apprA: a.appr, perLoanB: isTotal ? null : b.perLoan, perLoanA: isTotal ? null : a.perLoan } };
	};
	const bandsCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'loansB', label: 'Last quarter', group: 'Loans funded', format: 'int' },
			{ id: 'loansA', label: 'This quarter', group: 'Loans funded', format: 'int' },
			{ id: 'apprB', label: 'Last quarter', group: 'Approval rate', format: 'pct1' },
			{ id: 'apprA', label: 'This quarter', group: 'Approval rate', format: 'pct1' },
			{ id: 'perLoanB', label: 'Last quarter', group: 'Risk-adjusted margin per loan', format: 'usd0' },
			{ id: 'perLoanA', label: 'This quarter', group: 'Risk-adjusted margin per loan', format: 'usd0' }
		],
		rows: BANDS.map((b) => bandRow(b, `Band ${b}`, { bands: [b] })),
		total: bandRow('total', 'All bands', {}, true)
	};

	// ── cut: applications by band (share)
	const appsCut: BarsData = {
		view: 'bars',
		measure: 'Share of applications completed',
		format: 'pct1',
		categories: BANDS.map((b) => ({
			id: b,
			label: `Band ${b}`,
			before: sum(all, 'apps', { ...B, bands: [b] }) / sum(all, 'apps', B),
			after: sum(all, 'apps', { ...A, bands: [b] }) / sum(all, 'apps', A),
			nBefore: sum(all, 'apps', { ...B, bands: [b] }),
			nAfter: sum(all, 'apps', { ...A, bands: [b] })
		}))
	};

	// ── cut: price and expected loss per $100 lent, by band
	const per100 = (m: Measure, f: Filter) => (100 * sum(all, m, f)) / sum(all, 'principal', f);
	const pricingCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'yB', label: 'Last quarter', group: 'Interest and fees per $100 lent', format: 'idx1' },
			{ id: 'yA', label: 'This quarter', group: 'Interest and fees per $100 lent', format: 'idx1' },
			{ id: 'lB', label: 'Last quarter', group: 'Expected loss per $100 lent', format: 'idx1' },
			{ id: 'lA', label: 'This quarter', group: 'Expected loss per $100 lent', format: 'idx1' }
		],
		rows: BANDS.map((b) => ({
			id: b,
			label: `Band ${b}`,
			values: { yB: per100('income', { ...B, bands: [b] }), yA: per100('income', { ...A, bands: [b] }), lB: per100('loss', { ...B, bands: [b] }), lA: per100('loss', { ...A, bands: [b] }) }
		})),
		total: { id: 'total', label: 'All bands', values: { yB: per100('income', B), yA: per100('income', A), lB: per100('loss', B), lA: per100('loss', A) } }
	};

	// ── cut: funding and running costs (rule-out)
	const fundingCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'fundingRate', label: 'Funding cost per $100 lent, over the loan', format: 'idx1', before: 100 * nb.fundingRate, after: 100 * na.fundingRate },
			{ id: 'servicing', label: 'Servicing cost per loan a year, $', format: 'idx1', before: S.servicing.before, after: S.servicing.after },
			{ id: 'acquisition', label: 'Marketing cost per funded loan, $', format: 'idx1', before: S.acquisition.before, after: S.acquisition.after },
			{ id: 'ops', label: 'Underwriting cost per application, $', format: 'idx1', before: S.ops.before, after: S.ops.after }
		]
	};

	// ── cut: monthly vintages' 30+ DPD at month 3
	const monthly = PERIODS.flatMap((per) =>
		MONTHS.map((mo) => ({ x: MONTH_LABEL[per][mo], period: per, value: sum(all, 'late', { period: per, month: mo }) / sum(all, 'funded', { period: per, month: mo }) }))
	);
	const vintagesCut: TrendData = {
		view: 'trend',
		format: 'pct2',
		series: [{ id: 'dpd', label: '30+ DPD at month 3, by month of funding', points: monthly }]
	};

	// ── cut: risk-adjusted margin bridge (costs negative, so rows sum to the margin)
	const bridgeRow = (id: string, label: string, m: Measure | 'ram', sign: 1 | -1): Row => {
		const amt = (per: Period) => (m === 'ram' ? ram(all, { period: per }) : sign * sum(all, m, { period: per }));
		return {
			id,
			label,
			values: { amtB: amt('before'), amtA: amt('after'), rateB: amt('before') / nb.principal, rateA: amt('after') / na.principal }
		};
	};
	const bridgeCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'amtB', label: 'Last quarter', group: 'Amount', format: 'usd0' },
			{ id: 'amtA', label: 'This quarter', group: 'Amount', format: 'usd0' },
			{ id: 'rateB', label: 'Last quarter', group: 'Per dollar lent', format: 'pct2' },
			{ id: 'rateA', label: 'This quarter', group: 'Per dollar lent', format: 'pct2' }
		],
		rows: [bridgeRow('income', 'Interest and fees', 'income', 1), bridgeRow('loss', 'Expected loss', 'loss', -1), bridgeRow('funding', 'Funding cost', 'funding', -1)],
		total: bridgeRow('total', 'Risk-adjusted margin', 'ram', 1)
	};

	// ── cut: application funnel by band group
	const funnelSeg = (id: string, label: string, bands?: readonly Band[]) => ({
		id,
		label,
		steps: (
			[
				['apps', 'Applications completed'],
				['approved', 'Approved'],
				['funded', 'Loans funded']
			] as const
		).map(([m, l]) => ({ id: m, label: l, before: sum(all, m, { ...B, bands }), after: sum(all, m, { ...A, bands }) }))
	});
	const funnelCut: FunnelData = {
		view: 'funnel',
		segments: [funnelSeg('all', 'All bands'), funnelSeg('strong', 'Bands A to C', STRONG), funnelSeg('weak', 'Bands D and E', WEAK)]
	};

	// ── facts
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const weakRam = ram(all, { ...A, bands: WEAK });
	const weakRamB = ram(all, { ...B, bands: WEAK });
	const nKeep = node(keepCutoff, 'after');
	const volumeOnly = nb.ram * (na.principal / nb.principal - 1);
	const shareOf = (per: Period, bands: readonly Band[], m: Measure) => sum(all, m, { period: per, bands }) / sum(all, m, { period: per });
	const meanOf = (per: Period) => monthly.filter((q) => q.period === per).reduce((a, q) => a + q.value, 0) / 3;
	const perLoan = (band: Band, per: Period) => bandsCut.rows.find((r) => r.id === band)!.values[per === 'before' ? 'perLoanB' : 'perLoanA'] as number;
	const facts: Record<string, Fact> = {
		'approval.before': F(nb.approval, 'pct1'),
		'approval.after': F(na.approval, 'pct1'),
		'approval.changePp': F(100 * (na.approval - nb.approval), 'pp1'),
		'loans.before': F(nb.loans, 'int'),
		'loans.after': F(na.loans, 'int'),
		'loans.growth': F(na.loans / nb.loans - 1, 'rel1'),
		'principal.before': F(nb.principal, 'usdc'),
		'principal.after': F(na.principal, 'usdc'),
		'principal.growth': F(na.principal / nb.principal - 1, 'rel1'),
		'ram.before': F(nb.ram, 'usdc'),
		'ram.after': F(na.ram, 'usdc'),
		'ram.growth': F(na.ram / nb.ram - 1, 'rel1'),
		'ram.change': F(na.ram - nb.ram, 'usdc'),
		'apps.growth': F(na.apps / nb.apps - 1, 'rel1'),
		'marginRate.before': F(nb.marginRate, 'pct2'),
		'marginRate.after': F(na.marginRate, 'pct2'),
		'yield.before': F(nb.yield, 'pct2'),
		'yield.after': F(na.yield, 'pct2'),
		'lossRate.before': F(nb.lossRate, 'pct2'),
		'lossRate.after': F(na.lossRate, 'pct2'),
		'dpd.before': F(meanOf('before'), 'pct2'),
		'dpd.after': F(meanOf('after'), 'pct2'),
		'weak.shareLoansBefore': F(shareOf('before', WEAK, 'funded'), 'pct1'),
		'weak.shareLoansAfter': F(shareOf('after', WEAK, 'funded'), 'pct1'),
		'weak.shareAppsBefore': F(shareOf('before', WEAK, 'apps'), 'pct1'),
		'weak.shareAppsAfter': F(shareOf('after', WEAK, 'apps'), 'pct1'),
		'weak.ram': F(weakRam, 'usdc'),
		'weak.ramBefore': F(weakRamB, 'usdc'),
		'weak.loansAfter': F(sum(all, 'funded', { ...A, bands: WEAK }), 'int'),
		'weak.perLoanD': F(perLoan('D', 'after'), 'usd0'),
		'weak.perLoanE': F(perLoan('E', 'after'), 'usd0'),
		'strong.ramChange': F(ram(all, { ...A, bands: STRONG }) - ram(all, { ...B, bands: STRONG }), 'usdc'),
		'volume.only': F(volumeOnly, 'usdc'),
		'volume.marginEffect': F(na.ram - nb.ram - volumeOnly, 'usdc'),
		'keep.ram': F(nKeep.ram, 'usdc'),
		'keep.gain': F(nKeep.ram - na.ram, 'usdc'),
		'keep.loans': F(nKeep.loans, 'int'),
		'bandA.lossRate': F(nOnlyA.lossRate, 'pct2'),
		'bandA.ram': F(nOnlyA.ram, 'usdc')
	};

	// ── signals (the evidence claims, checked)
	const pairFlat = (x: { before: number; after: number; sd: number }) => Math.abs(x.after - x.before) <= 4 * Math.SQRT2 * x.sd;
	const apprUp = (b: Band) => {
		const f = { bands: [b] as const };
		return sum(all, 'approved', { ...A, ...f }) / sum(all, 'apps', { ...A, ...f }) >= 2 * (sum(all, 'approved', { ...B, ...f }) / sum(all, 'apps', { ...B, ...f }));
	};
	const apprFlat = (b: Band) => isFlat(sum(all, 'approved', { ...B, bands: [b] }), sum(all, 'apps', { ...B, bands: [b] }), sum(all, 'approved', { ...A, bands: [b] }), sum(all, 'apps', { ...A, bands: [b] }));
	// Per-dollar rates carry relative noise rateSd in each period: flat = within 4·√2 of it.
	const rateFlat = (m: 'income' | 'loss', b: Band) => {
		const rb = sum(all, m, { ...B, bands: [b] }) / sum(all, 'principal', { ...B, bands: [b] });
		const ra = sum(all, m, { ...A, bands: [b] }) / sum(all, 'principal', { ...A, bands: [b] });
		return Math.abs(ra - rb) <= 4 * Math.SQRT2 * p.rateSd * rb * 1.01;
	};
	const sdMean = Math.sqrt(meanOf('before') * (1 - meanOf('before')) / (nb.loans / 3)) / Math.sqrt(3);
	const signals: Record<string, boolean> = {
		weakApprovalUp: apprUp('D') && apprUp('E') && STRONG.every(apprFlat),
		weakBandsLoseMoney: perLoan('D', 'after') < 0 && perLoan('E', 'after') < 0 && STRONG.every((b) => perLoan(b, 'after') > 0),
		bandMarginFlat: BANDS.every((b) => rateFlat('income', b) && rateFlat('loss', b)),
		appMixFlat: BANDS.every((b) => isFlat(sum(all, 'apps', { ...B, bands: [b] }), nb.apps, sum(all, 'apps', { ...A, bands: [b] }), na.apps)),
		yieldFlatByBand: BANDS.every((b) => rateFlat('income', b)),
		weakBandsNegativeMargin: (['D', 'E'] as const).every((b) => {
			const f = { ...A, bands: [b] };
			return sum(all, 'income', f) < sum(all, 'loss', f) + sum(all, 'funding', f);
		}),
		fundingFlat: Math.abs(na.fundingRate - nb.fundingRate) <= 4 * Math.SQRT2 * p.rateSd * nb.fundingRate * 1.01 && pairFlat(S.servicing) && pairFlat(S.acquisition) && pairFlat(S.ops),
		dpdStepUp: meanOf('after') - meanOf('before') > 4 * Math.SQRT2 * sdMean,
		lossRateUp: na.lossRate >= nb.lossRate + 0.02,
		blendedYieldUp: na.yield > nb.yield + 0.005,
		appsGrewEvenly: STRONG.every((b) => sum(all, 'apps', { ...A, bands: [b] }) > sum(all, 'apps', { ...B, bands: [b] })) && WEAK.every((b) => sum(all, 'apps', { ...A, bands: [b] }) > sum(all, 'apps', { ...B, bands: [b] }))
	};

	// ── identity checks
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number, tol = 1e-6) => checks.push({ name, ok: Math.abs(a - b) <= tol, detail: `${a} vs ${b}` });
	eq('bridge rows sum to the margin (this quarter)', ['income', 'loss', 'funding'].reduce((a, id) => a + (bridgeCut.rows.find((r) => r.id === id)!.values.amtA as number), 0), na.ram);
	eq('band table loans sum to the KPI', BANDS.reduce((a, b) => a + (bandsCut.rows.find((r) => r.id === b)!.values.loansA as number), 0), na.loans);
	eq('funnel funded = loans KPI', funnelCut.segments[0].steps[2].after, na.loans);
	eq('funnel strong + weak = total (approved, this quarter)', funnelCut.segments[1].steps[1].after + funnelCut.segments[2].steps[1].after, funnelCut.segments[0].steps[1].after);
	eq('application bars sum to the total', appsCut.categories.reduce((a, c) => a + (c.nAfter ?? 0), 0), na.apps);
	eq('vintage months sum to the quarter (late loans)', MONTHS.reduce((a: number, mo) => a + sum(all, 'late', { ...A, month: mo }), 0), na.late);
	checks.push({ name: 'approval rate and loans funded rose', ok: na.approval > nb.approval && na.loans > nb.loans });
	checks.push({ name: 'risk-adjusted margin fell (by at least 8%)', ok: na.ram < 0.92 * nb.ram, detail: (na.ram / nb.ram - 1).toFixed(3) });
	checks.push({ name: 'keeping last quarter’s approval rates would have earned more this quarter', ok: nKeep.ram > na.ram });
	checks.push({ name: 'bands A to C still grew their margin', ok: ram(all, { ...A, bands: STRONG }) > ram(all, { ...B, bands: STRONG }) });

	// ── numeric questions
	const shownFact = (name: string) => round(facts[name].value as number, facts[name].format);
	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: (d) => d.cell('bridge', 'total', 'amtB') * shownFact('principal.growth'),
			wrong: {
				'whole-change': (d) => d.cell('bridge', 'total', 'amtA') - d.cell('bridge', 'total', 'amtB'),
				'new-margin': (d) => (d.cell('bridge', 'total', 'amtA') * shownFact('principal.growth')) / (1 + shownFact('principal.growth')),
				'loan-growth': (d) => d.cell('bridge', 'total', 'amtB') * shownFact('loans.growth')
			}
		},
		q2: {
			fromDisplay: (d) => d.cell('bands', 'D', 'loansA') * d.cell('bands', 'D', 'perLoanA') + d.cell('bands', 'E', 'loansA') * d.cell('bands', 'E', 'perLoanA'),
			wrong: {
				'last-quarter': (d) => d.cell('bands', 'D', 'loansB') * d.cell('bands', 'D', 'perLoanB') + d.cell('bands', 'E', 'loansB') * d.cell('bands', 'E', 'perLoanB'),
				'band-e-only': (d) => d.cell('bands', 'E', 'loansA') * d.cell('bands', 'E', 'perLoanA'),
				'extra-loans-only': (d) =>
					(d.cell('bands', 'D', 'loansA') - d.cell('bands', 'D', 'loansB')) * d.cell('bands', 'D', 'perLoanA') +
					(d.cell('bands', 'E', 'loansA') - d.cell('bands', 'E', 'loansB')) * d.cell('bands', 'E', 'perLoanA')
			}
		}
	};

	const m = (x: number) => (x / 1e6).toFixed(2) + 'M';
	const report = [
		`RAM ${m(nb.ram)} → ${m(na.ram)} (${((na.ram / nb.ram - 1) * 100).toFixed(1)}%); volume only ${m(volumeOnly)}; margin-rate effect ${m(na.ram - nb.ram - volumeOnly)}`,
		`approval ${(100 * nb.approval).toFixed(1)}% → ${(100 * na.approval).toFixed(1)}%; loans ${nb.loans} → ${na.loans}; D+E RAM ${m(weakRamB)} → ${m(weakRam)}; keep last quarter's approvals: ${m(nKeep.ram)}`,
		`per loan this quarter: ${BANDS.map((b) => `${b} ${perLoan(b, 'after').toFixed(0)}`).join(' · ')}; band A only: loss rate ${(100 * nOnlyA.lossRate).toFixed(2)}%, RAM ${m(nOnlyA.ram)}`
	];

	return {
		cuts: { bands: bandsCut, applications: appsCut, pricing: pricingCut, funding: fundingCut, vintages: vintagesCut, bridge: bridgeCut, funnel: funnelCut },
		facts,
		signals,
		methods,
		checks,
		cells: all.map((c) => ({ ...c })),
		report,
		metrics
	};
}

const model: CaseModel = { build };
export default model;
