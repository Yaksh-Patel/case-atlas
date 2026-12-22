// Experiment design and quasi-experiment statistics (CONTENT.md §6, EXP "designs"): planning,
// repeated looks, interactions, pre-period adjustment and difference-in-differences. Pure and
// deterministic: no simulation, so a case's figures never depend on a random stream here.
import { compareArms, compareMeans, normalCdf, normalQuantile, twoSidedP, type ArmComparison, type ArmStats } from './stats.ts';

// ───────────────────────── Planning ─────────────────────────

export interface PlanInput {
	/** Per-unit variance under control and treatment: p(1 − p) for a rate, sd² for a mean. */
	varControl: number;
	varTreatment: number;
	/** Smallest effect worth detecting, absolute (a ratio for rates). */
	mde: number;
	/** Two-sided. */
	alpha: number;
	power: number;
	/** Share of enrolled units sent to treatment. */
	treatmentShare: number;
}

/** Enrolled units needed (both arms), two-sided z-test; each arm is rounded up. */
export function sampleSize(p: PlanInput): { control: number; treatment: number; total: number } {
	const s = p.treatmentShare;
	const k = (normalQuantile(1 - p.alpha / 2) + normalQuantile(p.power)) ** 2;
	const total = (k * (p.varControl / (1 - s) + p.varTreatment / s)) / p.mde ** 2;
	const control = Math.ceil(total * (1 - s) - 1e-9);
	const treatment = Math.ceil(total * s - 1e-9);
	return { control, treatment, total: control + treatment };
}

/** Power for a true absolute effect with the given arm sizes (the far tail is ignored). */
export function powerFor(effect: number, nControl: number, nTreatment: number, varControl: number, varTreatment: number, alpha = 0.05): number {
	const se = Math.sqrt(varControl / nControl + varTreatment / nTreatment);
	return normalCdf(Math.abs(effect) / se - normalQuantile(1 - alpha / 2));
}

// ───────────────────────── Repeated looks ─────────────────────────

/**
 * The chance that |z| crosses its bound at any look when there is no effect (Armitage, McPherson
 * and Rowe's recursion on a grid). `fractions` are the shares of the planned sample at each look,
 * ascending; `bounds` the |z| that stops the test there.
 */
export function crossingProbability(fractions: number[], bounds: number[], cells = 400): number {
	const phi = (x: number, v: number) => Math.exp((-x * x) / (2 * v)) / Math.sqrt(2 * Math.PI * v);
	// Score scale: S_k has variance t_k, and z_k = S_k / √t_k.
	let xs: number[] = [];
	let f: number[] = [];
	let inside = 1;
	fractions.forEach((t, k) => {
		const edge = bounds[k] * Math.sqrt(t);
		const h = (2 * edge) / cells;
		const next = Array.from({ length: cells + 1 }, (_, i) => -edge + i * h);
		const v = t - (k ? fractions[k - 1] : 0);
		// The previous step's Simpson weights are folded into f, so each density is a plain sum.
		const dens = next.map((x) => (k ? xs.reduce((a, y, j) => a + f[j] * phi(x - y, v), 0) : phi(x, v)));
		const w = next.map((_, i) => ((i === 0 || i === cells ? 1 : i % 2 ? 4 : 2) * h) / 3);
		inside = dens.reduce((a, d, i) => a + d * w[i], 0);
		xs = next;
		f = dens.map((d, i) => d * w[i]);
	});
	return 1 - inside;
}

/**
 * The bounds that keep the overall false-positive rate at alpha. `pocock`: the same |z| at every
 * look. `obrien-fleming`: very strict early, close to the ordinary bar at the last look.
 */
export function plannedBounds(fractions: number[], alpha: number, shape: 'pocock' | 'obrien-fleming'): number[] {
	const at = (c: number) => fractions.map((t) => (shape === 'pocock' ? c : c / Math.sqrt(t / fractions[fractions.length - 1])));
	let lo = normalQuantile(1 - alpha / 2);
	let hi = 6;
	for (let i = 0; i < 40; i++) {
		const mid = (lo + hi) / 2;
		if (crossingProbability(fractions, at(mid), 160) > alpha) lo = mid;
		else hi = mid;
	}
	return at((lo + hi) / 2);
}

// ───────────────────────── Segments ─────────────────────────

export interface Interaction {
	/** Effect in the segment, effect in the rest, and segment − rest. */
	segment: number;
	rest: number;
	diff: number;
	ci: [number, number];
	z: number;
	p: number;
}

/** Does the effect differ between a segment and everyone else? (difference of the two effects) */
export function interactionTest(kind: 'proportion' | 'mean', seg: { control: ArmStats; treatment: ArmStats }, rest: { control: ArmStats; treatment: ArmStats }, alpha = 0.05): Interaction {
	const k = normalQuantile(1 - alpha / 2);
	const a = compareArms(kind, seg.control, seg.treatment, alpha);
	const b = compareArms(kind, rest.control, rest.treatment, alpha);
	const se = Math.hypot((a.ci[1] - a.diff) / k, (b.ci[1] - b.diff) / k);
	const diff = a.diff - b.diff;
	const z = se > 0 ? diff / se : 0;
	return { segment: a.diff, rest: b.diff, diff, ci: [diff - k * se, diff + k * se], z, p: twoSidedP(z) };
}

export function bonferroni(ps: number[]): number[] {
	return ps.map((p) => Math.min(1, p * ps.length));
}

/** Benjamini–Hochberg adjusted p-values, in the input's order. */
export function benjaminiHochberg(ps: number[]): number[] {
	const order = ps.map((p, i) => [p, i] as const).sort((a, b) => b[0] - a[0]);
	const out = new Array<number>(ps.length);
	let min = 1;
	order.forEach(([p, i], r) => {
		min = Math.min(min, (p * ps.length) / (ps.length - r));
		out[i] = min;
	});
	return out;
}

/** The chance of at least one false positive across `k` independent tests. */
export const anyFalsePositive = (k: number, alpha = 0.05) => 1 - (1 - alpha) ** k;

// ───────────────────────── Pre-period adjustment ─────────────────────────

/** An arm's outcome y (`sum`, `sumSq`) with the same units' pre-period value x. */
export interface PairedArm {
	n: number;
	sum: number;
	sumSq: number;
	sumX: number;
	sumXX: number;
	sumXY: number;
}

export interface Adjusted {
	/** Slope of y on x, pooled within arms. */
	theta: number;
	/** Within-arm correlation of y with x. */
	rho: number;
	/** Share of the variance removed: ρ². */
	removed: number;
	raw: ArmComparison;
	adjusted: ArmComparison;
}

/** CUPED: y − θ(x − x̄), then the ordinary comparison of means. */
export function adjustForPrePeriod(c: PairedArm, t: PairedArm, alpha = 0.05): Adjusted {
	const within = (f: (a: PairedArm) => number) => f(c) + f(t);
	const sxx = within((a) => a.sumXX - a.sumX ** 2 / a.n);
	const sxy = within((a) => a.sumXY - (a.sumX * a.sum) / a.n);
	const syy = within((a) => a.sumSq - a.sum ** 2 / a.n);
	const theta = sxx > 0 ? sxy / sxx : 0;
	const rho = sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
	const xbar = (c.sumX + t.sumX) / (c.n + t.n);
	const adj = (a: PairedArm): ArmStats => {
		// w = y − θx + θx̄, expanded into its sum and sum of squares
		const k = theta * xbar;
		const sum = a.sum - theta * a.sumX + a.n * k;
		const sumSq = a.sumSq + theta ** 2 * a.sumXX + a.n * k * k - 2 * theta * a.sumXY + 2 * k * a.sum - 2 * k * theta * a.sumX;
		return { n: a.n, sum, sumSq };
	};
	return { theta, rho, removed: rho * rho, raw: compareMeans(c, t, alpha), adjusted: compareMeans(adj(c), adj(t), alpha) };
}

// ───────────────────────── Difference-in-differences ─────────────────────────

/** Least-squares slope of a series on 0, 1, 2, … with its standard error. */
export function slope(ys: number[]): { slope: number; se: number } {
	const n = ys.length;
	const mx = (n - 1) / 2;
	const my = ys.reduce((a, b) => a + b, 0) / n;
	const sxx = ys.reduce((a, _, i) => a + (i - mx) ** 2, 0);
	const b = ys.reduce((a, y, i) => a + (i - mx) * (y - my), 0) / sxx;
	const rss = ys.reduce((a, y, i) => a + (y - my - b * (i - mx)) ** 2, 0);
	return { slope: b, se: n > 2 ? Math.sqrt(rss / (n - 2) / sxx) : Infinity };
}

/**
 * Were two groups already moving apart before the change? The slope of (treated − comparison) over
 * the pre-period; `parallel` when it is within `k` standard errors of zero.
 */
export function preTrend(treated: number[], comparison: number[], k = 3): { gapSlope: number; z: number; parallel: boolean } {
	const s = slope(treated.map((y, i) => y - comparison[i]));
	const z = s.se > 0 ? s.slope / s.se : 0;
	return { gapSlope: s.slope, z, parallel: Math.abs(z) <= k };
}

export interface GroupMeans {
	before: number;
	after: number;
}

export function diffInDiff(treated: GroupMeans, comparison: GroupMeans): number {
	return treated.after - treated.before - (comparison.after - comparison.before);
}
