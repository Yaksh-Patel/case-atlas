// Turns (kind, seed) into a drill: the same pair always gives the same question. A situation's
// draw is kept only when it comes out clean and fair (the answer isn't zero, each wrong method
// lands outside half credit and apart from the others); otherwise the next draw is tried.
import { uniform } from '#lib/case-kit/rng.ts';
import { numericCredit } from '#lib/case-kit/scoring.ts';
import { roundTo } from '#lib/case-kit/format.ts';
import { SCENARIOS, type Draw } from './scenarios.ts';
import { DRILL_KINDS, type Drill, type DrillDraft, type DrillKind, type WrongMethod } from './types.ts';

const MAX_TRIES = 2000;

function draws(seed: number, salt: string): Draw {
	return {
		pick(name, lo, hi, step = 1) {
			const n = Math.round((hi - lo) / step) + 1;
			return lo + step * Math.min(n - 1, Math.floor(uniform(seed, `${salt}:${name}`, 0, n)));
		}
	};
}

function fair(d: DrillDraft): boolean {
	if (Math.abs(d.answer) < 1e-9) return false;
	return d.wrong.every(
		(w, i) =>
			numericCredit(w.value, d.answer, d.tolerance) === 0 &&
			d.wrong.slice(0, i).every((v) => numericCredit(w.value, v.value, d.tolerance) < 1)
	);
}

export function makeDrill(kind: DrillKind, seed: number): Drill {
	const names = Object.keys(SCENARIOS[kind]);
	const scenario = names[Math.floor(uniform(seed, `${kind}:scenario`, 0, names.length))];
	for (let t = 0; t < MAX_TRIES; t++) {
		const draft = SCENARIOS[kind][scenario](draws(seed, `${kind}:${scenario}:${t}`));
		// Drop float dust (0.1 + 0.2) from the key; every answer is exact at two decimals.
		if (draft && fair(draft)) return { ...draft, answer: roundTo(draft.answer, 2), kind, scenario, seed };
	}
	throw new Error(`No clean draw for drill ${kind}/${scenario}, seed ${seed}`);
}

/** The kind a Mixed drill takes: any of them, but not the one just shown. */
export function mixedKind(seed: number, last: DrillKind | null): DrillKind {
	const pool = DRILL_KINDS.filter((k) => k !== last);
	return pool[Math.floor(uniform(seed, 'mixed', 0, pool.length))];
}

export const drillCredit = (d: Drill, value: number) => numericCredit(value, d.answer, d.tolerance);

/** The named wrong method a typed number matches, when it earned nothing. */
export function wrongMethod(d: Drill, value: number): WrongMethod | null {
	if (drillCredit(d, value) > 0) return null;
	const hits = d.wrong.filter((w) => numericCredit(value, w.value, d.tolerance) === 1);
	return hits.sort((a, b) => Math.abs(value - a.value) - Math.abs(value - b.value))[0] ?? null;
}

export const KIND_LABEL: Record<DrillKind, string> = {
	'break-even': 'Break-even volume',
	attach: 'Attach rate and margin',
	fee: 'Fee change and volume',
	average: 'Weighted averages',
	share: 'Share against total',
	mix: 'Mix against rate',
	expected: 'Expected value'
};
