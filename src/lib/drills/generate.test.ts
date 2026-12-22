import { describe, expect, it } from 'vitest';
import { numericCredit, parseNumeric } from '#lib/case-kit/scoring.ts';
import { isMoney, usdTyped } from './format.ts';
import { drillCredit, KIND_LABEL, makeDrill, mixedKind, wrongMethod } from './generate.ts';
import { SCENARIOS } from './scenarios.ts';
import { DRILL_KINDS, type Drill, type DrillKind } from './types.ts';

const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);

/** A figure as the page shows it → a number: "$4.50" → 4.5, "12%" → 12. */
const read = (text: string) => {
	const v = parseNumeric(text.replace(/[$%]/g, ''));
	if (v === null) throw new Error(`unreadable figure "${text}"`);
	return v;
};
const promptOf = (d: Drill) => [d.setup, ...(d.table ? [d.table.caption, ...d.table.head, ...d.table.rows.flat()] : []), d.ask].join(' | ');
const FIGURE = /\$?\d[\d,]*(?:\.\d+)?%?/g;

type G = Record<string, number>;
/** Each situation worked again by a different route, from the displayed figures only. */
const SOLVE: Record<string, (g: G) => number> = {
	popcorn: (g) => g.volume * (1 + (g.price - g.next) / (g.next - g.cost)),
	sourdough: (g) => 100 * (1 - (g.price - g.cost) / (g.next - g.cost)),
	warranty: (g) => (g.units * g.price * g.rate * g.margin) / 1e4,
	lounge: (g) => (g.bookings / 100) * (g.after * (g.price - g.cost) - g.before * (g.price - g.cost)),
	craft: (g) => (g.sales / 100) * ((1 - g.fall / 100) * g.next - g.fee),
	'box-office': (g) => g.bookings * ((1 + g.rise / 100) * (g.next - g.cost) - (g.fee - g.cost)),
	shifts: (g) => (g.calls0 * g.rate0 + g.calls1 * g.rate1 + g.calls2 * g.rate2) / (g.calls0 + g.calls1 + g.calls2),
	museum: (g) => g.theirs + (g.overall - g.theirs) / (1 - g.members / 100),
	audiobooks: (g) => 100 * (((1 - g.fall / 100) * g.after) / g.before - 1),
	repairs: (g) => (g.before * (100 + g.grew)) / (100 - g.fall),
	gym: (g) => ((g.s10 - g.s00) * (g.r00 - g.r01)) / 100,
	noodles: (g) => (g.s10 * (g.r10 - g.r00) + g.s11 * (g.r11 - g.r01)) / 100,
	packing: (g) => g.parcels * ((((g.wrongRate / 100) * g.caught) / 100) * g.loss - g.cost),
	courtyard: (g) => -g.loss + (g.dry / 100) * (g.gain + g.loss)
};

/** Where a sensible answer can sit, by situation. */
const RANGE: Record<string, [number, number]> = {
	popcorn: [200, 2400],
	sourdough: [1, 40],
	warranty: [200, 40_000],
	lounge: [50, 10_000],
	craft: [-40_000, 60_000],
	'box-office': [-60_000, 60_000],
	shifts: [40, 90],
	museum: [8, 50],
	audiobooks: [3, 60],
	repairs: [10, 75],
	gym: [-15, 15],
	noodles: [-3, 4],
	packing: [-10_000, 32_000],
	courtyard: [-600, 1200]
};

describe.each(DRILL_KINDS)('drill: %s', (kind: DrillKind) => {
	const drills = SEEDS.map((s) => makeDrill(kind, s));

	it('is deterministic, and uses every situation', () => {
		expect(SEEDS.map((s) => makeDrill(kind, s))).toEqual(drills);
		const names = Object.keys(SCENARIOS[kind]);
		expect(names.length).toBeGreaterThanOrEqual(2);
		expect(new Set(drills.map((d) => d.scenario))).toEqual(new Set(names));
		// New seeds mean new numbers: few repeats in 300.
		expect(new Set(drills.map(promptOf)).size).toBeGreaterThan(100);
	});

	it('works out from the figures it shows, inside full credit', () => {
		for (const d of drills) {
			const g = Object.fromEntries(Object.entries(d.given).map(([k, t]) => [k, read(t)]));
			const again = SOLVE[d.scenario](g);
			expect(numericCredit(again, d.answer, d.tolerance), `${d.scenario} ${d.seed}: ${again} vs ${d.answer}`).toBe(1);
			const [lo, hi] = RANGE[d.scenario];
			expect(d.answer).toBeGreaterThanOrEqual(lo);
			expect(d.answer).toBeLessThanOrEqual(hi);
			expect(d.answer).not.toBe(0);
			// The answer as shown is the key itself, not a rounding of it.
			expect(read(d.answerText)).toBeCloseTo(d.answer, 6);
			expect(drillCredit(d, read(d.answerText))).toBe(1);
		}
	});

	it('writes money answers as money, and no unit as the word "dollars"', () => {
		for (const d of drills) {
			expect(d.unit).not.toMatch(/dollar/i);
			if (isMoney(d)) expect(d.answerText).toMatch(/^−?\$[\d,]+(\.\d\d)?$/);
			else expect(d.answerText).not.toContain('$');
		}
	});

	it('lists every figure in the question as given, and gives nothing away', () => {
		for (const d of drills) {
			const shown = promptOf(d).match(FIGURE) ?? [];
			expect(new Set(shown.map((f) => f.replace(/,$/, ''))), `${d.scenario} ${d.seed}`).toEqual(new Set(Object.values(d.given)));
		}
	});

	it('puts each named wrong method outside half credit, with its own message', () => {
		for (const d of drills) {
			expect(d.wrong.length).toBeGreaterThanOrEqual(1);
			expect(d.wrong.length).toBeLessThanOrEqual(2);
			for (const w of d.wrong) {
				expect(drillCredit(d, w.value), `${d.scenario} ${d.seed} ${w.id}`).toBe(0);
				expect(wrongMethod(d, w.value)?.id).toBe(w.id);
			}
			expect(wrongMethod(d, d.answer)).toBeNull();
		}
	});

	it('shows a working whose sums are right and end at the answer', () => {
		for (const d of drills) {
			expect(d.steps.at(-1)!.calc).toContain(d.answerText.replace('−', ''));
			for (const s of d.steps) for (const part of s.calc.split('; ')) checkSum(part, `${d.scenario} ${d.seed}: ${part}`);
			// Prose carries no figures and the site's own dash rule.
			for (const t of [d.rule, ...d.wrong.map((w) => w.message)]) expect(t).not.toMatch(/\d|—/);
			expect(promptOf(d)).not.toMatch(/NaN|undefined|—/);
		}
	});
});

/** Evaluates "a × b + c = d" as printed. */
function checkSum(text: string, where: string) {
	const [left, right] = text.split(' = ');
	const js = left
		.replace(/[$,]/g, '')
		.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)')
		.replace(/−/g, '-')
		.replace(/×/g, '*')
		.replace(/÷/g, '/');
	expect(js, where).toMatch(/^[\d\s().+\-*/]+$/);
	const got = Number(new Function(`return ${js}`)());
	const asPct = /%|pp|points/.test(right);
	const want = read(right.replace(/ (pp|points)$/, '')) / (asPct ? 100 : 1);
	expect(got, where).toBeCloseTo(want, 6);
}

describe('typed money', () => {
	it('puts the sign before the "$" and drops no digit', () => {
		expect([0.9, -3500, 12, 1.125, -0.5].map(usdTyped)).toEqual(['$0.90', '−$3,500', '$12', '$1.125', '−$0.50']);
	});
});

describe('mixed', () => {
	it('never repeats the kind just shown, and reaches all of them', () => {
		for (const last of DRILL_KINDS) {
			const got = SEEDS.map((s) => mixedKind(s, last));
			expect(got).not.toContain(last);
			expect(new Set(got).size).toBe(DRILL_KINDS.length - 1);
		}
		expect(new Set(SEEDS.map((s) => mixedKind(s, null))).size).toBe(DRILL_KINDS.length);
	});
	it('has a label for every kind', () => {
		expect(Object.keys(KIND_LABEL).sort()).toEqual([...DRILL_KINDS].sort());
	});
});
