// The policy simulator's table, read (CONTENT.md §4 Policy, §6 POL). Pure: the build uses it to
// find the optimum and the full-credit band, the validator to check them, and the browser to turn
// a slider position and toggles into an outcome.
import { policyCredit } from './scoring.ts';
import type { PolicyExport, PolicyOutcome, PolicyTrade } from './types.ts';

/** A PRC setting: its trade and money components (the net is their sum; the validator ties the two). */
export function pricingOutcome(trade: PolicyTrade, components: PolicyOutcome['components']): PolicyOutcome {
	const net = Object.values(components).reduce((a, c) => a + c.money, 0);
	return { counts: { tp: 0, fp: 0, tn: 0, fn: 0 }, precision: 0, recall: 0, trade, components, net };
}

/** A toggle combination's index: bit i is set when toggles[i] is on. */
export function comboIndex(toggles: readonly string[], states: Record<string, boolean | undefined>): number {
	return toggles.reduce((acc, id, i) => (states[id] ? acc | (1 << i) : acc), 0);
}

/** The toggle states of a combination index. */
export function comboStates(toggles: readonly string[], combo: number): Record<string, boolean> {
	return Object.fromEntries(toggles.map((id, i) => [id, (combo & (1 << i)) !== 0]));
}

export interface Setting {
	stop: number;
	combo: number;
}

export interface PolicyAnalysis {
	/** The best setting over every stop × combination (the first, scanning combos then stops, on a tie). */
	best: Setting & { net: number };
	current: Setting & { net: number };
	/** Per combination, the stops that earn full credit (regret ≤ 5 %). */
	bands: number[][];
	/** Per combination, the best stop and its net. */
	bestByCombo: { stop: number; net: number }[];
}

export function analysePolicy(p: Pick<PolicyExport, 'toggles' | 'outcomes' | 'current'>): PolicyAnalysis {
	const current = { stop: p.current.stop, combo: comboIndex(p.toggles, p.current.toggles), net: NaN };
	current.net = p.outcomes[current.combo]?.[current.stop]?.net ?? NaN;
	let best = { stop: 0, combo: 0, net: -Infinity };
	const bestByCombo = p.outcomes.map((row, combo) => {
		let b = { stop: 0, net: -Infinity };
		row.forEach((o, stop) => {
			if (o.net > b.net) b = { stop, net: o.net };
			if (o.net > best.net) best = { stop, combo, net: o.net };
		});
		return b;
	});
	const bands = p.outcomes.map((row) => row.flatMap((o, stop) => (policyCredit(o.net, best.net, current.net) >= 1 ? [stop] : [])));
	return { best, current, bands, bestByCombo };
}
