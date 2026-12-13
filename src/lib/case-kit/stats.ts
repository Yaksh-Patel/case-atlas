/** Standard error of the difference of two proportions (independent samples). */
export function seDiff(p1: number, n1: number, p2: number, n2: number): number {
	return Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2);
}

/**
 * "Flat": the change is within `k` standard errors. With noise draws capped at ±2.5 sd, a true
 * zero effect gives |z| ≤ 2.5·√2 ≈ 3.54, so k = 4 makes flatness deterministic.
 */
export const FLAT_K = 4;
export function isFlat(x1: number, n1: number, x2: number, n2: number, k = FLAT_K): boolean {
	const p1 = x1 / n1;
	const p2 = x2 / n2;
	return Math.abs(p2 - p1) <= k * seDiff(p1, n1, p2, n2);
}

/** A change beyond `k` standard errors in the given direction. */
export function isDown(x1: number, n1: number, x2: number, n2: number, k = FLAT_K): boolean {
	const p1 = x1 / n1;
	const p2 = x2 / n2;
	return p1 - p2 > k * seDiff(p1, n1, p2, n2);
}

// ───────────────────────── Experiment statistics (CONTENT.md §6, EXP) ─────────────────────────
// Every lift, interval and p-value in an EXP case comes from here, from counts, never typed.
// Samples in cases are large (thousands per arm), so tests use the normal approximation.

/** Complementary error function (Numerical Recipes erfcc; relative error < 1.2e-7). */
export function erfc(x: number): number {
	const zz = Math.abs(x);
	const t = 1 / (1 + 0.5 * zz);
	const r =
		t *
		Math.exp(
			-zz * zz -
				1.26551223 +
				t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))
		);
	return x >= 0 ? r : 2 - r;
}

/** P(Z ≤ z) for a standard normal. */
export function normalCdf(zv: number): number {
	return 0.5 * erfc(-zv / Math.SQRT2);
}

/** Two-sided p-value of a z statistic. */
export function twoSidedP(zv: number): number {
	return Math.min(1, erfc(Math.abs(zv) / Math.SQRT2));
}

/** The standard normal quantile (Acklam's rational approximation; relative error < 1.2e-9). */
export function normalQuantile(p: number): number {
	if (!(p > 0 && p < 1)) throw new Error(`normalQuantile: p must be in (0, 1), got ${p}`);
	const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
	const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
	const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
	const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
	const lo = 0.02425;
	if (p < lo) {
		const q = Math.sqrt(-2 * Math.log(p));
		return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
	}
	if (p > 1 - lo) return -normalQuantile(1 - p);
	const q = p - 0.5;
	const r = q * q;
	return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** One arm's data for one metric: `x` successes of `n` (proportion), or `sum` / `sumSq` over `n` (mean). */
export interface ArmStats {
	n: number;
	x?: number;
	sum?: number;
	sumSq?: number;
}

export interface ArmComparison {
	/** Control and treatment rate (proportion) or mean. */
	control: number;
	treatment: number;
	/** treatment − control, in the metric's unit (a ratio for proportions). */
	diff: number;
	/** diff ÷ control (relative lift). */
	lift: number;
	/** Two-sided (1 − alpha) interval on diff, unpooled standard error. */
	ci: [number, number];
	/** Test statistic: pooled for proportions, Welch (normal approximation) for means. */
	z: number;
	p: number;
	significant: boolean;
}

/** Two-proportion z-test: pooled z for the p-value, unpooled standard error for the interval. */
export function compareProportions(c: ArmStats, t: ArmStats, alpha = 0.05): ArmComparison {
	const pc = (c.x ?? 0) / c.n;
	const pt = (t.x ?? 0) / t.n;
	const diff = pt - pc;
	const pool = ((c.x ?? 0) + (t.x ?? 0)) / (c.n + t.n);
	const sePool = Math.sqrt(pool * (1 - pool) * (1 / c.n + 1 / t.n));
	const zv = sePool > 0 ? diff / sePool : 0;
	const se = seDiff(pc, c.n, pt, t.n);
	const k = normalQuantile(1 - alpha / 2);
	const p = twoSidedP(zv);
	return { control: pc, treatment: pt, diff, lift: pc ? diff / pc : 0, ci: [diff - k * se, diff + k * se], z: zv, p, significant: p < alpha };
}

/** Sample mean and (n − 1) variance from a sum and a sum of squares. */
export function meanVar(a: ArmStats): { mean: number; variance: number } {
	const mean = (a.sum ?? 0) / a.n;
	const variance = a.n > 1 ? Math.max(0, ((a.sumSq ?? 0) - a.n * mean * mean) / (a.n - 1)) : 0;
	return { mean, variance };
}

/** Difference of means, Welch standard error, normal approximation (large samples). */
export function compareMeans(c: ArmStats, t: ArmStats, alpha = 0.05): ArmComparison {
	const C = meanVar(c);
	const T = meanVar(t);
	const diff = T.mean - C.mean;
	const se = Math.sqrt(C.variance / c.n + T.variance / t.n);
	const zv = se > 0 ? diff / se : 0;
	const k = normalQuantile(1 - alpha / 2);
	const p = twoSidedP(zv);
	return { control: C.mean, treatment: T.mean, diff, lift: C.mean ? diff / C.mean : 0, ci: [diff - k * se, diff + k * se], z: zv, p, significant: p < alpha };
}

export function compareArms(kind: 'proportion' | 'mean', c: ArmStats, t: ArmStats, alpha = 0.05): ArmComparison {
	return kind === 'proportion' ? compareProportions(c, t, alpha) : compareMeans(c, t, alpha);
}

/** Sample-ratio test for two arms: chi-square with one degree of freedom against the planned split. */
export function srmTest(control: number, treatment: number, controlShare = 0.5): { chi2: number; p: number } {
	const n = control + treatment;
	const ec = n * controlShare;
	const et = n - ec;
	const chi2 = (control - ec) ** 2 / ec + (treatment - et) ** 2 / et;
	return { chi2, p: Math.min(1, erfc(Math.sqrt(chi2 / 2))) };
}
