// Case 0019: a route-planner test too noisy to call (EXP, logistics, hard).
//
// Design: all couriers are split at random, half on the new planner, half on the old one, for four
// weeks. The outcome is each courier's stops per eight-hour shift, averaged over the test; the same
// figure exists for the four weeks before. The courier is the unit.
//
// Structure of a courier's shift: driving + minutes at the door × stops + a fixed break = 480 minutes.
//   spread    couriers differ hugely (zone, then person), and the difference is there before the
//             test. It swamps the raw comparison and is what the pre-period adjustment removes.
//   planner   cuts driving, and the minutes saved become stops: a steady gain for everyone.
//   mediator  driving minutes during the test explain even more of the spread than the pre-period,
//             but the planner moves them, so adjusting for them removes the planner's effect.
// Chance, kept in bounds: the split leaves the planner arm slightly slower before the test (inside
// noise; the draw is repeated until the gap falls in a set range), and the mean of the new noise in
// each arm is capped at ±0.8 standard errors (as single draws are capped), so the story comes from
// the declared effects.
// Decoys, flat by construction: a broken split, a novelty effect, corners cut at the door.

import {
	compareArms,
	draw,
	isFlat,
	srmTest,
	uniform,
	z,
	type AdjustedExport,
	type ArmStats,
	type BarsData,
	type CaseModel,
	type ExperimentExport,
	type ExperimentMetric,
	type Fact,
	type ModelBuild,
	type ModelCheck,
	type Row,
	type TableData,
	type TilesData
} from '../../src/lib/case-kit/index.ts';
import { adjustForPrePeriod, type PairedArm } from '../../src/lib/case-kit/design.ts';

const N = 640;
const WEEKS = [0, 1, 2, 3] as const;
const SHIFTS = 20; // shifts per courier in four weeks
const SHIFT_MIN = 480;
const BREAK_MIN = 30;
const WORTH = 2; // stops per shift at which the licence pays for itself
const ZONES = ['urban', 'suburban', 'rural'] as const;
type Zone = (typeof ZONES)[number];
const ZONE_LABEL: Record<Zone, string> = { urban: 'Urban routes', suburban: 'Suburban routes', rural: 'Rural routes' };
type Arm = 'control' | 'planner';
const ARMS = ['control', 'planner'] as const;

interface Courier {
	id: number;
	zone: Zone;
	arm: Arm;
	tenure: number; // months at the start of the test
	pre: number; // stops per shift, the four weeks before
	weeks: number[]; // stops per shift in each test week
	post: number; // stops per shift over the test
	doorPre: number; // minutes per stop
	doorPost: number;
	drivePre: number; // minutes per shift
	drivePost: number;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const statsOf = (xs: number[]): ArmStats => ({ n: xs.length, sum: xs.reduce((a, b) => a + b, 0), sumSq: xs.reduce((a, b) => a + b * b, 0) });
const sdOf = (xs: number[]) => {
	const m = mean(xs);
	return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
};

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	return {
		level: { urban: j('lvl.u', 175, 2), suburban: j('lvl.s', 145, 2), rural: j('lvl.r', 112, 2) } as Record<Zone, number>,
		person: 14, // sd between couriers in a zone
		preNoise: 5,
		drift: 4, // sd of a courier's own lasting change into the test
		weekNoise: 9,
		gain: j('gain', 4.7, 0.25),
		door: j('door', 2, 0.04),
		doorPerson: 0.078,
		doorNoise: 0.012
	};
}

/** Half the couriers, at random; redrawn until zones are even and the pre-period gap is small and against the planner. */
function assign(seed: number, base: { zone: Zone; usual: number; pre: number }[]): Arm[] {
	let arms: Arm[] = [];
	for (let attempt = 0; attempt < 2000; attempt++) {
		const order = base.map((_, i) => [uniform(seed, `arm|${attempt}|${i}`, 0, 1), i] as const).sort((a, b) => a[0] - b[0]);
		arms = Array(base.length).fill('control');
		for (const [, i] of order.slice(0, base.length / 2)) arms[i] = 'planner';
		const gapOf = (f: (b: (typeof base)[number]) => number) => {
			const of = (a: Arm) => mean(base.filter((_, i) => arms[i] === a).map(f));
			return of('planner') - of('control');
		};
		const gap = gapOf((b) => b.pre);
		const lasting = Math.abs(gapOf((b) => b.pre - b.usual)) <= 0.3; // the gap is in who the couriers are, not in one lucky month
		const zonesEven = ZONES.every((zn) => {
			const c = base.filter((b, i) => b.zone === zn && arms[i] === 'control').length;
			const t = base.filter((b, i) => b.zone === zn && arms[i] === 'planner').length;
			return Math.abs(c - t) <= 1.2 * Math.sqrt(c + t);
		});
		if (gap >= -2.5 && gap <= -1.7 && lasting && zonesEven) break;
	}
	return arms;
}

/** Shift each arm's noise so its mean stays within ±cap standard errors of zero. */
function settle(xs: number[], arms: Arm[], cap = 0.8): number[] {
	const out = [...xs];
	for (const a of ARMS) {
		const idx = xs.map((_, i) => i).filter((i) => arms[i] === a);
		const vals = idx.map((i) => xs[i]);
		const m = mean(vals);
		const lim = (cap * sdOf(vals)) / Math.sqrt(vals.length);
		const shift = m - Math.max(-lim, Math.min(lim, m));
		for (const i of idx) out[i] -= shift;
	}
	return out;
}

function generate(seed: number): Courier[] {
	const p = params(seed);
	const base = Array.from({ length: N }, (_, i) => {
		const zone: Zone = i < 0.4 * N ? 'urban' : i < 0.75 * N ? 'suburban' : 'rural';
		const skill = z(seed, `skill|${i}`);
		const usual = p.level[zone] + p.person * skill;
		return { zone, skill, usual, pre: usual + p.preNoise * z(seed, `pre|${i}`) };
	});
	const arms = assign(seed, base);
	const weekly = base.map((_, i) => WEEKS.map((w) => p.drift * z(seed, `drift|${i}`) + p.weekNoise * z(seed, `week|${i}|${w}`)));
	const raw = weekly.map(mean);
	const settled = settle(raw, arms);
	const doorPerson = settle(base.map((_, i) => p.doorPerson * z(seed, `door|${i}`)), arms);
	return base.map((b, i) => {
		const gain = arms[i] === 'planner' ? p.gain : 0;
		const weeks = weekly[i].map((e) => b.usual + e + (settled[i] - raw[i]) + gain);
		const post = mean(weeks);
		const doorPre = p.door + doorPerson[i] + p.doorNoise * z(seed, `door0|${i}`);
		const doorPost = p.door + doorPerson[i] + p.doorNoise * z(seed, `door1|${i}`);
		return {
			id: i,
			zone: b.zone,
			arm: arms[i],
			tenure: Math.round(Math.max(1, 38 + 5 * b.skill + 15 * z(seed, `tenure|${i}`))),
			pre: b.pre,
			weeks,
			post,
			doorPre,
			doorPost,
			drivePre: SHIFT_MIN - BREAK_MIN - doorPre * b.pre,
			drivePost: SHIFT_MIN - BREAK_MIN - doorPost * post
		};
	});
}

function build(seed: number): ModelBuild {
	const all = generate(seed);
	const C = all.filter((c) => c.arm === 'control');
	const T = all.filter((c) => c.arm === 'planner');
	const avg = (cs: Courier[], f: (c: Courier) => number) => mean(cs.map(f));

	// ── the test, read raw and adjusted three ways
	const post = (cs: Courier[]) => statsOf(cs.map((c) => c.post));
	const stops: ExperimentMetric = {
		id: 'stops',
		label: 'Stops per shift (mean of couriers)',
		kind: 'mean',
		control: post(C),
		treatment: post(T),
		result: compareArms('mean', post(C), post(T)),
		segments: ZONES.map((zn) => ({ id: zn, label: ZONE_LABEL[zn], control: post(C.filter((c) => c.zone === zn)), treatment: post(T.filter((c) => c.zone === zn)) })),
		facts: { control: 'stops.control', treatment: 'stops.planner', diff: 'raw.diff', lift: 'stops.lift', ciLow: 'raw.lo', ciHigh: 'raw.hi', p: 'raw.p' }
	};
	const paired = (cs: Courier[], x: (c: Courier) => number): PairedArm => {
		const y = post(cs);
		const xs = statsOf(cs.map(x));
		return { n: cs.length, sum: y.sum!, sumSq: y.sumSq!, sumX: xs.sum!, sumXX: xs.sumSq!, sumXY: cs.reduce((a, c) => a + x(c) * c.post, 0) };
	};
	const adjustOn = (x: (c: Courier) => number, key: string): AdjustedExport => {
		const control = paired(C, x);
		const treatment = paired(T, x);
		return {
			metric: 'stops',
			control,
			treatment,
			result: adjustForPrePeriod(control, treatment),
			facts: { removed: `${key}.removed`, diff: `${key}.diff`, ciLow: `${key}.lo`, ciHigh: `${key}.hi`, p: `${key}.p` }
		};
	};
	const pre = adjustOn((c) => c.pre, 'pre');
	const drive = adjustOn((c) => c.drivePost, 'drive');
	const tenure = adjustOn((c) => c.tenure, 'tenure');
	const srm = srmTest(C.length, T.length, 0.5);
	const experiment: ExperimentExport = {
		unit: 'courier',
		alpha: 0.05,
		arms: { control: { units: C.length, expectedShare: 0.5 }, treatment: { units: T.length, expectedShare: 0.5 } },
		enrolled: N,
		srm: { chi2: srm.chi2, p: srm.p },
		metrics: [stops],
		adjusted: [pre, drive, tenure]
	};
	const raw = stops.result;

	// ── cut: readout
	const readoutRow = (id: string, label: string, cs: Courier[]): Row => ({ id, label, values: { couriers: cs.length, stops: avg(cs, (c) => c.post), sd: sdOf(cs.map((c) => c.post)) } });
	const readoutCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'couriers', label: 'Couriers', format: 'int' },
			{ id: 'stops', label: 'Stops per shift, average', format: 'idx1' },
			{ id: 'sd', label: 'Stops per shift, standard deviation', format: 'idx1' }
		],
		rows: [readoutRow('control', 'Control', C), readoutRow('planner', 'New planner', T)]
	};

	// ── cut: couriers grouped by their own speed before the test
	const ranked = [...all].sort((a, b) => a.pre - b.pre);
	const quarter = new Map(ranked.map((c, i) => [c.id, Math.floor((4 * i) / N)]));
	const groupRow = (id: string, label: string, f: (c: Courier) => boolean): Row => {
		const cs = C.filter(f);
		const ts = T.filter(f);
		return { id, label, values: { nC: cs.length, nT: ts.length, preC: avg(cs, (c) => c.pre), preT: avg(ts, (c) => c.pre), postC: avg(cs, (c) => c.post), postT: avg(ts, (c) => c.post) } };
	};
	const armCols = (group: string, id: string, format: 'int' | 'idx1') => [
		{ id: `${id}C`, label: 'Control', group, format },
		{ id: `${id}T`, label: 'New planner', group, format }
	];
	const groupsCut: TableData = {
		view: 'table',
		columns: [...armCols('Stops per shift before', 'pre', 'idx1'), ...armCols('Stops per shift in the test', 'post', 'idx1'), ...armCols('Couriers', 'n', 'int')],
		rows: ['Slowest quarter before', 'Second quarter', 'Third quarter', 'Fastest quarter before'].map((l, i) => groupRow(`q${i + 1}`, l, (c) => quarter.get(c.id) === i)),
		total: groupRow('all', 'All couriers', () => true)
	};

	// ── cut: where the shift goes
	const timeRow = (id: string, label: string, cs: Courier[]): Row => ({
		id,
		label,
		values: { drive0: avg(cs, (c) => c.drivePre), drive1: avg(cs, (c) => c.drivePost), door0: 60 * avg(cs, (c) => c.doorPre), door1: 60 * avg(cs, (c) => c.doorPost) }
	});
	const timeCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'drive0', label: 'Before', group: 'Driving, minutes a shift', format: 'idx1' },
			{ id: 'drive1', label: 'In the test', group: 'Driving, minutes a shift', format: 'idx1' },
			{ id: 'door0', label: 'Before', group: 'At the door, seconds a stop', format: 'idx1' },
			{ id: 'door1', label: 'In the test', group: 'At the door, seconds a stop', format: 'idx1' }
		],
		rows: [timeRow('control', 'Control', C), timeRow('planner', 'New planner', T)]
	};

	// ── cut: the same test, adjusted for different things
	const readingRow = (id: string, label: string, removed: number, r: { diff: number; ci: [number, number] }): Row => ({ id, label, values: { removed, diff: r.diff, lo: r.ci[0], hi: r.ci[1] } });
	const readingsCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'removed', label: 'Share of variance removed', group: 'Noise', format: 'pct1' },
			{ id: 'diff', label: 'Estimate', group: 'Planner minus control, stops per shift', format: 'idx1' },
			{ id: 'lo', label: 'Low end', group: 'Planner minus control, stops per shift', format: 'idx1' },
			{ id: 'hi', label: 'High end', group: 'Planner minus control, stops per shift', format: 'idx1' }
		],
		rows: [
			readingRow('raw', 'No adjustment', 0, raw),
			readingRow('tenure', 'Months in the job at the start', tenure.result.removed, tenure.result.adjusted),
			readingRow('pre', 'Stops per shift, four weeks before', pre.result.removed, pre.result.adjusted),
			readingRow('drive', 'Driving minutes a shift, in the test', drive.result.removed, drive.result.adjusted)
		]
	};

	// ── cut: week by week
	const weeksCut: BarsData = {
		view: 'bars',
		measure: 'Stops per shift',
		format: 'idx1',
		categories: WEEKS.map((w) => ({ id: `w${w + 1}`, label: ['Week one', 'Week two', 'Week three', 'Week four'][w], before: avg(C, (c) => c.weeks[w]), after: avg(T, (c) => c.weeks[w]), nBefore: C.length, nAfter: T.length }))
	};

	// ── cut: who is in each arm
	const splitRow = (id: string, label: string, f: (c: Courier) => boolean): Row => {
		const cs = C.filter(f);
		const ts = T.filter(f);
		return { id, label, values: { nC: cs.length, nT: ts.length, tenC: avg(cs, (c) => c.tenure), tenT: avg(ts, (c) => c.tenure) } };
	};
	const splitCut: TableData = {
		view: 'table',
		columns: [...armCols('Couriers', 'n', 'int'), ...armCols('Months in the job, average', 'ten', 'idx1')],
		rows: ZONES.map((zn) => splitRow(zn, ZONE_LABEL[zn], (c) => c.zone === zn)),
		total: splitRow('all', 'All couriers', () => true)
	};

	// ── cut: quality at the door (counts per arm; same rates in both)
	const quality = (cs: Courier[], arm: Arm) => {
		const made = Math.round(SHIFTS * cs.reduce((a, c) => a + c.post, 0));
		return { made, first: draw(seed, `first|${arm}`, made, 0.912), quick: draw(seed, `quick|${arm}`, made, 0.011), photo: draw(seed, `photo|${arm}`, made, 0.874) };
	};
	const qc = quality(C, 'control');
	const qt = quality(T, 'planner');
	const tile = (id: 'first' | 'quick' | 'photo', label: string) => ({ id, label, format: 'pct1' as const, before: qc[id] / qc.made, after: qt[id] / qt.made });
	const qualityCut: TilesData = {
		view: 'tiles',
		tiles: [tile('first', 'Stops delivered at the first attempt'), tile('quick', 'Stops failed with under half a minute at the door'), tile('photo', 'Stops with a doorstep photo')]
	};

	// ── facts
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const preC = avg(C, (c) => c.pre);
	const preT = avg(T, (c) => c.pre);
	const width = (r: { ci: [number, number] }) => r.ci[1] - r.ci[0];
	const narrower = 1 - width(pre.result.adjusted) / width(raw);
	// Both adjustments at once: least squares of stops on past stops and driving, within arms.
	const cov = (f: (c: Courier) => number, g: (c: Courier) => number) =>
		[C, T].reduce((a, cs) => {
			const mf = avg(cs, f);
			const mg = avg(cs, g);
			return a + cs.reduce((s, c) => s + (f(c) - mf) * (g(c) - mg), 0);
		}, 0);
	const fx = (c: Courier) => c.pre;
	const fd = (c: Courier) => c.drivePost;
	const fy = (c: Courier) => c.post;
	const det = cov(fx, fx) * cov(fd, fd) - cov(fx, fd) ** 2;
	const bx = (cov(fx, fy) * cov(fd, fd) - cov(fd, fy) * cov(fx, fd)) / det;
	const bd = (cov(fd, fy) * cov(fx, fx) - cov(fx, fy) * cov(fx, fd)) / det;
	const bothDiff = raw.diff - bx * (preT - preC) - bd * (avg(T, fd) - avg(C, fd));
	const pText = (p: number) => (p < 0.001 ? 'below 0.001' : p.toFixed(2));
	const adjFacts = (key: string, a: AdjustedExport): Record<string, Fact> => ({
		[`${key}.removed`]: F(a.result.removed, 'pct1'),
		[`${key}.diff`]: F(a.result.adjusted.diff, 'idx1'),
		[`${key}.lo`]: F(a.result.adjusted.ci[0], 'idx1'),
		[`${key}.hi`]: F(a.result.adjusted.ci[1], 'idx1'),
		[`${key}.p`]: F(a.result.adjusted.p, 'pct1')
	});
	const facts: Record<string, Fact> = {
		'exp.couriers': F(N, 'int'),
		'exp.perArm': F(C.length, 'int'),
		worth: F(WORTH, 'idx1'),
		'stops.control': F(raw.control, 'idx1'),
		'stops.planner': F(raw.treatment, 'idx1'),
		'stops.lift': F(raw.lift, 'rel1'),
		'raw.diff': F(raw.diff, 'idx1'),
		'raw.lo': F(raw.ci[0], 'idx1'),
		'raw.hi': F(raw.ci[1], 'idx1'),
		'raw.p': F(raw.p, 'pct1'),
		'raw.pText': F(pText(raw.p), 'text'),
		...adjFacts('pre', pre),
		...adjFacts('drive', drive),
		...adjFacts('tenure', tenure),
		'pre.pText': F(pText(pre.result.adjusted.p), 'text'),
		'pre.lift': F(pre.result.adjusted.diff / raw.control, 'rel1'),
		'pre.theta': F(pre.result.theta.toFixed(2), 'text'),
		'pre.control': F(preC, 'idx1'),
		'pre.planner': F(preT, 'idx1'),
		'pre.gap': F(preT - preC, 'idx1'),
		'pre.short': F(preC - preT, 'idx1'),
		'pre.narrower': F(100 * narrower, 'idx1'),
		'pre.narrowerPct': F(narrower, 'pct1'),
		'both.diff': F(bothDiff, 'idx1'),
		'pre.equivalent': F(Math.round(N / (1 - pre.result.removed) / 100) * 100, 'int'),
		'sd.pre': F(sdOf(all.map((c) => c.pre)), 'idx1'),
		'sd.control': F(sdOf(C.map((c) => c.post)), 'idx1'),
		'quarter.slow': F(groupsCut.rows[0].values.preC as number, 'idx1'),
		'quarter.fast': F(groupsCut.rows[3].values.preC as number, 'idx1'),
		'time.control0': F(avg(C, (c) => c.drivePre), 'idx1'),
		'time.control1': F(avg(C, (c) => c.drivePost), 'idx1'),
		'time.planner0': F(avg(T, (c) => c.drivePre), 'idx1'),
		'time.planner1': F(avg(T, (c) => c.drivePost), 'idx1'),
		'time.lift': F(avg(T, (c) => c.drivePost) / avg(C, (c) => c.drivePost) - 1, 'rel1'),
		'first.control': F(qc.first / qc.made, 'pct1'),
		'first.planner': F(qt.first / qt.made, 'pct1'),
		'first.diffPp': F(100 * (qt.first / qt.made - qc.first / qc.made), 'pp1')
	};

	// ── signals
	const zOf = (f: (c: Courier) => number, cs = C, ts = T) => compareArms('mean', statsOf(cs.map(f)), statsOf(ts.map(f))).z;
	const oneSample = (cs: Courier[], f: (c: Courier) => number) => avg(cs, f) / (sdOf(cs.map(f)) / Math.sqrt(cs.length));
	const quarterGain = groupsCut.rows.map((r) => (r.values.postT as number) - (r.values.preT as number) - ((r.values.postC as number) - (r.values.preC as number)));
	const signals: Record<string, boolean> = {
		rawNotSignificant: !raw.significant && raw.ci[0] < 0 && raw.ci[1] > 2 * WORTH,
		spreadThereBefore: sdOf(all.map((c) => c.pre)) > 5 * raw.diff && (facts['quarter.fast'].value as number) > 1.5 * (facts['quarter.slow'].value as number),
		plannerGainsOnOwnPast: zOf((c) => c.post - c.pre) > 4 && quarterGain.filter((g) => g > 0).length >= 3,
		drivingDownWithPlanner: oneSample(T, (c) => c.drivePost - c.drivePre) < -4,
		drivingFlatInControl: Math.abs(oneSample(C, (c) => c.drivePost - c.drivePre)) < 4,
		doorTimeFlat: Math.abs(zOf((c) => c.doorPost - c.doorPre)) < 4,
		preAdjustedClear: pre.result.adjusted.ci[0] > WORTH && pre.result.adjusted.p < 0.001,
		driveAdjustedNearZero: !drive.result.adjusted.significant && Math.abs(drive.result.adjusted.diff) < 0.3 * pre.result.adjusted.diff && drive.result.removed > pre.result.removed,
		gapSteady: Math.abs(zOf((c) => c.weeks[2] + c.weeks[3] - c.weeks[0] - c.weeks[1])) < 4,
		armsAlike: ZONES.every((zn) => {
			const c = C.filter((x) => x.zone === zn).length;
			const t = T.filter((x) => x.zone === zn).length;
			return srmTest(c, t).p > 0.05;
		}) && Math.abs(zOf((c) => c.tenure)) < 4 && Math.abs(zOf((c) => c.pre)) < 1.96,
		qualityFlat: (['first', 'quick', 'photo'] as const).every((k) => isFlat(qc[k], qc.made, qt[k], qt.made))
	};

	// ── checks
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number, tol = 1e-6) => checks.push({ name, ok: Math.abs(a - b) <= tol, detail: `${a} vs ${b}` });
	eq('every shift adds up: driving + door + break', Math.max(...all.map((c) => Math.abs(c.drivePost + c.doorPost * c.post + BREAK_MIN - SHIFT_MIN))), 0);
	eq('weekly bars average to the readout', mean(weeksCut.categories.map((c) => c.after)), raw.treatment);
	eq('group table total = readout', groupsCut.total!.values.postC as number, raw.control);
	eq('adjusted effect = raw gap − slope × pre-period gap', raw.diff - pre.result.theta * (preT - preC), pre.result.adjusted.diff);
	const trueGain = params(seed).gain;
	const within3 = (r: { diff: number; ci: [number, number] }) => Math.abs(r.diff - trueGain) <= (3 * (r.ci[1] - r.diff)) / 1.96;
	checks.push({ name: 'the adjusted and raw estimates sit within three standard errors of the true effect', ok: within3(pre.result.adjusted) && within3(raw), detail: trueGain.toFixed(2) });
	checks.push({ name: 'the planner arm drove no less than control before the test', ok: avg(T, (c) => c.drivePre) > avg(C, (c) => c.drivePre) });
	checks.push({ name: 'adjusting for the past and driving together still loses at least a third of the gain', ok: bothDiff < 0.67 * pre.result.adjusted.diff, detail: bothDiff.toFixed(2) });
	checks.push({ name: 'the interval on driving minutes misses the true effect', ok: drive.result.adjusted.ci[1] < trueGain });
	checks.push({ name: 'tenure barely helps', ok: tenure.result.removed < 0.1, detail: tenure.result.removed.toFixed(3) });

	// ── numeric questions
	const theta = Number(facts['pre.theta'].value);
	const methods: ModelBuild['methods'] = {
		q2: {
			fromDisplay: (d) => d.cell('groups', 'all', 'postT') - d.cell('groups', 'all', 'postC') - theta * (d.cell('groups', 'all', 'preT') - d.cell('groups', 'all', 'preC')),
			wrong: {
				raw: (d) => d.cell('groups', 'all', 'postT') - d.cell('groups', 'all', 'postC'),
				'wrong-way': (d) => d.cell('groups', 'all', 'postT') - d.cell('groups', 'all', 'postC') + theta * (d.cell('groups', 'all', 'preT') - d.cell('groups', 'all', 'preC')),
				'planner-only': (d) => d.cell('groups', 'all', 'postT') - d.cell('groups', 'all', 'preC'),
				'full-gap': (d) => d.cell('groups', 'all', 'postT') - d.cell('groups', 'all', 'postC') - (d.cell('groups', 'all', 'preT') - d.cell('groups', 'all', 'preC'))
			}
		},
		q3: {
			fromDisplay: (d) => 100 * (1 - (d.cell('readings', 'pre', 'hi') - d.cell('readings', 'pre', 'lo')) / (d.cell('readings', 'raw', 'hi') - d.cell('readings', 'raw', 'lo'))),
			wrong: {
				variance: (d) => 100 * d.cell('readings', 'pre', 'removed'),
				remaining: (d) => (100 * (d.cell('readings', 'pre', 'hi') - d.cell('readings', 'pre', 'lo'))) / (d.cell('readings', 'raw', 'hi') - d.cell('readings', 'raw', 'lo')),
				'wrong-row': (d) => 100 * (1 - (d.cell('readings', 'tenure', 'hi') - d.cell('readings', 'tenure', 'lo')) / (d.cell('readings', 'raw', 'hi') - d.cell('readings', 'raw', 'lo')))
			}
		}
	};

	const line = (name: string, r: { diff: number; ci: [number, number]; p: number }) => `${name}: ${r.diff.toFixed(2)} [${r.ci[0].toFixed(2)}, ${r.ci[1].toFixed(2)}] p ${r.p.toExponential(1)}`;
	const report = [
		`${line('raw', raw)}; true gain ${trueGain.toFixed(2)}`,
		`${line('pre', pre.result.adjusted)} removed ${pre.result.removed.toFixed(3)} theta ${pre.result.theta.toFixed(3)}; ${line('drive', drive.result.adjusted)} removed ${drive.result.removed.toFixed(3)}`,
		`pre-period gap ${(preT - preC).toFixed(2)}; quarter gains ${quarterGain.map((g) => g.toFixed(1)).join(' / ')}; week gaps ${weeksCut.categories.map((c) => (c.after - c.before).toFixed(1)).join(' / ')}`
	];

	return {
		cuts: { readout: readoutCut, groups: groupsCut, time: timeCut, readings: readingsCut, weeks: weeksCut, split: splitCut, quality: qualityCut },
		facts,
		signals,
		methods,
		checks,
		report,
		experiments: { planner: experiment },
		cells: all.map(({ weeks, ...c }) => ({ ...c, week1: weeks[0], week2: weeks[1], week3: weeks[2], week4: weeks[3] }))
	};
}

const model: CaseModel = { build };
export default model;
