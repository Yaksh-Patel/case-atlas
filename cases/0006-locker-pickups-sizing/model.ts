// Case 0006: size yearly parcel-locker pickups for a new city (SIZ, logistics).
//
// Story: Fernhollow ran a year-long locker pilot in another city and plans banks for a new one.
//   top-down   households × share shopping online × parcels per online household a year ×
//              Fernhollow's share of those parcels × the share households say they'd send to a
//              locker × the pilot's follow-through (what pilot households really sent ÷ what they said).
//   bottom-up  planned banks × compartments per bank × the pilot's pickups per compartment per
//              week × weeks a year.
// The answer is the top-down route; the bottom-up route is the cross-check (within ×1.5 by
// construction). Hypotheses are the estimate's assumptions: stated intent overstates real use
// (true), the pilot city is a fair guide (true), the launch offer propped up pilot use (false),
// lockers create extra parcels (false).
// "Before" and "after" in every cut mean the pilot city and the new city (case periods).

import {
	draw,
	uniform,
	z,
	type BarsData,
	type CaseModel,
	type Displayed,
	type Fact,
	type ModelBuild,
	type ModelCheck,
	type Row,
	type SizingExport,
	type SizingFactor,
	type TableData
} from '../../src/lib/case-kit/index.ts';

const HOMES = ['flat', 'terrace', 'detached'] as const;
const SITES = ['supermarket', 'station', 'retail'] as const;
const QUARTERS = ['q1', 'q2', 'q3', 'q4'] as const;
type Home = (typeof HOMES)[number];
type Site = (typeof SITES)[number];

const HOME_LABEL: Record<Home, string> = { flat: 'Flats', terrace: 'Terraced and semi-detached', detached: 'Detached houses' };
const SITE_LABEL: Record<Site, string> = { supermarket: 'Supermarket car parks', station: 'Rail and bus stations', retail: 'High streets and retail parks' };
const DAYS = 365;
const WEEKS = DAYS / 7;

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const mix3 = <K extends string>(key: string, keys: readonly K[], base: number[], spread: number): Record<K, number> => {
		const raw = keys.map((k, i) => j(`${key}.${k}`, base[i], spread));
		const t = raw.reduce((a, b) => a + b, 0);
		return Object.fromEntries(keys.map((k, i) => [k, raw[i] / t])) as Record<K, number>;
	};
	const statedPilot: Record<Home, number> = { flat: j('stated.flat', 0.43, 0.02), terrace: j('stated.terrace', 0.32, 0.02), detached: j('stated.detached', 0.22, 0.02) };
	const statedRatio = j('ratio.stated', 1.06, 0.02);
	return {
		households: { pilot: Math.round(j('hh.pilot', 480_000, 20_000)), ratio: j('ratio.hh', 1.22, 0.05) },
		online: { pilot: j('online.pilot', 0.81, 0.015), ratio: j('ratio.online', 1.02, 0.01) },
		perHh: { pilot: j('perHh.pilot', 44, 2), ratio: j('ratio.perHh', 1.04, 0.02) },
		fh: { pilot: j('fh.pilot', 0.2, 0.012), ratio: j('ratio.fh', 1.05, 0.03) },
		homeMix: { pilot: mix3('homes.pilot', HOMES, [0.38, 0.42, 0.2], 0.02), new: mix3('homes.new', HOMES, [0.41, 0.4, 0.19], 0.02) },
		statedPilot,
		statedNew: Object.fromEntries(HOMES.map((h) => [h, statedPilot[h] * statedRatio * j(`stated.new.${h}`, 1, 0.02)])) as Record<Home, number>,
		follow: j('follow', 0.38, 0.025),
		compartments: 150,
		// Pickups per compartment per day (under one: a parcel waits a day or two before pickup).
		turnsTarget: j('turns', 0.62, 0.04),
		ramp: { q1: 0.94, q2: 1.0, q3: 1.01, q4: 1.05 },
		quarterDays: { q1: 90, q2: 91, q3: 92, q4: 92 },
		siteFactor: j('siteFactor', 1.2, 0.04),
		siteMix: { pilot: mix3('sites.pilot', SITES, [0.45, 0.3, 0.25], 0.02), new: mix3('sites.new', SITES, [0.44, 0.3, 0.26], 0.015) },
		volGrowth: j('volGrowth', 1.03, 0.01),
		compBase: j('comp.base', 660, 30),
		survey: { pilot: Math.round(j('survey.pilot', 2_400, 150)), new: Math.round(j('survey.new', 2_600, 150)) }
	};
}

/** Split a whole number by weights with seeded noise; parts sum to n. */
function split<K extends string>(seed: number, key: string, n: number, weights: Record<K, number>): Record<K, number> {
	const keys = Object.keys(weights) as K[];
	const total = keys.reduce((a, k) => a + weights[k], 0);
	const out = {} as Record<K, number>;
	let left = n;
	let mass = 1;
	keys.forEach((k, i) => {
		const p = weights[k] / total;
		if (i === keys.length - 1) out[k] = left;
		else {
			out[k] = Math.min(left, draw(seed, `${key}|${k}`, left, p / mass));
			left -= out[k];
			mass -= p;
		}
	});
	return out;
}

/** Largest-remainder split of a whole number by shares (deterministic). */
function apportion<K extends string>(n: number, shares: Record<K, number>): Record<K, number> {
	const keys = Object.keys(shares) as K[];
	const raw = keys.map((k) => n * shares[k]);
	const fl = raw.map(Math.floor);
	let left = n - fl.reduce((a, b) => a + b, 0);
	const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
	for (const [, i] of order) {
		if (left <= 0) break;
		fl[i]++;
		left--;
	}
	return Object.fromEntries(keys.map((k, i) => [k, fl[i]])) as Record<K, number>;
}

function build(seed: number): ModelBuild {
	const p = params(seed);

	// ── the two cities' factors
	const hh = { pilot: p.households.pilot, new: Math.round(p.households.pilot * p.households.ratio) };
	const online = { pilot: p.online.pilot, new: p.online.pilot * p.online.ratio };
	const perHh = { pilot: p.perHh.pilot, new: p.perHh.pilot * p.perHh.ratio };
	const fh = { pilot: p.fh.pilot, new: p.fh.pilot * p.fh.ratio };

	// ── the pilot year, by home type: Fernhollow parcels and locker pickups
	const hhPilot = apportion(hh.pilot, p.homeMix.pilot);
	const hhNew = apportion(hh.new, p.homeMix.new);
	const parcelsPilot = Object.fromEntries(HOMES.map((h) => [h, Math.round(hhPilot[h] * online.pilot * perHh.pilot * fh.pilot)])) as Record<Home, number>;
	const pickupsPilot = Object.fromEntries(
		HOMES.map((h) => [h, draw(seed, `pickups|${h}`, parcelsPilot[h], p.statedPilot[h] * p.follow * (1 + 0.02 * z(seed, `follow|${h}`)))])
	) as Record<Home, number>;
	const sumH = (r: Record<Home, number>) => HOMES.reduce((a, h) => a + r[h], 0);
	const pilotParcels = sumH(parcelsPilot);
	const pilotPickups = sumH(pickupsPilot);
	const statedPilotAll = HOMES.reduce((a, h) => a + parcelsPilot[h] * p.statedPilot[h], 0) / pilotParcels;
	const statedNewAll = HOMES.reduce((a, h) => a + hhNew[h] * p.statedNew[h], 0) / hh.new;
	const actualPilot = pilotPickups / pilotParcels;
	const follow = actualPilot / statedPilotAll;

	// ── pilot banks and their pickups by quarter
	const C = p.compartments;
	const banksPilot = Math.max(1, Math.round(pilotPickups / (C * DAYS * p.turnsTarget)));
	const quarterWeights = Object.fromEntries(QUARTERS.map((q) => [q, p.quarterDays[q] * p.ramp[q]])) as Record<(typeof QUARTERS)[number], number>;
	const pickupsQ = split(seed, 'quarters', pilotPickups, quarterWeights);
	const compWeeksQ = Object.fromEntries(QUARTERS.map((q) => [q, (banksPilot * C * p.quarterDays[q]) / 7])) as Record<(typeof QUARTERS)[number], number>;
	const turnsPilot = pilotPickups / (banksPilot * C * WEEKS);
	const banksNew = Math.round(banksPilot * (hh.new / hh.pilot) * p.siteFactor);

	// ── routes
	const fhParcelsNew = hh.new * online.new * perHh.new * fh.new;
	const topDown = fhParcelsNew * statedNewAll * follow;
	const bottomUp = banksNew * C * turnsPilot * WEEKS;
	const answer = topDown;

	// ── cut: the two cities side by side
	const cityRow = (id: 'pilot' | 'new', label: string, stated: number): Row => ({
		id,
		label,
		values: { households: hh[id], online: online[id], perHh: perHh[id], fh: fh[id], stated }
	});
	const cityCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'households', label: 'Households', group: 'Households', format: 'int' },
			{ id: 'online', label: 'Shop online every month', group: 'Households', format: 'pct1' },
			{ id: 'perHh', label: 'Parcels a year per online household', group: 'Parcels', format: 'idx1' },
			{ id: 'fh', label: "Fernhollow's share of parcels", group: 'Parcels', format: 'pct1' },
			{ id: 'stated', label: 'Stated locker share', group: 'Lockers', format: 'pct1' }
		],
		rows: [cityRow('pilot', 'Pilot city', statedPilotAll), cityRow('new', 'New city', statedNewAll)]
	};

	// ── cut: the survey by home type
	const surveyCut: BarsData = {
		view: 'bars',
		measure: 'Stated locker share: the share of their parcels households say they would collect from a locker',
		format: 'pct1',
		categories: HOMES.map((h) => ({
			id: h,
			label: HOME_LABEL[h],
			before: p.statedPilot[h],
			after: p.statedNew[h],
			nBefore: Math.round(p.survey.pilot * p.homeMix.pilot[h]),
			nAfter: Math.round(p.survey.new * p.homeMix.new[h])
		}))
	};

	// ── cut: the pilot year, stated against actual
	const pilotRow = (id: string, label: string, hs: readonly Home[]): Row => {
		const parcels = hs.reduce((a, h) => a + parcelsPilot[h], 0);
		const pickups = hs.reduce((a, h) => a + pickupsPilot[h], 0);
		return {
			id,
			label,
			values: {
				households: hs.reduce((a, h) => a + hhPilot[h], 0),
				parcels,
				pickups,
				actual: pickups / parcels,
				stated: hs.reduce((a, h) => a + parcelsPilot[h] * p.statedPilot[h], 0) / parcels
			}
		};
	};
	const pilotCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'households', label: 'Households', group: 'Households', format: 'int' },
			{ id: 'parcels', label: 'Fernhollow parcels', group: 'Parcels in the pilot year', format: 'int' },
			{ id: 'pickups', label: 'Collected from a locker', group: 'Parcels in the pilot year', format: 'int' },
			{ id: 'actual', label: 'Actual locker share', group: 'Locker share', format: 'pct1', rate: { num: 'pickups', den: 'parcels' } },
			{ id: 'stated', label: 'Stated before launch', group: 'Locker share', format: 'pct1' }
		],
		rows: HOMES.map((h) => pilotRow(h, HOME_LABEL[h], [h])),
		total: pilotRow('total', 'All households', HOMES)
	};

	// ── cut: pilot pickups by quarter
	const Q_LABEL = { q1: 'First quarter (launch offer)', q2: 'Second quarter', q3: 'Third quarter', q4: 'Fourth quarter' };
	const qRow = (id: string, label: string, qs: readonly (typeof QUARTERS)[number][]): Row => {
		const cd = qs.reduce((a, q) => a + compWeeksQ[q], 0);
		const pk = qs.reduce((a, q) => a + pickupsQ[q], 0);
		return { id, label, values: { compWeeks: cd, pickups: pk, turns: pk / cd } };
	};
	const quartersCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'compWeeks', label: 'Compartment-weeks open', group: 'Capacity', format: 'int' },
			{ id: 'pickups', label: 'Parcels collected', group: 'Pickups', format: 'int' },
			{ id: 'turns', label: 'Pickups per compartment per week', group: 'Pickups', format: 'idx1', rate: { num: 'pickups', den: 'compWeeks' } }
		],
		rows: QUARTERS.map((q) => qRow(q, Q_LABEL[q], [q])),
		total: qRow('total', 'Pilot year', QUARTERS)
	};

	// ── cut: Fernhollow's own parcels per hundred households (every household, online or not), the
	// pilot city against a comparison city it serves without lockers. New shoppers or parcels won
	// from other carriers would both show here.
	const sdVol = 0.006;
	const fhPer100 = (100 * pilotParcels) / hh.pilot;
	const pilotBefore = fhPer100 / (p.volGrowth * (1 + sdVol * z(seed, 'vol.pilot')));
	const compAfter = p.compBase * p.volGrowth * (1 + sdVol * z(seed, 'vol.comp'));
	const volRow = (id: string, label: string, b: number, a: number): Row => ({ id, label, values: { before: b, after: a, change: a / b - 1 } });
	const volumeCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'before', label: 'Year before the pilot', group: 'Fernhollow parcels a year per 100 households', format: 'idx1' },
			{ id: 'after', label: 'Pilot year', group: 'Fernhollow parcels a year per 100 households', format: 'idx1' },
			{ id: 'change', label: 'Change', group: 'Fernhollow parcels a year per 100 households', format: 'rel1' }
		],
		rows: [volRow('pilot', 'Pilot city (lockers)', pilotBefore, fhPer100), volRow('comparison', 'Comparison city (no lockers)', p.compBase, compAfter)]
	};

	// ── cut: sites, pilot banks against the new city's plan
	const sitesPilot = apportion(banksPilot, p.siteMix.pilot);
	const sitesNew = apportion(banksNew, p.siteMix.new);
	const siteRow = (id: string, label: string, ss: readonly Site[]): Row => {
		const bp = ss.reduce((a, s) => a + sitesPilot[s], 0);
		const bn = ss.reduce((a, s) => a + sitesNew[s], 0);
		const total = ss.length === SITES.length;
		return { id, label, values: { banksPilot: bp, banksNew: bn, sharePilot: total ? null : bp / banksPilot, shareNew: total ? null : bn / banksNew } };
	};
	const sitesCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'banksPilot', label: 'Pilot city', group: 'Locker banks', format: 'int' },
			{ id: 'banksNew', label: 'New city, planned', group: 'Locker banks', format: 'int' },
			{ id: 'sharePilot', label: 'Pilot city', group: 'Share of banks', format: 'pct1', share: true },
			{ id: 'shareNew', label: 'New city, planned', group: 'Share of banks', format: 'pct1', share: true }
		],
		rows: SITES.map((s) => siteRow(s, SITE_LABEL[s], [s])),
		total: siteRow('total', 'All sites', SITES)
	};

	// ── sizing export
	const fac = (id: string, label: string, value: number, format: Fact['format'], fact?: string): SizingFactor => ({ id, label, value, format, ...(fact ? { fact } : {}) });
	const scaledPilot = (pilotPickups / hh.pilot) * hh.new;
	const capacity = (t: number) => banksNew * C * t * WEEKS;
	const sizing: SizingExport = {
		answer: 'answer',
		routes: [
			{
				id: 'households',
				label: 'Households route',
				kind: 'top-down',
				terms: [
					[
						fac('households', 'Households in the new city', hh.new, 'int', 'households.new'),
						fac('online', 'Share shopping online every month', online.new, 'pct1', 'online.new'),
						fac('perHh', 'Parcels a year per online household', perHh.new, 'idx1', 'perHh.new'),
						fac('fh', "Fernhollow's share of those parcels", fh.new, 'pct1', 'fh.new'),
						fac('stated', 'Stated locker share', statedNewAll, 'pct1', 'stated.new'),
						fac('follow', "Pilot follow-through (actual ÷ stated)", follow, 'pct1', 'follow')
					]
				],
				value: topDown,
				fact: 'topDown'
			},
			{
				id: 'throughput',
				label: 'Pilot throughput route',
				kind: 'bottom-up',
				terms: [
					[
						fac('banks', 'Planned locker banks', banksNew, 'int', 'banks.new'),
						fac('compartments', 'Compartments per bank', C, 'int', 'compartments'),
						fac('turns', 'Pilot pickups per compartment per week', turnsPilot, 'idx1', 'turns.pilotExact'),
						fac('weeks', 'Weeks a year', WEEKS, 'idx1', 'weeks')
					]
				],
				value: bottomUp,
				fact: 'bottomUp'
			}
		],
		bounds: [
			{ id: 'pilot-per-household', label: "The pilot's pickups per household, scaled to the new city, within a factor of two", lo: scaledPilot / 2, hi: scaledPilot * 2 },
			{ id: 'bank-capacity', label: 'The planned banks between two pickups per compartment a week and seven, one a day', lo: capacity(2), hi: capacity(7) }
		]
	};

	// ── facts
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const fhParcelsPilotKpi = pilotParcels;
	const wrongStated = fhParcelsNew * statedNewAll;
	const wrongAllParcels = topDown / fh.new;
	const wrongAllHouseholds = topDown / online.new;
	const wrongPerBank = bottomUp / C;
	const factor = (x: number) => Math.max(x / answer, answer / x);
	/** A count rounded to the nearest thousand, as it would be said aloud. */
	const thousands = (x: number) => (Math.round(x / 1000) * 1000).toLocaleString('en-US');
	const facts: Record<string, Fact> = {
		'households.pilot': F(hh.pilot, 'int'),
		'households.new': F(hh.new, 'int'),
		'households.change': F(hh.new / hh.pilot - 1, 'rel1'),
		'online.pilot': F(online.pilot, 'pct1'),
		'online.new': F(online.new, 'pct1'),
		'perHh.pilot': F(perHh.pilot, 'idx1'),
		'perHh.new': F(perHh.new, 'idx1'),
		'fh.pilot': F(fh.pilot, 'pct1'),
		'fh.new': F(fh.new, 'pct1'),
		'fhParcels.pilot': F(fhParcelsPilotKpi, 'int'),
		'fhParcels.new': F(fhParcelsNew, 'int'),
		'fhParcels.change': F(fhParcelsNew / fhParcelsPilotKpi - 1, 'rel1'),
		'stated.pilot': F(statedPilotAll, 'pct1'),
		'stated.new': F(statedNewAll, 'pct1'),
		'stated.changePp': F(100 * (statedNewAll - statedPilotAll), 'pp1'),
		'actual.pilot': F(actualPilot, 'pct1'),
		follow: F(follow, 'pct1'),
		'locker.shareNew': F(statedNewAll * follow, 'pct1'),
		'banks.pilot': F(banksPilot, 'int'),
		'banks.new': F(banksNew, 'int'),
		'banks.change': F(banksNew / banksPilot - 1, 'rel1'),
		compartments: F(C, 'int'),
		'turns.pilotExact': F(turnsPilot, 'idx1'),
		'turns.pilot': F(turnsPilot.toFixed(2), 'text'),
		'turns.q1': F(pickupsQ.q1 / compWeeksQ.q1, 'idx1'),
		'turns.q4': F(pickupsQ.q4 / compWeeksQ.q4, 'idx1'),
		weeks: F(WEEKS, 'idx1'),
		'pilot.pickups': F(pilotPickups, 'int'),
		topDown: F(topDown, 'int'),
		bottomUp: F(bottomUp, 'int'),
		answer: F(answer, 'int'),
		'answer.round': F(thousands(answer), 'text'),
		'bottomUp.round': F(thousands(bottomUp), 'text'),
		'wrong.statedRound': F(thousands(wrongStated), 'text'),
		'routes.ratio': F((Math.max(topDown, bottomUp) / Math.min(topDown, bottomUp)).toFixed(2), 'text'),
		'bound.pilotLo': F(scaledPilot / 2, 'int'),
		'bound.pilotHi': F(scaledPilot * 2, 'int'),
		'bound.scaledPilot': F(scaledPilot, 'int'),
		'bound.capLo': F(capacity(2), 'int'),
		'bound.capHi': F(capacity(7), 'int'),
		'answer.turns': F((answer / (banksNew * C * WEEKS)).toFixed(1), 'text'),
		'wrong.stated': F(wrongStated, 'int'),
		'rank.perBank': F(factor(wrongPerBank), 'idx1'),
		'rank.carrier': F(factor(wrongAllParcels), 'idx1'),
		'rank.stated': F(factor(wrongStated), 'idx1'),
		'rank.households': F(factor(wrongAllHouseholds), 'idx1'),
		'vol.pilotChange': F(fhPer100 / pilotBefore - 1, 'rel1'),
		'vol.compChange': F(compAfter / p.compBase - 1, 'rel1')
	};

	// ── signals
	const within = (a: number, b: number, tol: number) => Math.abs(a / b - 1) <= tol;
	const signals: Record<string, boolean> = {
		citiesAlike: within(online.new, online.pilot, 0.05) && within(perHh.new, perHh.pilot, 0.1) && within(fh.new, fh.pilot, 0.12) && within(statedNewAll, statedPilotAll, 0.12),
		statedAlike: HOMES.every((h) => within(p.statedNew[h], p.statedPilot[h], 0.12)),
		siteMixAlike: SITES.every((s) => Math.abs(sitesNew[s] / banksNew - sitesPilot[s] / banksPilot) <= 0.12),
		actualFarBelowStated: HOMES.every((h) => pickupsPilot[h] / parcelsPilot[h] <= 0.5 * p.statedPilot[h]) && follow <= 0.45,
		useHeldAfterOffer: (['q2', 'q3', 'q4'] as const).every((q) => pickupsQ[q] / compWeeksQ[q] > pickupsQ.q1 / compWeeksQ.q1),
		noExtraParcels: Math.abs(fhPer100 / pilotBefore - compAfter / p.compBase) <= 4 * Math.SQRT2 * sdVol * p.volGrowth
	};

	// ── checks
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number, tol = 1e-9) => checks.push({ name, ok: Math.abs(a - b) <= tol, detail: `${a} vs ${b}` });
	eq('pilot table households = pilot households', pilotCut.total!.values.households as number, hh.pilot);
	eq('quarters pickups = pilot pickups', quartersCut.total!.values.pickups as number, pilotPickups);
	eq('quarters compartment-weeks = banks × compartments × weeks', quartersCut.total!.values.compWeeks as number, banksPilot * C * WEEKS, 1e-6);
	eq('volume cut (pilot year) = pilot parcels per hundred households', volumeCut.rows[0].values.after as number, (100 * (pilotCut.total!.values.parcels as number)) / hh.pilot);
	eq('city table stated (pilot) = pilot table stated', cityCut.rows[0].values.stated as number, pilotCut.total!.values.stated as number, 1e-12);
	eq('sites total = planned banks', sitesCut.total!.values.banksNew as number, banksNew);
	checks.push({ name: 'routes agree within ×1.25 (so either earns full credit)', ok: factor(bottomUp) <= 1.25, detail: factor(bottomUp).toFixed(3) });
	checks.push({ name: 'stated-intent estimate is more than ×2 the answer', ok: factor(wrongStated) > 2.1, detail: factor(wrongStated).toFixed(2) });

	// ── numeric question: the estimate from displayed figures
	const city = (d: Displayed, col: string) => d.cell('city', 'new', col);
	const followShown = (d: Displayed) => d.cell('pilot', 'total', 'actual') / d.cell('pilot', 'total', 'stated');
	const td = (d: Displayed) => city(d, 'households') * city(d, 'online') * city(d, 'perHh') * city(d, 'fh') * city(d, 'stated');
	const methods: ModelBuild['methods'] = {
		q2: {
			fromDisplay: (d) => td(d) * followShown(d),
			wrong: {
				'bottom-up': (d) => banksNew * C * d.cell('quarters', 'total', 'turns') * WEEKS,
				stated: (d) => td(d),
				'all-parcels': (d) => (td(d) * followShown(d)) / city(d, 'fh'),
				'per-day': (d) => (td(d) * followShown(d)) / DAYS
			}
		}
	};

	const report = [
		`top-down ${Math.round(topDown)}, bottom-up ${Math.round(bottomUp)} (×${factor(bottomUp).toFixed(3)}); stated ${(100 * statedNewAll).toFixed(1)}%, follow ${(100 * follow).toFixed(1)}%`,
		`pilot: ${pilotPickups} pickups, ${banksPilot} banks, turns a week ${turnsPilot.toFixed(3)} (q1 ${(pickupsQ.q1 / compWeeksQ.q1).toFixed(3)}, q4 ${(pickupsQ.q4 / compWeeksQ.q4).toFixed(3)}); new banks ${banksNew}`,
		`answer as turns a week on planned banks ${(answer / (banksNew * C * WEEKS)).toFixed(3)}; scaled pilot ${Math.round(scaledPilot)} (answer ×${(answer / scaledPilot).toFixed(3)})`
	];

	return {
		cuts: { city: cityCut, survey: surveyCut, pilot: pilotCut, quarters: quartersCut, volume: volumeCut, sites: sitesCut },
		facts,
		signals,
		methods,
		checks,
		report,
		sizing
	};
}

const model: CaseModel = { build };
export default model;
