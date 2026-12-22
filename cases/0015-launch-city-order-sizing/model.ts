// Case 0015: size weekly food orders in a launch city a year after launch (SIZ, ride-food).
//
// The model builds two cities from one set of behaviours:
//   pilot city   launched a year ago. Before launch a survey asked adults with a smartphone
//                whether they would order at least monthly; a year in, about half as many do.
//                Its restaurants joined at rates that depend on type, and its partner
//                restaurants' orders add up exactly to the pilot's weekly orders.
//   launch city  younger (so more say yes in the survey), a few more quick-service restaurants.
// Two routes then size the launch city's weekly orders a year after launch:
//   top-down   adults × smartphone share × survey intent × (pilot did ÷ pilot said)
//              × orders a month per monthly customer × twelve ÷ fifty-two
//   bottom-up  Σ over restaurant types: restaurants × pilot join rate × pilot orders a week per
//              partner × density (launch adults per restaurant ÷ pilot adults per restaurant)
// The answer is their geometric mean (to three significant figures). Decoys: a slow ramp (the
// pilot levelled off well inside its first year) and a richer city (incomes and spend match).

import {
	round,
	uniform,
	z,
	type CaseModel,
	type Displayed,
	type Fact,
	type ModelBuild,
	type ModelCheck,
	type Row,
	type SizingFactor,
	type TableData,
	type TilesData,
	type TrendData
} from '../../src/lib/case-kit/index.ts';

const BANDS = ['young', 'middle', 'older'] as const;
const TYPES = ['quick', 'casual', 'cafe', 'fine'] as const;
type Band = (typeof BANDS)[number];
type RType = (typeof TYPES)[number];
const BAND_LABEL: Record<Band, string> = { young: 'Aged 18 to 34', middle: 'Aged 35 to 54', older: 'Aged 55 and over' };
const TYPE_LABEL: Record<RType, string> = { quick: 'Quick service', casual: 'Casual dining', cafe: 'Cafés and bakeries', fine: 'Fine dining' };
const WEEKS_PER_MONTH = 52 / 12;

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const norm = <K extends string>(o: Record<K, number>): Record<K, number> => {
		const s = Object.values<number>(o).reduce((a, b) => a + b, 0);
		return Object.fromEntries(Object.entries<number>(o).map(([k, v]) => [k, v / s])) as Record<K, number>;
	};
	const intentP = { young: j('int.y', 0.58, 0.02), middle: j('int.m', 0.4, 0.02), older: j('int.o', 0.2, 0.015) };
	const lift = j('int.lift', 0.04, 0.02); // launch-city adults say yes a little more often, band for band
	return {
		adultsP: Math.round(j('adultsP', 482_000, 20_000)),
		adultsL: Math.round(j('adultsL', 618_000, 25_000)),
		phoneP: j('phoneP', 0.87, 0.012),
		phoneL: j('phoneL', 0.89, 0.012),
		ageP: norm({ young: j('ageP.y', 0.32, 0.012), middle: j('ageP.m', 0.4, 0.012), older: j('ageP.o', 0.28, 0.012) }),
		ageL: norm({ young: j('ageL.y', 0.42, 0.012), middle: j('ageL.m', 0.38, 0.012), older: j('ageL.o', 0.2, 0.012) }),
		intentP,
		intentL: { young: intentP.young * (1 + lift), middle: intentP.middle * (1 + lift), older: intentP.older * (1 + lift) },
		/** Pilot: share who actually order monthly a year in, as a share of those who said yes. */
		ratio: { young: j('ratio.y', 0.46, 0.015), middle: j('ratio.m', 0.5, 0.015), older: j('ratio.o', 0.54, 0.015) },
		/** Orders a month per monthly customer, pilot, a year in. */
		freq: { young: j('freq.y', 3.9, 0.12), middle: j('freq.m', 3.4, 0.12), older: j('freq.o', 2.8, 0.12) },
		adultsPerRestP: j('aprP', 205, 6),
		adultsPerRestL: j('aprL', 205, 11),
		mixP: norm({ quick: j('mixP.q', 0.36, 0.012), casual: j('mixP.c', 0.32, 0.012), cafe: j('mixP.f', 0.18, 0.01), fine: j('mixP.d', 0.14, 0.01) }),
		mixL: norm({ quick: j('mixL.q', 0.41, 0.012), casual: j('mixL.c', 0.3, 0.012), cafe: j('mixL.f', 0.18, 0.01), fine: j('mixL.d', 0.11, 0.01) }),
		join: { quick: j('join.q', 0.42, 0.015), casual: j('join.c', 0.3, 0.015), cafe: j('join.f', 0.2, 0.012), fine: j('join.d', 0.06, 0.008) },
		/** Relative orders per partner restaurant, by type. */
		weight: { quick: j('w.q', 1.45, 0.05), casual: 1, cafe: j('w.f', 0.6, 0.04), fine: j('w.d', 0.5, 0.04) },
		tau: j('tau', 2.3, 0.2),
		incomeL: j('incomeL', 100, 2.5),
		ageMedian: { P: j('medP', 37.8, 0.6), L: j('medL', 34.1, 0.6) },
		spend: { P: j('spendP', 212, 8), L: 0 }, // L set below from P
		bill: { P: j('billP', 24.5, 0.8), L: 0 },
		weekly: { P: j('weeklyP', 0.31, 0.01), L: 0 }
	};
}

function build(seed: number): ModelBuild {
	const p = params(seed);
	const k = 1 / WEEKS_PER_MONTH;

	// ── pilot city behaviour, by age band
	const saidP = BANDS.reduce((a, b) => a + p.ageP[b] * p.intentP[b], 0);
	const saidL = BANDS.reduce((a, b) => a + p.ageL[b] * p.intentL[b], 0);
	const didBand = (b: Band) => p.intentP[b] * p.ratio[b];
	const didP = BANDS.reduce((a, b) => a + p.ageP[b] * didBand(b), 0);
	const ordersPerPhoneAdult = BANDS.reduce((a, b) => a + p.ageP[b] * didBand(b) * p.freq[b], 0); // a month
	const freqAll = ordersPerPhoneAdult / didP;
	const weeklyP = p.adultsP * p.phoneP * ordersPerPhoneAdult * k; // pilot weekly orders a year in

	// ── restaurants
	const restP = Math.round(p.adultsP / p.adultsPerRestP);
	const restL = Math.round(p.adultsL / p.adultsPerRestL);
	const split = (total: number, mix: Record<RType, number>) => {
		const out = {} as Record<RType, number>;
		let left = total;
		TYPES.forEach((t, i) => {
			out[t] = i === TYPES.length - 1 ? left : Math.round(total * mix[t]);
			left -= out[t];
		});
		return out;
	};
	const rP = split(restP, p.mixP);
	const rL = split(restL, p.mixL);
	const joined = Object.fromEntries(TYPES.map((t) => [t, Math.round(rP[t] * p.join[t])])) as Record<RType, number>;
	const joinedTotal = TYPES.reduce((a, t) => a + joined[t], 0);
	const wSum = TYPES.reduce((a, t) => a + joined[t] * p.weight[t], 0);
	const opw = Object.fromEntries(TYPES.map((t) => [t, (weeklyP * p.weight[t]) / wSum])) as Record<RType, number>;
	const joinRate = (t: RType) => joined[t] / rP[t];
	const density = p.adultsL / restL / (p.adultsP / restP);

	// ── the two routes (exact model values)
	const ratioAll = didP / saidP;
	const topDown = p.adultsL * p.phoneL * saidL * ratioAll * freqAll * k;
	const buTerm = (t: RType) => rL[t] * joinRate(t) * opw[t] * density;
	const bottomUp = TYPES.reduce((a, t) => a + buTerm(t), 0);
	const geo = Math.sqrt(topDown * bottomUp);
	const rounded = Number(geo.toPrecision(3));
	const answer = rounded >= Math.min(topDown, bottomUp) && rounded <= Math.max(topDown, bottomUp) ? rounded : geo;

	// ── sanity bounds
	const shareLo = 0.15;
	const shareHi = 0.25;
	const industryLo = p.adultsL * shareLo * freqAll * k;
	const industryHi = p.adultsL * shareHi * freqAll * k;
	const pilotPerAdult = weeklyP / p.adultsP;
	const pilotLo = 0.75 * pilotPerAdult * p.adultsL;
	const pilotHi = (4 / 3) * pilotPerAdult * p.adultsL;

	// ── slips (factor by which each inflates the estimate)
	const allRestaurants = TYPES.reduce((a, t) => a + rL[t] * opw[t] * density, 0);
	const slip = {
		weekly: WEEKS_PER_MONTH,
		allRestaurants: allRestaurants / bottomUp,
		faceValue: 1 / ratioAll,
		noPhones: 1 / p.phoneL
	};

	// ── spend tiles (launch city within a few percent of the pilot)
	const spendL = p.spend.P * (1 + uniform(seed, 'spendL', -0.025, 0.025));
	const billL = p.bill.P * (1 + uniform(seed, 'billL', -0.025, 0.025));
	const weeklyL = p.weekly.P * (1 + uniform(seed, 'weeklyL', -0.03, 0.03));

	// ── cuts
	const censusCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'adults', label: 'Adults (18 and over)', format: 'int', before: p.adultsP, after: p.adultsL },
			{ id: 'phone', label: 'Adults with a smartphone', format: 'pct1', before: p.phoneP, after: p.phoneL },
			{ id: 'income', label: 'Median household income, index (pilot city = 100)', format: 'idx1', before: 100, after: p.incomeL },
			{ id: 'age', label: 'Median adult age, years', format: 'idx1', before: p.ageMedian.P, after: p.ageMedian.L }
		]
	};
	const spendCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'spend', label: 'Household spend on eating out, a month', format: 'usd0', before: p.spend.P, after: spendL },
			{ id: 'bill', label: 'Average restaurant bill per person', format: 'usd0', before: p.bill.P, after: billL },
			{ id: 'weekly', label: 'Households eating out every week', format: 'pct1', before: p.weekly.P, after: weeklyL }
		]
	};
	const bandRow = (b: Band | 'all'): Row => ({
		id: b,
		label: b === 'all' ? 'All adults with a smartphone' : BAND_LABEL[b],
		values: {
			shareP: b === 'all' ? null : p.ageP[b],
			shareL: b === 'all' ? null : p.ageL[b],
			saidP: b === 'all' ? saidP : p.intentP[b],
			saidL: b === 'all' ? saidL : p.intentL[b]
		}
	});
	const surveyCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'shareP', label: 'Pilot city', group: 'Share of adults', format: 'pct1', share: true },
			{ id: 'shareL', label: 'Launch city', group: 'Share of adults', format: 'pct1', share: true },
			{ id: 'saidP', label: 'Pilot city', group: 'Say they would order at least monthly', format: 'pct1' },
			{ id: 'saidL', label: 'Launch city', group: 'Say they would order at least monthly', format: 'pct1' }
		],
		rows: BANDS.map((b) => bandRow(b)),
		total: bandRow('all')
	};
	const pilotRow = (b: Band | 'all'): Row => ({
		id: b,
		label: b === 'all' ? 'All adults with a smartphone' : BAND_LABEL[b],
		values: {
			said: b === 'all' ? saidP : p.intentP[b],
			did: b === 'all' ? didP : didBand(b),
			freq: b === 'all' ? freqAll : p.freq[b]
		}
	});
	const pilotCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'said', label: 'Before launch', group: 'Said they would order at least monthly', format: 'pct1' },
			{ id: 'did', label: 'A year in', group: 'Ordered at least monthly', format: 'pct1' },
			{ id: 'freq', label: 'A year in', group: 'Orders a month per monthly customer', format: 'idx1' }
		],
		rows: BANDS.map((b) => pilotRow(b)),
		total: pilotRow('all')
	};
	const restRow = (t: RType | 'all'): Row => {
		const all = t === 'all';
		const rp = all ? restP : rP[t];
		const jn = all ? joinedTotal : joined[t];
		return {
			id: t,
			label: all ? 'All restaurants' : TYPE_LABEL[t],
			values: { restP: rp, joined: jn, joinRate: jn / rp, opw: all ? weeklyP / joinedTotal : opw[t], restL: all ? restL : rL[t] }
		};
	};
	const restaurantsCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'restP', label: 'Restaurants', group: 'Pilot city', format: 'int' },
			{ id: 'joined', label: 'On Hustlebee a year in', group: 'Pilot city', format: 'int' },
			{ id: 'joinRate', label: 'Share on Hustlebee', group: 'Pilot city', format: 'pct1', rate: { num: 'joined', den: 'restP' } },
			{ id: 'opw', label: 'Orders a week per partner restaurant', group: 'Pilot city', format: 'idx1' },
			{ id: 'restL', label: 'Restaurants', group: 'Launch city', format: 'int' }
		],
		rows: TYPES.map((t) => restRow(t)),
		total: restRow('all')
	};
	const g = (m: number) => 1 - Math.exp(-m / p.tau);
	const months = Array.from({ length: 12 }, (_, i) => i + 1);
	const rampPts = months.map((m) => ({
		x: `Month ${m}`,
		period: 'before' as const,
		value: Math.round(m === 12 ? weeklyP : weeklyP * (g(m) / g(12)) * (1 + 0.008 * z(seed, `ramp|${m}`)))
	}));
	const rampCut: TrendData = {
		view: 'trend',
		format: 'int',
		series: [{ id: 'orders', label: 'Pilot city: average weekly orders in the month', points: rampPts }]
	};

	// ── facts
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const facts: Record<string, Fact> = {
		'adults.pilot': F(p.adultsP, 'int'),
		'adults.launch': F(p.adultsL, 'int'),
		'adults.change': F(p.adultsL / p.adultsP - 1, 'rel1'),
		'phone.pilot': F(p.phoneP, 'pct1'),
		'phone.launch': F(p.phoneL, 'pct1'),
		'phone.changePp': F((p.phoneL - p.phoneP) * 100, 'pp1'),
		'rest.pilot': F(restP, 'int'),
		'rest.launch': F(restL, 'int'),
		'rest.change': F(restL / restP - 1, 'rel1'),
		'said.pilot': F(saidP, 'pct1'),
		'said.launch': F(saidL, 'pct1'),
		'did.pilot': F(didP, 'pct1'),
		'ratio.all': F(ratioAll, 'pct1'),
		'freq.all': F(freqAll, 'idx1'),
		'pilot.weekly': F(weeklyP, 'int'),
		'pilot.joinRate': F(joinedTotal / restP, 'pct1'),
		'pilot.opw': F(weeklyP / joinedTotal, 'idx1'),
		'density': F(density, 'idx1'),
		'density.rel': F(density - 1, 'rel1'),
		'mature.sharePct': F(100 * saidL * ratioAll, 'idx1'),
		'mature.share': F(saidL * ratioAll, 'pct1'),
		'size.topDown': F(topDown, 'int'),
		'size.bottomUp': F(bottomUp, 'int'),
		'size.answer': F(answer, 'int'),
		'size.ratio': F(Math.max(topDown, bottomUp) / Math.min(topDown, bottomUp), 'idx1'),
		'size.faceValue': F(topDown * slip.faceValue, 'int'),
		'size.allRestaurants': F(allRestaurants, 'int'),
		'size.perAdultWeek': F(answer / p.adultsL, 'pct1'),
		'bound.shareLo': F(shareLo, 'pct1'),
		'bound.shareHi': F(shareHi, 'pct1'),
		'bound.industryLo': F(industryLo, 'int'),
		'bound.industryHi': F(industryHi, 'int'),
		'bound.pilotLo': F(pilotLo, 'int'),
		'bound.pilotHi': F(pilotHi, 'int'),
		'pilot.perAdultScaled': F(pilotPerAdult * p.adultsL, 'int'),
		'slip.weekly': F(slip.weekly, 'idx1'),
		'slip.allRestaurants': F(slip.allRestaurants, 'idx1'),
		'slip.allRestaurantsFlat': F(restP / joinedTotal, 'idx1'),
		'slip.faceValue': F(slip.faceValue, 'idx1'),
		'slip.noPhones': F(slip.noPhones, 'idx1'),
		'ramp.month6': F(rampPts[5].value / weeklyP, 'pct1'),
		'ramp.month9': F(rampPts[8].value / weeklyP, 'pct1'),
		'income.launch': F(p.incomeL, 'idx1')
	};

	// ── sizing export
	const SF = (id: string, label: string, value: number, format: Fact['format'], fact?: string): SizingFactor => ({ id, label, value, format, ...(fact ? { fact } : {}) });
	const sizing: ModelBuild['sizing'] = {
		answer: 'size.answer',
		maxDisagreement: 1.5,
		routes: [
			{
				id: 'population',
				label: 'Adults who will order, times how often',
				kind: 'top-down',
				fact: 'size.topDown',
				value: topDown,
				terms: [
					[
						SF('adults', 'Adults in the launch city', p.adultsL, 'int', 'adults.launch'),
						SF('phone', 'Share with a smartphone', p.phoneL, 'pct1', 'phone.launch'),
						SF('said', 'Say they would order monthly (launch survey)', saidL, 'pct1', 'said.launch'),
						SF('ratio', 'Pilot: ordered ÷ said', ratioAll, 'pct1', 'ratio.all'),
						SF('freq', 'Orders a month per monthly customer (pilot)', freqAll, 'idx1', 'freq.all'),
						SF('weeks', 'Months per week (twelve ÷ fifty-two)', k, 'idx1')
					]
				]
			},
			{
				id: 'restaurants',
				label: 'Restaurants that will join, times orders each',
				kind: 'bottom-up',
				fact: 'size.bottomUp',
				value: bottomUp,
				terms: TYPES.map((t) => [
					SF(`${t}.count`, `${TYPE_LABEL[t]} in the launch city`, rL[t], 'int'),
					SF(`${t}.join`, `${TYPE_LABEL[t]}: pilot share on Hustlebee`, joinRate(t), 'pct1'),
					SF(`${t}.opw`, `${TYPE_LABEL[t]}: pilot orders a week per partner`, opw[t], 'idx1'),
					SF(`${t}.density`, 'Adults per restaurant, launch ÷ pilot', density, 'idx1', 'density')
				])
			}
		],
		bounds: [
			{ id: 'industry', label: 'Fifteen to twenty-five percent of adults ordering monthly, at the pilot frequency', lo: industryLo, hi: industryHi },
			{ id: 'pilot-per-adult', label: "The pilot's orders per adult, from three quarters to four thirds of it", lo: pilotLo, hi: pilotHi }
		]
	};

	// ── signals
	const rel = (a: number, b: number) => Math.abs(a / b - 1);
	const signals: Record<string, boolean> = {
		incomeSimilar: rel(p.incomeL, 100) <= 0.04,
		spendSimilar: rel(spendL, p.spend.P) <= 0.04 && rel(billL, p.bill.P) <= 0.04 && rel(weeklyL, p.weekly.P) <= 0.05,
		launchIntentHigh: saidL > shareHi + 0.1,
		intentOverstates: BANDS.every((b) => p.ratio[b] <= 0.6) && ratioAll <= 0.6,
		joinMinority: joinedTotal / restP <= 0.4 && joinRate('fine') <= 0.1,
		plateau: rampPts.slice(8).every((q) => rel(q.value, weeklyP) <= 0.05) && rampPts[5].value >= 0.88 * weeklyP,
		youngerLaunch: p.ageL.young > p.ageP.young + 0.05
	};

	// ── checks
	const checks: ModelCheck[] = [];
	const eq = (name: string, a: number, b: number, tol = 1e-9) => checks.push({ name, ok: Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), detail: `${a} vs ${b}` });
	eq('pilot partner orders sum to the pilot weekly orders', TYPES.reduce((a, t) => a + joined[t] * opw[t], 0), weeklyP);
	eq('pilot table: did = Σ share × did by band', BANDS.reduce((a, b) => a + p.ageP[b] * didBand(b), 0), didP);
	eq('restaurant split sums (pilot)', TYPES.reduce((a, t) => a + rP[t], 0), restP);
	eq('restaurant split sums (launch)', TYPES.reduce((a, t) => a + rL[t], 0), restL);
	// The launch survey's higher intent has two parts: a younger city, and each band saying yes more often.
	const saidLAtPilotIntent = BANDS.reduce((a, b) => a + p.ageL[b] * p.intentP[b], 0);
	checks.push({
		name: 'launch intent is higher both because the city is younger and because each band says yes more often (the age part ≥ 1 pp, the other ≥ 0.5 pp)',
		ok: saidLAtPilotIntent - saidP >= 0.01 && saidL - saidLAtPilotIntent >= 0.005 && BANDS.every((b) => p.intentL[b] > p.intentP[b]),
		detail: `${(100 * (saidLAtPilotIntent - saidP)).toFixed(1)} + ${(100 * (saidL - saidLAtPilotIntent)).toFixed(1)} pp`
	});
	checks.push({ name: 'counting every restaurant inflates less than one over the join rate (the types that join least sell least)', ok: restP / joinedTotal >= slip.allRestaurants + 0.2, detail: `${(restP / joinedTotal).toFixed(2)} vs ${slip.allRestaurants.toFixed(2)}` });
	eq('ramp ends at the pilot weekly orders', rampPts[11].value, Math.round(weeklyP), 0.5);
	const ratio = Math.max(topDown, bottomUp) / Math.min(topDown, bottomUp);
	checks.push({ name: 'routes agree within ×1.25 (tighter than the ×1.5 rule, so either route earns full credit)', ok: ratio <= 1.25, detail: ratio.toFixed(3) });
	checks.push({
		name: 'ranking slips are ordered with clear gaps',
		ok: slip.weekly >= 1.1 * slip.allRestaurants && slip.allRestaurants >= 1.1 * slip.faceValue && slip.faceValue >= 1.1 * slip.noPhones,
		detail: `${slip.weekly.toFixed(2)} / ${slip.allRestaurants.toFixed(2)} / ${slip.faceValue.toFixed(2)} / ${slip.noPhones.toFixed(2)}`
	});

	// ── numeric questions from displayed figures
	const shown = { adultsL: round(p.adultsL, 'int'), adultsP: round(p.adultsP, 'int'), phoneL: round(p.phoneL, 'pct1') };
	const tdFrom = (d: Displayed, scaled = true) =>
		shown.adultsL *
		shown.phoneL *
		d.cell('survey', 'all', 'saidL') *
		(scaled ? d.cell('pilot', 'all', 'did') / d.cell('pilot', 'all', 'said') : 1) *
		d.cell('pilot', 'all', 'freq') *
		k;
	const densityFrom = (d: Displayed) => shown.adultsL / d.cell('restaurants', 'all', 'restL') / (shown.adultsP / d.cell('restaurants', 'all', 'restP'));
	const buFrom = (d: Displayed, join = true) =>
		TYPES.reduce((a, t) => a + d.cell('restaurants', t, 'restL') * (join ? d.cell('restaurants', t, 'joinRate') : 1) * d.cell('restaurants', t, 'opw'), 0) * densityFrom(d);
	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: (d) => (100 * d.cell('survey', 'all', 'saidL') * d.cell('pilot', 'all', 'did')) / d.cell('pilot', 'all', 'said'),
			wrong: {
				'face-value': (d) => 100 * d.cell('survey', 'all', 'saidL'),
				'pilot-as-is': (d) => 100 * d.cell('pilot', 'all', 'did'),
				'subtract-gap': (d) => 100 * (d.cell('survey', 'all', 'saidL') - (d.cell('pilot', 'all', 'said') - d.cell('pilot', 'all', 'did')))
			}
		},
		q2: {
			fromDisplay: (d) => Math.sqrt(tdFrom(d) * buFrom(d)),
			wrong: {
				'face-value': (d) => tdFrom(d, false),
				'all-restaurants': (d) => buFrom(d, false),
				monthly: (d) => tdFrom(d) * WEEKS_PER_MONTH
			}
		}
	};

	const report = [
		`top-down ${Math.round(topDown)}, bottom-up ${Math.round(bottomUp)} (×${ratio.toFixed(3)}), answer ${answer}; bounds industry ${Math.round(industryLo)}–${Math.round(industryHi)}, pilot ${Math.round(pilotLo)}–${Math.round(pilotHi)}`,
		`said ${(100 * saidP).toFixed(1)}% pilot / ${(100 * saidL).toFixed(1)}% launch; did ${(100 * didP).toFixed(1)}%; ratio ${(100 * ratioAll).toFixed(1)}%; freq ${freqAll.toFixed(2)}; pilot weekly ${Math.round(weeklyP)}`,
		`slips ${slip.weekly.toFixed(2)} / ${slip.allRestaurants.toFixed(2)} / ${slip.faceValue.toFixed(2)} / ${slip.noPhones.toFixed(2)}; density ${density.toFixed(3)}; month 6 ${(rampPts[5].value / weeklyP).toFixed(3)}`
	];

	return {
		cuts: { census: censusCut, spend: spendCut, survey: surveyCut, pilot: pilotCut, restaurants: restaurantsCut, ramp: rampCut },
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
