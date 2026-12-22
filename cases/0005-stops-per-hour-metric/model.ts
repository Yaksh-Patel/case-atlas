// Case 0005: stops per courier-hour rose while first-attempt delivery fell (MET, logistics).
//
// Story: depots are ranked on stops per courier-hour. This month couriers at every depot began
// logging quick "no one home" failed attempts (under thirty seconds at the door) to keep their
// stops moving. Each fake failure is a fast stop today and a redelivery stop tomorrow, so stops
// per hour rises twice over; parcels delivered at the first attempt fall, and so does the
// north star (parcels delivered at the first attempt per courier-hour).
// Decoys: customers genuinely out (complaints say they were in), denser route plans (flat) and a
// handheld app update (door time for delivered parcels flat).
// One cell table (period × depot × outcome × reason × door-time band) feeds every cut; courier
// hours are per depot and period. The metric tree is computed on these numbers.

import {
	draw,
	isDown,
	isFlat,
	uniform,
	z,
	type BarsData,
	type CaseModel,
	type Displayed,
	type Fact,
	type MetricExport,
	type MetricNode,
	type ModelBuild,
	type ModelCheck,
	type Row,
	type TableData,
	type TilesData
} from '../../src/lib/case-kit/index.ts';

const DEPOTS = ['north', 'east', 'south', 'west'] as const;
const PERIODS = ['before', 'after'] as const;
const REASONS = ['nobody', 'safe', 'access', 'address'] as const;
const BANDS = ['u30', 'm2', 'o2'] as const;
type Depot = (typeof DEPOTS)[number];
type Period = (typeof PERIODS)[number];
type Reason = (typeof REASONS)[number];
type Band = (typeof BANDS)[number];

const DEPOT_LABEL: Record<Depot, string> = { north: 'Northern depot', east: 'Eastern depot', south: 'Southern depot', west: 'Western depot' };

interface World {
	gaming: boolean;
}

interface Cell {
	period: Period;
	depot: Depot;
	/** delivered at the first attempt, failed (genuinely), or failed (gamed: a quick fake attempt). */
	outcome: 'delivered' | 'failed' | 'gamed';
	reason: Reason | 'none';
	band: Band | 'none';
	/** First-attempt stops in this cell. */
	stops: number;
	parcels: number;
	/** Parcels delivered by their promised date (a failed parcel can still make it on the redelivery). */
	onTime: number;
	/** Parcels delivered at any attempt this month. */
	deliveredAny: number;
	/** "I was in" complaints (failed stops whose customer says they were home). */
	wasIn: number;
}
type Measure = 'stops' | 'parcels' | 'onTime' | 'deliveredAny' | 'wasIn';

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const per = (name: string, v: Record<Depot, number>, spread: number) =>
		Object.fromEntries(DEPOTS.map((d) => [d, j(`${name}.${d}`, v[d], spread)])) as Record<Depot, number>;
	return {
		parcels0: per('parcels0', { north: 780_000, east: 950_000, south: 660_000, west: 520_000 }, 25_000),
		perStop: per('perStop', { north: 1.32, east: 1.28, south: 1.22, west: 1.16 }, 0.02),
		volGrowth: per('volGrowth', { north: 1.04, east: 1.04, south: 1.04, west: 1.04 }, 0.004),
		hoursGrowth: per('hoursGrowth', { north: 1.017, east: 1.017, south: 1.017, west: 1.017 }, 0.004),
		sph0: per('sph0', { north: 21, east: 18.5, south: 15.5, west: 13 }, 0.5),
		fail0: per('fail0', { north: 0.075, east: 0.068, south: 0.062, west: 0.058 }, 0.004),
		gaming: per('gaming', { north: 0.045, east: 0.055, south: 0.05, west: 0.042 }, 0.004),
		reasonMix: { nobody: 0.62, safe: 0.2, access: 0.12, address: 0.06 } as Record<Reason, number>,
		bandMix: { u30: 0.06, m2: 0.44, o2: 0.5 } as Record<Band, number>,
		wasInGenuine: 0.035,
		wasInGamed: 0.32,
		onTimeFirst: 0.992,
		onTimeRedelivered: 0.33,
		redeliveredOk: 0.92
	};
}
type Params = ReturnType<typeof params>;

/** Split n into parts by probabilities, with seeded noise (sequential binomial draws). */
function split<K extends string>(seed: number, key: string, n: number, probs: Record<K, number>): Record<K, number> {
	const keys = Object.keys(probs) as K[];
	const out = {} as Record<K, number>;
	let left = n;
	let mass = 1;
	keys.forEach((k, i) => {
		if (i === keys.length - 1) out[k] = left;
		else {
			const c = Math.min(left, draw(seed, `${key}|${k}`, left, probs[k] / mass));
			out[k] = c;
			left -= c;
			mass -= probs[k];
		}
	});
	return out;
}

function generate(seed: number, p: Params, w: World) {
	const cells: Cell[] = [];
	const hours: Record<string, number> = {};
	for (const period of PERIODS)
		for (const d of DEPOTS) {
			const k = `${period}|${d}`;
			const parcels = Math.round(p.parcels0[d] * (period === 'after' ? p.volGrowth[d] : 1));
			const firstStops = Math.round(parcels / p.perStop[d]);
			const failed = draw(seed, k + '|fail', firstStops, p.fail0[d]);
			const gamed = period === 'after' && w.gaming ? draw(seed, k + '|gamed', firstStops, p.gaming[d]) : 0;
			const delivered = firstStops - failed - gamed;
			const byReason = split(seed, k + '|reason', failed, p.reasonMix);
			let failParcels = 0;
			const push = (outcome: Cell['outcome'], reason: Cell['reason'], band: Cell['band'], stops: number, ck: string) => {
				const parcelsHere = Math.round(stops * p.perStop[d]);
				failParcels += parcelsHere;
				cells.push({
					period,
					depot: d,
					outcome,
					reason,
					band,
					stops,
					parcels: parcelsHere,
					onTime: draw(seed, ck + '|ontime', parcelsHere, p.onTimeRedelivered),
					deliveredAny: draw(seed, ck + '|redeliver', parcelsHere, p.redeliveredOk),
					wasIn: draw(seed, ck + '|wasin', stops, outcome === 'gamed' ? p.wasInGamed : p.wasInGenuine)
				});
			};
			for (const r of REASONS) {
				const byBand = split(seed, `${k}|band|${r}`, byReason[r], p.bandMix);
				for (const b of BANDS) push('failed', r, b, byBand[b], `${k}|${r}|${b}`);
			}
			push('gamed', 'nobody', 'u30', gamed, `${k}|gamed`);
			const deliveredParcels = parcels - failParcels;
			const onTime = draw(seed, k + '|ontime-first', deliveredParcels, p.onTimeFirst);
			cells.push({ period, depot: d, outcome: 'delivered', reason: 'none', band: 'none', stops: delivered, parcels: deliveredParcels, onTime, deliveredAny: deliveredParcels, wasIn: 0 });
			// Courier-hours come from the shift plan: last month's stops at the depot's usual pace,
			// grown this month by the hours the depot actually rostered.
			const stops0 = Math.round(p.parcels0[d] / p.perStop[d]) * (1 + p.fail0[d]);
			hours[k] = Math.round((stops0 / p.sph0[d]) * (period === 'after' ? p.hoursGrowth[d] : 1) * (1 + 0.002 * z(seed, k + '|hours')));
		}
	return { cells, hours };
}

type Filter = Partial<Pick<Cell, 'period' | 'depot' | 'outcome' | 'reason' | 'band'>>;
function sum(cells: Cell[], m: Measure, f: Filter = {}): number {
	let t = 0;
	for (const c of cells) {
		if (f.period && c.period !== f.period) continue;
		if (f.depot && c.depot !== f.depot) continue;
		if (f.outcome && c.outcome !== f.outcome) continue;
		if (f.reason && c.reason !== f.reason) continue;
		if (f.band && c.band !== f.band) continue;
		t += c[m];
	}
	return t;
}

// Non-roll-up series for the rule-out cuts: flat by construction, with stated noise.
function series(seed: number) {
	const SD = { planStops: 0.006, drive: 0.01, km: 0.008, door: 0.012, photo: 0.004, scans: 0.006, safe: 0.03 };
	const flatPair = (key: string, base: number, sd: number) => ({
		before: base * (1 + sd * z(seed, key + '|before')),
		after: base * (1 + sd * z(seed, key + '|after')),
		sd: base * sd
	});
	return {
		planStops: flatPair('planStops', 128 + uniform(seed, 'planStops.b', -4, 4), SD.planStops),
		drive: flatPair('drive', 2.3 + uniform(seed, 'drive.b', -0.1, 0.1), SD.drive),
		km: flatPair('km', 64 + uniform(seed, 'km.b', -3, 3), SD.km),
		door: flatPair('door', 1.6 + uniform(seed, 'door.b', -0.08, 0.08), SD.door),
		photo: flatPair('photo', 0.81, SD.photo),
		scans: flatPair('scans', 2.4, SD.scans),
		safe: flatPair('safe', 0.142, SD.safe)
	};
}

function build(seed: number): ModelBuild {
	const p = params(seed);
	const { cells: all, hours } = generate(seed, p, { gaming: true });
	const honest = generate(seed, p, { gaming: false });
	const S = series(seed);
	const B = { period: 'before' } as const;
	const A = { period: 'after' } as const;
	const H = (period: Period, d?: Depot) => (d ? hours[`${period}|${d}`] : DEPOTS.reduce((a, x) => a + hours[`${period}|${x}`], 0));
	const notDelivered = (cells: Cell[], f: Filter) => sum(cells, 'stops', { ...f, outcome: 'failed' }) + sum(cells, 'stops', { ...f, outcome: 'gamed' });

	// Per depot (or network) and period: the figures the league table and the tree use.
	const fig = (cells: Cell[], hrs: (per: Period, d?: Depot) => number, period: Period, d?: Depot) => {
		const f: Filter = d ? { period, depot: d } : { period };
		const firstStops = sum(cells, 'stops', f);
		const failedStops = notDelivered(cells, f);
		const stops = firstStops + failedStops; // every failed stop is attempted again
		const parcels = sum(cells, 'parcels', f);
		const fa = sum(cells, 'parcels', { ...f, outcome: 'delivered' });
		const hoursV = hrs(period, d);
		return {
			hours: hoursV,
			firstStops,
			stops,
			parcels,
			perStop: parcels / firstStops,
			fa,
			faRate: fa / parcels,
			goal: fa / hoursV,
			sph: stops / hoursV,
			deliveredPerHour: sum(cells, 'deliveredAny', f) / hoursV,
			onTime: sum(cells, 'onTime', f) / parcels,
			wasInPer1000Fail: (1000 * sum(cells, 'wasIn', f)) / failedStops,
			failPer100: (100 * failedStops) / firstStops
		};
	};
	const net = { before: fig(all, H, 'before'), after: fig(all, H, 'after') };
	const dep = (d: Depot, per: Period) => fig(all, H, per, d);
	const honestAfter = fig(honest.cells, (per, d) => (d ? honest.hours[`${per}|${d}`] : DEPOTS.reduce((a, x) => a + honest.hours[`${per}|${x}`], 0)), 'after');

	// ── cut: the depot league table
	const leagueRow = (id: string, label: string, d?: Depot): Row => {
		const b = d ? dep(d, 'before') : net.before;
		const a = d ? dep(d, 'after') : net.after;
		return { id, label, values: { hoursB: b.hours, hoursA: a.hours, stopsB: b.stops, stopsA: a.stops, sphB: b.sph, sphA: a.sph, faB: b.fa, faA: a.fa } };
	};
	const leagueCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'hoursB', label: 'Last month', group: 'Courier-hours', format: 'int' },
			{ id: 'hoursA', label: 'This month', group: 'Courier-hours', format: 'int' },
			{ id: 'stopsB', label: 'Stops, last month', group: 'Stops', format: 'int' },
			{ id: 'stopsA', label: 'Stops, this month', group: 'Stops', format: 'int' },
			{ id: 'sphB', label: 'Per courier-hour, last month', group: 'Stops', format: 'idx1', rate: { num: 'stopsB', den: 'hoursB' } },
			{ id: 'sphA', label: 'Per courier-hour, this month', group: 'Stops', format: 'idx1', rate: { num: 'stopsA', den: 'hoursA' } },
			{ id: 'faB', label: 'Last month', group: 'Parcels delivered at the first attempt', format: 'int' },
			{ id: 'faA', label: 'This month', group: 'Parcels delivered at the first attempt', format: 'int' }
		],
		rows: DEPOTS.map((d) => leagueRow(d, DEPOT_LABEL[d], d)),
		total: leagueRow('total', 'Network')
	};

	// ── cuts: failed first attempts by time at the door, and by reason (share of first-attempt stops)
	const failShare = (f: Filter, per: Period) => notDelivered(all, { ...f, period: per }) / sum(all, 'stops', { period: per });
	const firstStopsB = sum(all, 'stops', B);
	const firstStopsA = sum(all, 'stops', A);
	const BAND_LABEL: Record<Band, string> = { u30: 'Under 30 seconds at the door', m2: '30 seconds to 2 minutes', o2: 'Over 2 minutes' };
	const REASON_LABEL: Record<Reason, string> = { nobody: 'No one home', safe: 'No safe place to leave it', access: 'No access (gate, entry code)', address: 'Address problem' };
	const doorCut: BarsData = {
		view: 'bars',
		measure: 'Failed first attempts, share of first-attempt stops',
		format: 'pct2',
		categories: BANDS.map((b) => ({ id: b, label: BAND_LABEL[b], before: failShare({ band: b }, 'before'), after: failShare({ band: b }, 'after'), nBefore: firstStopsB, nAfter: firstStopsA }))
	};
	const reasonCut: BarsData = {
		view: 'bars',
		measure: 'Failed first attempts, share of first-attempt stops',
		format: 'pct2',
		categories: REASONS.map((r) => ({ id: r, label: REASON_LABEL[r], before: failShare({ reason: r }, 'before'), after: failShare({ reason: r }, 'after'), nBefore: firstStopsB, nAfter: firstStopsA }))
	};

	// ── cut: customer contacts
	const contactsCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'failPer100', label: 'Failed first attempts per 100 stops', format: 'idx1', before: net.before.failPer100, after: net.after.failPer100 },
			{ id: 'wasIn', label: '"I was in" complaints per 1,000 failed attempts', format: 'idx1', before: net.before.wasInPer1000Fail, after: net.after.wasInPer1000Fail },
			{ id: 'safe', label: 'Customers with a safe place on file', format: 'pct1', before: S.safe.before, after: S.safe.after }
		]
	};

	// ── rule-out cuts
	const routeCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'planStops', label: 'Planned stops per route', format: 'idx1', before: S.planStops.before, after: S.planStops.after },
			{ id: 'drive', label: 'Planned drive minutes between stops', format: 'idx1', before: S.drive.before, after: S.drive.after },
			{ id: 'km', label: 'Planned kilometres per route', format: 'idx1', before: S.km.before, after: S.km.after }
		]
	};
	const deliveredCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'door', label: 'Minutes at the door per delivered stop', format: 'idx1', before: S.door.before, after: S.door.after },
			{ id: 'scans', label: 'Handheld scans per delivered stop', format: 'idx1', before: S.scans.before, after: S.scans.after },
			{ id: 'photo', label: 'Deliveries with a doorstep photo', format: 'pct1', before: S.photo.before, after: S.photo.after }
		]
	};

	// ── the metric tree (MET): goal = parcels delivered at the first attempt per courier-hour
	const keys: [string, ReturnType<typeof fig>][] = [
		['before', net.before],
		['after', net.after],
		['honest', honestAfter],
		...DEPOTS.flatMap((d) => PERIODS.map((per) => [`${d}.${per}`, dep(d, per)] as [string, ReturnType<typeof fig>]))
	];
	const vals = (pick: (x: ReturnType<typeof fig>) => number) => Object.fromEntries(keys.map(([k, x]) => [k, pick(x)]));
	const tree: MetricNode[] = [
		{ id: 'goal', label: 'Parcels delivered at the first attempt per courier-hour', format: 'idx1', values: vals((x) => x.goal), combine: 'ratio', children: ['fa-delivered', 'hours'] },
		{ id: 'fa-delivered', label: 'Parcels delivered at the first attempt', format: 'int', values: vals((x) => x.fa), combine: 'product', children: ['first-attempts', 'fa-rate'] },
		{ id: 'first-attempts', label: 'Parcels attempted for the first time', format: 'int', values: vals((x) => x.parcels), combine: 'product', children: ['first-stops', 'per-stop'] },
		{ id: 'first-stops', label: 'First-attempt stops', format: 'int', values: vals((x) => x.firstStops) },
		{ id: 'per-stop', label: 'Parcels per stop', format: 'idx1', values: vals((x) => x.perStop) },
		{ id: 'fa-rate', label: 'First-attempt delivery rate', format: 'pct1', values: vals((x) => x.faRate) },
		{ id: 'hours', label: 'Courier-hours', format: 'int', values: vals((x) => x.hours) }
	];
	const metrics: MetricExport = {
		goal: 'goal',
		goalGoodWhen: 'up',
		tree,
		candidates: [
			{ id: 'goal', label: 'Parcels delivered at the first attempt per courier-hour', role: 'north-star', goodWhen: 'up' },
			{ id: 'stops-per-hour', label: 'Stops per courier-hour', role: 'bad', goodWhen: 'up' },
			{ id: 'delivered-per-hour', label: 'Parcels delivered per courier-hour, at any attempt', role: 'bad', goodWhen: 'up' },
			{ id: 'fa-rate', label: 'First-attempt delivery rate', role: 'input', goodWhen: 'up' },
			{ id: 'on-time', label: 'On-time rate', role: 'guardrail', goodWhen: 'up' },
			{ id: 'was-in', label: '"I was in" complaints per 1,000 failed attempts', role: 'guardrail', goodWhen: 'down' }
		],
		scenarios: [
			{ id: 'month', label: 'This month against last, as it happened', candidate: 'stops-per-hour', candidateBefore: net.before.sph, candidateAfter: net.after.sph, goal: 'goal', goalBefore: net.before.goal, goalAfter: net.after.goal },
			{ id: 'month-any', label: 'This month against last, as it happened', candidate: 'delivered-per-hour', candidateBefore: net.before.deliveredPerHour, candidateAfter: net.after.deliveredPerHour, goal: 'goal', goalBefore: net.before.goal, goalAfter: net.after.goal },
			{ id: 'gaming', label: 'This month with the quick failed attempts against without them', candidate: 'stops-per-hour', candidateBefore: honestAfter.sph, candidateAfter: net.after.sph, goal: 'goal', goalBefore: honestAfter.goal, goalAfter: net.after.goal }
		]
	};

	// ── facts
	const rel = (a: number, b: number) => a / b - 1;
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const band = (x: { sd: number }) => 4 * Math.SQRT2 * x.sd;
	const u30 = (per: Period) => failShare({ band: 'u30' }, per);
	const facts: Record<string, Fact> = {
		'sph.before': F(net.before.sph, 'idx1'),
		'sph.after': F(net.after.sph, 'idx1'),
		'sph.change': F(rel(net.after.sph, net.before.sph), 'rel1'),
		'fa.before': F(net.before.faRate, 'pct1'),
		'fa.after': F(net.after.faRate, 'pct1'),
		'fa.changePp': F(100 * (net.after.faRate - net.before.faRate), 'pp1'),
		'fa.change': F(rel(net.after.faRate, net.before.faRate), 'rel1'),
		'ontime.before': F(net.before.onTime, 'pct1'),
		'ontime.after': F(net.after.onTime, 'pct1'),
		'ontime.changePp': F(100 * (net.after.onTime - net.before.onTime), 'pp1'),
		'parcels.before': F(net.before.parcels, 'int'),
		'parcels.after': F(net.after.parcels, 'int'),
		'parcels.growth': F(rel(net.after.parcels, net.before.parcels), 'rel1'),
		'hours.growth': F(rel(net.after.hours, net.before.hours), 'rel1'),
		// The widest move between two ordinary months: the same band the flat signal tests against.
		'noise.planStops': F(`${band(S.planStops).toFixed(1)} stops`, 'text'),
		'noise.drive': F(`${band(S.drive).toFixed(1)} minutes`, 'text'),
		'noise.km': F(`${band(S.km).toFixed(1)} km`, 'text'),
		'goal.before': F(net.before.goal, 'idx1'),
		'goal.after': F(net.after.goal, 'idx1'),
		'goal.change': F(rel(net.after.goal, net.before.goal), 'rel1'),
		'goal.changePct': F(100 * rel(net.after.goal, net.before.goal), 'idx1'),
		'goal.honest': F(honestAfter.goal, 'idx1'),
		'any.change': F(rel(net.after.deliveredPerHour, net.before.deliveredPerHour), 'rel1'),
		'u30.before': F(u30('before'), 'pct2'),
		'u30.after': F(u30('after'), 'pct2'),
		'wasIn.before': F(net.before.wasInPer1000Fail, 'idx1'),
		'wasIn.after': F(net.after.wasInPer1000Fail, 'idx1'),
		'gamed.stops': F(sum(all, 'stops', { ...A, outcome: 'gamed' }), 'int'),
		'gaming.sphLift': F(rel(net.after.sph, honestAfter.sph), 'rel1'),
		'gaming.goalLoss': F(rel(net.after.goal, honestAfter.goal), 'rel1'),
		'firstStops.before': F(net.before.firstStops, 'int'),
		'firstStops.after': F(net.after.firstStops, 'int'),
		'firstStops.growth': F(rel(net.after.firstStops, net.before.firstStops), 'rel1'),
		'perStop.before': F(net.before.perStop.toFixed(2), 'text'),
		'perStop.after': F(net.after.perStop.toFixed(2), 'text'),
		'hours.before': F(net.before.hours, 'int'),
		'hours.after': F(net.after.hours, 'int'),
		'faParcels.before': F(net.before.fa, 'int'),
		'faParcels.after': F(net.after.fa, 'int'),
		'faParcels.growth': F(rel(net.after.fa, net.before.fa), 'rel1'),
		'rank.sph': F(rel(net.after.sph, net.before.sph), 'rel1'),
		'rank.any': F(rel(net.after.deliveredPerHour, net.before.deliveredPerHour), 'rel1'),
		'rank.goal': F(rel(net.after.goal, net.before.goal), 'rel1'),
		'rank.fa': F(rel(net.after.faRate, net.before.faRate), 'rel1')
	};

	// ── signals
	const shareUp = (f: Filter) => isDown(notDelivered(all, { ...f, period: 'after' }), firstStopsA, notDelivered(all, { ...f, period: 'before' }), firstStopsB);
	const shareFlat = (f: Filter) => isFlat(notDelivered(all, { ...f, period: 'before' }), firstStopsB, notDelivered(all, { ...f, period: 'after' }), firstStopsA);
	const pairFlat = (x: { before: number; after: number; sd: number }) => Math.abs(x.after - x.before) <= band(x);
	const wasInB = sum(all, 'wasIn', B);
	const wasInA = sum(all, 'wasIn', A);
	const failB = notDelivered(all, B);
	const failA = notDelivered(all, A);
	const signals: Record<string, boolean> = {
		stopsUpFirstDown: DEPOTS.every((d) => dep(d, 'after').sph > dep(d, 'before').sph && dep(d, 'after').goal < dep(d, 'before').goal),
		shortFailsJump: shareUp({ band: 'u30' }) && u30('after') >= 4 * u30('before'),
		longerFailsFlat: shareFlat({ band: 'm2' }) && shareFlat({ band: 'o2' }),
		nobodyHomeUp: shareUp({ reason: 'nobody' }) && shareFlat({ reason: 'safe' }) && shareFlat({ reason: 'access' }) && shareFlat({ reason: 'address' }),
		wasInPerFailUp: isDown(wasInA, failA, wasInB, failB) && net.after.wasInPer1000Fail >= 2 * net.before.wasInPer1000Fail,
		routePlanFlat: pairFlat(S.planStops) && pairFlat(S.drive) && pairFlat(S.km),
		doorTimeFlat: pairFlat(S.door) && pairFlat(S.scans) && pairFlat(S.photo)
	};

	// ── checks
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number, tol = 1e-9) => checks.push({ name, ok: Math.abs(a - b) <= tol, detail: `${a} vs ${b}` });
	for (const per of PERIODS) {
		eq(`league total stops = depots (${per})`, DEPOTS.reduce((a, d) => a + dep(d, per).stops, 0), net[per].stops);
		eq(`cells parcels = first-attempt parcels (${per})`, sum(all, 'parcels', { period: per }), net[per].parcels);
		eq(`stops = first-attempt stops + failed stops (${per})`, net[per].stops, net[per].firstStops + notDelivered(all, { period: per }));
	}
	checks.push({ name: 'stops per hour rose while the goal fell', ok: net.after.sph > net.before.sph && net.after.goal < net.before.goal });
	checks.push({ name: 'delivered per hour (any attempt) rose while the goal fell', ok: net.after.deliveredPerHour > net.before.deliveredPerHour });
	checks.push({ name: 'without gaming the goal would have risen', ok: honestAfter.goal > net.before.goal });
	checks.push({ name: 'first-attempt and on-time rates both fell', ok: net.after.faRate < net.before.faRate && net.after.onTime < net.before.onTime });
	checks.push({ name: 'first-attempt rate in house range (85–94%)', ok: [net.before.faRate, net.after.faRate].every((x) => x > 0.85 && x < 0.94) });

	// ── numeric question: the north star's change, from the league table's network row
	const pctChange = (d: Displayed, num: (per: 'B' | 'A') => number, den: (per: 'B' | 'A') => number) => 100 * (num('A') / den('A') / (num('B') / den('B')) - 1);
	const cell = (d: Displayed, col: string) => d.cell('league', 'total', col);
	const methods: ModelBuild['methods'] = {
		q2: {
			fromDisplay: (d) => pctChange(d, (x) => cell(d, `fa${x}`), (x) => cell(d, `hours${x}`)),
			wrong: {
				'stops-per-hour': (d) => 100 * (cell(d, 'sphA') / cell(d, 'sphB') - 1),
				'count-only': (d) => 100 * (cell(d, 'faA') / cell(d, 'faB') - 1),
				'per-stop': (d) => pctChange(d, (x) => cell(d, `fa${x}`), (x) => cell(d, `stops${x}`))
			}
		}
	};

	const pct = (x: number) => (100 * x).toFixed(2) + '%';
	const report = [
		`network: sph ${net.before.sph.toFixed(2)} → ${net.after.sph.toFixed(2)}; goal ${net.before.goal.toFixed(3)} → ${net.after.goal.toFixed(3)} (honest ${honestAfter.goal.toFixed(3)}); any-attempt/h ${net.before.deliveredPerHour.toFixed(2)} → ${net.after.deliveredPerHour.toFixed(2)}`,
		`fa ${pct(net.before.faRate)} → ${pct(net.after.faRate)}; on-time ${pct(net.before.onTime)} → ${pct(net.after.onTime)}; u30 ${pct(u30('before'))} → ${pct(u30('after'))}; was-in/1000 fail ${net.before.wasInPer1000Fail.toFixed(1)} → ${net.after.wasInPer1000Fail.toFixed(1)}`,
		`depots goal change: ${DEPOTS.map((d) => `${d} ${pct(rel(dep(d, 'after').goal, dep(d, 'before').goal))}`).join(', ')}`
	];

	return {
		cuts: { league: leagueCut, doorstep: doorCut, reasons: reasonCut, contacts: contactsCut, routes: routeCut, delivered: deliveredCut },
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
