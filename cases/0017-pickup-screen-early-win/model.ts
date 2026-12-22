// Case 0017: a pickup-screen test looks won on day four (EXP, ride-food).
//
// Story: riders new to the test are split at random between the old pickup screen and a new one for
// fourteen days, a steady number a day. The metric is whether each rider's first request ended in a
// completed pickup, so every rider counts once and each day's riders are fresh data.
//   peek     the new screen does nothing. Someone opened the dashboard every morning, and on day
//            four the running result crossed the ordinary bar by chance. The riders who came after
//            show no gain, and by day fourteen the result is nowhere near the bar.
//   decoys   novelty (no gain on first rides or later ones), commuters (no gain in commute hours),
//            a fault after day four (the screen kept working), an uneven split (it was even).
// Every draw uses the same completion rate in both arms. What is chosen is which no-effect test to
// tell the story of: `generate` redraws until one passes every filter below, so its path is a
// selected one, not a typical one. z is the running gap in standard errors.
//   days 1-3        |z| at most 1.8
//   day 4           z from 2.15 to 2.6 (the new screen ahead)
//   days 5-14       |z| at most 1.84
//   full test       z from 0.15 to 0.95, and a sample-ratio p above 0.1
//   after day 4     gap from -0.55 to -0.12 points; commuters' own gap within 0.4 points of zero
//   whole-test gap  |z| at most 1.6 in each time slot and for new and existing riders
// How often daily checks give a false result comes from `crossingProbability`, not from these draws.
// Every gap, interval, p-value and false-win chance comes from case-kit/stats.ts and design.ts.

import {
	compareArms,
	crossingProbability,
	draw,
	FLAT_K,
	isFlat,
	normalQuantile,
	plannedBounds,
	sampleSize,
	srmTest,
	uniform,
	type ArmStats,
	type CaseModel,
	type Column,
	type ExperimentExport,
	type Fact,
	type LooksExport,
	type ModelBuild,
	type ModelCheck,
	type PlanExport,
	type Row,
	type TableData,
	type TilesData,
	type TrendData
} from '../../src/lib/case-kit/index.ts';

const DAYS = 14; // the test starts on a Monday
const EARLY = 4;
const ALPHA = 0.05;
const POWER = 0.9;
const MDE = 0.01;
const NO_EFFECT_TESTS = 40;
const ARMS = ['old', 'new'] as const;
const SLOTS = ['commute', 'daytime', 'weekend'] as const;
const TENURES = ['existing', 'joined'] as const;
type Arm = (typeof ARMS)[number];
type Slot = (typeof SLOTS)[number];
type Tenure = (typeof TENURES)[number];

interface Cell {
	day: number;
	arm: Arm;
	slot: Slot;
	tenure: Tenure;
	riders: number;
	completed: number;
}

// ───────────────────────── Checking plans (the same for every seed) ─────────────────────────

const ORDINARY = normalQuantile(1 - ALPHA / 2);
const share = (days: number[]) => days.map((d) => d / DAYS);
const every = Array.from({ length: DAYS }, (_, i) => i + 1);
const PLANNED_DAYS = [4, 7, 10, 14];
function looks(id: string, days: number[], bounds: number[], fact?: string): LooksExport & { days: number[] } {
	const fractions = share(days);
	return { id, days, fractions, bounds, falsePositive: crossingProbability(fractions, bounds), fact };
}
const LOOKS = {
	once: looks('once', [DAYS], [ORDINARY], 'fp.once'),
	weekly: looks('weekly', [7, 14], [ORDINARY, ORDINARY], 'fp.weekly'),
	daily: looks('daily', every, every.map(() => ORDINARY), 'fp.daily'),
	planned: looks('planned', PLANNED_DAYS, plannedBounds(share(PLANNED_DAYS), ALPHA, 'obrien-fleming'), 'fp.planned'),
	flat: looks('flat', every, plannedBounds(share(every), ALPHA, 'pocock'), 'fp.flat')
};

/**
 * The chance that a no-effect test, checked daily at the ordinary bar, is past it on the same side
 * two days running. A recursion on a fine grid over the running score (variance = share of the test
 * done), dropping each path at its second green day; the mass left at the end never stopped.
 */
function twoGreenDays(): number {
	const h = 0.0025;
	const half = 2400; // the grid runs to ±6 standard deviations of the final score
	const reach = Math.ceil(6 / Math.sqrt(DAYS) / h);
	const step = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp((-DAYS * ((i - reach) * h) ** 2) / 2));
	const norm = step.reduce((a, b) => a + b, 0);
	const side = (i: number, day: number) => {
		const x = (i - half) * h;
		return Math.abs(x) > ORDINARY * Math.sqrt(day / DAYS) ? Math.sign(x) : 0;
	};
	let f = new Float64Array(2 * half + 1);
	f[half] = 1;
	for (let day = 1; day <= DAYS; day++) {
		const next = new Float64Array(f.length);
		const now = Array.from(f, (_, i) => side(i, day));
		for (let i = 0; i < f.length; i++) {
			if (f[i] < 1e-15) continue;
			const was = day > 1 ? side(i, day - 1) : 0;
			for (let k = Math.max(0, i - reach); k <= Math.min(f.length - 1, i + reach); k++)
				if (!was || now[k] !== was) next[k] += (f[i] * step[k - i + reach]) / norm;
		}
		f = next;
	}
	return 1 - f.reduce((a, b) => a + b, 0);
}
const TWO_GREEN = twoGreenDays();

// ───────────────────────── The test ─────────────────────────

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const base = j('base', 0.78, 0.008);
	return {
		/** Chance a first request ends in a completed pickup; the same on both screens. */
		rate: {
			commute: { existing: base + 0.025, joined: base - 0.03 },
			daytime: { existing: base + 0.01, joined: base - 0.045 },
			weekend: { existing: base - 0.005, joined: base - 0.06 }
		} as Record<Slot, Record<Tenure, number>>,
		commuteShare: j('commuteShare', 0.44, 0.02),
		joinedShare: j('joinedShare', 0.18, 0.015),
		/** Later requests per rider in the test, by ride number, and their completion rate. */
		later: [
			['second', 'Second request', j('later2', 0.56, 0.02), base + 0.008],
			['third', 'Third request', j('later3', 0.34, 0.02), base + 0.014],
			['more', 'Fourth or later', j('later4', 0.47, 0.03), base + 0.021]
		] as [string, string, number, number][],
		failure: 0.0042,
		quick: 0.957,
		crash: 0.0031
	};
}
type Params = ReturnType<typeof params>;

const isWeekend = (day: number) => day % 7 === 6 || day % 7 === 0;

/** One day of the test: riders by slot and tenure, split at random, then completions. */
function drawDay(seed: number, p: Params, perDay: number, day: number, key: string): Cell[] {
	const slots: [Slot, number][] = isWeekend(day) ? [['weekend', 1]] : [['commute', p.commuteShare], ['daytime', 1 - p.commuteShare]];
	const cells: Cell[] = [];
	let left = perDay;
	slots.forEach(([slot, w], i) => {
		const n = i === slots.length - 1 ? left : Math.round(perDay * w);
		left -= n;
		const joined = Math.round(n * p.joinedShare);
		for (const [tenure, total] of [['existing', n - joined], ['joined', joined]] as [Tenure, number][]) {
			const k = `${key}|${day}|${slot}|${tenure}`;
			const toNew = draw(seed, `${k}|split`, total, 0.5);
			for (const arm of ARMS) {
				const riders = arm === 'new' ? toNew : total - toNew;
				cells.push({ day, arm, slot, tenure, riders, completed: draw(seed, `${k}|${arm}|done`, riders, p.rate[slot][tenure]) });
			}
		}
	});
	return cells;
}

const stats = (cells: Cell[], f: (c: Cell) => boolean = () => true): Record<Arm, ArmStats> => {
	const of = (arm: Arm) => cells.reduce((a, c) => (c.arm === arm && f(c) ? { n: a.n + c.riders, x: a.x + c.completed } : a), { n: 0, x: 0 });
	return { old: of('old'), new: of('new') };
};
const compare = (cells: Cell[], f?: (c: Cell) => boolean) => {
	const s = stats(cells, f);
	return compareArms('proportion', s.old, s.new, ALPHA);
};

/** No-effect tests, redrawn until one crosses the ordinary bar on day four and no other day. */
function generate(seed: number, p: Params, perDay: number): { cells: Cell[]; tries: number } {
	const run = (from: number, to: number, key: string, start: Cell[], ok: (z: number, day: number) => boolean): Cell[] | null => {
		let cells = start;
		for (let d = from; d <= to; d++) {
			cells = [...cells, ...drawDay(seed, p, perDay, d, key)];
			if (!ok(compare(cells).z, d)) return null;
		}
		return cells;
	};
	const first = (tries: number, attempt: (i: number) => Cell[] | null): [Cell[], number] => {
		for (let i = 0; i < tries; i++) {
			const c = attempt(i);
			if (c) return [c, i + 1];
		}
		throw new Error('no test found that crosses on day four only');
	};
	const [head, a] = first(20_000, (i) => run(1, EARLY, `head${i}`, [], (z, d) => (d === EARLY ? z >= 2.15 && z <= 2.6 : Math.abs(z) <= 1.8)));
	const [cells, b] = first(20_000, (i) => {
		const c = run(EARLY + 1, DAYS, `tail${i}`, head, (z) => Math.abs(z) <= 1.84);
		if (!c) return null;
		const z = compare(c).z;
		const late = compare(c, (x) => x.day > EARLY).diff;
		const flat = [...SLOTS.map((s) => (x: Cell) => x.slot === s), ...TENURES.map((t) => (x: Cell) => x.tenure === t)].every((f) => Math.abs(compare(c, f).z) <= 1.6);
		// commuters who entered after day four, on their own, show nothing either
		const commuteLate = compare(c, (x) => x.slot === 'commute' && x.day > EARLY).diff;
		const s = stats(c);
		return Math.abs(commuteLate) <= 0.004 && z >= 0.15 && z <= 0.95 && late <= -0.0012 && late >= -0.0055 && flat && srmTest(s.old.n, s.new.n).p > 0.1 ? c : null;
	});
	return { cells, tries: a + b };
}

const pText = (p: number) => (p < 0.001 ? 'below 0.001' : p.toPrecision(2));

function build(seed: number): ModelBuild {
	const p = params(seed);

	// ── the plan: sized for the smallest gain worth having, filled at a steady daily intake
	const baseline = Math.round(1000 * (p.commuteShare * (5 / 7) * p.rate.commute.existing + (1 - p.commuteShare * (5 / 7)) * p.rate.daytime.existing - 0.055 * p.joinedShare)) / 1000;
	const v = (r: number) => r * (1 - r);
	const need = sampleSize({ varControl: v(baseline), varTreatment: v(baseline + MDE), mde: MDE, alpha: ALPHA, power: POWER, treatmentShare: 0.5 }).total;
	const perDay = Math.ceil(need / DAYS / 100) * 100;
	const plan: PlanExport = { kind: 'proportion', baseline, mde: MDE, alpha: ALPHA, power: POWER, treatmentShare: 0.5, unitsPerDay: perDay, total: need, days: Math.ceil(need / perDay), facts: { total: 'plan.riders', days: 'plan.days' } };

	const { cells, tries } = generate(seed, p, perDay);
	const all = stats(cells);
	const final = compare(cells);
	const upTo = (day: number) => compare(cells, (c) => c.day <= day);
	const early = upTo(EARLY);
	const late = compare(cells, (c) => c.day > EARLY);
	const running = every.map((d) => upTo(d).z);
	const srm = srmTest(all.old.n, all.new.n);

	// ── the experiment
	const SLOT_LABEL: Record<Slot, string> = { commute: 'Weekday commute', daytime: 'Rest of the weekday', weekend: 'Weekend' };
	const TENURE_LABEL: Record<Tenure, string> = { existing: 'Rode before the test', joined: 'New to Hustlebee' };
	const part = (id: string, label: string, f: (c: Cell) => boolean) => {
		const s = stats(cells, f);
		return { id, label, control: s.old, treatment: s.new };
	};
	const experiment: ExperimentExport = {
		unit: 'rider',
		alpha: ALPHA,
		arms: { control: { units: all.old.n, expectedShare: 0.5 }, treatment: { units: all.new.n, expectedShare: 0.5 } },
		enrolled: all.old.n + all.new.n,
		srm: { chi2: srm.chi2, p: srm.p, fact: 'srm.p' },
		metrics: [
			{
				id: 'pickup',
				label: 'Pickup completion',
				kind: 'proportion',
				control: all.old,
				treatment: all.new,
				result: final,
				segments: SLOTS.map((s) => part(s, SLOT_LABEL[s], (c) => c.slot === s)),
				daily: every.map((d) => {
					const s = stats(cells, (c) => c.day === d);
					return { x: `Day ${d}`, control: s.old, treatment: s.new };
				}),
				facts: { control: 'final.old', treatment: 'final.new', diff: 'final.diff', p: 'final.p' }
			}
		],
		looks: Object.values(LOOKS).map(({ id, fractions, bounds, falsePositive, fact }) => ({ id, fractions, bounds, falsePositive, fact }))
	};

	// ── cuts: arm tables share their columns
	const armColumns: Column[] = [
		{ id: 'nOld', label: 'Old screen', group: 'Requests', format: 'int' },
		{ id: 'nNew', label: 'New screen', group: 'Requests', format: 'int' },
		{ id: 'xOld', label: 'Old screen', group: 'Completed pickups', format: 'int' },
		{ id: 'xNew', label: 'New screen', group: 'Completed pickups', format: 'int' },
		{ id: 'rOld', label: 'Old screen', group: 'Pickup completion', format: 'pct2', rate: { num: 'xOld', den: 'nOld' } },
		{ id: 'rNew', label: 'New screen', group: 'Pickup completion', format: 'pct2', rate: { num: 'xNew', den: 'nNew' } }
	];
	const armRow = (id: string, label: string, s: Record<Arm, ArmStats>): Row => ({
		id,
		label,
		values: { nOld: s.old.n, nNew: s.new.n, xOld: s.old.x!, xNew: s.new.x!, rOld: s.old.x! / s.old.n, rNew: s.new.x! / s.new.n }
	});
	const total = armRow('total', 'All riders', all);

	const runningCut: TrendData = {
		view: 'trend',
		format: 'idx1',
		series: [{ id: 'z', label: 'Gap, in standard errors', points: every.map((d, i) => ({ x: `Day ${d}`, period: d <= EARLY ? 'before' : 'after', value: running[i] })) }]
	};
	const BLOCKS: [string, string, number, number][] = [
		['b1', 'Days 1 to 4', 1, EARLY],
		['b2', 'Days 5 to 9', EARLY + 1, 9],
		['b3', 'Days 10 to 14', 10, DAYS]
	];
	const entryCut: TableData = { view: 'table', columns: armColumns, rows: BLOCKS.map(([id, label, a, b]) => armRow(id, label, stats(cells, (c) => c.day >= a && c.day <= b))), total };
	const slotRow = (id: string, label: string, s: Slot, when: (day: number) => boolean) => armRow(id, label, stats(cells, (c) => c.slot === s && when(c.day)));
	const slotsCut: TableData = {
		view: 'table',
		columns: armColumns,
		rows: [
			slotRow('commuteEarly', 'Commute, days 1 to 4', 'commute', (d) => d <= EARLY),
			slotRow('commuteLate', 'Commute, later weekdays', 'commute', (d) => d > EARLY),
			slotRow('daytimeEarly', 'Rest of day, days 1 to 4', 'daytime', (d) => d <= EARLY),
			slotRow('daytimeLate', 'Rest of day, later weekdays', 'daytime', (d) => d > EARLY),
			slotRow('weekend', 'Weekends', 'weekend', () => true)
		],
		total
	};

	// later requests by the same riders (not in the test's metric, which counts first requests)
	const laterStats = p.later.map(([id, label, perRider, rate]) => {
		const arm = (a: Arm): ArmStats => {
			const n = Math.round(all[a].n * perRider);
			return { n, x: draw(seed, `later|${id}|${a}`, n, rate) };
		};
		return { id, label, s: { old: arm('old'), new: arm('new') } };
	});
	const ridesCut: TableData = { view: 'table', columns: armColumns, rows: [armRow('first', 'First request', all), ...laterStats.map((l) => armRow(l.id, l.label, l.s))] };

	const rulesRow = (id: keyof typeof LOOKS, label: string): Row => {
		const l = LOOKS[id];
		const at = l.days.indexOf(EARLY);
		return { id, label, values: { checks: l.days.length, falseWin: l.falsePositive, barEarly: at < 0 ? null : l.bounds[at], barEnd: l.bounds[l.bounds.length - 1] } };
	};
	const rulesCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'checks', label: 'Number', group: 'Checks', format: 'int' },
			{ id: 'falseWin', label: 'At any check', group: 'Chance of a false result', format: 'pct1' },
			{ id: 'barEarly', label: 'Day 4', group: 'Bar, in standard errors', format: 'idx1' },
			{ id: 'barEnd', label: 'Day 14', group: 'Bar, in standard errors', format: 'idx1' }
		],
		rows: [
			rulesRow('once', 'Once, on day 14'),
			rulesRow('weekly', 'Days 7 and 14'),
			rulesRow('daily', 'Every day, same bar'),
			rulesRow('planned', 'Days 4, 7, 10 and 14, bar easing'),
			rulesRow('flat', 'Every day, higher bar')
		]
	};

	// the new screen's own logs, as running totals
	const newBy = { early: stats(cells, (c) => c.day <= EARLY).new.n, all: all.new.n };
	const log = (key: string, rate: number) => {
		const a = draw(seed, `log|${key}|early`, newBy.early, rate);
		const b = draw(seed, `log|${key}|late`, newBy.all - newBy.early, rate);
		return { before: a / newBy.early, after: (a + b) / newBy.all, flat: isFlat(a, newBy.early, b, newBy.all - newBy.early) };
	};
	const logs = { failure: log('failure', p.failure), quick: log('quick', p.quick), crash: log('crash', p.crash) };
	const healthCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'failure', label: 'New screen failed to load', format: 'pct2', before: logs.failure.before, after: logs.failure.after },
			{ id: 'quick', label: 'New screen loaded within two seconds', format: 'pct1', before: logs.quick.before, after: logs.quick.after },
			{ id: 'crash', label: 'App crashed on the new screen', format: 'pct2', before: logs.crash.before, after: logs.crash.after }
		]
	};

	const splitRow = (id: string, label: string, t?: Tenure): Row => {
		const s = stats(cells, (c) => !t || c.tenure === t);
		return { id, label, values: { nOld: s.old.n, nNew: s.new.n, sOld: t ? s.old.n / all.old.n : null, sNew: t ? s.new.n / all.new.n : null } };
	};
	const splitCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'nOld', label: 'Old screen', group: 'Riders', format: 'int' },
			{ id: 'nNew', label: 'New screen', group: 'Riders', format: 'int' },
			{ id: 'sOld', label: 'Old screen', group: 'Share of the group', format: 'pct1', share: true },
			{ id: 'sNew', label: 'New screen', group: 'Share of the group', format: 'pct1', share: true }
		],
		rows: TENURES.map((t) => splitRow(t, TENURE_LABEL[t], t)),
		total: splitRow('total', 'All riders')
	};

	// ── facts
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const extraFalse = NO_EFFECT_TESTS * (LOOKS.daily.falsePositive - LOOKS.once.falsePositive);
	const slot = (s: Slot) => compare(cells, (c) => c.slot === s);
	const commuteLate = compare(cells, (c) => c.slot === 'commute' && c.day > EARLY);
	const byFour = crossingProbability(share([1, 2, 3, 4]), [1, 2, 3, 4].map(() => ORDINARY));
	const facts: Record<string, Fact> = {
		'plan.days': F(plan.days, 'int'),
		'plan.riders': F(plan.total, 'int'),
		'plan.perDay': F(perDay, 'int'),
		'plan.mdePp': F(100 * MDE, 'pp1'),
		'plan.power': F(100 * POWER, 'int'),
		'level.pct': F(100 * ALPHA, 'int'),
		'level.ci': F(100 * (1 - ALPHA), 'int'),
		'early.old': F(early.control, 'pct2'),
		'early.new': F(early.treatment, 'pct2'),
		'early.gapPp': F(100 * early.diff, 'pp1'),
		'early.z': F(early.z, 'idx1'),
		'early.pText': F(pText(early.p), 'text'),
		'final.old': F(final.control, 'pct2'),
		'final.new': F(final.treatment, 'pct2'),
		'final.diff': F(final.diff, 'pct2'),
		'final.gapPp': F(100 * final.diff, 'pp1'),
		'final.loPp': F(100 * final.ci[0], 'pp1'),
		'final.hiPp': F(100 * final.ci[1], 'pp1'),
		'final.z': F(final.z, 'idx1'),
		'final.p': F(final.p, 'pct1'),
		'final.pText': F(pText(final.p), 'text'),
		'final.riders': F(experiment.enrolled, 'int'),
		'change.old': F(100 * (final.control - early.control), 'pp1'),
		'change.new': F(100 * (final.treatment - early.treatment), 'pp1'),
		'change.gap': F(100 * (final.diff - early.diff), 'pp1'),
		'late.old': F(late.control, 'pct2'),
		'late.new': F(late.treatment, 'pct2'),
		'late.gapPp': F(100 * late.diff, 'pp1'),
		'late.pText': F(pText(late.p), 'text'),
		'late.days': F(DAYS - EARLY, 'int'),
		'commuteLate.gapPp': F(100 * commuteLate.diff, 'pp1'),
		'bar.ordinary': F(ORDINARY, 'idx1'),
		'bar.planned': F(LOOKS.planned.bounds[0], 'idx1'),
		'bar.plannedEnd': F(LOOKS.planned.bounds[3], 'idx1'),
		'bar.flat': F(LOOKS.flat.bounds[0], 'idx1'),
		'fp.once': F(LOOKS.once.falsePositive, 'pct1'),
		'fp.weekly': F(LOOKS.weekly.falsePositive, 'pct1'),
		'fp.daily': F(LOOKS.daily.falsePositive, 'pct1'),
		'fp.planned': F(LOOKS.planned.falsePositive, 'pct1'),
		'fp.flat': F(LOOKS.flat.falsePositive, 'pct1'),
		'fp.twoGreen': F(TWO_GREEN, 'pct1'),
		'fp.byFour': F(byFour, 'pct1'),
		'tests.noEffect': F(NO_EFFECT_TESTS, 'int'),
		'tests.extra': F(extraFalse, 'idx1'),
		'tests.daily': F(NO_EFFECT_TESTS * LOOKS.daily.falsePositive, 'idx1'),
		'tests.once': F(NO_EFFECT_TESTS * LOOKS.once.falsePositive, 'idx1'),
		'srm.p': F(srm.p, 'pct1')
	};

	// ── signals
	const flatArms = (s: Record<Arm, ArmStats>) => isFlat(s.old.x!, s.old.n, s.new.x!, s.new.n);
	const joined = stats(cells, (c) => c.tenure === 'joined');
	const signals: Record<string, boolean> = {
		crossedOnDayFourOnly: running.every((z, i) => (i === EARLY - 1 ? z > ORDINARY : Math.abs(z) < ORDINARY)),
		laterRidersNoGain: late.diff <= 0 && !late.significant && early.significant && early.diff > 0,
		dailyChecksInflate: LOOKS.daily.falsePositive >= 4 * LOOKS.once.falsePositive,
		noGainAnyRide: flatArms(all) && laterStats.every((l) => flatArms(l.s)),
		laterCommuteNoGain: !commuteLate.significant && commuteLate.diff <= 0.4 * early.diff,
		noSlotGain: SLOTS.every((s) => !slot(s).significant),
		screenHealthy: logs.failure.flat && logs.quick.flat && logs.crash.flat,
		splitEven: srm.p > 0.05,
		mixEven: isFlat(joined.old.n, all.old.n, joined.new.n, all.new.n)
	};

	// ── checks
	const checks: ModelCheck[] = [];
	const ok = (name: string, good: boolean, detail?: string) => checks.push({ name, ok: good, detail });
	ok('the plan fills in fourteen days', plan.days === DAYS && experiment.enrolled === DAYS * perDay && experiment.enrolled >= plan.total, `${plan.days} days, ${experiment.enrolled} riders`);
	ok('the full interval rules out the gain the test was built to find', final.ci[1] < MDE, `${final.ci[1]}`);
	ok('the full interval includes zero', final.ci[0] < 0 && final.ci[1] > 0);
	ok('entry blocks sum to all riders', entryCut.rows.reduce((a, r) => a + r.values.nOld! + r.values.nNew!, 0) === experiment.enrolled);
	ok('day four clears the ordinary bar but not the planned one, nor the higher daily one', early.z > ORDINARY && early.z < LOOKS.planned.bounds[0] && early.z < LOOKS.flat.bounds[0], `${early.z}`);
	ok('planned rules hold the false-win chance at the ordinary level', [LOOKS.planned, LOOKS.flat].every((l) => Math.abs(l.falsePositive - ALPHA) < 0.0005));
	ok('no slot differs from the others beyond noise', SLOTS.every((s) => Math.abs(slot(s).z) < FLAT_K));

	// ── numeric questions
	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: (d) => {
				const s = (col: string) => d.cell('entry', 'b2', col) + d.cell('entry', 'b3', col);
				return 100 * (s('xNew') / s('nNew') - s('xOld') / s('nOld'));
			},
			wrong: {
				'whole-test': (d) => 100 * (d.cell('entry', 'total', 'rNew') - d.cell('entry', 'total', 'rOld')),
				'first-days': (d) => 100 * (d.cell('entry', 'b1', 'rNew') - d.cell('entry', 'b1', 'rOld'))
			}
		},
		q3: {
			fromDisplay: (d) => NO_EFFECT_TESTS * (d.cell('rules', 'daily', 'falseWin') - d.cell('rules', 'once', 'falseWin')),
			wrong: {
				'all-false': (d) => NO_EFFECT_TESTS * d.cell('rules', 'daily', 'falseWin'),
				'independent-days': (d) => NO_EFFECT_TESTS * (1 - (1 - d.cell('rules', 'once', 'falseWin')) ** DAYS - d.cell('rules', 'once', 'falseWin'))
			}
		}
	};

	const pp = (x: number) => (100 * x).toFixed(2);
	const report = [
		`plan: ${plan.total} riders at ${perDay} a day = ${plan.days} days (baseline ${pp(baseline)}%); no-effect draws tried ${tries}`,
		`day 4: gap ${pp(early.diff)} pp, z ${early.z.toFixed(2)}, p ${early.p.toFixed(4)}; after: ${pp(late.diff)} pp, z ${late.z.toFixed(2)}; full: ${pp(final.diff)} pp [${pp(final.ci[0])}, ${pp(final.ci[1])}], p ${final.p.toFixed(3)}`,
		`running z: ${running.map((z) => z.toFixed(1)).join(' ')}`,
		`false wins: ${Object.values(LOOKS).map((l) => `${l.id} ${pp(l.falsePositive)}%`).join(', ')}; by day four ${pp(byFour)}%; two green days ${pp(TWO_GREEN)}%; planned bars ${LOOKS.planned.bounds.map((b) => b.toFixed(2)).join(' / ')}, flat ${LOOKS.flat.bounds[0].toFixed(2)}`,
		`slots: ${SLOTS.map((s) => `${s} ${pp(slot(s).diff)}`).join(', ')}; SRM p ${srm.p.toFixed(2)}`
	];

	return {
		cuts: { running: runningCut, entry: entryCut, rules: rulesCut, rides: ridesCut, slots: slotsCut, health: healthCut, split: splitCut },
		facts,
		signals,
		methods,
		checks,
		cells: cells.map((c) => ({ ...c })),
		report,
		experiments: { pickup: experiment },
		plans: { pickup: plan }
	};
}

const model: CaseModel = { build };
export default model;
