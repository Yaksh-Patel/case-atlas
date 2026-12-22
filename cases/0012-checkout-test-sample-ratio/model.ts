// Case 0012: a checkout redesign test reports a significant lift, but the arms are unbalanced
// (EXP, payments).
//
// Story: two weeks of checkout sessions, each meant to get the old page (control) or the new one
// (treatment) at random, half and half. Sessions are counted in analytics when the page sends an
// assignment event from the payer's device.
//   srm      the new page's assignment event never fires inside merchants' apps on older versions
//            of Corvelle's in-app checkout. Those payers still see the new page and still pay, but
//            they vanish from treatment's logs. They convert lower than average, so treatment's
//            logged conversion looks higher: a lift made by missing data. The redesign itself
//            changes nothing.
//   decoys   novelty (the gap is steady from the first days), card-testing bots (traffic quality is
//            the same in both arms), merchant mix (both arms hold the same mix of merchant sizes).
// The pages served (the server's own log, which knows the arm) are balanced; only the analytics
// logs are short. Every lift, interval and p-value comes from case-kit/stats.ts.

import {
	compareArms,
	display,
	draw,
	FLAT_K,
	isFlat,
	seDiff,
	srmTest,
	uniform,
	z,
	type BarsData,
	type CaseModel,
	type ExperimentExport,
	type Fact,
	type ModelBuild,
	type ModelCheck,
	type Row,
	type TableData,
	type TilesData
} from '../../src/lib/case-kit/index.ts';

const ARMS = ['control', 'treatment'] as const;
const SEGS = ['desktop', 'mobile', 'appNew', 'appOld'] as const;
const TIERS = ['large', 'mid', 'small'] as const;
const BLOCKS = 7; // two-day blocks over fourteen days
type Arm = (typeof ARMS)[number];
type Seg = (typeof SEGS)[number];
type Tier = (typeof TIERS)[number];

interface Cell {
	arm: Arm;
	seg: Seg;
	tier: Tier;
	served: number;
	logged: number;
	/** Largest possible noise in the logged count (two capped draws plus rounding). */
	bLogged: number;
	/** Largest possible noise in the served count. */
	bServed: number;
}

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const segRaw = { desktop: j('seg.desktop', 0.41, 0.015), mobile: j('seg.mobile', 0.34, 0.015), appNew: j('seg.appNew', 0.15, 0.01), appOld: j('seg.appOld', 0.12, 0.008) };
	const s = segRaw.desktop + segRaw.mobile + segRaw.appNew + segRaw.appOld;
	return {
		/** Checkout pages served over the two weeks, both arms. */
		served: Math.round(j('served', 236_000, 8_000)),
		segShare: { desktop: segRaw.desktop / s, mobile: segRaw.mobile / s, appNew: segRaw.appNew / s, appOld: segRaw.appOld / s } as Record<Seg, number>,
		tierShare: { large: 0.38, mid: 0.35, small: 0.27 } as Record<Tier, number>,
		/** Normal share of sessions whose assignment event reaches analytics (blockers, closed tabs). */
		logRate: j('logRate', 0.984, 0.003),
		conv: { desktop: j('conv.desktop', 0.74, 0.01), mobile: j('conv.mobile', 0.66, 0.01), appNew: j('conv.appNew', 0.59, 0.01), appOld: j('conv.appOld', 0.47, 0.012) } as Record<Seg, number>,
		blockWeight: [1.0, 0.97, 1.03, 1.02, 0.99, 0.96, 1.03],
		flagged: 0.0042,
		retried: 0.061,
		avgPayment: j('avgPayment', 71, 3),
		plannedDays: 14
	};
}
type Params = ReturnType<typeof params>;

/** Share n out over weights, whole numbers, largest remainder (sums to n exactly). */
function allocate(n: number, w: number[]): number[] {
	const tot = w.reduce((a, b) => a + b, 0);
	if (n === 0 || tot === 0) return w.map(() => 0);
	const raw = w.map((x) => (n * x) / tot);
	const out = raw.map(Math.floor);
	let left = n - out.reduce((a, b) => a + b, 0);
	const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
	for (const [, i] of order) {
		if (left <= 0) break;
		out[i]++;
		left--;
	}
	return out;
}

function generate(seed: number, p: Params, bug: boolean): Cell[] {
	const cells: Cell[] = [];
	const CAP = 2.5;
	for (const seg of SEGS)
		for (const tier of TIERS) {
			const S = Math.round(p.served * p.segShare[seg] * p.tierShare[tier]);
			const k = `${seg}|${tier}`;
			const servedT = draw(seed, k + '|split', S, 0.5);
			const bServed = CAP * Math.sqrt(0.25 * S) + 0.5;
			for (const arm of ARMS) {
				const served = arm === 'treatment' ? servedT : S - servedT;
				const lost = bug && arm === 'treatment' && seg === 'appOld';
				const logged = lost ? 0 : draw(seed, `${k}|${arm}|log`, served, p.logRate);
				const bLogged = lost ? 0 : p.logRate * bServed + CAP * Math.sqrt(p.logRate * (1 - p.logRate) * served) + 0.5;
				cells.push({ arm, seg, tier, served, logged, bLogged, bServed });
			}
		}
	return cells;
}

type Filter = Partial<Pick<Cell, 'arm' | 'seg' | 'tier'>>;
const sel = (cells: Cell[], f: Filter) => cells.filter((c) => (!f.arm || c.arm === f.arm) && (!f.seg || c.seg === f.seg) && (!f.tier || c.tier === f.tier));
const sum = (cells: Cell[], m: 'served' | 'logged' | 'bLogged' | 'bServed', f: Filter = {}) => sel(cells, f).reduce((a, c) => a + c[m], 0);

/** A p-value as words a reader can take in (from the computed number). */
function pWords(pv: number): string {
	if (pv < 1e-6) return 'below one in a million';
	if (pv < 0.0001) return 'below 0.0001';
	return pv.toPrecision(2);
}

function build(seed: number): ModelBuild {
	const p = params(seed);
	const cells = generate(seed, p, true);
	const C = { arm: 'control' } as const;
	const T = { arm: 'treatment' } as const;

	// ── conversions: one draw per arm and segment, on the sessions logged
	const conv: Record<Arm, Record<Seg, number>> = { control: {} as Record<Seg, number>, treatment: {} as Record<Seg, number> };
	for (const arm of ARMS) for (const seg of SEGS) conv[arm][seg] = draw(seed, `${arm}|${seg}|conv`, sum(cells, 'logged', { arm, seg }), p.conv[seg]);
	const loggedOf = (arm: Arm, seg?: Seg) => sum(cells, 'logged', { arm, ...(seg ? { seg } : {}) });
	const convOf = (arm: Arm, seg?: Seg) => (seg ? conv[arm][seg] : SEGS.reduce((a, s) => a + conv[arm][s], 0));
	const nC = loggedOf('control');
	const nT = loggedOf('treatment');
	const xC = convOf('control');
	const xT = convOf('treatment');

	// ── by two-day block: sessions by the block pattern, conversions by sessions with a little noise
	const blocks: Record<Arm, { n: number[]; x: number[] }> = { control: { n: [], x: [] }, treatment: { n: [], x: [] } };
	for (const arm of ARMS) {
		blocks[arm].n = new Array(BLOCKS).fill(0);
		blocks[arm].x = new Array(BLOCKS).fill(0);
		for (const seg of SEGS) {
			const n = allocate(loggedOf(arm, seg), p.blockWeight);
			const x = allocate(conv[arm][seg], n.map((v, b) => v * (1 + 0.007 * z(seed, `${arm}|${seg}|block${b}`))));
			n.forEach((v, b) => (blocks[arm].n[b] += v));
			x.forEach((v, b) => (blocks[arm].x[b] += v));
		}
	}
	const blockLabel = (b: number) => `Days ${2 * b + 1} and ${2 * b + 2}`;

	// ── the experiment
	const srm = srmTest(nC, nT, 0.5);
	const result = compareArms('proportion', { n: nC, x: xC }, { n: nT, x: xT });
	const SEG_LABEL: Record<Seg, string> = { desktop: 'Desktop web', mobile: 'Phone web', appNew: 'In-app, current versions', appOld: 'In-app, older versions' };
	const experiment: ExperimentExport = {
		unit: 'checkout session',
		arms: { control: { units: nC, expectedShare: 0.5 }, treatment: { units: nT, expectedShare: 0.5 } },
		enrolled: nC + nT,
		srm: { chi2: srm.chi2, p: srm.p, fact: 'srm.p' },
		metrics: [
			{
				id: 'conversion',
				label: 'Checkout conversion',
				kind: 'proportion',
				control: { n: nC, x: xC },
				treatment: { n: nT, x: xT },
				result,
				segments: SEGS.map((s) => ({ id: s, label: SEG_LABEL[s], control: { n: loggedOf('control', s), x: conv.control[s] }, treatment: { n: loggedOf('treatment', s), x: conv.treatment[s] } })),
				daily: Array.from({ length: BLOCKS }, (_, b) => ({ x: blockLabel(b), control: { n: blocks.control.n[b], x: blocks.control.x[b] }, treatment: { n: blocks.treatment.n[b], x: blocks.treatment.x[b] } })),
				facts: { control: 'conv.control', treatment: 'conv.treatment', diff: 'conv.diff', lift: 'conv.lift', p: 'conv.p' }
			}
		]
	};

	// ── cut: the readout
	const armRow = (arm: Arm, label: string): Row => ({ id: arm, label, values: { sessions: loggedOf(arm), payments: convOf(arm), conv: convOf(arm) / loggedOf(arm) } });
	const readoutCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'sessions', label: 'Sessions logged', group: 'Sessions', format: 'int' },
			{ id: 'payments', label: 'Payments completed', group: 'Payments', format: 'int' },
			{ id: 'conv', label: 'Checkout conversion', group: 'Conversion', format: 'pct2', rate: { num: 'payments', den: 'sessions' } }
		],
		rows: [armRow('control', 'Control: old page'), armRow('treatment', 'Treatment: new page')],
		total: { id: 'total', label: 'Both arms', values: { sessions: nC + nT, payments: xC + xT, conv: (xC + xT) / (nC + nT) } }
	};

	// ── cut: by device and app version
	const segRow = (id: string, label: string, seg?: Seg): Row => {
		const nc = loggedOf('control', seg);
		const nt = loggedOf('treatment', seg);
		const xc = convOf('control', seg);
		const xt = convOf('treatment', seg);
		return { id, label, values: { nC: nc, nT: nt, xC: xc, xT: xt, rC: nc ? xc / nc : null, rT: nt ? xt / nt : null } };
	};
	const clientsCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'nC', label: 'Control', group: 'Sessions logged', format: 'int' },
			{ id: 'nT', label: 'Treatment', group: 'Sessions logged', format: 'int' },
			{ id: 'xC', label: 'Control', group: 'Payments completed', format: 'int' },
			{ id: 'xT', label: 'Treatment', group: 'Payments completed', format: 'int' },
			{ id: 'rC', label: 'Control', group: 'Checkout conversion', format: 'pct2', rate: { num: 'xC', den: 'nC' } },
			{ id: 'rT', label: 'Treatment', group: 'Checkout conversion', format: 'pct2', rate: { num: 'xT', den: 'nT' } }
		],
		rows: SEGS.map((s) => segRow(s, SEG_LABEL[s], s)),
		total: segRow('total', 'All sessions')
	};

	// ── cut: pages served (server log) against sessions logged (analytics)
	const servedOf = (arm: Arm) => sum(cells, 'served', { arm });
	const eventRow = (id: string, label: string, arm?: Arm): Row => {
		const served = arm ? servedOf(arm) : servedOf('control') + servedOf('treatment');
		const logged = arm ? loggedOf(arm) : nC + nT;
		return { id, label, values: { served, logged, share: logged / served } };
	};
	const eventsCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'served', label: 'Pages served', group: 'Server log', format: 'int' },
			{ id: 'logged', label: 'Sessions logged', group: 'Analytics', format: 'int' },
			{ id: 'share', label: 'Share of pages logged', group: 'Logged share', format: 'pct2', rate: { num: 'logged', den: 'served' } }
		],
		rows: [eventRow('control', 'Control: old page', 'control'), eventRow('treatment', 'Treatment: new page', 'treatment')],
		total: eventRow('total', 'Both arms')
	};

	// ── cut: conversion by two-day block
	const daysCut: BarsData = {
		view: 'bars',
		measure: 'Checkout conversion',
		format: 'pct2',
		categories: Array.from({ length: BLOCKS }, (_, b) => ({
			id: `b${b + 1}`,
			label: blockLabel(b),
			before: blocks.control.x[b] / blocks.control.n[b],
			after: blocks.treatment.x[b] / blocks.treatment.n[b],
			nBefore: blocks.control.n[b],
			nAfter: blocks.treatment.n[b]
		}))
	};

	// ── cut: traffic quality (one draw per arm each)
	const flaggedOf = (arm: Arm) => draw(seed, `${arm}|flagged`, loggedOf(arm), p.flagged);
	const retriedOf = (arm: Arm) => draw(seed, `${arm}|retried`, convOf(arm), p.retried);
	const AVG_SD = 0.004;
	const avgOf = (arm: Arm) => p.avgPayment * (1 + AVG_SD * z(seed, `${arm}|avg`));
	const qualityCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'flagged', label: 'Sessions flagged as automated', format: 'pct2', before: flaggedOf('control') / nC, after: flaggedOf('treatment') / nT },
			{ id: 'retried', label: 'Payments retried after a decline', format: 'pct1', before: retriedOf('control') / xC, after: retriedOf('treatment') / xT },
			{ id: 'avg', label: 'Average payment', format: 'usd0', before: avgOf('control'), after: avgOf('treatment') }
		]
	};

	// ── cut: sessions by merchant size
	const TIER_LABEL: Record<Tier, string> = { large: 'Large merchants', mid: 'Mid-size merchants', small: 'Small merchants' };
	const tierRow = (id: string, label: string, tier?: Tier): Row => {
		const c = sum(cells, 'logged', { ...C, ...(tier ? { tier } : {}) });
		const t = sum(cells, 'logged', { ...T, ...(tier ? { tier } : {}) });
		return { id, label, values: { nC: c, nT: t, sC: tier ? c / nC : null, sT: tier ? t / nT : null } };
	};
	const merchantsCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'nC', label: 'Control', group: 'Sessions logged', format: 'int' },
			{ id: 'nT', label: 'Treatment', group: 'Sessions logged', format: 'int' },
			{ id: 'sC', label: 'Control', group: 'Share of the arm', format: 'pct1', share: true },
			{ id: 'sT', label: 'Treatment', group: 'Share of the arm', format: 'pct1', share: true }
		],
		rows: TIERS.map((t) => tierRow(t, TIER_LABEL[t], t)),
		total: tierRow('total', 'All merchants')
	};

	// ── facts
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const sC = servedOf('control');
	const sT = servedOf('treatment');
	const shareC = nC / sC;
	const shareT = nT / sT;
	const missing = sT * shareC - nT;
	const rate = (arm: Arm, seg: Seg) => conv[arm][seg] / loggedOf(arm, seg);
	// The three groups both arms logged, pooled.
	const BOTH = ['desktop', 'mobile', 'appNew'] as const;
	const bothN = (arm: Arm) => BOTH.reduce((a, s) => a + loggedOf(arm, s), 0);
	const bothX = (arm: Arm) => BOTH.reduce((a, s) => a + conv[arm][s], 0);
	const facts: Record<string, Fact> = {
		'conv.control': F(result.control, 'pct2'),
		'conv.treatment': F(result.treatment, 'pct2'),
		'conv.diff': F(result.diff, 'pct2'),
		'conv.diffPp': F(100 * result.diff, 'pp1'),
		'conv.lift': F(result.lift, 'rel1'),
		'conv.p': F(result.p, 'pct2'),
		'conv.pText': F(pWords(result.p), 'text'),
		'srm.p': F(srm.p, 'pct2'),
		'srm.pText': F(pWords(srm.p), 'text'),
		'srm.treatmentShare': F(nT / (nC + nT), 'pct1'),
		'srm.missing': F(missing, 'int'),
		'srm.missingShare': F(missing / (nT + missing), 'pct1'),
		'sessions.control': F(nC, 'int'),
		'sessions.treatment': F(nT, 'int'),
		'sessions.gapRel': F(nT / nC - 1, 'rel1'),
		'payments.control': F(xC, 'int'),
		'payments.treatment': F(xT, 'int'),
		'payments.gapRel': F(xT / xC - 1, 'rel1'),
		'avg.control': F(avgOf('control'), 'usd0'),
		'avg.treatment': F(avgOf('treatment'), 'usd0'),
		'avg.changeRel': F(avgOf('treatment') / avgOf('control') - 1, 'rel1'),
		'retried.control': F(retriedOf('control') / xC, 'pct1'),
		'retried.treatment': F(retriedOf('treatment') / xT, 'pct1'),
		'retried.diffPp': F(100 * (retriedOf('treatment') / xT - retriedOf('control') / xC), 'pp1'),
		'logged.convControl': F(bothX('control') / bothN('control'), 'pct2'),
		'logged.convTreatment': F(bothX('treatment') / bothN('treatment'), 'pct2'),
		'served.control': F(sC, 'int'),
		'served.treatment': F(sT, 'int'),
		'logged.shareControl': F(shareC, 'pct2'),
		'logged.shareTreatment': F(shareT, 'pct2'),
		'old.sessionsControl': F(loggedOf('control', 'appOld'), 'int'),
		'old.shareControl': F(loggedOf('control', 'appOld') / nC, 'pct1'),
		'old.convControl': F(rate('control', 'appOld'), 'pct2'),
		'desktop.convControl': F(rate('control', 'desktop'), 'pct2'),
		'desktop.convTreatment': F(rate('treatment', 'desktop'), 'pct2'),
		'mobile.convControl': F(rate('control', 'mobile'), 'pct2'),
		'mobile.convTreatment': F(rate('treatment', 'mobile'), 'pct2'),
		'appNew.convControl': F(rate('control', 'appNew'), 'pct2'),
		'appNew.convTreatment': F(rate('treatment', 'appNew'), 'pct2'),
		'days.planned': F(p.plannedDays, 'int')
	};

	// ── signals (the evidence claims, checked)
	const flatConv = (seg: Seg) => isFlat(conv.control[seg], loggedOf('control', seg), conv.treatment[seg], loggedOf('treatment', seg));
	const half = (arm: Arm, from: number, to: number) => {
		let n = 0;
		let x = 0;
		for (let b = from; b < to; b++) {
			n += blocks[arm].n[b];
			x += blocks[arm].x[b];
		}
		return { n, x, r: x / n };
	};
	const early = { c: half('control', 0, 3), t: half('treatment', 0, 3) };
	const late = { c: half('control', 4, 7), t: half('treatment', 4, 7) };
	const dEarly = early.t.r - early.c.r;
	const dLate = late.t.r - late.c.r;
	const overallDiff = result.diff;
	const blockOk = Array.from({ length: BLOCKS }, (_, b) => {
		const rc = blocks.control.x[b] / blocks.control.n[b];
		const rt = blocks.treatment.x[b] / blocks.treatment.n[b];
		return Math.abs(rt - rc - overallDiff) <= FLAT_K * seDiff(rc, blocks.control.n[b], rt, blocks.treatment.n[b]);
	});
	// Flat for counts summed over several capped draws: within 4 se, or within the largest change
	// those draws can make.
	const tierEven = TIERS.every((tier) => {
		const xc = sum(cells, 'logged', { ...C, tier });
		const xt = sum(cells, 'logged', { ...T, tier });
		const bound = (arm: Arm, x: number, n: number) => (sum(cells, 'bLogged', { arm, tier }) + (x / n) * sum(cells, 'bLogged', { arm })) / n;
		return Math.abs(xt / nT - xc / nC) <= Math.max(FLAT_K * seDiff(xc / nC, nC, xt / nT, nT), bound('control', xc, nC) + bound('treatment', xt, nT));
	});
	const servedBound = sum(cells, 'bServed') / 2; // each split draw moves both arms, once
	const signals: Record<string, boolean> = {
		treatmentShort: srm.p < 1e-6 && nT <= 0.95 * nC,
		olderAppMissing: loggedOf('treatment', 'appOld') === 0 && loggedOf('control', 'appOld') >= 0.05 * nC,
		loggedSegmentsFlat: flatConv('desktop') && flatConv('mobile') && flatConv('appNew') && isFlat(bothX('control'), bothN('control'), bothX('treatment'), bothN('treatment')),
		servedBalanced: Math.abs(sT - sC) <= Math.max(FLAT_K * Math.sqrt(sT + sC), 2 * servedBound),
		treatmentLoggingShort: shareC - shareT >= 0.05,
		// The gap is still there in the last six days, at least half its size over the whole test.
		liftNoFade: dLate >= 0.5 * overallDiff && dEarly > 0,
		noOddDays: blockOk.every(Boolean),
		qualityEven:
			isFlat(flaggedOf('control'), nC, flaggedOf('treatment'), nT) &&
			isFlat(retriedOf('control'), xC, retriedOf('treatment'), xT) &&
			Math.abs(avgOf('treatment') - avgOf('control')) <= FLAT_K * Math.SQRT2 * AVG_SD * p.avgPayment,
		merchantSharesEven: tierEven
	};

	// ── identity checks (CONTENT.md §6, EXP; the typed checks run in typechecks.ts)
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number, tol = 1e-9) => checks.push({ name, ok: Math.abs(a - b) <= tol, detail: `${a} vs ${b}` });
	eq('readout total sessions = enrolled', readoutCut.total!.values.sessions as number, experiment.enrolled);
	eq('device table total sessions (treatment) = arm units', clientsCut.total!.values.nT as number, nT);
	eq('device table total payments (control) = arm conversions', clientsCut.total!.values.xC as number, xC);
	eq('merchant table total sessions (control) = arm units', merchantsCut.total!.values.nC as number, nC);
	eq('two-day blocks sum to the treatment arm', blocks.treatment.n.reduce((a, b) => a + b, 0), nT);
	eq('two-day blocks sum to control conversions', blocks.control.x.reduce((a, b) => a + b, 0), xC);
	checks.push({ name: 'the naive readout is significant (the trap is real)', ok: result.significant && result.p < 0.001, detail: `p ${result.p}` });
	checks.push({ name: 'the sample-ratio test fails hard', ok: srm.p < 1e-6, detail: `p ${srm.p}` });
	// The lift is an artefact: on the model's own conversion rates (no sampling noise), the arms
	// differ only through the missing sessions; with the event fixed they would match.
	const clean = generate(seed, p, false);
	const expected = (cs: Cell[], arm: Arm) => SEGS.reduce((a, s) => a + sum(cs, 'logged', { arm, seg: s }) * p.conv[s], 0) / sum(cs, 'logged', { arm });
	const bugLift = expected(cells, 'treatment') / expected(cells, 'control') - 1;
	const cleanLift = expected(clean, 'treatment') / expected(clean, 'control') - 1;
	checks.push({ name: 'the expected lift comes from the missing sessions (with the event fixed it is under a tenth as big)', ok: bugLift > 0 && Math.abs(cleanLift) < 0.1 * bugLift, detail: `${bugLift.toFixed(4)} vs ${cleanLift.toFixed(4)}` });
	const cleanNC = sum(clean, 'logged', C);
	const cleanNT = sum(clean, 'logged', T);
	checks.push({ name: 'with the event fixed, the sample ratio is fine', ok: srmTest(cleanNC, cleanNT).p > 0.001 });

	// ── numeric question: working from displayed figures, and named wrong methods
	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: (d) => d.cell('events', 'treatment', 'served') * d.cell('events', 'control', 'share') - d.cell('events', 'treatment', 'logged'),
			wrong: {
				'control-gap': (d) => d.cell('events', 'control', 'logged') - d.cell('events', 'treatment', 'logged'),
				'all-unlogged': (d) => d.cell('events', 'treatment', 'served') - d.cell('events', 'treatment', 'logged'),
				'half-total': (d) => d.cell('events', 'total', 'logged') / 2 - d.cell('events', 'treatment', 'logged')
			}
		}
	};

	const pct = (x: number) => (100 * x).toFixed(2) + '%';
	const report = [
		`readout: control ${pct(result.control)} (n ${nC}), treatment ${pct(result.treatment)} (n ${nT}); lift ${pct(result.lift)}, z ${result.z.toFixed(2)}, p ${result.p.toExponential(2)}`,
		`SRM chi² ${srm.chi2.toFixed(1)}, p ${srm.p.toExponential(2)}; served ${sC} / ${sT}; logged share ${pct(shareC)} / ${pct(shareT)}; missing ${missing.toFixed(0)}`,
		`expected lift ${pct(bugLift)} with the bug, ${pct(cleanLift)} with the event fixed; early/late gap ${pct(dEarly)} / ${pct(dLate)}`,
		`within segments: ${SEGS.slice(0, 3).map((s) => `${s} ${pct(rate('control', s))}→${pct(rate('treatment', s))}`).join(', ')}; avg payment ${display(avgOf('control'), 'usd0')} / ${display(avgOf('treatment'), 'usd0')}`
	];

	return {
		cuts: { readout: readoutCut, clients: clientsCut, events: eventsCut, days: daysCut, quality: qualityCut, merchants: merchantsCut },
		facts,
		signals,
		methods,
		checks,
		cells: cells.map((c) => ({ arm: c.arm, seg: c.seg, tier: c.tier, served: c.served, logged: c.logged })),
		report,
		experiments: { checkout: experiment }
	};
}

const model: CaseModel = { build };
export default model;
