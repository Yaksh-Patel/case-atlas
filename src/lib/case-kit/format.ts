// Display formats. A value is stored in its natural unit (ratios for rates, bps for basis
// points, dollars for money); the format decides rounding and text. Every check that compares a
// solver's working with a key uses round(), i.e. the figure as displayed.

export type Fmt =
	| 'int' // 12,345
	| 'pct1' // ratio → 14.2%
	| 'pct2' // ratio → 14.21%
	| 'bps' // bps → −54 bps (signed)
	| 'pp1' // pp → +0.5 pp (signed)
	| 'rel1' // ratio → +12.0% (signed relative change)
	| 'usd0' // $1,234
	| 'usdc' // $1.29B, $3.1M, $412K (3 significant figures)
	| 'idx1' // 101.3 (an index)
	| 'text';

const MINUS = '−';

function decimals(fmt: Fmt): number {
	switch (fmt) {
		case 'pct1':
		case 'rel1':
			return 3; // as a ratio
		case 'pct2':
			return 4;
		case 'pp1':
		case 'idx1':
			return 1;
		default:
			return 0;
	}
}

/** Round half away from zero at `d` decimals, robust to float noise. */
export function roundTo(v: number, d: number): number {
	const f = 10 ** d;
	const x = Math.abs(v) * f;
	const r = Math.round(x + 1e-9);
	return (Math.sign(v) * r) / f || 0;
}

/** Three significant figures, for compact money. */
function sig3(v: number): number {
	return v === 0 ? 0 : Number(v.toPrecision(3));
}

/** The number a reader sees, in the value's own unit. */
export function round(v: number, fmt: Fmt): number {
	if (fmt === 'usdc') return sig3(v);
	return roundTo(v, decimals(fmt));
}

function withSign(s: string, v: number, always: boolean): string {
	if (v < 0) return MINUS + s;
	if (always && v > 0) return '+' + s;
	return s;
}

function group(n: number, d = 0): string {
	return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function display(v: number | string | null | undefined, fmt: Fmt): string {
	if (v === null || v === undefined) return '—';
	if (typeof v === 'string') return v;
	const r = round(v, fmt);
	const a = Math.abs(r);
	switch (fmt) {
		case 'int':
			return withSign(group(a), r, false);
		case 'pct1':
			return withSign(group(a * 100, 1) + '%', r, false);
		case 'pct2':
			return withSign(group(a * 100, 2) + '%', r, false);
		case 'bps':
			return withSign(group(a) + ' bps', r, true);
		case 'pp1':
			return withSign(group(a, 1) + ' pp', r, true);
		case 'rel1':
			return withSign(group(a * 100, 1) + '%', r, true);
		case 'usd0':
			return withSign('$' + group(a), r, false);
		case 'usdc': {
			if (a >= 1e9) return withSign('$' + trim(a / 1e9) + 'B', r, false);
			if (a >= 1e6) return withSign('$' + trim(a / 1e6) + 'M', r, false);
			if (a >= 1e3) return withSign('$' + trim(a / 1e3) + 'K', r, false);
			return withSign('$' + group(a), r, false);
		}
		case 'idx1':
			return withSign(group(a, 1), r, false);
		case 'text':
			return String(v);
	}
}

function trim(x: number): string {
	return String(Number(x.toPrecision(3)));
}

/**
 * Largest-remainder rounding of shares (ratios summing to 1) to `d` decimals of a percent,
 * so displayed shares always sum to exactly 100.
 */
export function largestRemainder(shares: number[], d = 1): number[] {
	const unit = 10 ** d; // units per percent
	const total = 100 * unit;
	const raw = shares.map((s) => s * total);
	const floors = raw.map(Math.floor);
	let left = total - floors.reduce((a, b) => a + b, 0);
	const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
	for (const [, i] of order) {
		if (left <= 0) break;
		floors[i]++;
		left--;
	}
	return floors.map((f) => f / total);
}
