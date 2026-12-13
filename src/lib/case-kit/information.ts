// Investigation scoring (PRODUCT.md → Scoring; Yaksh chose "partials don't stack", 2026-12-13):
// a hypothesis's resolution is the strongest single opened cut on it (2 → 1, 1 → 0.5, 0 → 0);
// information = Σ weight × resolution; the score is 20 × information / best-in-budget.

export type Strength = 0 | 1 | 2;
export interface EvidenceMatrix {
	hypotheses: { id: string; weight: number }[];
	cuts: { id: string; evidence: Record<string, Strength> }[];
}

export function information(m: EvidenceMatrix, opened: string[]): number {
	const cuts = m.cuts.filter((c) => opened.includes(c.id));
	let info = 0;
	for (const h of m.hypotheses) {
		const best = Math.max(0, ...cuts.map((c) => c.evidence[h.id] ?? 0));
		info += (h.weight * best) / 2;
	}
	return info;
}

function* combinations<T>(items: T[], k: number, start = 0, acc: T[] = []): Generator<T[]> {
	if (acc.length === k) {
		yield [...acc];
		return;
	}
	for (let i = start; i < items.length; i++) {
		acc.push(items[i]);
		yield* combinations(items, k, i + 1, acc);
		acc.pop();
	}
}

export interface BudgetAnalysis {
	best: number;
	bestSets: string[][];
	/** Every set of exactly `budget` cuts, with its information, best first. */
	sets: { cuts: string[]; info: number }[];
	bestSingle: { cut: string; info: number };
}

/** Brute force over every set of `budget` cuts (more cuts never lower information). */
export function analyseBudget(m: EvidenceMatrix, budget: number): BudgetAnalysis {
	const ids = m.cuts.map((c) => c.id);
	const k = Math.min(budget, ids.length);
	const sets = [...combinations(ids, k)].map((cuts) => ({ cuts, info: information(m, cuts) }));
	sets.sort((a, b) => b.info - a.info || a.cuts.join().localeCompare(b.cuts.join()));
	const best = sets[0]?.info ?? 0;
	const singles = ids.map((id) => ({ cut: id, info: information(m, [id]) })).sort((a, b) => b.info - a.info);
	return { best, bestSets: sets.filter((s) => s.info === best).map((s) => s.cuts), sets, bestSingle: singles[0] };
}

export function investigationScore(m: EvidenceMatrix, best: number, opened: string[]): number {
	return best === 0 ? 0 : (20 * information(m, opened)) / best;
}
