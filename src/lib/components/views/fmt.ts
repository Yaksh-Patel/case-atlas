// UI formatting on top of case-kit/format.ts. display() stays the one source of truth for what a
// figure looks like; this adds what the views need around it: compact counts for narrow charts,
// arrows for deltas, and the change between two periods as a reader would compute it.
import { display, round, type Fmt } from '#lib/case-kit/format.ts';

const MINUS = '−';

/** Signed formats: the value is itself a change (a delta column, a "Change" tile line). */
export const isDelta = (fmt: Fmt) => fmt === 'bps' || fmt === 'pp1' || fmt === 'rel1';

/**
 * A count or money figure abbreviated for narrow charts (DESIGN.md §5.3): `913K`, `1.24M`,
 * `$412K`. Only `int` and `usd0` abbreviate, and only from 10,000; rates, deltas and indices
 * never do. Callers use this only where the full value is one tap away (View as table).
 */
export function compact(v: number | null | undefined, fmt: Fmt): string {
	if (v === null || v === undefined || (fmt !== 'int' && fmt !== 'usd0')) return display(v, fmt);
	const r = round(v, fmt);
	const a = Math.abs(r);
	if (a < 10_000) return display(v, fmt);
	let unit = a >= 1e6 ? 'M' : 'K';
	let x = Number((a / (unit === 'M' ? 1e6 : 1e3)).toPrecision(3));
	// 999,600 rounds to "1000K"; say 1M instead.
	if (unit === 'K' && x >= 1000) {
		unit = 'M';
		x = Number((a / 1e6).toPrecision(3));
	}
	const body = (fmt === 'usd0' ? '$' : '') + String(x) + unit;
	return r < 0 ? MINUS + body : body;
}

export type Direction = 'up' | 'down' | 'flat';

/** Which way a figure points, as displayed (a delta that rounds to 0 is flat). */
export function direction(v: number | null | undefined, fmt: Fmt): Direction {
	if (v === null || v === undefined) return 'flat';
	const r = round(v, fmt);
	return r > 0 ? 'up' : r < 0 ? 'down' : 'flat';
}

/** The arrow beside a delta. Decorative: the sign in the text carries the meaning. */
export const ARROW: Record<Direction, string> = { up: '▲', down: '▼', flat: '' };

/**
 * The change from `before` to `after`, computed from the figures as displayed so it agrees with
 * what the reader sees: rates move in percentage points, everything else in relative percent.
 * Null when there is no sensible change (text, a zero base).
 */
export function change(before: number, after: number, fmt: Fmt): { value: number | null; fmt: Fmt } {
	const b = round(before, fmt);
	const a = round(after, fmt);
	switch (fmt) {
		case 'pct1':
		case 'pct2':
			return { value: (a - b) * 100, fmt: 'pp1' };
		case 'bps':
		case 'pp1':
		case 'rel1':
			return { value: a - b, fmt };
		case 'text':
			return { value: null, fmt: 'rel1' };
		default:
			return { value: b === 0 ? null : a / b - 1, fmt: 'rel1' };
	}
}
