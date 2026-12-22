// Case 0016: planning a trial-onboarding test before the quarter ends (EXP, saas, easy).
//
// Nothing has been tested yet, so the case exports plans, not an experiment. The draft plan sends
// one self-serve trial in ten to the guided set-up. With the same baseline, effect, error rates and
// traffic, that split needs almost three times as many trials as an even one, and can't finish.
//   split    the one cause: the small arm sets the precision, so 90/10 is slow and 50/50 is quick.
//   decoys   risk (a pilot shows no harm), traffic (self-serve starts are steady; a trade show lifts
//            only sales-assisted trials, which aren't in the test), the effect size (no earlier change
//            reached the target, let alone twice it), a drifting baseline, the seven-day outcome window.
// Every sample size, length and power figure comes from case-kit/design.ts.

import {
	draw,
	FLAT_K,
	isFlat,
	powerFor,
	roundTo,
	sampleSize,
	uniform,
	z,
	type BarsData,
	type CaseModel,
	type Fact,
	type ModelBuild,
	type ModelCheck,
	type PlanExport,
	type TableData,
	type TrendData
} from '../../src/lib/case-kit/index.ts';

const WEEKS_LAST = 13;
const WEEKS_THIS = 5; // so far
const WINDOW = 7; // days a trial has to finish its set-up
const PAID_WINDOW = 14;
const QUARTER = WEEKS_LAST * 7;
const DAYS_LEFT = QUARTER - WEEKS_THIS * 7;
const ALPHA = 0.05;
const POWER = 0.8;
const MDE = 0.04;
const SPLITS = [0.1, 0.2, 0.3, 0.4, 0.5]; // share of trials sent to the guided set-up
const START_NOISE = 0.04;

const ROUTES = ['web', 'app', 'sales'] as const;
type Route = (typeof ROUTES)[number];

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const v = (r: number) => r * (1 - r);
/** Change between two rates in points, as a reader gets it by subtracting the displayed figures. */
const shownChange = (before: number, after: number) => 100 * (roundTo(after, 3) - roundTo(before, 3));

function build(seed: number): ModelBuild {
	const j = (key: string, base: number, spread: number) => base + uniform(seed, key, -spread, spread);
	const selfServe = j('selfServe', 130, 3);
	const webShare = j('webShare', 0.62, 0.02);
	const assisted = { last: j('assisted.last', 26, 1), now: j('assisted.now', 39, 1) }; // the trade show
	const activation = j('activation', 0.4, 0.008);
	const paid = j('paid', 0.13, 0.005);

	// ── weekly trial starts by route; weeks 0–12 are last quarter, 13–17 this quarter so far
	const weeks = Array.from({ length: WEEKS_LAST + WEEKS_THIS }, (_, w) => w);
	const isLast = (w: number) => w < WEEKS_LAST;
	const perDay = (r: Route, w: number) => (r === 'web' ? selfServe * webShare : r === 'app' ? selfServe * (1 - webShare) : isLast(w) ? assisted.last : assisted.now);
	const starts = {} as Record<Route, number[]>;
	for (const r of ROUTES) starts[r] = weeks.map((w) => Math.round(perDay(r, w) * 7 * (1 + START_NOISE * z(seed, `${r}|week${w}`))));
	const selfWeek = weeks.map((w) => starts.web[w] + starts.app[w]);
	const lastOf = (xs: number[]) => sum(xs.slice(0, WEEKS_LAST));
	const thisOf = (xs: number[]) => sum(xs.slice(WEEKS_LAST));
	const daysThis = WEEKS_THIS * 7;
	const dayLast = lastOf(selfWeek) / QUARTER;
	const dayThis = thisOf(selfWeek) / daysThis;

	// ── activation of self-serve trials, by week, for weeks whose seven days have passed
	const judged = weeks.slice(0, -1);
	const activated = judged.map((w) => draw(seed, `activated|week${w}`, selfWeek[w], activation));
	const nLast = lastOf(selfWeek);
	const nThis = sum(selfWeek.slice(WEEKS_LAST, -1));
	const xLast = lastOf(activated);
	const xThis = sum(activated.slice(WEEKS_LAST));
	const baseline = xLast / nLast;
	const nThisPaid = sum(selfWeek.slice(WEEKS_LAST, -PAID_WINDOW / 7));
	const paidLast = draw(seed, 'paid|last', nLast, paid) / nLast;
	const paidThis = draw(seed, 'paid|this', nThisPaid, paid) / nThisPaid;

	// ── the plans: one per split, plus the draft split aimed at twice the effect
	const planFor = (share: number, mde: number, facts?: PlanExport['facts']): PlanExport & { control: number; treatment: number } => {
		const n = sampleSize({ varControl: v(baseline), varTreatment: v(baseline + mde), mde, alpha: ALPHA, power: POWER, treatmentShare: share });
		return { kind: 'proportion', baseline, mde, alpha: ALPHA, power: POWER, treatmentShare: share, unitsPerDay: dayThis, total: n.total, days: Math.ceil(n.total / dayThis), facts, control: n.control, treatment: n.treatment };
	};
	const plans = SPLITS.map((s) => planFor(s, MDE, s === 0.1 ? { total: 'draft.total', days: 'draft.enrolDays' } : s === 0.5 ? { total: 'even.total', days: 'even.enrolDays' } : undefined));
	const draft = plans[0];
	const even = plans[plans.length - 1];
	const coarse = planFor(0.1, 2 * MDE, { total: 'coarse.total', days: 'coarse.enrolDays' });
	const evenRead = even.days + WINDOW;
	const draftRead = draft.days + WINDOW;
	const powerAt = (nC: number, nT: number) => powerFor(MDE, nC, nT, v(baseline), v(baseline + MDE), ALPHA);
	// The draft split, stopped in time for its last trial to have seven days before the quarter ends.
	const readDay = (share: number) => plans[SPLITS.indexOf(share)].days + WINDOW;
	const inTime = dayThis * (DAYS_LEFT - WINDOW);
	const powerDraftCut = powerAt(inTime * 0.9, inTime * 0.1);
	const powerCoarse = powerAt(coarse.control, coarse.treatment);

	// ── cut: trials needed by split
	const splitId = (s: number) => `s${Math.round(100 * s)}`;
	const splitsCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'guided', label: 'Guided', group: 'Trials needed', format: 'int' },
			{ id: 'current', label: 'Current', group: 'Trials needed', format: 'int' },
			{ id: 'all', label: 'Both', group: 'Trials needed', format: 'int' }
		],
		rows: plans.map((p) => ({
			id: splitId(p.treatmentShare),
			label: `${Math.round(100 * p.treatmentShare)}% guided, ${Math.round(100 * (1 - p.treatmentShare))}% current`,
			values: { guided: p.treatment, current: p.control, all: p.total }
		}))
	};

	// ── cut: trial starts by route
	const ROUTE_LABEL: Record<Route, string> = { web: 'Self-serve, website', app: 'Self-serve, phone app', sales: 'Sales-assisted' };
	const startRow = (id: string, label: string, xs: number[]) => ({ id, label, values: { nLast: lastOf(xs), nThis: thisOf(xs), dLast: lastOf(xs) / QUARTER, dThis: thisOf(xs) / daysThis } });
	const startsCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'nLast', label: 'Last quarter', group: 'Trials started', format: 'int' },
			{ id: 'nThis', label: 'This quarter so far', group: 'Trials started', format: 'int' },
			{ id: 'dLast', label: 'Last quarter', group: 'Average a day', format: 'idx1' },
			{ id: 'dThis', label: 'This quarter so far', group: 'Average a day', format: 'idx1' }
		],
		rows: ROUTES.map((r) => startRow(r, ROUTE_LABEL[r], starts[r])),
		total: startRow('total', 'All trials', weeks.map((w) => sum(ROUTES.map((r) => starts[r][w]))))
	};

	// ── cut: activation by week
	const weeklyCut: TrendData = {
		view: 'trend',
		format: 'pct1',
		series: [{ id: 'activation', label: 'Activation rate', points: judged.map((w) => ({ x: `Wk ${isLast(w) ? w + 1 : w - WEEKS_LAST + 1}`, period: isLast(w) ? 'before' : 'after', value: activated[w] / selfWeek[w] })) }]
	};

	// ── cut: the pilot (earlier in the year, so outside both quarters)
	const pilotN = { current: Math.round(j('pilot.current', 3400, 150)), guided: Math.round(j('pilot.guided', 1900, 80)) };
	const ticketRate = j('ticket', 0.142, 0.006);
	const failRate = j('fail', 0.061, 0.004);
	const pilot = (['current', 'guided'] as const).map((a) => ({ id: a, n: pilotN[a], tickets: draw(seed, `pilot|${a}|tickets`, pilotN[a], ticketRate), fails: draw(seed, `pilot|${a}|fails`, pilotN[a], failRate) }));
	const pilotCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'n', label: 'Trials', group: 'Trials', format: 'int' },
			{ id: 'tickets', label: 'Trials', group: 'Raised a support ticket', format: 'int' },
			{ id: 'ticketRate', label: 'Share', group: 'Raised a support ticket', format: 'pct1', rate: { num: 'tickets', den: 'n' } },
			{ id: 'fails', label: 'Trials', group: 'Had a failed data import', format: 'int' },
			{ id: 'failRate', label: 'Share', group: 'Had a failed data import', format: 'pct1', rate: { num: 'fails', den: 'n' } }
		],
		rows: pilot.map((r) => ({ id: r.id, label: r.id === 'current' ? 'Current set-up' : 'Guided set-up', values: { n: r.n, tickets: r.tickets, ticketRate: r.tickets / r.n, fails: r.fails, failRate: r.fails / r.n } }))
	};

	// ── cut: earlier onboarding tests, each half and half
	const EARLIER = [
		{ id: 'form', label: 'Shorter sign-up form', effect: 0.008 },
		{ id: 'video', label: 'Welcome video', effect: -0.004 },
		{ id: 'sample', label: 'Sample job already filled in', effect: 0.01 },
		{ id: 'reminder', label: 'Reminder on day two', effect: 0.009 },
		{ id: 'checklist', label: 'Set-up checklist', effect: 0.01 }
	];
	const earlier = EARLIER.map((e) => {
		const n = Math.round(j(`${e.id}|n`, 7000, 300));
		const base = j(`${e.id}|base`, 0.385, 0.01);
		return { ...e, n, old: draw(seed, `${e.id}|old`, n, base) / n, neu: draw(seed, `${e.id}|new`, n, base + e.effect) / n };
	});
	const gain = (e: (typeof earlier)[number]) => roundTo(e.neu, 3) - roundTo(e.old, 3); // as a reader subtracts them
	const bestGain = Math.max(...earlier.map(gain));
	const earlierCut: TableData = {
		view: 'table',
		columns: [
			{ id: 'n', label: 'In each arm', group: 'Trials', format: 'int' },
			{ id: 'old', label: 'Without the change', group: 'Activation rate', format: 'pct1' },
			{ id: 'neu', label: 'With the change', group: 'Activation rate', format: 'pct1' }
		],
		rows: earlier.map((e) => ({ id: e.id, label: e.label, values: { n: e.n, old: e.old, neu: e.neu } }))
	};

	// ── cut: how soon trials finish their set-up (trials with fourteen days behind them)
	const xThisPaid = sum(activated.slice(WEEKS_LAST, -1));
	const byDay = (x7: number, n: number, key: string) => {
		const at = (d: number, f: number) => draw(seed, `${key}|day${d}`, x7, f);
		return { d1: at(1, 0.38) / n, d3: at(3, 0.68) / n, d5: at(5, 0.88) / n, d7: x7 / n, d14: (x7 + draw(seed, `${key}|late`, n - x7, 0.05)) / n };
	};
	const speed = { last: byDay(xLast, nLast, 'last'), now: byDay(xThisPaid, nThisPaid, 'this') };
	const speedCut: BarsData = {
		view: 'bars',
		measure: 'Trials with set-up finished',
		format: 'pct1',
		categories: ([1, 3, 5, 7, 14] as const).map((d) => ({ id: `d${d}`, label: `By day ${d}`, before: speed.last[`d${d}`], after: speed.now[`d${d}`], nBefore: nLast, nAfter: nThisPaid }))
	};

	const F = (value: number | string, format: Fact['format']): Fact => ({ value, format });
	const allDay = sum(ROUTES.map((r) => thisOf(starts[r]))) / daysThis;
	const facts: Record<string, Fact> = {
		'starts.last': F(dayLast, 'idx1'),
		'starts.this': F(dayThis, 'idx1'),
		'starts.change': F(dayThis / dayLast - 1, 'rel1'),
		'assisted.change': F(thisOf(starts.sales) / daysThis / (lastOf(starts.sales) / QUARTER) - 1, 'rel1'),
		'act.last': F(baseline, 'pct1'),
		'act.this': F(xThis / nThis, 'pct1'),
		'act.change': F(shownChange(baseline, xThis / nThis), 'pp1'),
		'act.target': F(baseline + MDE, 'pct1'),
		'paid.last': F(paidLast, 'pct1'),
		'paid.this': F(paidThis, 'pct1'),
		'paid.change': F(shownChange(paidLast, paidThis), 'pp1'),
		'plan.mdePp': F(100 * MDE, 'int'),
		'plan.doublePp': F(200 * MDE, 'int'),
		'days.left': F(DAYS_LEFT, 'int'),
		'days.window': F(WINDOW, 'int'),
		'draft.total': F(draft.total, 'int'),
		'draft.enrolDays': F(draft.days, 'int'),
		'draft.readDays': F(draftRead, 'int'),
		'draft.guided': F(draft.treatment, 'int'),
		'draft.current': F(draft.control, 'int'),
		'draft.powerInTime': F(powerDraftCut, 'pct1'),
		'even.total': F(even.total, 'int'),
		'even.arm': F(even.treatment, 'int'),
		'even.enrolDays': F(even.days, 'int'),
		'even.readDays': F(evenRead, 'int'),
		'even.spare': F(DAYS_LEFT - evenRead, 'int'),
		'even.worstCase': F(even.treatment * MDE, 'int'),
		'three.readDays': F(readDay(0.3), 'int'),
		'five.readDays': F(readDay(0.2), 'int'),
		'split.ratio': F(draft.total / even.total, 'idx1'),
		'coarse.total': F(coarse.total, 'int'),
		'coarse.enrolDays': F(coarse.days, 'int'),
		'coarse.power': F(powerCoarse, 'pct1'),
		'earlier.bestPp': F(100 * bestGain, 'pp1'),
		'pilot.ticketCurrent': F(pilot[0].tickets / pilot[0].n, 'pct1'),
		'pilot.ticketGuided': F(pilot[1].tickets / pilot[1].n, 'pct1'),
		'speed.d3': F(speed.last.d3, 'pct1'),
		'speed.d7': F(speed.last.d7, 'pct1')
	};

	const signals: Record<string, boolean> = {
		evenFinishesInTime: evenRead <= DAYS_LEFT - 5,
		draftFarTooLong: draftRead >= 1.5 * DAYS_LEFT && draft.total >= 2.5 * even.total,
		selfServeSteady: Math.abs(dayThis / dayLast - 1) <= FLAT_K * START_NOISE * Math.sqrt(1 / WEEKS_LAST + 1 / WEEKS_THIS),
		activationSteady: isFlat(xLast, nLast, xThis, nThis),
		pilotNoHarm: isFlat(pilot[0].tickets, pilot[0].n, pilot[1].tickets, pilot[1].n) && isFlat(pilot[0].fails, pilot[0].n, pilot[1].fails, pilot[1].n),
		earlierGainsBelowTarget: bestGain < MDE && bestGain > 0,
		windowIsSmallPart: WINDOW <= 0.1 * draftRead && draftRead - WINDOW > DAYS_LEFT,
		manyFinishAfterDayThree: speed.last.d7 - speed.last.d3 >= 0.2 * speed.last.d7
	};

	const checks: ModelCheck[] = [
		{ name: 'three in ten guided ends in time, one in five does not', ok: readDay(0.3) <= DAYS_LEFT && readDay(0.2) > DAYS_LEFT, detail: `${readDay(0.3)}, ${readDay(0.2)}` },
		{ name: 'trial-to-paid is steady within noise', ok: isFlat(paidLast * nLast, nLast, paidThis * nThisPaid, nThisPaid) },
		{ name: 'an even split needs the fewest trials', ok: plans.every((p) => p === even || p.total > even.total) },
		{ name: 'cut table and trend share the same starts', ok: startsCut.rows[0].values.nLast! + startsCut.rows[1].values.nLast! === nLast },
		{ name: 'by day seven equals the activation rate', ok: speed.last.d7 === baseline },
		{ name: 'the coarser plan would fit but misses the target effect most of the time', ok: coarse.days + WINDOW <= DAYS_LEFT && powerCoarse < 0.5, detail: `${coarse.days} days, power ${powerCoarse}` },
		{ name: 'the draft stopped in time has well under the planned power', ok: powerDraftCut < 0.6, detail: `${powerDraftCut}` }
	];

	const cell = (row: string, col: string) => (d: Parameters<ModelBuild['methods'][string]['fromDisplay']>[0]) => d.cell('splits', row, col);
	const methods: ModelBuild['methods'] = {
		q1: {
			fromDisplay: (d) => Math.ceil(cell('s50', 'all')(d) / (d.cell('starts', 'web', 'dThis') + d.cell('starts', 'app', 'dThis'))) + WINDOW,
			wrong: {
				'no-window': (d) => Math.ceil(cell('s50', 'all')(d) / (d.cell('starts', 'web', 'dThis') + d.cell('starts', 'app', 'dThis'))),
				'one-arm': (d) => Math.ceil(cell('s50', 'guided')(d) / (d.cell('starts', 'web', 'dThis') + d.cell('starts', 'app', 'dThis'))) + WINDOW,
				'all-trials': (d) => Math.ceil(cell('s50', 'all')(d) / d.cell('starts', 'total', 'dThis')) + WINDOW,
				'draft-split': (d) => Math.ceil(cell('s10', 'all')(d) / (d.cell('starts', 'web', 'dThis') + d.cell('starts', 'app', 'dThis'))) + WINDOW
			}
		}
	};

	const strip = ({ control: _c, treatment: _t, ...p }: ReturnType<typeof planFor>): PlanExport => p;
	return {
		cuts: { splits: splitsCut, starts: startsCut, weekly: weeklyCut, pilot: pilotCut, earlier: earlierCut, speed: speedCut },
		facts,
		signals,
		methods,
		checks,
		cells: weeks.flatMap((w) => ROUTES.map((r) => ({ week: w + 1, quarter: isLast(w) ? 'last' : 'this', route: r, starts: starts[r][w] }))),
		report: [
			`baseline ${(100 * baseline).toFixed(2)}%, ${dayThis.toFixed(1)} self-serve trials a day (${allDay.toFixed(1)} all)`,
			...plans.map((p) => `${Math.round(100 * p.treatmentShare)}% guided: ${p.treatment} + ${p.control} = ${p.total}, ${p.days} days + ${WINDOW}`),
			`draft cut off in time: power ${powerDraftCut.toFixed(3)}; draft at twice the effect: ${coarse.total}, ${coarse.days} days, power for the real target ${powerCoarse.toFixed(3)}`,
			`best earlier gain ${(100 * bestGain).toFixed(1)} pp`
		],
		plans: { ...Object.fromEntries(plans.map((p) => [splitId(p.treatmentShare), strip(p)])), coarse: strip(coarse) }
	};
}

const model: CaseModel = { build };
export default model;
