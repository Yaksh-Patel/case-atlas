// Case 0004: the network on-time rate fell week on week (RCA, logistics).
//
// Story: two injected effects on an otherwise steady week.
//   client   a large new homeware client starts shipping on Monday. Most of its parcels go to
//            rural addresses, which have always been the least on time. Within each zone its
//            parcels are exactly as on time as everyone else's (so "the client's parcels are late
//            in themselves" is false), but the zone mix moves toward rural: a mix shift.
//   sort     the Eastern depot's new sort plan goes live the same Monday and sends parcels to the
//            wrong route far more often. A missorted parcel mostly misses its day: a real drop.
// Decoys: a storm on Wednesday (route times and time per stop never moved) and courier absence
// (flat). Every cut is a roll-up of one cell table; attribution is "world with vs without".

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
	type ModelBuild,
	type ModelCheck,
	type Row,
	type TableData,
	type TilesData,
	type TrendData
} from '../../src/lib/case-kit/index.ts';

const DEPOTS = ['north', 'east', 'south', 'west'] as const;
const ZONES = ['urban', 'suburban', 'rural'] as const;
const CLIENTS = ['existing', 'new'] as const;
const SIZES = ['small', 'medium', 'bulky'] as const;
const PERIODS = ['before', 'after'] as const;
type Size = (typeof SIZES)[number];
type Depot = (typeof DEPOTS)[number];
type Zone = (typeof ZONES)[number];
type Client = (typeof CLIENTS)[number];
type Period = (typeof PERIODS)[number];

const DEPOT_LABEL: Record<Depot, string> = { north: 'Northern depot', east: 'Eastern depot', south: 'Southern depot', west: 'Western depot' };
const ZONE_LABEL: Record<Zone, string> = { urban: 'Urban', suburban: 'Suburban', rural: 'Rural' };

interface World {
	client: boolean;
	sort: boolean;
	/** Action: a scan check at the Eastern loading bays catches this share of missorts. */
	recheck?: number;
	/** Action: hand the new client's rural parcels to another carrier. */
	dropRural?: boolean;
}

interface Cell {
	period: Period;
	depot: Depot;
	zone: Zone;
	client: Client;
	size: Size;
	parcels: number;
	missorted: number;
	onTime: number;
}
type Measure = 'parcels' | 'missorted' | 'onTime';

function norm3(a: number, b: number, c: number): Record<Size, number> {
	const t = a + b + c;
	return { small: a / t, medium: b / t, bulky: c / t };
}

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const zoneMix = (d: Depot, u: number, s: number, r: number) => {
		const a = j(`mix.${d}.u`, u, 0.015);
		const b = j(`mix.${d}.s`, s, 0.015);
		const c = j(`mix.${d}.r`, r, 0.015);
		const t = a + b + c;
		return { urban: a / t, suburban: b / t, rural: c / t };
	};
	const cm = { urban: j('client.u', 0.12, 0.02), suburban: j('client.s', 0.18, 0.02), rural: j('client.r', 0.7, 0.02) };
	const ct = cm.urban + cm.suburban + cm.rural;
	return {
		volume: { north: Math.round(j('vol.north', 205_000, 9_000)), east: Math.round(j('vol.east', 250_000, 9_000)), south: Math.round(j('vol.south', 175_000, 8_000)), west: Math.round(j('vol.west', 140_000, 7_000)) },
		zoneMix: { north: zoneMix('north', 0.52, 0.32, 0.16), east: zoneMix('east', 0.46, 0.34, 0.2), south: zoneMix('south', 0.4, 0.36, 0.24), west: zoneMix('west', 0.3, 0.36, 0.34) },
		growth: { north: j('g.north', 1.004, 0.008), east: j('g.east', 1.004, 0.008), south: j('g.south', 1.004, 0.008), west: j('g.west', 1.004, 0.008) },
		clientSize: j('client.size', 0.15, 0.01), // new client's weekly parcels ÷ existing parcels this week
		clientMix: { urban: cm.urban / ct, suburban: cm.suburban / ct, rural: cm.rural / ct },
		sizeMix: { existing: norm3(j('size.e.s', 0.62, 0.02), j('size.e.m', 0.28, 0.02), j('size.e.b', 0.1, 0.01)), new: norm3(j('size.n.s', 0.12, 0.02), j('size.n.m', 0.2, 0.02), j('size.n.b', 0.68, 0.02)) },
		// On-time rate of correctly sorted parcels, by zone, and a small depot adjustment.
		clean: { urban: j('clean.u', 0.973, 0.003), suburban: j('clean.s', 0.961, 0.003), rural: j('clean.r', 0.902, 0.004) },
		depotAdj: { north: j('adj.north', 0.002, 0.0015), east: j('adj.east', 0, 0.0015), south: j('adj.south', -0.002, 0.0015), west: j('adj.west', -0.003, 0.0015) },
		missBase: j('miss.base', 0.005, 0.0008),
		missEast: j('miss.east', 0.042, 0.004),
		missOnTime: 0.12, // a missorted parcel still makes its day this often (re-sorted in time)
		recheckCatch: Math.round(100 * j('recheck.catch', 0.55, 0.05)) / 100, // a whole percent, as a process spec would state it
		stormDay: 'Wednesday'
	};
}
type Params = ReturnType<typeof params>;

function generate(seed: number, p: Params, w: World): Cell[] {
	// Existing volume by depot × zone this week, used to spread the new client across depots.
	const existing = (d: Depot, zn: Zone, period: Period) => p.volume[d] * p.zoneMix[d][zn] * (period === 'after' ? p.growth[d] : 1);
	const zoneTotalAfter = (zn: Zone) => DEPOTS.reduce((a, d) => a + existing(d, zn, 'after'), 0);
	const existingAfter = DEPOTS.reduce((a, d) => a + ZONES.reduce((b, zn) => b + existing(d, zn, 'after'), 0), 0);
	const clientTotal = existingAfter * p.clientSize;
	const cells: Cell[] = [];
	for (const period of PERIODS)
		for (const d of DEPOTS)
			for (const zn of ZONES)
				for (const client of CLIENTS)
					for (const size of SIZES) {
					if (client === 'new' && period === 'before') continue;
					let n: number;
					if (client === 'existing') n = existing(d, zn, period);
					else {
						if (!w.client) n = 0;
						else n = clientTotal * p.clientMix[zn] * (existing(d, zn, 'after') / zoneTotalAfter(zn));
						if (w.dropRural && zn === 'rural') n = 0;
					}
					const parcels = Math.round(n * p.sizeMix[client][size]);
					const k = `${period}|${d}|${zn}|${client}|${size}`;
					let missRate = p.missBase;
					if (w.sort && period === 'after' && d === 'east') missRate = p.missEast * (1 - (w.recheck ?? 0)) + p.missBase * (w.recheck ?? 0);
					const missorted = draw(seed, k + '|miss', parcels, missRate);
					const clean = p.clean[zn] + p.depotAdj[d];
					const onTime = draw(seed, k + '|late-miss', missorted, p.missOnTime) + draw(seed, k + '|late', parcels - missorted, clean);
					cells.push({ period, depot: d, zone: zn, client, size, parcels, missorted, onTime });
				}
	return cells;
}

type Filter = Partial<Pick<Cell, 'period' | 'depot' | 'zone' | 'client' | 'size'>>;
function sum(cells: Cell[], m: Measure, f: Filter = {}): number {
	let t = 0;
	for (const c of cells) {
		if (f.period && c.period !== f.period) continue;
		if (f.depot && c.depot !== f.depot) continue;
		if (f.zone && c.zone !== f.zone) continue;
		if (f.client && c.client !== f.client) continue;
		if (f.size && c.size !== f.size) continue;
		t += c[m];
	}
	return t;
}
const rate = (cells: Cell[], f: Filter = {}) => sum(cells, 'onTime', f) / sum(cells, 'parcels', f);

// Non-roll-up series for the rule-out cuts: flat by construction, with stated noise.
function series(seed: number) {
	const SD = { absence: 0.04, perRoute: 0.008, routesBack: 0.002, minutes: 0.012, rain: 1.2 };
	const flatPair = (key: string, base: number, sd: number) => ({
		before: base * (1 + sd * z(seed, key + '|before')),
		after: base * (1 + sd * z(seed, key + '|after')),
		sd: base * sd
	});
	const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
	const weekday = [1.02, 1.0, 0.99, 1.0, 1.01, 0.98, 1.0];
	const minutesBase = 3.4 + uniform(seed, 'minutes.base', -0.15, 0.15);
	const minutes = PERIODS.flatMap((period) =>
		days.map((d, i) => ({ x: d, period, value: minutesBase * weekday[i] * (1 + SD.minutes * z(seed, `minutes|${period}|${i}`)) }))
	);
	// Rainfall: a dry fortnight except the storm on Wednesday of this week.
	const storm = 24 + uniform(seed, 'storm.mm', -3, 3);
	const rain = PERIODS.flatMap((period) =>
		days.map((d, i) => {
			const base = period === 'after' && i === 2 ? storm : 2;
			return { x: d, period, value: Math.max(0, base + SD.rain * z(seed, `rain|${period}|${i}`)) };
		})
	);
	return {
		SD,
		minutesBase,
		absence: flatPair('absence', 0.046, SD.absence),
		perRoute: flatPair('perRoute', 121, SD.perRoute),
		routesBack: flatPair('routesBack', 0.962, SD.routesBack),
		minutes,
		rain
	};
}

function build(seed: number): ModelBuild {
	const p = params(seed);
	const all = generate(seed, p, { client: true, sort: true });
	const none = generate(seed, p, { client: false, sort: false });
	const onlyClient = generate(seed, p, { client: true, sort: false });
	const onlySort = generate(seed, p, { client: false, sort: true });
	const rechecked = generate(seed, p, { client: true, sort: true, recheck: p.recheckCatch });
	const dropped = generate(seed, p, { client: true, sort: true, dropRural: true });
	const S = series(seed);
	const B = { period: 'before' } as const;
	const A = { period: 'after' } as const;

	// ── decomposition by zone (the site's convention)
	const dec = decompose(
		ZONES.map((zn) => ({
			id: zn,
			before: { n: sum(all, 'parcels', { ...B, zone: zn }), x: sum(all, 'onTime', { ...B, zone: zn }) },
			after: { n: sum(all, 'parcels', { ...A, zone: zn }), x: sum(all, 'onTime', { ...A, zone: zn }) }
		}))
	);

	// ── cuts: zone and depot tables share one shape
	const pB = sum(all, 'parcels', B);
	const pA = sum(all, 'parcels', A);
	const oB = sum(all, 'onTime', B);
	const oA = sum(all, 'onTime', A);
	const volRow = (id: string, label: string, f: Filter, withShare: boolean): Row => {
		const nb = sum(all, 'parcels', { ...B, ...f });
		const na = sum(all, 'parcels', { ...A, ...f });
		const xb = sum(all, 'onTime', { ...B, ...f });
		const xa = sum(all, 'onTime', { ...A, ...f });
		const isTotal = Object.keys(f).length === 0;
		return {
			id,
			label,
			values: {
				parcelsB: nb,
				parcelsA: na,
				...(withShare ? { shareB: isTotal ? null : nb / pB, shareA: isTotal ? null : na / pA } : {}),
				onTimeB: xb,
				onTimeA: xa,
				rateB: xb / nb,
				rateA: xa / na,
				change: (xa / na - xb / nb) * 10_000
			}
		};
	};
	const volColumns = (withShare: boolean): TableData['columns'] => [
		{ id: 'parcelsB', label: 'Last week', group: 'Parcels due', format: 'int' },
		{ id: 'parcelsA', label: 'This week', group: 'Parcels due', format: 'int' },
		...(withShare
			? ([
					{ id: 'shareB', label: 'Share, last week', group: 'Parcels due', format: 'pct1', share: true },
					{ id: 'shareA', label: 'Share, this week', group: 'Parcels due', format: 'pct1', share: true }
				] as TableData['columns'])
			: []),
		{ id: 'onTimeB', label: 'Last week', group: 'Delivered on time', format: 'int' },
		{ id: 'onTimeA', label: 'This week', group: 'Delivered on time', format: 'int' },
		{ id: 'rateB', label: 'Last week', group: 'On-time rate', format: 'pct2', rate: { num: 'onTimeB', den: 'parcelsB' } },
		{ id: 'rateA', label: 'This week', group: 'On-time rate', format: 'pct2', rate: { num: 'onTimeA', den: 'parcelsA' } },
		{ id: 'change', label: 'Change', group: 'On-time rate', format: 'bps' }
	];
	const zoneCut: TableData = {
		view: 'table',
		columns: volColumns(true),
		rows: ZONES.map((zn) => volRow(zn, ZONE_LABEL[zn], { zone: zn }, true)),
		total: volRow('total', 'Network', {}, true)
	};
	const depotCut: TableData = {
		view: 'table',
		columns: volColumns(false),
		rows: DEPOTS.map((d) => volRow(d, DEPOT_LABEL[d], { depot: d }, false)),
		total: volRow('total', 'Network', {}, false)
	};

	// ── cut: sort scans by depot
	const sortRow = (id: string, label: string, f: Filter): Row => {
		const nb = sum(all, 'parcels', { ...B, ...f });
		const na = sum(all, 'parcels', { ...A, ...f });
		const mb = sum(all, 'missorted', { ...B, ...f });
		const ma = sum(all, 'missorted', { ...A, ...f });
		return { id, label, values: { sortedB: nb, sortedA: na, missB: mb, missA: ma, missRateB: mb / nb, missRateA: ma / na } };
	};
	const sortCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'sortedB', label: 'Last week', group: 'Parcels sorted', format: 'int' },
			{ id: 'sortedA', label: 'This week', group: 'Parcels sorted', format: 'int' },
			{ id: 'missB', label: 'Last week', group: 'Loaded to the wrong route', format: 'int' },
			{ id: 'missA', label: 'This week', group: 'Loaded to the wrong route', format: 'int' },
			{ id: 'missRateB', label: 'Last week', group: 'Missort rate', format: 'pct2', rate: { num: 'missB', den: 'sortedB' } },
			{ id: 'missRateA', label: 'This week', group: 'Missort rate', format: 'pct2', rate: { num: 'missA', den: 'sortedA' } }
		],
		rows: DEPOTS.map((d) => sortRow(d, DEPOT_LABEL[d], { depot: d })),
		total: sortRow('total', 'Network', {})
	};

	// ── cut: this week by client and zone
	const ccRow = (zn: Zone, client: Client): Row => {
		const f = { ...A, zone: zn, client };
		const n = sum(all, 'parcels', f);
		const x = sum(all, 'onTime', f);
		return { id: `${zn}-${client}`, label: `${ZONE_LABEL[zn]}, ${client === 'new' ? 'new client' : 'existing clients'}`, values: { parcels: n, onTime: x, rate: x / n } };
	};
	const clientCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'parcels', label: 'This week', group: 'Parcels due', format: 'int' },
			{ id: 'onTime', label: 'This week', group: 'Delivered on time', format: 'int' },
			{ id: 'rate', label: 'This week', group: 'On-time rate', format: 'pct2', rate: { num: 'onTime', den: 'parcels' } }
		],
		rows: ZONES.flatMap((zn) => CLIENTS.map((c) => ccRow(zn, c))),
		total: { id: 'total', label: 'Network', values: { parcels: pA, onTime: oA, rate: oA / pA } }
	};

	// ── cut: on-time by parcel size
	const SIZE_LABEL: Record<Size, string> = { small: 'Small (letterbox and small box)', medium: 'Medium', bulky: 'Bulky (over the courier lift limit)' };
	const sizeCut: BarsData = {
		view: 'bars',
		measure: 'On-time rate',
		format: 'pct2',
		categories: SIZES.map((sz) => ({
			id: sz,
			label: SIZE_LABEL[sz],
			before: rate(all, { ...B, size: sz }),
			after: rate(all, { ...A, size: sz }),
			nBefore: sum(all, 'parcels', { ...B, size: sz }),
			nAfter: sum(all, 'parcels', { ...A, size: sz })
		}))
	};

	// ── rule-out cuts
	const routesPerDay = (period: Period, perRoute: number) => sum(all, 'parcels', { period }) / 7 / perRoute;
	const couriersCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'absence', label: 'Courier shifts lost to absence', format: 'pct1', before: S.absence.before, after: S.absence.after },
			{ id: 'routes', label: 'Routes run a day', format: 'int', before: routesPerDay('before', S.perRoute.before), after: routesPerDay('after', S.perRoute.after) },
			{ id: 'perRoute', label: 'Parcels per route', format: 'idx1', before: S.perRoute.before, after: S.perRoute.after },
			{ id: 'routesBack', label: 'Routes finished by the planned time', format: 'pct1', before: S.routesBack.before, after: S.routesBack.after }
		]
	};
	const weatherCut: TrendData = {
		view: 'trend',
		format: 'idx1',
		series: [
			{ id: 'rain', label: 'Rainfall across the region, mm', points: S.rain },
			{ id: 'minutes', label: 'Average minutes per stop, all routes', points: S.minutes }
		]
	};

	// ── world-diffs (on-time parcels this week)
	const onTimeAfter = (cells: Cell[]) => sum(cells, 'onTime', A);
	const lostToSort = onTimeAfter(onlyClient) - onTimeAfter(all);
	const recheckGain = onTimeAfter(rechecked) - onTimeAfter(all);
	const dropGain = onTimeAfter(dropped) - onTimeAfter(all);
	const dRate = (cells: Cell[]) => rate(cells, A) - rate(cells, B);
	const eClient = dRate(onlyClient) - dRate(none);
	const eSort = dRate(onlySort) - dRate(none);
	const interaction = dRate(all) - dRate(none) - eClient - eSort;
	const droppedRate = rate(dropped, A);

	// ── sort-log figures (Q3)
	const eastA = sum(all, 'parcels', { ...A, depot: 'east' });
	const missRateEA = sum(all, 'missorted', { ...A, depot: 'east' }) / eastA;
	const missRateEB = sum(all, 'missorted', { ...B, depot: 'east' }) / sum(all, 'parcels', { ...B, depot: 'east' });
	const others = DEPOTS.filter((d) => d !== 'east');
	const missRateOthersA = others.reduce((a, d) => a + sum(all, 'missorted', { ...A, depot: d }), 0) / others.reduce((a, d) => a + sum(all, 'parcels', { ...A, depot: d }), 0);
	const excessMissorts = eastA * (missRateEA - missRateEB);

	// ── facts
	const lB = pB - oB;
	const lA = pA - oA;
	const clientA = sum(all, 'parcels', { ...A, client: 'new' });
	const clientRural = sum(all, 'parcels', { ...A, client: 'new', zone: 'rural' });
	const ruralB = sum(all, 'parcels', { ...B, zone: 'rural' });
	const ruralA = sum(all, 'parcels', { ...A, zone: 'rural' });
	const depotDropBps = (d: Depot) => (rate(all, { ...B, depot: d }) - rate(all, { ...A, depot: d })) * 10_000;
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const band = (x: { sd: number }) => 4 * Math.SQRT2 * x.sd;
	const stormMm = S.rain.find((q) => q.period === 'after' && q.x === 'Wed')!.value;
	const facts: Record<string, Fact> = {
		'ontime.before': F(oB / pB, 'pct2'),
		'ontime.after': F(oA / pA, 'pct2'),
		'ontime.changeBps': F((oA / pA - oB / pB) * 10_000, 'bps'),
		'parcels.before': F(pB, 'int'),
		'parcels.after': F(pA, 'int'),
		'parcels.growth': F(pA / pB - 1, 'rel1'),
		'onTimeParcels.before': F(oB, 'int'),
		'onTimeParcels.after': F(oA, 'int'),
		'onTimeParcels.growth': F(oA / oB - 1, 'rel1'),
		'late.before': F(lB, 'int'),
		'late.after': F(lA, 'int'),
		'late.growth': F(lA / lB - 1, 'rel1'),
		'client.parcels': F(clientA, 'int'),
		'client.share': F(clientA / pA, 'pct1'),
		'client.ruralShare': F(clientRural / clientA, 'pct1'),
		'rural.shareBefore': F(ruralB / pB, 'pct1'),
		'rural.shareAfter': F(ruralA / pA, 'pct1'),
		'rural.rateBefore': F(rate(all, { ...B, zone: 'rural' }), 'pct2'),
		'urban.rateBefore': F(rate(all, { ...B, zone: 'urban' }), 'pct2'),
		'decomp.totalBps': F(dec.total * 10_000, 'bps'),
		'decomp.mixBps': F(dec.mix * 10_000, 'bps'),
		'decomp.rateBps': F(dec.rate * 10_000, 'bps'),
		'decomp.mixShare': F(dec.mix / dec.total, 'pct1'),
		'east.rateBefore': F(rate(all, { ...B, depot: 'east' }), 'pct2'),
		'east.rateAfter': F(rate(all, { ...A, depot: 'east' }), 'pct2'),
		'east.changeBps': F(-depotDropBps('east'), 'bps'),
		'others.worstChangeBps': F(-Math.max(...others.map(depotDropBps)), 'bps'),
		'sort.missBefore': F(missRateEB, 'pct2'),
		'sort.missAfter': F(missRateEA, 'pct2'),
		'sort.missOthers': F(missRateOthersA, 'pct2'),
		'sort.eastParcels': F(eastA, 'int'),
		'sort.excess': F(excessMissorts, 'int'),
		'sort.lateLost': F(lostToSort, 'int'),
		'sort.effectBps': F(eSort * 10_000, 'bps'),
		'client.effectBps': F(eClient * 10_000, 'bps'),
		'recheck.catch': F(`${Math.round(100 * p.recheckCatch)}%`, 'text'),
		// The widest move between two ordinary weeks: the same band the flat signals test against.
		'noise.absence': F(`${(100 * band(S.absence)).toFixed(1)} points`, 'text'),
		'noise.perRoute': F(`${band(S.perRoute).toFixed(1)} parcels`, 'text'),
		'noise.routesBack': F(`${(100 * band(S.routesBack)).toFixed(1)} points`, 'text'),
		'action.rollback': F(lostToSort, 'int'),
		'action.recheck': F(recheckGain, 'int'),
		'action.nothing': F(0, 'int'),
		'action.dropRural': F(dropGain, 'int'),
		'drop.rateAfter': F(droppedRate, 'pct2'),
		'drop.onTimeLost': F(-dropGain, 'int'),
		'storm.day': F(p.stormDay, 'text'),
		'storm.mm': F(stormMm, 'idx1')
	};

	// ── signals (the evidence claims, checked)
	const flatRate = (f1: Filter, f2: Filter) =>
		isFlat(sum(all, 'onTime', f1), sum(all, 'parcels', f1), sum(all, 'onTime', f2), sum(all, 'parcels', f2));
	const downRate = (f: Filter) => isDown(sum(all, 'onTime', { ...B, ...f }), sum(all, 'parcels', { ...B, ...f }), sum(all, 'onTime', { ...A, ...f }), sum(all, 'parcels', { ...A, ...f }));
	const missFlat = (d: Depot) => isFlat(sum(all, 'missorted', { ...B, depot: d }), sum(all, 'parcels', { ...B, depot: d }), sum(all, 'missorted', { ...A, depot: d }), sum(all, 'parcels', { ...A, depot: d }));
	const relDrop = (f: Filter) => 1 - rate(all, { ...A, ...f }) / rate(all, { ...B, ...f });
	const pairFlat = (x: { before: number; after: number; sd: number }) => Math.abs(x.after - x.before) <= band(x);
	const weekMean = (pts: { period: string; value: number }[], per: string) => {
		const v = pts.filter((q) => q.period === per).map((q) => q.value);
		return v.reduce((a, b) => a + b, 0) / v.length;
	};
	const minuteSd = S.minutesBase * S.SD.minutes * 1.03; // sd of one day's value (weekday factor ≤ 1.02)
	const wedA = S.minutes.find((q) => q.period === 'after' && q.x === 'Wed')!.value;
	const wedB = S.minutes.find((q) => q.period === 'before' && q.x === 'Wed')!.value;
	const signals: Record<string, boolean> = {
		ruralShareUp: ruralA / pA - ruralB / pB >= 0.04,
		ruralLowest: ZONES.every((zn) => zn === 'rural' || rate(all, { ...B, zone: zn }) - rate(all, { ...B, zone: 'rural' }) >= 0.03),
		ratesDownInEveryZone: ZONES.every((zn) => downRate({ zone: zn })),
		eastDropDominates: downRate({ depot: 'east' }) && depotDropBps('east') >= 3 * Math.max(...others.map(depotDropBps)),
		eastMissortSpike: missRateEA >= 4 * missRateEB && missRateEA - missRateEB > 4 * seDiff(missRateEB, sum(all, 'parcels', { ...B, depot: 'east' }), missRateEA, eastA),
		otherMissortsFlat: others.every(missFlat),
		bulkyDropLargest: relDrop({ size: 'bulky' }) >= 1.5 * Math.max(relDrop({ size: 'small' }), relDrop({ size: 'medium' })),
		newClientMostlyRural: clientRural / clientA >= 0.6,
		newClientMatchesWithinZone: ZONES.every((zn) => flatRate({ ...A, zone: zn, client: 'new' }, { ...A, zone: zn, client: 'existing' })),
		couriersFlat: pairFlat(S.absence) && pairFlat(S.perRoute) && pairFlat(S.routesBack),
		routesBackFlat: pairFlat(S.routesBack),
		stormNoSlowdown:
			stormMm >= 15 &&
			Math.abs(weekMean(S.minutes, 'after') - weekMean(S.minutes, 'before')) <= 4 * minuteSd * Math.sqrt(2 / 7) &&
			Math.abs(wedA - wedB) <= 4 * Math.SQRT2 * minuteSd
	};

	// ── identity checks (CONTENT.md §6, RCA)
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number, tol = 1e-9) => checks.push({ name, ok: Math.abs(a - b) <= tol, detail: `${a} vs ${b}` });
	eq('mix + rate = total change', dec.mix + dec.rate, dec.total, 1e-12);
	eq('blended before = KPI', dec.before, oB / pB, 1e-15);
	for (const [name, t] of [['zone', zoneCut], ['depot', depotCut]] as const) {
		eq(`${name} table total parcels (this week) = KPI`, t.total!.values.parcelsA as number, pA);
		eq(`${name} table total on time (last week) = KPI`, t.total!.values.onTimeB as number, oB);
	}
	eq('sort table parcels sorted = parcels due', sortCut.total!.values.sortedA as number, pA);
	eq('client table total = this week parcels', clientCut.rows.reduce((a, r) => a + (r.values.parcels ?? 0), 0), pA);
	eq('client table on time = this week on time', clientCut.rows.reduce((a, r) => a + (r.values.onTime ?? 0), 0), oA);
	eq('size bars parcels sum to KPI', sizeCut.categories.reduce((a, c) => a + (c.nAfter ?? 0), 0), pA);
	eq('world-diff: effects + interaction = total change in rate', eClient + eSort + interaction + dRate(none), dRate(all), 1e-12);
	const noneSteady = isFlat(sum(none, 'onTime', B), sum(none, 'parcels', B), sum(none, 'onTime', A), sum(none, 'parcels', A));
	checks.push({ name: 'with no effects the on-time rate is flat (the story is the effects)', ok: noneSteady });
	const se = seDiff(oB / pB, pB, oA / pA, pA);
	checks.push({ name: 'headline change ≥ 3 × noise', ok: Math.abs(oA / pA - oB / pB) >= 3 * se, detail: `${((oA / pA - oB / pB) / se).toFixed(1)} se` });
	checks.push({ name: 'on-time parcels still grew', ok: oA > oB });
	checks.push({ name: 'mix and rate both pull the rate down', ok: dec.mix < 0 && dec.rate < 0 });
	const q3vsWorld = excessMissorts / lostToSort;
	checks.push({ name: 'Q3 shortcut (excess missorts) within 35% above the world-diff', ok: q3vsWorld > 1 && q3vsWorld < 1.35, detail: q3vsWorld.toFixed(3) });
	checks.push({ name: 'the recheck recovers less than a rollback', ok: recheckGain > 0 && recheckGain < lostToSort });
	checks.push({ name: 'dropping rural client parcels lifts the rate but loses on-time parcels', ok: droppedRate > oA / pA && dropGain < 0 });

	// ── numeric questions: intended working from displayed figures, and wrong methods
	const zoneRows = (d: Displayed) =>
		ZONES.map((zn) => ({ sb: d.cell('zone', zn, 'shareB'), sa: d.cell('zone', zn, 'shareA'), rb: d.cell('zone', zn, 'rateB'), ra: d.cell('zone', zn, 'rateA') }));
	const othersRate = (d: Displayed) =>
		others.reduce((a, o) => a + d.cell('sort', o, 'missA'), 0) / others.reduce((a, o) => a + d.cell('sort', o, 'sortedA'), 0);
	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: (d) => 10_000 * zoneRows(d).reduce((a, r) => a + (r.sa - r.sb) * r.rb, 0),
			wrong: {
				'new-rates': (d) => 10_000 * zoneRows(d).reduce((a, r) => a + (r.sa - r.sb) * r.ra, 0),
				'whole-drop': (d) => d.cell('zone', 'total', 'change'),
				'rate-effect': (d) => 10_000 * zoneRows(d).reduce((a, r) => a + r.sa * (r.ra - r.rb), 0)
			}
		},
		q3: {
			fromDisplay: (d) => d.cell('sort', 'east', 'sortedA') * (d.cell('sort', 'east', 'missRateA') - d.cell('sort', 'east', 'missRateB')),
			wrong: {
				'other-depots': (d) => d.cell('sort', 'east', 'sortedA') * (d.cell('sort', 'east', 'missRateA') - othersRate(d)),
				'all-missorts': (d) => d.cell('sort', 'east', 'missA'),
				network: (d) => d.cell('sort', 'total', 'sortedA') * (d.cell('sort', 'east', 'missRateA') - d.cell('sort', 'east', 'missRateB'))
			}
		}
	};

	const pct = (x: number) => (100 * x).toFixed(2) + '%';
	const report = [
		`world-diff (on-time rate change, bps): total ${(dRate(all) * 1e4).toFixed(1)}, drift ${(dRate(none) * 1e4).toFixed(1)}, client ${(eClient * 1e4).toFixed(1)}, sort ${(eSort * 1e4).toFixed(1)}, interaction ${(interaction * 1e4).toFixed(2)}`,
		`decomposition: mix ${(dec.mix * 1e4).toFixed(1)} + rate ${(dec.rate * 1e4).toFixed(1)} = ${(dec.total * 1e4).toFixed(1)} bps`,
		`east missort ${pct(missRateEB)} → ${pct(missRateEA)} (others this week ${pct(missRateOthersA)}); depot drops (bps) ${DEPOTS.map((d) => depotDropBps(d).toFixed(0)).join(' / ')}`,
		`Q3 excess ${excessMissorts.toFixed(0)} / world-diff ${lostToSort} = ${q3vsWorld.toFixed(3)}; recheck ${recheckGain}; drop rural ${dropGain} (rate ${pct(droppedRate)})`,
		`relative drop by size: ${SIZES.map((sz) => pct(relDrop({ size: sz }))).join(' / ')}`,
		`within-zone new vs existing: ${ZONES.map((zn) => `${zn} ${pct(rate(all, { ...A, zone: zn, client: 'new' }))} vs ${pct(rate(all, { ...A, zone: zn, client: 'existing' }))}`).join('; ')}`
	];

	return {
		cuts: { zone: zoneCut, depot: depotCut, sort: sortCut, clients: clientCut, sizes: sizeCut, couriers: couriersCut, weather: weatherCut },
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
