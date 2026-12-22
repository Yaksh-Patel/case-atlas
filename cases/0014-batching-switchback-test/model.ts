// Case 0014: a switchback test of order batching (EXP, ride-food, hard).
//
// Design: for two weeks the whole city flips between batching on and off in one-hour blocks
// (08:00 to midnight, sixteen a day). The schedule is random but balanced: every hour of the day
// gets batching on exactly seven of the fourteen days, one weekend day a week, so the arms see
// the same mix of hours and days. The block is the unit: the readout averages blocks.
//
// Effects:
//   steady    with batching on, a courier carries two nearby orders, so deliveries per active
//             courier-hour rise (more at the rushes, where pairs are easy to find).
//   carryover a batching block leaves couriers far from restaurants at the end of long double
//             trips, so the first twenty minutes of a control block that follows one are slow.
//             That depresses control and inflates the naive lift. Dropping the first twenty
//             minutes of every block (a washout) removes it; the washout lift matches the
//             world-diff (all batching against all control, no switching).
//   lateness  at the rushes, the second order of a pair waits and arrives late; off-peak,
//             batching rarely pairs and the freed courier time trims lateness a little. The
//             all-hours late rate barely moves; the rushes breach the guardrail.
// Decoys, flat by construction: schedule imbalance, novelty (week two looks like week one) and
// dropped orders (completion and courier supply are the same in both arms).

import {
	compareArms,
	draw,
	isFlat,
	srmTest,
	uniform,
	z,
	type ArmStats,
	type BarsData,
	type CaseModel,
	type Displayed,
	type ExperimentExport,
	type ExperimentMetric,
	type Fact,
	type ModelBuild,
	type ModelCheck,
	type Row,
	type TableData,
	type TilesData
} from '../../src/lib/case-kit/index.ts';

const DAYS = 14;
const HOURS = Array.from({ length: 16 }, (_, i) => 8 + i); // block start hours, 08:00 … 23:00
const PARTS = ['morning', 'late-morning', 'lunch', 'afternoon', 'dinner', 'evening'] as const;
type Part = (typeof PARTS)[number];
const PART_LABEL: Record<Part, string> = {
	morning: 'Morning, 08:00–11:00',
	'late-morning': 'Late morning, 11:00–12:00',
	lunch: 'Lunch rush, 12:00–14:00',
	afternoon: 'Afternoon, 14:00–18:00',
	dinner: 'Dinner rush, 18:00–21:00',
	evening: 'Evening, 21:00–24:00'
};
const partOf = (h: number): Part => (h < 11 ? 'morning' : h < 12 ? 'late-morning' : h < 14 ? 'lunch' : h < 18 ? 'afternoon' : h < 21 ? 'dinner' : 'evening');
const isRush = (h: number) => partOf(h) === 'lunch' || partOf(h) === 'dinner';
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const GUARD = 0.01; // the late-rate guardrail: no more than one percentage point worse

type Arm = 'control' | 'batching';
type Mode = 'test' | 'all-control' | 'all-batching';

interface Block {
	day: number;
	hour: number;
	part: Part;
	week: 1 | 2;
	arm: Arm;
	prev: Arm | 'open';
	orders: number;
	delivered: number;
	d1: number;
	d2: number;
	a1: number; // active courier-hours, first twenty minutes
	a2: number; // active courier-hours, minutes 21 to 60
	late: number;
	online: number; // couriers online, average over the block
	v: number; // deliveries per 100 active courier-hours, whole block
	v1: number;
	v2: number;
}

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const scale = j('scale', 1, 0.06);
	return {
		orders: [420, 520, 640, 900, 1500, 1580, 820, 760, 780, 900, 1600, 1800, 1650, 1100, 800, 560].map((x) => x * scale),
		dayMult: [0.96, 0.95, 0.97, 1.0, 1.08, 1.14, 1.1],
		eff: [2.2, 2.22, 2.25, 2.35, 2.55, 2.58, 2.3, 2.26, 2.28, 2.38, 2.55, 2.62, 2.58, 2.4, 2.3, 2.22].map((x) => x * j('effScale', 1, 0.04)),
		dayEff: [1.0, 1.005, 1.0, 0.995, 0.99, 0.985, 0.99],
		completion: j('completion', 0.955, 0.006),
		lift: { rush: j('lift.rush', 0.07, 0.006), off: j('lift.off', 0.05, 0.006) },
		carry: j('carry', 0.13, 0.015),
		late0: [0.085, 0.088, 0.09, 0.1, 0.135, 0.14, 0.095, 0.09, 0.092, 0.1, 0.13, 0.145, 0.138, 0.105, 0.098, 0.095],
		lateEff: { rush: 0.024, off: -0.018 },
		onlinePerOrder: j('onlinePerOrder', 0.42, 0.02)
	};
}
type Params = ReturnType<typeof params>;

/**
 * Balanced random schedule: arm[day][hourIndex]. Every hour of the day gets batching on seven of
 * the fourteen days, one weekend day a week. Draws are repeated until both weeks have the same
 * number of control blocks that follow a batching block (give or take one), so the weekly
 * comparison isn't swayed by how often the schedule happened to switch.
 */
function schedule(seed: number): Arm[][] {
	let arms: Arm[][] = [];
	for (let attempt = 0; attempt < 500; attempt++) {
		arms = Array.from({ length: DAYS }, () => HOURS.map(() => 'control' as Arm));
		const pickBy = (days: number[], n: number, key: string) =>
			[...days].sort((a, b) => uniform(seed, `${key}|${attempt}|${a}`, 0, 1) - uniform(seed, `${key}|${attempt}|${b}`, 0, 1)).slice(0, n);
		HOURS.forEach((_, hi) => {
			for (const week of [0, 1]) {
				const weekdays = [0, 1, 2, 3, 4].map((x) => x + 7 * week);
				const weekend = [5, 6].map((x) => x + 7 * week);
				const nWeekdays = (hi + week) % 2 === 0 ? 3 : 2;
				for (const d of [...pickBy(weekdays, nWeekdays, `wd|${hi}|${week}`), ...pickBy(weekend, 1, `we|${hi}|${week}`)]) arms[d][hi] = 'batching';
			}
		});
		const switches = (week: number) => {
			let n = 0;
			for (let d = 7 * week; d < 7 * week + 7; d++) for (let hi = 1; hi < HOURS.length; hi++) if (arms[d][hi] === 'control' && arms[d][hi - 1] === 'batching') n++;
			return n;
		};
		if (Math.abs(switches(0) - switches(1)) <= 1) break;
	}
	return arms;
}

function generate(seed: number, p: Params, arms: Arm[][], mode: Mode, dayOffset = 0): Block[] {
	const out: Block[] = [];
	for (let d = 0; d < arms.length; d++) {
		const day = d + dayOffset;
		const dow = ((day % 7) + 7) % 7;
		HOURS.forEach((hour, hi) => {
			const armOf = (i: number): Arm => (mode === 'all-control' ? 'control' : mode === 'all-batching' ? 'batching' : arms[d][i]);
			const arm = armOf(hi);
			const prev: Arm | 'open' = hi === 0 ? 'open' : armOf(hi - 1);
			const k = `${day}|${hour}`;
			const orders = Math.round(p.orders[hi] * p.dayMult[dow] * (1 + 0.03 * z(seed, `orders|${k}`)));
			const delivered = draw(seed, `done|${k}`, orders, p.completion);
			const d1 = draw(seed, `w1|${k}`, delivered, 1 / 3);
			const d2 = delivered - d1;
			const r0 = p.eff[hi] * p.dayEff[dow];
			const lift = arm === 'batching' ? 1 + (isRush(hour) ? p.lift.rush : p.lift.off) : 1;
			const carry = arm === 'control' && prev === 'batching' ? 1 - p.carry : 1;
			const r1 = r0 * (1 + 0.015 * z(seed, `eff1|${k}`)) * lift * carry;
			const r2 = r0 * (1 + 0.015 * z(seed, `eff2|${k}`)) * lift;
			const a1 = d1 / r1;
			const a2 = d2 / r2;
			const lateRate = p.late0[hi] + (arm === 'batching' ? (isRush(hour) ? p.lateEff.rush : p.lateEff.off) : 0);
			const late = draw(seed, `late|${k}`, delivered, lateRate);
			const online = orders * p.onlinePerOrder * (1 + 0.02 * z(seed, `online|${k}`));
			out.push({
				day,
				hour,
				part: partOf(hour),
				week: d < 7 ? 1 : 2,
				arm,
				prev,
				orders,
				delivered,
				d1,
				d2,
				a1,
				a2,
				late,
				online,
				v: (100 * delivered) / (a1 + a2),
				v1: (100 * d1) / a1,
				v2: (100 * d2) / a2
			});
		});
	}
	return out;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const statsOf = (xs: number[]): ArmStats => ({ n: xs.length, sum: xs.reduce((a, b) => a + b, 0), sumSq: xs.reduce((a, b) => a + b * b, 0) });

function build(seed: number): ModelBuild {
	const p = params(seed);
	const arms = schedule(seed);
	const test = generate(seed, p, arms, 'test');
	const allC = generate(seed, p, arms, 'all-control');
	const allT = generate(seed, p, arms, 'all-batching');
	const pre = generate(seed, p, arms.slice(0, 7), 'all-control', -7); // the week before the test

	const C = test.filter((b) => b.arm === 'control');
	const T = test.filter((b) => b.arm === 'batching');
	const sumOf = (bs: Block[], m: 'orders' | 'delivered' | 'late' | 'a1' | 'a2') => bs.reduce((a, b) => a + b[m], 0);
	const hoursOf = (bs: Block[]) => sumOf(bs, 'a1') + sumOf(bs, 'a2');
	const vMean = (bs: Block[], m: 'v' | 'v1' | 'v2' = 'v') => mean(bs.map((b) => b[m]));
	const lateRate = (bs: Block[]) => sumOf(bs, 'late') / sumOf(bs, 'delivered');
	const rush = (bs: Block[]) => bs.filter((b) => isRush(b.hour));
	const off = (bs: Block[]) => bs.filter((b) => !isRush(b.hour));

	// ── the experiment export (all statistics from the shared stats module)
	const metricMean = (id: string, label: string, m: 'v' | 'v2', facts: ExperimentMetric['facts']): ExperimentMetric => {
		const control = statsOf(C.map((b) => b[m]));
		const treatment = statsOf(T.map((b) => b[m]));
		return {
			id,
			label,
			kind: 'mean',
			control,
			treatment,
			result: compareArms('mean', control, treatment),
			segments: PARTS.map((pt) => ({
				id: pt,
				label: PART_LABEL[pt],
				control: statsOf(C.filter((b) => b.part === pt).map((b) => b[m])),
				treatment: statsOf(T.filter((b) => b.part === pt).map((b) => b[m]))
			})),
			daily: Array.from({ length: DAYS }, (_, d) => ({
				x: `Day ${d + 1}`,
				control: statsOf(C.filter((b) => b.day === d).map((b) => b[m])),
				treatment: statsOf(T.filter((b) => b.day === d).map((b) => b[m]))
			})),
			facts
		};
	};
	const metricLate = (id: string, label: string, cs: Block[], ts: Block[], facts: ExperimentMetric['facts']): ExperimentMetric => {
		const control = { n: sumOf(cs, 'delivered'), x: sumOf(cs, 'late') };
		const treatment = { n: sumOf(ts, 'delivered'), x: sumOf(ts, 'late') };
		return { id, label, kind: 'proportion', perUnit: false, control, treatment, result: compareArms('proportion', control, treatment), facts };
	};
	const dph = metricMean('dph', 'Deliveries per 100 active courier-hours (mean of blocks)', 'v', {
		control: 'dph.control',
		treatment: 'dph.batching',
		lift: 'dph.lift',
		ciLow: 'dph.ciLow',
		ciHigh: 'dph.ciHigh',
		p: 'dph.p'
	});
	const wash = metricMean('dph-washout', 'The same, minutes 21 to 60 of each block only', 'v2', {
		control: 'wash.control',
		treatment: 'wash.batching',
		lift: 'wash.lift',
		p: 'wash.p'
	});
	const late = metricLate('late', 'Late rate, all hours (deliveries)', C, T, { control: 'late.control', treatment: 'late.batching', diff: 'late.diff' });
	const lateRush = metricLate('late-rush', 'Late rate, lunch and dinner rushes (deliveries)', rush(C), rush(T), {
		control: 'lateRush.control',
		treatment: 'lateRush.batching',
		diff: 'lateRush.diff'
	});
	const srm = srmTest(C.length, T.length, 0.5);
	const experiment: ExperimentExport = {
		unit: 'city × one-hour block',
		alpha: 0.05,
		arms: { control: { units: C.length, expectedShare: 0.5 }, treatment: { units: T.length, expectedShare: 0.5 } },
		enrolled: test.length,
		srm: { chi2: srm.chi2, p: srm.p, fact: 'exp.srmP' },
		metrics: [dph, wash, late, lateRush]
	};

	// ── world-diff (all batching against all control, same draws) and the pre-period
	const trueLift = vMean(allT) / vMean(allC) - 1;
	const preMean = vMean(pre);
	const preMean2 = vMean(pre, 'v2');
	const controlVsPre = vMean(C) / preMean - 1;
	const controlWashVsPre = vMean(C, 'v2') / preMean2 - 1;

	// ── cut: readout by arm
	const readoutRow = (id: string, label: string, bs: Block[]): Row => ({
		id,
		label,
		values: {
			blocks: bs.length,
			delivered: sumOf(bs, 'delivered'),
			hours: hoursOf(bs),
			dph: vMean(bs),
			late: sumOf(bs, 'late'),
			lateRate: lateRate(bs)
		}
	});
	const readoutCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'blocks', label: 'Blocks', group: 'Volume', format: 'int' },
			{ id: 'delivered', label: 'Deliveries', group: 'Volume', format: 'int' },
			{ id: 'hours', label: 'Active courier-hours', group: 'Volume', format: 'int' },
			{ id: 'dph', label: 'Deliveries per 100 active courier-hours', group: 'Efficiency', format: 'idx1' },
			{ id: 'late', label: 'Late deliveries', group: 'Lateness', format: 'int' },
			{ id: 'lateRate', label: 'Late rate', group: 'Lateness', format: 'pct1', rate: { num: 'late', den: 'delivered' } }
		],
		rows: [readoutRow('control', 'Control blocks', C), readoutRow('batching', 'Batching blocks', T)],
		total: readoutRow('all', 'All blocks', test)
	};

	// ── cut: efficiency by minutes into the block and the block before
	const after = (bs: Block[], prev: Arm) => bs.filter((b) => (prev === 'control' ? b.prev !== 'batching' : b.prev === 'batching'));
	const minutesRow = (id: string, label: string, bs: Block[]): Row => ({
		id,
		label,
		values: { blocks: bs.length, w1: vMean(bs, 'v1'), w2: vMean(bs, 'v2'), whole: vMean(bs) }
	});
	const groups = {
		'c-all': C,
		'c-after-c': after(C, 'control'),
		'c-after-t': after(C, 'batching'),
		't-all': T,
		't-after-c': after(T, 'control'),
		't-after-t': after(T, 'batching')
	};
	const minutesCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'blocks', label: 'Blocks', group: 'Blocks', format: 'int' },
			{ id: 'w1', label: 'First 20 minutes', group: 'Deliveries per 100 active courier-hours', format: 'idx1' },
			{ id: 'w2', label: 'Minutes 21 to 60', group: 'Deliveries per 100 active courier-hours', format: 'idx1' },
			{ id: 'whole', label: 'Whole block', group: 'Deliveries per 100 active courier-hours', format: 'idx1' }
		],
		rows: [
			minutesRow('c-all', 'Control blocks, all', groups['c-all']),
			minutesRow('c-after-c', 'Control, after a control block or opening', groups['c-after-c']),
			minutesRow('c-after-t', 'Control, after a batching block', groups['c-after-t']),
			minutesRow('t-all', 'Batching blocks, all', groups['t-all']),
			minutesRow('t-after-c', 'Batching, after a control block or opening', groups['t-after-c']),
			minutesRow('t-after-t', 'Batching, after a batching block', groups['t-after-t'])
		]
	};

	// ── cut: late deliveries by time of day
	const peakRow = (id: string, label: string, f: (b: Block) => boolean): Row => {
		const cs = C.filter(f);
		const ts = T.filter(f);
		return {
			id,
			label,
			values: {
				delC: sumOf(cs, 'delivered'),
				delT: sumOf(ts, 'delivered'),
				lateC: sumOf(cs, 'late'),
				lateT: sumOf(ts, 'late'),
				rateC: lateRate(cs),
				rateT: lateRate(ts)
			}
		};
	};
	const peaksCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'delC', label: 'Control', group: 'Deliveries', format: 'int' },
			{ id: 'delT', label: 'Batching', group: 'Deliveries', format: 'int' },
			{ id: 'lateC', label: 'Control', group: 'Late deliveries', format: 'int' },
			{ id: 'lateT', label: 'Batching', group: 'Late deliveries', format: 'int' },
			{ id: 'rateC', label: 'Control', group: 'Late rate', format: 'pct1', rate: { num: 'lateC', den: 'delC' } },
			{ id: 'rateT', label: 'Batching', group: 'Late rate', format: 'pct1', rate: { num: 'lateT', den: 'delT' } }
		],
		rows: PARTS.map((pt) => peakRow(pt, PART_LABEL[pt], (b) => b.part === pt)),
		total: peakRow('all', 'All hours', () => true)
	};

	// ── cut: efficiency by time of day
	const daypartsCut: BarsData = {
		view: 'bars',
		measure: 'Deliveries per 100 active courier-hours',
		format: 'idx1',
		categories: PARTS.map((pt) => {
			const cs = C.filter((b) => b.part === pt);
			const ts = T.filter((b) => b.part === pt);
			return { id: pt, label: PART_LABEL[pt], before: vMean(cs), after: vMean(ts), nBefore: cs.length, nAfter: ts.length };
		})
	};

	// ── cut: schedule balance
	const balanceRow = (id: string, label: string, f: (b: Block) => boolean): Row => {
		const cs = C.filter(f);
		const ts = T.filter(f);
		return { id, label, values: { blocksC: cs.length, blocksT: ts.length, ordersC: sumOf(cs, 'orders') / cs.length, ordersT: sumOf(ts, 'orders') / ts.length } };
	};
	const balanceCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'blocksC', label: 'Control', group: 'Blocks', format: 'int' },
			{ id: 'blocksT', label: 'Batching', group: 'Blocks', format: 'int' },
			{ id: 'ordersC', label: 'Control', group: 'Orders placed per block', format: 'idx1' },
			{ id: 'ordersT', label: 'Batching', group: 'Orders placed per block', format: 'idx1' }
		],
		rows: [
			...PARTS.map((pt) => balanceRow(pt, PART_LABEL[pt], (b) => b.part === pt)),
			balanceRow('weekend', 'Of which on Saturday or Sunday', (b) => ((b.day % 7) + 7) % 7 >= 5)
		]
	};

	// ── cut: efficiency by week
	const weeksCut: BarsData = {
		view: 'bars',
		measure: 'Deliveries per 100 active courier-hours',
		format: 'idx1',
		categories: ([1, 2] as const).map((w) => {
			const cs = C.filter((b) => b.week === w);
			const ts = T.filter((b) => b.week === w);
			return { id: `week${w}`, label: w === 1 ? 'Week one' : 'Week two', before: vMean(cs), after: vMean(ts), nBefore: cs.length, nAfter: ts.length };
		})
	};

	// ── cut: orders, completion and couriers online
	const ordersCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'orders', label: 'Orders placed per block', format: 'idx1', before: sumOf(C, 'orders') / C.length, after: sumOf(T, 'orders') / T.length },
			{ id: 'completed', label: 'Orders completed', format: 'pct1', before: sumOf(C, 'delivered') / sumOf(C, 'orders'), after: sumOf(T, 'delivered') / sumOf(T, 'orders') },
			{ id: 'online', label: 'Couriers online, average per block', format: 'idx1', before: mean(C.map((b) => b.online)), after: mean(T.map((b) => b.online)) }
		]
	};

	// ── facts
	const pText = (pv: number) => (pv < 0.001 ? 'below 0.001' : `of ${pv.toFixed(3)}`);
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const lateDiffRush = lateRate(rush(T)) - lateRate(rush(C));
	const lateDiffAll = lateRate(T) - lateRate(C);
	const lateDiffOff = lateRate(off(T)) - lateRate(off(C));
	// Did the carry-over reach lateness? Compare control blocks after a batching block with other
	// control blocks hour for hour (the first hour of the day never follows batching), weighting
	// each hour by the after-batching blocks' deliveries.
	const lateCarry = (() => {
		let n = 0;
		let after = 0;
		let clean = 0;
		for (const hour of HOURS) {
			const a = groups['c-after-t'].filter((b) => b.hour === hour);
			const c = groups['c-after-c'].filter((b) => b.hour === hour);
			if (!a.length || !c.length) continue;
			const w = sumOf(a, 'delivered');
			n += w;
			after += sumOf(a, 'late');
			clean += w * lateRate(c);
		}
		return { after: after / n, clean: clean / n };
	})();
	const checks0: ModelCheck[] = [];
	const facts: Record<string, Fact> = {
		'exp.blocks': F(test.length, 'int'),
		'exp.blocksPerArm': F(C.length, 'int'),
		'exp.srmP': F(srm.p, 'pct1'),
		'dph.control': F(dph.result.control, 'idx1'),
		'dph.batching': F(dph.result.treatment, 'idx1'),
		'dph.lift': F(dph.result.lift, 'rel1'),
		'dph.liftPct': F(100 * dph.result.lift, 'idx1'),
		'dph.ciLow': F(dph.result.ci[0], 'idx1'),
		'dph.ciHigh': F(dph.result.ci[1], 'idx1'),
		'dph.p': F(dph.result.p, 'pct2'),
		'dph.pText': F(pText(dph.result.p), 'text'),
		'wash.control': F(wash.result.control, 'idx1'),
		'wash.batching': F(wash.result.treatment, 'idx1'),
		'wash.lift': F(wash.result.lift, 'rel1'),
		'wash.liftPct': F(100 * wash.result.lift, 'idx1'),
		'wash.p': F(wash.result.p, 'pct2'),
		'wash.pText': F(pText(wash.result.p), 'text'),
		'true.lift': F(trueLift, 'rel1'),
		'bias.pp': F(100 * (dph.result.lift - wash.result.lift), 'pp1'),
		'late.control': F(late.result.control, 'pct1'),
		'late.batching': F(late.result.treatment, 'pct1'),
		'late.diff': F(late.result.diff, 'pct1'),
		'late.diffPp': F(100 * lateDiffAll, 'pp1'),
		'lateRush.control': F(lateRush.result.control, 'pct1'),
		'lateRush.batching': F(lateRush.result.treatment, 'pct1'),
		'lateRush.diff': F(lateRush.result.diff, 'pct1'),
		'lateRush.diffPp': F(100 * lateDiffRush, 'pp1'),
		'lateOff.diffPp': F(100 * lateDiffOff, 'pp1'),
		'guard.pp': F(100 * GUARD, 'pp1'),
		'carry.cAfterT1': F(vMean(groups['c-after-t'], 'v1'), 'idx1'),
		'carry.cAfterT2': F(vMean(groups['c-after-t'], 'v2'), 'idx1'),
		'carry.cAfterC1': F(vMean(groups['c-after-c'], 'v1'), 'idx1'),
		'carry.dip': F(1 - vMean(groups['c-after-t'], 'v1') / vMean(groups['c-after-t'], 'v2'), 'pct1'),
		'comp.control': F(sumOf(C, 'delivered') / sumOf(C, 'orders'), 'pct1'),
		'comp.batching': F(sumOf(T, 'delivered') / sumOf(T, 'orders'), 'pct1'),
		'comp.diffPp': F(100 * (sumOf(T, 'delivered') / sumOf(T, 'orders') - sumOf(C, 'delivered') / sumOf(C, 'orders')), 'pp1'),
		'control.vsPre': F(controlVsPre, 'rel1'),
		'control.washVsPre': F(controlWashVsPre, 'rel1'),
		'lateCarry.after': F(lateCarry.after, 'pct1'),
		'lateCarry.clean': F(lateCarry.clean, 'pct1')
	};

	// ── signals
	checks0.push({ name: 'hour for hour, control blocks after batching are no later than other control blocks (within 0.8 pp)', ok: Math.abs(lateCarry.after - lateCarry.clean) <= 0.008, detail: `${(100 * lateCarry.after).toFixed(2)} vs ${(100 * lateCarry.clean).toFixed(2)}` });
	const ratioRow = (bs: Block[]) => vMean(bs, 'v1') / vMean(bs, 'v2');
	const zOrders = (f: (b: Block) => boolean) => {
		const r = compareArms('mean', statsOf(C.filter(f).map((b) => b.orders)), statsOf(T.filter(f).map((b) => b.orders)));
		return Math.abs(r.z);
	};
	const liftOf = (cs: Block[], ts: Block[]) => vMean(ts) / vMean(cs) - 1;
	const w1Lift = liftOf(C.filter((b) => b.week === 1), T.filter((b) => b.week === 1));
	const w2Lift = liftOf(C.filter((b) => b.week === 2), T.filter((b) => b.week === 2));
	const signals: Record<string, boolean> = {
		lateAllUnderGuard: Math.abs(lateDiffAll) < GUARD,
		carryDip: ratioRow(groups['c-after-t']) <= 0.92,
		cleanWindows: (['c-after-c', 't-after-c', 't-after-t'] as const).every((g) => Math.abs(ratioRow(groups[g]) - 1) <= 0.03),
		rushLateUp: lateDiffRush >= 1.5 * GUARD && (['lunch', 'dinner'] as const).every((pt) => lateRate(T.filter((b) => b.part === pt)) - lateRate(C.filter((b) => b.part === pt)) >= GUARD),
		offPeakLateNotUp: lateDiffOff <= 0,
		liftEveryDaypart: daypartsCut.categories.every((c) => c.after > c.before * 1.03),
		blocksBalanced: PARTS.every((pt) => C.filter((b) => b.part === pt).length === T.filter((b) => b.part === pt).length),
		ordersFlat: zOrders(() => true) < 3 && PARTS.every((pt) => zOrders((b) => b.part === pt) < 3.5),
		noFade: w1Lift > 0.05 && w2Lift > 0.05 && w2Lift >= 0.75 * w1Lift && w1Lift >= 0.75 * w2Lift,
		completionFlat: isFlat(sumOf(C, 'delivered'), sumOf(C, 'orders'), sumOf(T, 'delivered'), sumOf(T, 'orders')),
		couriersFlat: Math.abs(compareArms('mean', statsOf(C.map((b) => b.online)), statsOf(T.map((b) => b.online))).z) < 3
	};

	// ── checks (CONTENT.md §6, EXP; the experiment export itself is checked by the validator)
	const checks: ModelCheck[] = [...checks0];
	checks.push({ name: 'balanced schedule: equal blocks per arm', ok: C.length === T.length && C.length === (DAYS * HOURS.length) / 2 });
	checks.push({ name: 'naive readout is significant (p < 0.001)', ok: dph.result.p < 0.001, detail: dph.result.p.toExponential(2) });
	checks.push({ name: 'washout lift is significant (p < 0.001)', ok: wash.result.p < 0.001, detail: wash.result.p.toExponential(2) });
	checks.push({
		name: 'carry-over inflates the naive lift by at least a point and a half, and by a quarter of the true gain',
		ok: dph.result.lift - wash.result.lift >= 0.015 && dph.result.lift >= 1.25 * wash.result.lift,
		detail: `${(100 * dph.result.lift).toFixed(2)} vs ${(100 * wash.result.lift).toFixed(2)}`
	});
	checks.push({
		name: 'corrected effect = world-diff: washout lift within one point of all-batching vs all-control',
		ok: Math.abs(wash.result.lift - trueLift) <= 0.01,
		detail: `${(100 * wash.result.lift).toFixed(2)} vs ${(100 * trueLift).toFixed(2)}`
	});
	checks.push({ name: 'control arm shift against the pre-period is computed: control runs below the week before', ok: controlVsPre <= -0.012, detail: (100 * controlVsPre).toFixed(2) });
	checks.push({ name: 'washed-out control matches the week before (within 2%)', ok: Math.abs(controlWashVsPre) <= 0.02, detail: (100 * controlWashVsPre).toFixed(2) });
	checks.push({ name: 'readout deliveries = sum of blocks', ok: readoutCut.total!.values.delivered === sumOf(test, 'delivered') });
	checks.push({ name: 'late table total = readout late deliveries', ok: (peaksCut.total!.values.lateC as number) + (peaksCut.total!.values.lateT as number) === sumOf(test, 'late') });
	checks.push({ name: 'minute rows partition each arm', ok: groups['c-after-c'].length + groups['c-after-t'].length === C.length && groups['t-after-c'].length + groups['t-after-t'].length === T.length });
	checks.push({ name: 'late rate (all hours) diff = experiment diff', ok: Math.abs(lateDiffAll - late.result.diff) < 1e-12 });
	checks.push({ name: 'late rate (rushes) diff = experiment diff', ok: Math.abs(lateDiffRush - lateRush.result.diff) < 1e-12 });

	// ── numeric questions from displayed figures
	const methods: ModelBuild['methods'] = {
		q2: {
			fromDisplay: (d: Displayed) => 100 * (d.cell('minutes', 't-all', 'w2') / d.cell('minutes', 'c-all', 'w2') - 1),
			wrong: {
				naive: (d) => 100 * (d.cell('readout', 'batching', 'dph') / d.cell('readout', 'control', 'dph') - 1),
				'first-window': (d) => 100 * (d.cell('minutes', 't-all', 'w1') / d.cell('minutes', 'c-all', 'w1') - 1)
			}
		},
		q3: {
			fromDisplay: (d) => {
				const rate = (arm: 'C' | 'T') =>
					(d.cell('peaks', 'lunch', `late${arm}`) + d.cell('peaks', 'dinner', `late${arm}`)) / (d.cell('peaks', 'lunch', `del${arm}`) + d.cell('peaks', 'dinner', `del${arm}`));
				return 100 * (rate('T') - rate('C'));
			},
			wrong: {
				'all-hours': (d) => 100 * (d.cell('peaks', 'all', 'rateT') - d.cell('peaks', 'all', 'rateC')),
				relative: (d) => {
					const rate = (arm: 'C' | 'T') =>
						(d.cell('peaks', 'lunch', `late${arm}`) + d.cell('peaks', 'dinner', `late${arm}`)) / (d.cell('peaks', 'lunch', `del${arm}`) + d.cell('peaks', 'dinner', `del${arm}`));
					return 100 * (rate('T') / rate('C') - 1);
				}
			}
		}
	};

	const report = [
		`naive lift ${(100 * dph.result.lift).toFixed(2)}% (p ${dph.result.p.toExponential(1)}), washout ${(100 * wash.result.lift).toFixed(2)}% (p ${wash.result.p.toExponential(1)}), world-diff ${(100 * trueLift).toFixed(2)}%`,
		`control vs pre-week ${(100 * controlVsPre).toFixed(2)}%, washed-out control vs pre ${(100 * controlWashVsPre).toFixed(2)}%; C-after-T first window ${(100 * (ratioRow(groups['c-after-t']) - 1)).toFixed(1)}% vs its later minutes`,
		`late all ${(100 * lateDiffAll).toFixed(2)} pp, rushes ${(100 * lateDiffRush).toFixed(2)} pp, off-peak ${(100 * lateDiffOff).toFixed(2)} pp; week lifts ${(100 * w1Lift).toFixed(1)} / ${(100 * w2Lift).toFixed(1)}`
	];

	return {
		cuts: { readout: readoutCut, minutes: minutesCut, peaks: peaksCut, dayparts: daypartsCut, balance: balanceCut, weeks: weeksCut, orders: ordersCut },
		facts,
		signals,
		methods,
		checks,
		report,
		experiments: { batching: experiment },
		cells: test.map((b) => ({ ...b }))
	};
}

const model: CaseModel = { build };
export default model;
