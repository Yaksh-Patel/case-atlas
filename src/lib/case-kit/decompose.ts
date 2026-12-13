// The site's one mix/rate convention (CONTENT.md §6):
//   mix  = Σ Δshare × old rate
//   rate = Σ new share × Δrate
// mix + rate = new blended − old blended, exactly.

export interface Segment {
	id: string;
	before: { n: number; x: number }; // denominator, numerator
	after: { n: number; x: number };
}

export interface Decomposition {
	before: number;
	after: number;
	total: number;
	mix: number;
	rate: number;
	bySegment: Record<string, { mix: number; rate: number; shareBefore: number; shareAfter: number; rateBefore: number; rateAfter: number }>;
}

export function decompose(segments: Segment[]): Decomposition {
	const n0 = segments.reduce((a, s) => a + s.before.n, 0);
	const n1 = segments.reduce((a, s) => a + s.after.n, 0);
	const x0 = segments.reduce((a, s) => a + s.before.x, 0);
	const x1 = segments.reduce((a, s) => a + s.after.x, 0);
	const bySegment: Decomposition['bySegment'] = {};
	let mix = 0;
	let rate = 0;
	for (const s of segments) {
		const s0 = s.before.n / n0;
		const s1 = s.after.n / n1;
		const r0 = s.before.x / s.before.n;
		const r1 = s.after.x / s.after.n;
		const m = (s1 - s0) * r0;
		const r = s1 * (r1 - r0);
		mix += m;
		rate += r;
		bySegment[s.id] = { mix: m, rate: r, shareBefore: s0, shareAfter: s1, rateBefore: r0, rateAfter: r1 };
	}
	return { before: x0 / n0, after: x1 / n1, total: x1 / n1 - x0 / n0, mix, rate, bySegment };
}

/** Mix effect from displayed (rounded) shares and rates, as a solver would compute it. */
export function mixFromDisplayed(rows: { shareBefore: number; shareAfter: number; rateBefore: number }[]): number {
	return rows.reduce((a, r) => a + (r.shareAfter - r.shareBefore) * r.rateBefore, 0);
}
