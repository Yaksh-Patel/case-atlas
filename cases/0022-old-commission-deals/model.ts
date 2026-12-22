// Case 0022: ending old restaurant commission deals (PRC, ride-food).
//
// Story: restaurants that joined early pay a low commission under old deals. A trial in one large
// region split its old deals at random: half moved to an in-between rate, half to the standard rate.
// Orders are counted by restaurant type (independent or chain, in areas where Hustlebee carries much
// or little of the local delivery trade).
//   at risk     chains where Hustlebee is weak lose many of their orders even at the in-between rate:
//               most of their delivery trade comes through other apps, so leaving costs them little.
//   recapture   some lost orders move to a standard-rate restaurant on Hustlebee, where there are
//               similar restaurants nearby. Those orders earn the full commission.
//   decoys      one average response for all (the trial had few weak-area chains; the old deals still
//               running have many), fragile independents, weaker demand, worse service.
// The simulator's price is the commission on an order. For each type, the share of orders lost at x
// points above the old rate is c·x^n, the one such curve through zero and the type's two trial
// results. For the three types worth moving, losses grow faster than the rate, so earnings peak
// between the two trial rates; weak-area chains earn less at every higher rate.

import {
	comboStates,
	display,
	draw,
	FLAT_K,
	isFlat,
	pricingOutcome,
	round,
	uniform,
	z,
	type BarsData,
	type CaseModel,
	type Fact,
	type ModelBuild,
	type ModelCheck,
	type PolicyExport,
	type PolicyOutcome,
	type Row,
	type TableData,
	type TilesData,
	type TrendData
} from '../../src/lib/case-kit/index.ts';

const TYPES = ['indStrong', 'indWeak', 'chainStrong', 'chainWeak'] as const;
type Type = (typeof TYPES)[number];
type ByType = Record<Type, number>;
const LABEL: Record<Type, string> = {
	indStrong: 'Independents, strong areas',
	indWeak: 'Independents, weak areas',
	chainStrong: 'Chains, strong areas',
	chainWeak: 'Chains, weak areas'
};
const isChain = (t: Type) => t === 'chainStrong' || t === 'chainWeak';

const OLD = 180; // commission rates in tenths of a percent, so every stop is exact
const MID = 220;
const STANDARD = 250;
const STOPS = Array.from({ length: 21 }, (_, i) => OLD + 5 * i); // 18.0% to 28.0%
const ARMS = ['mid', 'std'] as const;
type Arm = (typeof ARMS)[number];
const TOGGLES = ['keepWeakChains', 'keepIndependents'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep'];
const VISIT_SD = 0.3;
const TIME_SD = 0.15;

const byType = (f: (t: Type) => number) => Object.fromEntries(TYPES.map((t) => [t, f(t)])) as ByType;
const sum = (x: ByType, f: (t: Type) => boolean = () => true) => TYPES.filter(f).reduce((a, t) => a + x[t], 0);

function params(seed: number) {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const trial = j('trial', 300_000, 8_000);
	const book = j('book', 620_000, 20_000);
	const mix = (key: string, w: ByType) => {
		const raw = byType((t) => j(`${key}.${t}`, w[t], 0.008));
		return byType((t) => raw[t] / sum(raw));
	};
	return {
		/** Orders a month at old-deal restaurants: in the trial region in June, and in the regions still on old deals today. */
		trial,
		book,
		trialMix: mix('trialMix', { indStrong: 0.4, indWeak: 0.22, chainStrong: 0.28, chainWeak: 0.1 }),
		bookMix: mix('bookMix', { indStrong: 0.28, indWeak: 0.18, chainStrong: 0.27, chainWeak: 0.27 }),
		/** Orders in the trial region at restaurants already on the standard rate. */
		standard: Math.round(j('standard', 480_000, 12_000)),
		perRestaurant: { indStrong: j('per.is', 390, 15), indWeak: j('per.iw', 310, 15), chainStrong: j('per.cs', 680, 20), chainWeak: j('per.cw', 560, 20) } as ByType,
		/** Share of orders lost on moving from the old rate to the in-between and the standard one. */
		loss: {
			mid: { indStrong: j('m.is', 0.045, 0.004), indWeak: j('m.iw', 0.07, 0.005), chainStrong: j('m.cs', 0.09, 0.006), chainWeak: j('m.cw', 0.46, 0.012) },
			std: { indStrong: j('s.is', 0.275, 0.008), indWeak: j('s.iw', 0.32, 0.008), chainStrong: j('s.cs', 0.365, 0.008), chainWeak: j('s.cw', 0.74, 0.015) }
		} as Record<Arm, ByType>,
		/** Share of the lost orders that move to a standard-rate restaurant on Hustlebee. */
		moved: { indStrong: j('mv.is', 0.38, 0.02), indWeak: j('mv.iw', 0.2, 0.02), chainStrong: j('mv.cs', 0.28, 0.02), chainWeak: j('mv.cw', 0.08, 0.01) } as ByType,
		similar: byType((t) => Math.round({ indStrong: j('sim.is', 15, 1.4), indWeak: j('sim.iw', 7, 1.4), chainStrong: j('sim.cs', 11, 1.4), chainWeak: j('sim.cw', 3, 0.9) }[t])),
		/** Average order, whole dollars; cost of serving a hundred orders, whole dollars. */
		basket: Math.round(j('basket', 30, 1.4)),
		servePer100: Math.round(j('serve', 190, 6)),
		service: { time: j('time', 33, 1), late: 0.108, accept: 0.742 }
	};
}

function build(seed: number): ModelBuild {
	const p = params(seed);

	// ── the trial: June (old rate) against September (each half on its new rate)
	const june = byType((t) => Math.round(p.trial * p.trialMix[t]));
	const armRestaurants = byType((t) => Math.round(june[t] / p.perRestaurant[t] / 2));
	const midBefore = byType((t) => draw(seed, `arm|${t}`, june[t], 0.5));
	const armBefore: Record<Arm, ByType> = { mid: midBefore, std: byType((t) => june[t] - midBefore[t]) };
	const armKept = (a: Arm) => byType((t) => draw(seed, `kept|${a}|${t}`, armBefore[a][t], 1 - p.loss[a][t]));
	const armAfter: Record<Arm, ByType> = { mid: armKept('mid'), std: armKept('std') };
	const before = june;
	const after = byType((t) => armAfter.mid[t] + armAfter.std[t]);
	const lost = byType((t) => before[t] - after[t]);
	const moved = byType((t) => draw(seed, `moved|${t}`, lost[t], p.moved[t]));
	const stdBefore = p.standard;
	const stdAfter = stdBefore + sum(moved) + Math.round(0.0006 * stdBefore * z(seed, 'standardDrift'));
	const regionBefore = sum(before) + stdBefore;
	const regionAfter = sum(after) + stdAfter;
	const trialRestaurants = byType((t) => 2 * armRestaurants[t]);

	// ── the old deals still running (the other regions), and the measured response the simulator uses
	const book = byType((t) => Math.round(p.book * p.bookMix[t]));
	const bookRestaurants = byType((t) => Math.round(book[t] / p.perRestaurant[t]));
	const measured = (a: Arm) => byType((t) => 1 - armAfter[a][t] / armBefore[a][t]);
	const midLoss = measured('mid');
	const stdLoss = measured('std');
	const bend = byType((t) => Math.log(stdLoss[t] / midLoss[t]) / Math.log((STANDARD - OLD) / (MID - OLD)));
	const lossAt = (t: Type, rate: number) => Math.min(1, stdLoss[t] * ((rate - OLD) / (STANDARD - OLD)) ** bend[t]);
	const fee = (rate: number) => (rate * p.basket) / 1000;
	const unitCost = p.servePer100 / 100;
	const mOld = fee(OLD) - unitCost;
	const mMid = fee(MID) - unitCost;
	const mStd = fee(STANDARD) - unitCost;
	const measuredMoved = byType((t) => moved[t] / lost[t]);

	const outcome = (rate: number, on: Record<string, boolean>): PolicyOutcome => {
		const stays = (t: Type) => (on.keepWeakChains && t === 'chainWeak') || (on.keepIndependents && !isChain(t));
		let volume = 0;
		let displaced = 0;
		let switched = 0;
		let kept = 0;
		for (const t of TYPES) {
			if (stays(t)) {
				kept += book[t];
				continue;
			}
			const l = lossAt(t, rate);
			const v = Math.round(book[t] * (1 - l));
			volume += v;
			displaced += Math.round(v * measuredMoved[t]);
			switched += Math.round((book[t] - v) * measuredMoved[t]);
		}
		const components = {
			newRate: { units: volume, money: fee(rate) * volume },
			oldRate: { units: kept, money: fee(OLD) * kept },
			switched: { units: switched, money: mStd * switched },
			serve: { units: volume + kept, money: -unitCost * (volume + kept) }
		};
		return pricingOutcome({ price: fee(rate), unitCost, volume, fixed: 0, displaced, extra: volume - displaced, other: mOld * kept + mStd * switched }, components);
	};
	const policy: PolicyExport = {
		stops: STOPS.map((s) => s / 1000),
		stopFormat: 'pct1',
		moneyFormat: 'usdc',
		toggles: TOGGLES,
		outcomes: [0, 1, 2, 3].map((c) => STOPS.map((s) => outcome(s, comboStates(TOGGLES, c)))),
		population: 0,
		current: { stop: 0, toggles: { keepWeakChains: false, keepIndependents: false } }
	};
	const std = STOPS.indexOf(STANDARD);
	const mid = STOPS.indexOf(MID);
	const net = (c: number, s: number) => policy.outcomes[c][s].net;
	const today = net(0, 0);
	const bestStop = (c: number) => policy.outcomes[c].reduce((b, o, i) => (o.net > policy.outcomes[c][b].net ? i : b), 0);
	const bestCombo = [0, 1, 2, 3].reduce((b, c) => (net(c, bestStop(c)) > net(b, bestStop(b)) ? c : b), 0);
	const best = net(bestCombo, bestStop(bestCombo));
	const bestRate = STOPS[bestStop(bestCombo)];
	/** What moving one type to a rate is worth a month. */
	const gainAt = (rate: number) =>
		byType((t) => {
			const v = Math.round(book[t] * (1 - lossAt(t, rate)));
			return (fee(rate) - unitCost) * v + mStd * Math.round((book[t] - v) * measuredMoved[t]) - mOld * book[t];
		});
	const gain = gainAt(bestRate);
	const gainStd = gainAt(STANDARD);
	// finance's sum: the standard half's average loss for every old deal
	const avgLoss = sum(lost) / sum(before);
	const avgStd = 1 - sum(armAfter.std) / sum(armBefore.std);
	const avgMoved = sum(moved) / sum(lost);
	const finance = sum(book) * (mStd * (1 - avgStd + avgStd * avgMoved) - mOld);
	/** Share of orders that can go before a rise earns less: from the old rate, and for the last step. */
	const breakOldStd = 1 - mOld / mStd;
	const breakOldMid = 1 - mOld / mMid;
	const breakLast = 1 - mMid / mStd;
	/** Of the orders the three other types keep at the in-between rate, the share gone at the standard one. */
	const others = TYPES.filter((t) => t !== 'chainWeak');
	const stay = (loss: ByType) => others.reduce((a, t) => a + book[t] * (1 - loss[t]), 0);
	const lastLoss = 1 - stay(stdLoss) / stay(midLoss);
	/** Weak-area chains in the standard half that would have had to lose nothing for the move to pay. */
	const flips = Math.ceil((armRestaurants.chainWeak * (stdLoss.chainWeak - breakOldStd)) / stdLoss.chainWeak);

	// ── cuts
	const typesRow = (id: string, label: string, f: (t: Type) => boolean): Row => {
		const arm = (a: Arm) => ({ b: sum(armBefore[a], f), a: sum(armAfter[a], f) });
		const x = arm('mid');
		const y = arm('std');
		return { id, label, values: { restMid: sum(armRestaurants, f), restStd: sum(armRestaurants, f), midB: x.b, midA: x.a, midKept: x.a / x.b, stdB: y.b, stdA: y.a, stdKept: y.a / y.b } };
	};
	const G = { mid: `Moved to ${display(MID / 1000, 'pct1')}`, std: `Moved to ${display(STANDARD / 1000, 'pct1')}` };
	const typesCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'midB', label: 'June orders', group: G.mid, format: 'int' },
			{ id: 'midA', label: 'September', group: G.mid, format: 'int' },
			{ id: 'midKept', label: 'Kept', group: G.mid, format: 'pct1', rate: { num: 'midA', den: 'midB' } },
			{ id: 'stdB', label: 'June orders', group: G.std, format: 'int' },
			{ id: 'stdA', label: 'September', group: G.std, format: 'int' },
			{ id: 'stdKept', label: 'Kept', group: G.std, format: 'pct1', rate: { num: 'stdA', den: 'stdB' } },
			{ id: 'restMid', label: display(MID / 1000, 'pct1'), group: 'Restaurants', format: 'int' },
			{ id: 'restStd', label: display(STANDARD / 1000, 'pct1'), group: 'Restaurants', format: 'int' }
		],
		rows: TYPES.map((t) => typesRow(t, LABEL[t], (x) => x === t)),
		total: typesRow('total', 'All old deals in the trial', () => true)
	};
	const switchedRow = (id: string, label: string, f: (t: Type) => boolean, similar: number | null): Row => ({
		id,
		label,
		values: { similar, lost: sum(lost, f), moved: sum(moved, f), share: sum(moved, f) / sum(lost, f) }
	});
	const switchedCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'similar', label: 'Average number', group: 'Similar restaurants nearby', format: 'int' },
			{ id: 'lost', label: 'Lost', group: 'Orders a month', format: 'int' },
			{ id: 'moved', label: 'Moved within Hustlebee', group: 'Orders a month', format: 'int' },
			{ id: 'share', label: 'Of orders lost', group: 'Share moved', format: 'pct1', rate: { num: 'moved', den: 'lost' } }
		],
		rows: TYPES.map((t) => switchedRow(t, LABEL[t], (x) => x === t, p.similar[t])),
		total: switchedRow('total', 'All old deals in the trial', () => true, null)
	};
	const sizeBar = (id: string, label: string, f: (t: Type) => boolean) => {
		const n = sum(trialRestaurants, f);
		return { id, label, before: sum(before, f) / n, after: sum(after, f) / n, nBefore: n, nAfter: n };
	};
	const sizeCut: BarsData = {
		view: 'bars',
		measure: 'Orders a month per restaurant',
		format: 'int',
		categories: [sizeBar('ind', 'Independents', (t) => !isChain(t)), sizeBar('chain', 'Chains', isChain)]
	};
	const bookRow = (id: string, label: string, t?: Type): Row => ({
		id,
		label,
		values: {
			restaurants: t ? bookRestaurants[t] : sum(bookRestaurants),
			orders: t ? book[t] : sum(book),
			trialShare: t ? before[t] / sum(before) : null,
			bookShare: t ? book[t] / sum(book) : null
		}
	});
	const bookCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'restaurants', label: 'Other regions', group: 'Restaurants', format: 'int' },
			{ id: 'orders', label: 'Other regions', group: 'Orders a month', format: 'int' },
			{ id: 'trialShare', label: 'Trial region, June', group: 'Share of orders', format: 'pct1', share: true },
			{ id: 'bookShare', label: 'Other regions', group: 'Share of orders', format: 'pct1', share: true }
		],
		rows: TYPES.map((t) => bookRow(t, LABEL[t], t)),
		total: bookRow('total', 'All types')
	};
	const visits = (id: string) => MONTHS.map((m, i) => 100 + 0.5 * z(seed, `season|${m}`) + (i - 4) * 0.08 + VISIT_SD * z(seed, `visits|${id}|${m}`));
	const trialVisits = visits('trial');
	const otherVisits = visits('other');
	const trend = (ys: number[]) => ys.map((value, i) => ({ x: MONTHS[i], period: i < 6 ? ('before' as const) : ('after' as const), value }));
	const visitsCut: TrendData = {
		view: 'trend',
		format: 'idx1',
		series: [
			{ id: 'trial', label: 'Trial region', points: trend(trialVisits) },
			{ id: 'other', label: 'Other regions', points: trend(otherVisits) }
		]
	};
	const time = { before: p.service.time + TIME_SD * z(seed, 'time|b'), after: p.service.time + TIME_SD * z(seed, 'time|a') };
	const late = { before: draw(seed, 'late|b', regionBefore, p.service.late), after: draw(seed, 'late|a', regionAfter, p.service.late) };
	const offers = { before: Math.round(regionBefore * 1.35), after: Math.round(regionAfter * 1.35) };
	const accepted = { before: draw(seed, 'acc|b', offers.before, p.service.accept), after: draw(seed, 'acc|a', offers.after, p.service.accept) };
	const serviceCut: TilesData = {
		view: 'tiles',
		tiles: [
			{ id: 'time', label: 'Minutes from order to door', format: 'idx1', before: time.before, after: time.after },
			{ id: 'late', label: 'Orders delivered late', format: 'pct1', before: late.before / regionBefore, after: late.after / regionAfter },
			{ id: 'accept', label: 'Courier offers accepted', format: 'pct1', before: accepted.before / offers.before, after: accepted.after / offers.after }
		]
	};

	// ── facts
	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const shareB = stdBefore / regionBefore;
	const shareA = stdAfter / regionAfter;
	const facts: Record<string, Fact> = {
		'rate.old': F(OLD / 1000, 'pct1'),
		'rate.standard': F(STANDARD / 1000, 'pct1'),
		'rate.mid': F(MID / 1000, 'pct1'),
		'order.value': F(p.basket, 'usd0'),
		'cost.serve100': F(p.servePer100, 'usd0'),
		'left.old100': F(100 * mOld, 'usd0'),
		'left.mid100': F(100 * mMid, 'usd0'),
		'left.std100': F(100 * mStd, 'usd0'),
		'region.before': F(regionBefore, 'int'),
		'region.after': F(regionAfter, 'int'),
		'region.growth': F(regionAfter / regionBefore - 1, 'rel1'),
		'region.fall': F(1 - regionAfter / regionBefore, 'pct1'),
		'old.before': F(sum(before), 'int'),
		'old.after': F(sum(after), 'int'),
		'old.growth': F(sum(after) / sum(before) - 1, 'rel1'),
		'old.fall': F(avgLoss, 'pct1'),
		'std.before': F(stdBefore, 'int'),
		'std.after': F(stdAfter, 'int'),
		'std.shareBefore': F(shareB, 'pct1'),
		'std.shareAfter': F(shareA, 'pct1'),
		'std.sharePp': F(100 * (shareA - shareB), 'pp1'),
		'std.growthPct': F(100 * (stdAfter / stdBefore - 1), 'idx1'),
		'std.growth': F(stdAfter / stdBefore - 1, 'rel1'),
		'deals.restaurants': F(sum(bookRestaurants), 'int'),
		'deals.orders': F(sum(book), 'int'),
		'avg.stdLost': F(avgStd, 'pct1'),
		'avg.moved': F(avgMoved, 'pct1'),
		'weakChain.trialShare': F(before.chainWeak / sum(before), 'pct1'),
		'weakChain.bookShare': F(book.chainWeak / sum(book), 'pct1'),
		'weakChain.similar': F(p.similar.chainWeak, 'int'),
		'strongInd.similar': F(p.similar.indStrong, 'int'),
		'ind.kept': F(sum(after, (t) => !isChain(t)) / sum(before, (t) => !isChain(t)), 'pct1'),
		'chain.kept': F(sum(after, isChain) / sum(before, isChain), 'pct1'),
		'finance.gain': F(finance, 'usdc'),
		'policy.today': F(today, 'usdc'),
		'policy.best': F(best, 'usdc'),
		'policy.bestGain': F(best - today, 'usdc'),
		'policy.bestRate': F(bestRate / 1000, 'pct1'),
		'policy.allGain': F(net(0, std) - today, 'usdc'),
		'policy.stdGain': F(net(1, std) - today, 'usdc'),
		'policy.keepIndGain': F(net(3, bestStop(bestCombo)) - today, 'usdc'),
		'policy.allBestGain': F(net(0, bestStop(0)) - today, 'usdc'),
		'breakLast.pct': F(100 * breakLast, 'idx1'),
		'breakOldMid.pct': F(100 * breakOldMid, 'idx1'),
		'breakOldStd.pct': F(100 * breakOldStd, 'idx1'),
		'others.lastLoss': F(lastLoss, 'pct1'),
		'weakChain.arm': F(armRestaurants.chainWeak, 'int'),
		'weakChain.flips': F(flips, 'int'),
		'weakChain.marginMid': F(100 * (midLoss.chainWeak - breakOldMid), 'int'),
		'weakChain.marginStd': F(100 * (stdLoss.chainWeak - breakOldStd), 'int')
	};
	for (const t of TYPES) {
		facts[`${t}.midLost`] = F(midLoss[t], 'pct1');
		facts[`${t}.stdLost`] = F(stdLoss[t], 'pct1');
		facts[`${t}.midKept`] = F(1 - midLoss[t], 'pct1');
		facts[`${t}.stdKept`] = F(1 - stdLoss[t], 'pct1');
		facts[`${t}.gainStd`] = F(gainStd[t], 'usdc');
		facts[`${t}.moved`] = F(measuredMoved[t], 'pct1');
		facts[`${t}.gain`] = F(gain[t], 'usdc');
	}

	// ── signals
	const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
	const gap = trialVisits.map((v, i) => v - otherVisits[i]);
	const visitShift = mean(gap.slice(6)) - mean(gap.slice(0, 6));
	const signals: Record<string, boolean> = {
		weakChainsLoseMost: midLoss.chainWeak >= 0.35 && stdLoss.chainWeak >= 0.6 && others.every((t) => midLoss[t] <= 0.12 && stdLoss[t] <= 0.4),
		responseDiffers: midLoss.chainWeak >= 3 * Math.max(...others.map((t) => midLoss[t])) && stdLoss.chainWeak >= 1.7 * Math.max(...others.map((t) => stdLoss[t])),
		independentsHold: [midLoss, stdLoss].every((l) => l.indStrong < l.indWeak && l.indWeak < l.chainStrong),
		independentsBeatChains: sum(after, (t) => !isChain(t)) / sum(before, (t) => !isChain(t)) - sum(after, isChain) / sum(before, isChain) >= 0.1,
		lostOrdersStay: avgMoved >= 0.15 && ['indStrong', 'chainStrong'].every((t) => measuredMoved[t as Type] >= 0.2),
		weakChainsFewSubstitutes: measuredMoved.chainWeak <= 0.12 && others.every((t) => p.similar[t] > p.similar.chainWeak),
		trialMixDiffers: book.chainWeak / sum(book) >= 2 * (before.chainWeak / sum(before)),
		visitsTrackOthers: Math.abs(visitShift) <= FLAT_K * VISIT_SD * Math.sqrt(2 / 6 + 2 / 3) && Math.abs(trialVisits[8] - trialVisits[5]) <= 0.04 * 100,
		serviceFlat:
			isFlat(late.before, regionBefore, late.after, regionAfter) &&
			isFlat(accepted.before, offers.before, accepted.after, offers.after) &&
			Math.abs(time.after - time.before) <= FLAT_K * Math.SQRT2 * TIME_SD
	};

	// ── checks
	const checks: ModelCheck[] = [];
	const ok = (name: string, good: boolean, detail?: string) => checks.push({ name, ok: good, detail });
	const eq = (name: string, a: number, b: number, tol = 1e-6) => ok(name, Math.abs(a - b) <= tol, `${a} vs ${b}`);
	const span = best - today;
	eq('trial table totals = old-deal orders KPI', typesCut.total!.values.midA! + typesCut.total!.values.stdA!, sum(after));
	eq('old deals + standard restaurants = the region', sum(after) + stdAfter, regionAfter);
	eq('the four types’ gains sum to the all-in change', sum(gainStd), net(0, std) - today, 0.01);
	eq('the plan is the three other types’ gains', others.reduce((a, t) => a + gain[t], 0), best - today, 0.01);
	eq('at today’s rate the switches change nothing', Math.max(...[1, 2, 3].map((c) => Math.abs(net(c, 0) - today))), 0, 1e-3);
	ok('standard-rate restaurants grow and gain share while the region falls', stdAfter > stdBefore && shareA > shareB && regionAfter < regionBefore);
	ok('best: weak-area chains stay, the rest move, at a rate between the two trial rates', bestCombo === 1 && bestRate > MID && bestRate < STANDARD, `combo ${bestCombo}, rate ${bestRate}`);
	ok('losses grow faster than the rate for the three other types', others.every((t) => bend[t] > 1.5));
	ok('weak-area chains earn less at every higher rate', STOPS.slice(1).every((rate) => gainAt(rate).chainWeak < 0));
	ok('every other type gains at the best rate, more than at the standard one', others.every((t) => gain[t] > 0 && gain[t] > gainStd[t]));
	ok('the last step to the standard rate loses money at the other types, moved orders included', net(1, mid) > net(1, std) && lastLoss > breakLast);
	ok('the standard rate with the right carve-out misses full credit', (best - net(1, std)) / span >= 0.15, ((best - net(1, std)) / span).toFixed(2));
	ok('finance’s average expects a clear gain, at least twice the true one', finance >= 0.08 * today && finance >= 2 * (net(0, std) - today), `${finance.toFixed(0)} vs ${(net(0, std) - today).toFixed(0)}`);
	ok('weak-area chains are past break-even at both trial rates, moved orders included', midLoss.chainWeak * (1 - measuredMoved.chainWeak * (mStd / mMid)) > breakOldMid && stdLoss.chainWeak * (1 - measuredMoved.chainWeak) > breakOldStd);

	// ── numeric questions, from the figures the prompts and the brief show
	const shown = (name: string) => round(facts[name].value as number, facts[name].format);
	const b = { v: shown('order.value'), c: shown('cost.serve100'), old: shown('rate.old'), lo: shown('rate.mid'), hi: shown('rate.standard') };
	const left = (rate: number) => 100 * rate * b.v - b.c;
	const s = { b: shown('std.shareBefore'), a: shown('std.shareAfter'), fall: shown('region.fall') };
	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: () => 100 * ((s.a * (1 - s.fall)) / s.b - 1),
			wrong: {
				'share-growth': () => 100 * (s.a / s.b - 1),
				'share-points': () => 100 * (s.a - s.b),
				'follows-total': () => -100 * s.fall
			}
		},
		q4: {
			fromDisplay: () => 100 * (1 - left(b.lo) / left(b.hi)),
			wrong: {
				'commission-only': () => 100 * (1 - b.lo / b.hi),
				'from-old': () => 100 * (1 - left(b.old) / left(b.hi)),
				'gain-over-old': () => 100 * (left(b.hi) / left(b.lo) - 1),
				'rate-points': () => 100 * (b.hi - b.lo)
			}
		}
	};

	const usd = (x: number) => display(x, 'usdc');
	const report = [
		`trial: old deals ${sum(before)} → ${sum(after)} (${(100 * avgLoss).toFixed(1)}% lost, ${(100 * avgMoved).toFixed(1)}% of it moved); region ${regionBefore} → ${regionAfter}; standard ${(100 * shareB).toFixed(1)}% → ${(100 * shareA).toFixed(1)}%, orders +${(100 * (stdAfter / stdBefore - 1)).toFixed(2)}%`,
		`by type, lost at the in-between / standard rate, moved, bend, gain at best / standard: ${TYPES.map((t) => `${t} ${(100 * midLoss[t]).toFixed(1)}% / ${(100 * stdLoss[t]).toFixed(1)}%, ${(100 * measuredMoved[t]).toFixed(1)}%, ${bend[t].toFixed(2)}, ${usd(gain[t])} / ${usd(gainStd[t])}`).join('; ')}`,
		`left per hundred orders ${(100 * mOld).toFixed(0)} / ${(100 * mMid).toFixed(0)} / ${(100 * mStd).toFixed(0)}; break-even old→mid ${(100 * breakOldMid).toFixed(1)}%, old→standard ${(100 * breakOldStd).toFixed(1)}%, mid→standard ${(100 * breakLast).toFixed(1)}% (others lost ${(100 * lastLoss).toFixed(1)}%)`,
		`gain by combination: ${[0, 1, 2, 3].map((c) => `${c}: ${STOPS[bestStop(c)] / 10}% ${usd(net(c, bestStop(c)) - today)}`).join(', ')}; at standard ${usd(net(0, std) - today)} (all), ${usd(net(1, std) - today)} (carve-out); finance ${usd(finance)}`,
		`net gain with the carve-out by stop: ${STOPS.map((x, i) => `${x / 10}:${Math.round((net(1, i) - today) / 1000)}`).join(' ')}`,
		`weak-area chains: ${armRestaurants.chainWeak} restaurants a half; ${flips} would have to lose nothing`
	];

	return {
		cuts: { types: typesCut, switched: switchedCut, size: sizeCut, book: bookCut, visits: visitsCut, service: serviceCut },
		facts,
		signals,
		methods,
		checks,
		cells: TYPES.map((t) => ({ type: t, trial_june: before[t], trial_september_mid: armAfter.mid[t], trial_september_standard: armAfter.std[t], moved: moved[t], all_orders: book[t], restaurants: bookRestaurants[t] })),
		report,
		policy: { q3: policy }
	};
}

const model: CaseModel = { build };
export default model;
