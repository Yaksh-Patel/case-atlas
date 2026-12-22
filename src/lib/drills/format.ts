// How drills write figures: US-dollar money, percentages and counts, trimmed to what is needed
// ("$4.50", "12.5%", "1,200"), with a real minus sign. Case-kit's formats fix the decimals (and
// have no cents), which would print "25.0%" in a sum meant for paper.
import { roundTo } from '#lib/case-kit/format.ts';

const MINUS = '−';
const signed = (v: number, s: string) => (v < 0 ? MINUS + s : s);

/** Up to three decimals, trailing zeros dropped. */
export function num(v: number): string {
	const r = roundTo(v, 3);
	return signed(r, Math.abs(r).toLocaleString('en-US', { maximumFractionDigits: 3 }));
}

/** "$1,200" when whole, else with cents. */
export function usd(v: number): string {
	const r = roundTo(v, 2);
	const d = Number.isInteger(r) ? 0 : 2;
	return signed(r, `$${Math.abs(r).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`);
}

/** A percentage held as a percent number: 12.5 → "12.5%". */
export const pct = (v: number) => `${num(v)}%`;

/** Whether v is exact at d decimals (so the sum comes out clean on paper). */
export const clean = (v: number, d: number) => Math.abs(v * 10 ** d - Math.round(v * 10 ** d)) < 1e-6;
