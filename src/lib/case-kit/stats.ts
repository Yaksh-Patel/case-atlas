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
