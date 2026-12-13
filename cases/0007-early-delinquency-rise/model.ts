// Case 0007: early arrears rose on new loans (RCA, lending, hard).
//
// Story: two injected effects on an otherwise steady loan book.
//   mix      comparison-site loans grow far faster than the other channels. Comparison-site
//            borrowers repay exactly like other borrowers with the same score band (so "the
//            channel is worse" is false), but they sit more often in bands D and E, so the
//            blended late rate rises with no band getting worse: a mix shift. Cut by channel
//            first and the comparison sites look like the problem (the misleading cut).
//   waiver   from April, band C applicants asking for $8,000 or less no longer upload payslips.
//            Those loans go late about twice as often: a real rate change, in one place.
//   decoys   living costs (older loans and strong bands are flat) and a new collections dialler
//            (cure and contact rates are flat).
// Everything below is a roll-up of one cell table (period × channel × band × loan size);
// attribution is "world with vs without" each effect.

import {
	decompose,
	draw,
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
	type TilesData,
	type TrendData
} from '../../src/lib/case-kit/index.ts';

const CHANNELS = ['direct', 'partner', 'comparison'] as const;
const BANDS = ['A', 'B', 'C', 'D', 'E'] as const;
const SIZES = ['small', 'large'] as const;
const PERIODS = ['before', 'after'] as const;
type Channel = (typeof CHANNELS)[number];
type Band = (typeof BANDS)[number];
type Size = (typeof SIZES)[number];
type Period = (typeof PERIODS)[number];

const WAIVER_LIMIT = 8_000;
const CHANNEL_LABEL: Record<Channel, string> = { direct: 'Own website', partner: 'Partner app', comparison: 'Comparison sites' };

interface World {
	mix: boolean;
	waiver: boolean;
}

interface Cell {
	period: Period;
	channel: Channel;
	band: Band;
	size: Size;
	loans: number;
	late: number;
	principal: number;
}

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const raw = { direct: j('share.direct', 0.46, 0.015), partner: j('share.partner', 0.32, 0.015), comparison: j('share.comparison', 0.22, 0.012) };
	const s = raw.direct + raw.partner + raw.comparison;
	return {
		loans0: Math.round(j('loans0', 108_000, 3_000)),
		share0: { direct: raw.direct / s, partner: raw.partner / s, comparison: raw.comparison / s } as Record<Channel, number>,
		growth: { direct: j('growth.direct', 0.94, 0.02), partner: j('growth.partner', 0.97, 0.02), comparison: j('growth.comparison', 2.7, 0.06) } as Record<Channel, number>,
		// Score-band mix of each channel's loans (comparison sites skew to D and E).
		bandMix: {
			direct: { A: 0.3, B: 0.3, C: 0.22, D: 0.12, E: 0.06 },
			partner: { A: 0.24, B: 0.29, C: 0.24, D: 0.15, E: 0.08 },
			comparison: { A: 0.05, B: 0.13, C: 0.22, D: 0.3, E: 0.3 }
		} as Record<Channel, Record<Band, number>>,
		// Share of each band's loans at or under the waiver limit.
		smallShare: { A: 0.4, B: 0.48, C: 0.55, D: 0.6, E: 0.66 } as Record<Band, number>,
		// 30+ DPD at month 3, by band: the same in every channel and loan size.
		rate: { A: j('rate.A', 0.012, 0.001), B: j('rate.B', 0.022, 0.0015), C: j('rate.C', 0.04, 0.002), D: j('rate.D', 0.082, 0.003), E: j('rate.E', 0.158, 0.005) } as Record<Band, number>,
		waiverLift: j('waiverLift', 1.9, 0.05),
		amount: { small: j('amount.small', 5_200, 150), large: j('amount.large', 13_400, 400) } as Record<Size, number>
	};
}
type Params = ReturnType<typeof params>;

function generate(seed: number, p: Params, w: World): Cell[] {
	const cells: Cell[] = [];
	// Without the mix effect, every channel grows at the blended rate: same total, earlier shares.
	const totalAfter = CHANNELS.reduce((a, c) => a + p.loans0 * p.share0[c] * p.growth[c], 0);
	for (const period of PERIODS)
		for (const channel of CHANNELS) {
			const total =
				period === 'before' ? p.loans0 * p.share0[channel] : w.mix ? p.loans0 * p.share0[channel] * p.growth[channel] : totalAfter * p.share0[channel];
			for (const band of BANDS)
				for (const size of SIZES) {
					const k = `${period}|${channel}|${band}|${size}`;
					const share = size === 'small' ? p.smallShare[band] : 1 - p.smallShare[band];
					const loans = Math.round(total * p.bandMix[channel][band] * share);
					const waived = w.waiver && period === 'after' && band === 'C' && size === 'small';
					const late = draw(seed, k + '|late', loans, p.rate[band] * (waived ? p.waiverLift : 1));
					const principal = Math.round(loans * p.amount[size] * (1 + 0.01 * z(seed, k + '|amt')));
					cells.push({ period, channel, band, size, loans, late, principal });
				}
		}
	return cells;
}

type Filter = Partial<Pick<Cell, 'period' | 'channel' | 'band' | 'size'>> & { bands?: readonly Band[] };
type Measure = 'loans' | 'late' | 'principal';
function sum(cells: Cell[], m: Measure, f: Filter = {}): number {
	let t = 0;
	for (const c of cells) {
		if (f.period && c.period !== f.period) continue;
		if (f.channel && c.channel !== f.channel) continue;
		if (f.band && c.band !== f.band) continue;
		if (f.bands && !f.bands.includes(c.band)) continue;
		if (f.size && c.size !== f.size) continue;
		t += c[m];
	}
	return t;
}
const rate = (cells: Cell[], f: Filter = {}) => sum(cells, 'late', f) / sum(cells, 'loans', f);

// Series that are not roll-ups of the cells (rule-out and context cuts), with stated noise.
function series(seed: number) {
	const SD = { seasoned: 0.025, cure: 0.006, contact: 0.006, promises: 0.008, collectors: 0.01, instant: 0.006, hours: 0.02 };
	const pair = (key: string, base: number, sd: number, after = base) => ({
		before: base * (1 + sd * z(seed, key + '|before')),
		after: after * (1 + sd * z(seed, key + '|after')),
		sd: base * sd
	});
	const months = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep'];
	const seasonedBase = 0.031 + uniform(seed, 'seasoned.base', -0.002, 0.002);
	const seasoned = months.map((m, i) => ({
		x: m,
		period: (i < 3 ? 'before' : 'after') as 'before' | 'after',
		value: seasonedBase * (1 + SD.seasoned * z(seed, `seasoned|${i}`))
	}));
	const instant0 = 0.36 + uniform(seed, 'instant.base', -0.02, 0.02);
	return {
		SD,
		seasoned,
		seasonedBase,
		cure: pair('cure', 0.47, SD.cure),
		contact: pair('contact', 0.81, SD.contact),
		promises: pair('promises', 0.62, SD.promises),
		collectors: pair('collectors', 64, SD.collectors),
		instant: pair('instant', instant0, SD.instant, instant0 + 0.11),
		hours: pair('hours', 5.6, SD.hours, 3.4)
	};
}

function build(seed: number): ModelBuild {
	const p = params(seed);
	const all = generate(seed, p, { mix: true, waiver: true });
	const none = generate(seed, p, { mix: false, waiver: false });
	const onlyMix = generate(seed, p, { mix: true, waiver: false });
	const onlyWaiver = generate(seed, p, { mix: false, waiver: true });
	const S = series(seed);
	const B = { period: 'before' } as const;
	const A = { period: 'after' } as const;
	const blended = (cells: Cell[], per: Period) => rate(cells, { period: per });

	// ── decomposition by band (the site's convention)
	const dec = decompose(
		BANDS.map((b) => ({
			id: b,
			before: { n: sum(all, 'loans', { ...B, band: b }), x: sum(all, 'late', { ...B, band: b }) },
			after: { n: sum(all, 'loans', { ...A, band: b }), x: sum(all, 'late', { ...A, band: b }) }
		}))
	);
	// the same split by channel, for the report
	const decCh = decompose(
		CHANNELS.map((c) => ({
			id: c,
			before: { n: sum(all, 'loans', { ...B, channel: c }), x: sum(all, 'late', { ...B, channel: c }) },
			after: { n: sum(all, 'loans', { ...A, channel: c }), x: sum(all, 'late', { ...A, channel: c }) }
		}))
	);

	// ── a "loans, share, late, rate" row, used by the channel and band tables
	const mixRow = (id: string, label: string, f: Filter, isTotal = false): Row => {
		const lb = sum(all, 'loans', { ...B, ...f });
		const la = sum(all, 'loans', { ...A, ...f });
		const xb = sum(all, 'late', { ...B, ...f });
		const xa = sum(all, 'late', { ...A, ...f });
		return {
			id,
			label,
			values: {
				loansB: lb,
				loansA: la,
				shareB: isTotal ? null : lb / sum(all, 'loans', B),
				shareA: isTotal ? null : la / sum(all, 'loans', A),
				lateB: xb,
				lateA: xa,
				rateB: xb / lb,
				rateA: xa / la,
				change: (xa / la - xb / lb) * 10_000
			}
		};
	};
	const mixColumns: TableData['columns'] = [
		{ id: 'loansB', label: 'Earlier', group: 'Loans funded', format: 'int' },
		{ id: 'loansA', label: 'Recent', group: 'Loans funded', format: 'int' },
		{ id: 'shareB', label: 'Share, earlier', group: 'Loans funded', format: 'pct1', share: true },
		{ id: 'shareA', label: 'Share, recent', group: 'Loans funded', format: 'pct1', share: true },
		{ id: 'lateB', label: 'Earlier', group: '30+ days late at month 3', format: 'int' },
		{ id: 'lateA', label: 'Recent', group: '30+ days late at month 3', format: 'int' },
		{ id: 'rateB', label: 'Earlier', group: '30+ DPD at month 3', format: 'pct2', rate: { num: 'lateB', den: 'loansB' } },
		{ id: 'rateA', label: 'Recent', group: '30+ DPD at month 3', format: 'pct2', rate: { num: 'lateA', den: 'loansA' } },
		{ id: 'change', label: 'Change', group: '30+ DPD at month 3', format: 'bps' }
	];
	const channelCut: TableData = {
		view: 'table',
		columns: mixColumns,
		rows: CHANNELS.map((c) => mixRow(c, CHANNEL_LABEL[c], { channel: c })),
		total: mixRow('total', 'All channels', {}, true)
	};
	const bandsCut: TableData = {
		view: 'table',
		columns: mixColumns,
		rows: BANDS.map((b) => mixRow(b, `Band ${b}`, { band: b })),
		total: mixRow('total', 'All bands', {}, true)
	};

	// ── cut: band × channel, recent vintages
	const crossRow = (id: string, label: string, f: Filter): Row => {
		const values: Record<string, number> = {};
		for (const c of CHANNELS) {
			const n = sum(all, 'loans', { ...A, ...f, channel: c });
			const x = sum(all, 'late', { ...A, ...f, channel: c });
			values[`n_${c}`] = n;
			values[`x_${c}`] = x;
			values[`r_${c}`] = x / n;
		}
		return { id, label, values };
	};
	const crossCut: TableData = {
		view: 'table',
		columns: [
			...CHANNELS.map((c) => ({ id: `n_${c}`, label: CHANNEL_LABEL[c], group: 'Loans funded, recent', format: 'int' as const })),
			...CHANNELS.map((c) => ({ id: `x_${c}`, label: CHANNEL_LABEL[c], group: '30+ days late at month 3', format: 'int' as const })),
			...CHANNELS.map((c) => ({ id: `r_${c}`, label: CHANNEL_LABEL[c], group: '30+ DPD at month 3', format: 'pct2' as const, rate: { num: `x_${c}`, den: `n_${c}` } }))
		],
		rows: BANDS.map((b) => crossRow(b, `Band ${b}`, { band: b })),
		total: crossRow('total', 'All bands', {})
	};

	// ── cut: income verification route
	const routeRow = (id: string, label: string, f: Filter): Row => {
		const lb = sum(all, 'loans', { ...B, ...f });
		const la = sum(all, 'loans', { ...A, ...f });
		const xb = sum(all, 'late', { ...B, ...f });
		const xa = sum(all, 'late', { ...A, ...f });
		return { id, label, values: { loansB: lb, loansA: la, lateB: xb, lateA: xa, rateB: xb / lb, rateA: xa / la } };
	};
	const routeCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'loansB', label: 'Earlier', group: 'Loans funded', format: 'int' },
			{ id: 'loansA', label: 'Recent', group: 'Loans funded', format: 'int' },
			{ id: 'lateB', label: 'Earlier', group: '30+ days late at month 3', format: 'int' },
			{ id: 'lateA', label: 'Recent', group: '30+ days late at month 3', format: 'int' },
			{ id: 'rateB', label: 'Earlier', group: '30+ DPD at month 3', format: 'pct2', rate: { num: 'lateB', den: 'loansB' } },
			{ id: 'rateA', label: 'Recent', group: '30+ DPD at month 3', format: 'pct2', rate: { num: 'lateA', den: 'loansA' } }
		],
		rows: [
			routeRow('ab', 'Bands A and B: payslips not asked', { bands: ['A', 'B'] }),
			routeRow('c-small', 'Band C, $8,000 or less: payslips asked earlier, waived recently', { band: 'C', size: 'small' }),
			routeRow('c-large', 'Band C, over $8,000: payslips asked', { band: 'C', size: 'large' }),
			routeRow('de', 'Bands D and E: payslips asked', { bands: ['D', 'E'] })
		],
		total: routeRow('total', 'All loans', {})
	};

	// ── cut: decision speed (two series, and the payslip share as a roll-up of the cells)
	const payslipShare = (per: Period) => {
		const asked = sum(all, 'loans', { period: per, bands: ['C', 'D', 'E'] }) - (per === 'after' ? sum(all, 'loans', { ...A, band: 'C', size: 'small' }) : 0);
		return asked / sum(all, 'loans', { period: per });
	};
	const speedCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'instant', label: 'Applications decided within a minute', format: 'pct1', before: S.instant.before, after: S.instant.after },
			{ id: 'hours', label: 'Median hours from application to decision', format: 'idx1', before: S.hours.before, after: S.hours.after },
			{ id: 'payslip', label: 'Funded loans whose applicants uploaded payslips', format: 'pct1', before: payslipShare('before'), after: payslipShare('after') }
		]
	};

	// ── rule-out cuts
	const seasonedCut: TrendData = {
		view: 'trend',
		format: 'pct2',
		series: [{ id: 'seasoned', label: '30+ DPD on loans funded more than a year earlier', points: S.seasoned }]
	};
	const collectionsCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'cure', label: 'Late loans brought up to date before thirty days', format: 'pct1', before: S.cure.before, after: S.cure.after },
			{ id: 'contact', label: 'Late borrowers reached within three days', format: 'pct1', before: S.contact.before, after: S.contact.after },
			{ id: 'promises', label: 'Promises to pay that were kept', format: 'pct1', before: S.promises.before, after: S.promises.after },
			{ id: 'collectors', label: 'Collectors on shift, daily average', format: 'idx1', before: S.collectors.before, after: S.collectors.after }
		]
	};

	// ── world-diffs (on the blended rate, in bps, and in late loans)
	const dRate = (w: Cell[]) => (blended(w, 'after') - blended(w, 'before')) * 10_000;
	const eMix = dRate(onlyMix) - dRate(none);
	const eWaiver = dRate(onlyWaiver) - dRate(none);
	const interaction = dRate(all) - dRate(none) - eMix - eWaiver;
	const lateFromWaiver = sum(all, 'late', A) - sum(onlyMix, 'late', A);

	// ── waiver figures (Q3)
	const wN = sum(all, 'loans', { ...A, band: 'C', size: 'small' });
	const wX = sum(all, 'late', { ...A, band: 'C', size: 'small' });
	const cLargeRateA = rate(all, { ...A, band: 'C', size: 'large' });
	const excessLate = wN * (wX / wN - cLargeRateA);

	// ── facts
	const lB = sum(all, 'loans', B);
	const lA = sum(all, 'loans', A);
	const xB = sum(all, 'late', B);
	const xA = sum(all, 'late', A);
	const pB = sum(all, 'principal', B);
	const pA = sum(all, 'principal', A);
	const compB = sum(all, 'loans', { ...B, channel: 'comparison' });
	const compA = sum(all, 'loans', { ...A, channel: 'comparison' });
	const deShare = (f: Filter) => sum(all, 'loans', { ...A, ...f, bands: ['D', 'E'] }) / sum(all, 'loans', { ...A, ...f });
	const otherDeShare = (sum(all, 'loans', { ...A, channel: 'direct', bands: ['D', 'E'] }) + sum(all, 'loans', { ...A, channel: 'partner', bands: ['D', 'E'] })) /
		(sum(all, 'loans', { ...A, channel: 'direct' }) + sum(all, 'loans', { ...A, channel: 'partner' }));
	const weakShare = (per: Period) => sum(all, 'loans', { period: per, bands: ['D', 'E'] }) / sum(all, 'loans', { period: per });
	const meanOf = (pts: { period: string; value: number }[], per: string) => {
		const v = pts.filter((q) => q.period === per).map((q) => q.value);
		return v.reduce((a, b) => a + b, 0) / v.length;
	};
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const facts: Record<string, Fact> = {
		'dpd.before': F(xB / lB, 'pct2'),
		'dpd.after': F(xA / lA, 'pct2'),
		'dpd.changeBps': F((xA / lA - xB / lB) * 10_000, 'bps'),
		'loans.before': F(lB, 'int'),
		'loans.after': F(lA, 'int'),
		'loans.growth': F(lA / lB - 1, 'rel1'),
		'late.before': F(xB, 'int'),
		'late.after': F(xA, 'int'),
		'late.growth': F(xA / xB - 1, 'rel1'),
		'principal.before': F(pB, 'usdc'),
		'principal.after': F(pA, 'usdc'),
		'principal.growth': F(pA / pB - 1, 'rel1'),
		'comparison.growth': F(compA / compB - 1, 'rel1'),
		'comparison.shareBefore': F(compB / lB, 'pct1'),
		'comparison.shareAfter': F(compA / lA, 'pct1'),
		'comparison.rateAfter': F(rate(all, { ...A, channel: 'comparison' }), 'pct2'),
		'comparison.weakShare': F(deShare({ channel: 'comparison' }), 'pct1'),
		'other.weakShare': F(otherDeShare, 'pct1'),
		'weak.shareBefore': F(weakShare('before'), 'pct1'),
		'weak.shareAfter': F(weakShare('after'), 'pct1'),
		'waiver.limit': F(WAIVER_LIMIT, 'usd0'),
		'waiver.loans': F(wN, 'int'),
		'waiver.rate': F(wX / wN, 'pct2'),
		'waiver.rateBefore': F(rate(all, { ...B, band: 'C', size: 'small' }), 'pct2'),
		'waiver.verifiedRate': F(cLargeRateA, 'pct2'),
		'waiver.excessLate': F(excessLate, 'int'),
		'waiver.lateWorld': F(lateFromWaiver, 'int'),
		'waiver.bpsWorld': F(eWaiver, 'bps'),
		'mix.bpsWorld': F(eMix, 'bps'),
		'bandC.rateBefore': F(rate(all, { ...B, band: 'C' }), 'pct2'),
		'bandC.rateAfter': F(rate(all, { ...A, band: 'C' }), 'pct2'),
		'decomp.totalBps': F(dec.total * 10_000, 'bps'),
		'decomp.mixBps': F(dec.mix * 10_000, 'bps'),
		'decomp.rateBps': F(dec.rate * 10_000, 'bps'),
		'decomp.mixShare': F(dec.mix / dec.total, 'pct1'),
		'decomp.bandCRateBps': F(dec.bySegment.C.rate * 10_000, 'bps'),
		'decomp.otherRateBps': F((dec.rate - dec.bySegment.C.rate) * 10_000, 'bps'),
		'seasoned.before': F(meanOf(S.seasoned, 'before'), 'pct2'),
		'seasoned.after': F(meanOf(S.seasoned, 'after'), 'pct2'),
		'speed.instantBefore': F(S.instant.before, 'pct1'),
		'speed.instantAfter': F(S.instant.after, 'pct1')
	};

	// ── signals (the evidence claims, checked)
	const flatRate = (f: Filter) => isFlat(sum(all, 'late', { ...B, ...f }), sum(all, 'loans', { ...B, ...f }), sum(all, 'late', { ...A, ...f }), sum(all, 'loans', { ...A, ...f }));
	const upRate = (f: Filter) => isDown(sum(all, 'late', { ...A, ...f }), sum(all, 'loans', { ...A, ...f }), sum(all, 'late', { ...B, ...f }), sum(all, 'loans', { ...B, ...f }));
	const pairFlat = (x: { before: number; after: number; sd: number }) => Math.abs(x.after - x.before) <= 4 * Math.SQRT2 * x.sd;
	// Each side is a sum of two capped cell draws (two loan sizes), so its noise can reach
	// 2.5·√2 of its own standard error; the difference of two such sums stays within 5 se.
	const sameRecent = (f1: Filter, f2: Filter) =>
		isFlat(sum(all, 'late', { ...A, ...f1 }), sum(all, 'loans', { ...A, ...f1 }), sum(all, 'late', { ...A, ...f2 }), sum(all, 'loans', { ...A, ...f2 }), 5);
	const rateA = (c: Channel) => rate(all, { ...A, channel: c });
	const rateB = (c: Channel) => rate(all, { ...B, channel: c });
	const seasonedSd = S.seasonedBase * S.SD.seasoned * Math.sqrt(2 / 3);
	const signals: Record<string, boolean> = {
		comparisonShareUp: compA / lA - compB / lB >= 0.1,
		comparisonRateHighest: rateA('comparison') > 1.3 * Math.max(rateA('direct'), rateA('partner')) && rateB('comparison') > 1.3 * Math.max(rateB('direct'), rateB('partner')),
		weakBandShareUp: weakShare('after') - weakShare('before') >= 0.04,
		bandsABDEFlat: (['A', 'B', 'D', 'E'] as const).every((b) => flatRate({ band: b })),
		strongBandsFlat: flatRate({ band: 'A' }) && flatRate({ band: 'B' }),
		bandCRateUp: upRate({ band: 'C' }),
		channelsEqualWithinBand: BANDS.every(
			(b) => sameRecent({ band: b, channel: 'comparison' }, { band: b, channel: 'direct' }) && sameRecent({ band: b, channel: 'comparison' }, { band: b, channel: 'partner' }) && sameRecent({ band: b, channel: 'direct' }, { band: b, channel: 'partner' })
		),
		comparisonSkewsWeak: deShare({ channel: 'comparison' }) - otherDeShare >= 0.2,
		waivedRateUp:
			upRate({ band: 'C', size: 'small' }) &&
			isDown(wX, wN, sum(all, 'late', { ...A, band: 'C', size: 'large' }), sum(all, 'loans', { ...A, band: 'C', size: 'large' })),
		bandCLargeFlat: flatRate({ band: 'C', size: 'large' }),
		instantShareUp: S.instant.after - S.instant.before >= 0.07 && payslipShare('before') - payslipShare('after') >= 0.02,
		seasonedFlat: Math.abs(meanOf(S.seasoned, 'after') - meanOf(S.seasoned, 'before')) <= 4 * seasonedSd,
		collectionsFlat: pairFlat(S.cure) && pairFlat(S.contact) && pairFlat(S.promises) && pairFlat(S.collectors)
	};

	// ── identity checks (CONTENT.md §6, RCA)
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number, tol = 1e-9) => checks.push({ name, ok: Math.abs(a - b) <= tol, detail: `${a} vs ${b}` });
	eq('mix + rate = total change', dec.mix + dec.rate, dec.total, 1e-12);
	eq('band split and channel split give the same total', decCh.total, dec.total, 1e-12);
	eq('blended before = KPI', dec.before, xB / lB, 1e-15);
	for (const [name, t] of [['channel', channelCut], ['bands', bandsCut], ['route', routeCut]] as const) {
		eq(`${name} table total loans (recent) = KPI`, t.total!.values.loansA as number, lA);
		eq(`${name} table total late (earlier) = KPI`, t.total!.values.lateB as number, xB);
	}
	eq('cross-tab loans sum to the recent KPI', CHANNELS.reduce((a, c) => a + (crossCut.total!.values[`n_${c}`] as number), 0), lA);
	eq('cross-tab late loans sum to the recent KPI', CHANNELS.reduce((a, c) => a + (crossCut.total!.values[`x_${c}`] as number), 0), xA);
	eq('world-diff: effects + interaction = total change (bps)', eMix + eWaiver + interaction + dRate(none), dRate(all), 1e-9);
	checks.push({ name: 'with no effects the blended rate is flat (the story is the effects)', ok: isFlat(sum(none, 'late', B), sum(none, 'loans', B), sum(none, 'late', A), sum(none, 'loans', A)) });
	const se = seDiff(xB / lB, lB, xA / lA, lA);
	checks.push({ name: 'headline change ≥ 3 × noise', ok: xA / lA - xB / lB >= 3 * se, detail: `${((xA / lA - xB / lB) / se).toFixed(1)} se` });
	checks.push({ name: 'mix is the larger part of the rise', ok: dec.mix > 0.5 * dec.total && dec.rate > 0.1 * dec.total, detail: (dec.mix / dec.total).toFixed(3) });
	const q3vsWorld = excessLate / lateFromWaiver;
	checks.push({ name: 'Q3 shortcut within 40% of the world-diff late loans (the gap is baseline noise)', ok: q3vsWorld > 0.6 && q3vsWorld < 1.4, detail: q3vsWorld.toFixed(3) });

	// ── numeric questions: working from displayed figures, and wrong methods
	const rows = (d: Displayed) =>
		BANDS.map((b) => ({ sb: d.cell('bands', b, 'shareB'), sa: d.cell('bands', b, 'shareA'), rb: d.cell('bands', b, 'rateB'), ra: d.cell('bands', b, 'rateA') }));
	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: (d) => 10_000 * rows(d).reduce((a, r) => a + (r.sa - r.sb) * r.rb, 0),
			wrong: {
				'new-rates': (d) => 10_000 * rows(d).reduce((a, r) => a + (r.sa - r.sb) * r.ra, 0),
				'whole-rise': (d) => d.cell('bands', 'total', 'change'),
				'rate-effect': (d) => 10_000 * rows(d).reduce((a, r) => a + r.sa * (r.ra - r.rb), 0)
			}
		},
		q3: {
			fromDisplay: (d) => d.cell('route', 'c-small', 'loansA') * (d.cell('route', 'c-small', 'rateA') - d.cell('route', 'c-large', 'rateA')),
			wrong: {
				'earlier-baseline': (d) => d.cell('route', 'c-small', 'loansA') * (d.cell('route', 'c-small', 'rateA') - d.cell('route', 'c-small', 'rateB')),
				'all-late': (d) => d.cell('route', 'c-small', 'lateA'),
				'all-band-c': (d) =>
					(d.cell('route', 'c-small', 'loansA') + d.cell('route', 'c-large', 'loansA')) * (d.cell('route', 'c-small', 'rateA') - d.cell('route', 'c-large', 'rateA'))
			}
		}
	};

	const pct = (x: number) => (100 * x).toFixed(2) + '%';
	const report = [
		`world-diff (bps): total ${dRate(all).toFixed(1)}, no-effects drift ${dRate(none).toFixed(1)}, mix ${eMix.toFixed(1)}, waiver ${eWaiver.toFixed(1)}, interaction ${interaction.toFixed(1)}`,
		`band split: mix ${(dec.mix * 1e4).toFixed(1)} rate ${(dec.rate * 1e4).toFixed(1)} (band C ${(dec.bySegment.C.rate * 1e4).toFixed(1)}); channel split: mix ${(decCh.mix * 1e4).toFixed(1)} rate ${(decCh.rate * 1e4).toFixed(1)}`,
		`waived ${wN} loans at ${pct(wX / wN)} vs band C over the limit ${pct(cLargeRateA)}; excess ${excessLate.toFixed(0)} vs world ${lateFromWaiver} (×${q3vsWorld.toFixed(3)})`,
		`channel rates earlier/recent: ${CHANNELS.map((c) => `${c} ${pct(rateB(c))}/${pct(rateA(c))}`).join(' · ')}`
	];

	return {
		cuts: { channel: channelCut, bands: bandsCut, cross: crossCut, route: routeCut, speed: speedCut, seasoned: seasonedCut, collections: collectionsCut },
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
