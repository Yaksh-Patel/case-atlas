// Pure geometry for the hand-written charts (DESIGN.md §4: no chart library). Kept out of the
// components so the numbers can be unit-tested.
import type { Column } from '#lib/case-kit/types.ts';

const NICE = [1, 2, 2.5, 5, 10];

/** The smallest "nice" step (1, 2, 2.5, 5 × 10^k) at or above `raw`. */
export function niceStep(raw: number): number {
	if (!(raw > 0) || !Number.isFinite(raw)) return 1;
	const p = 10 ** Math.floor(Math.log10(raw));
	const f = raw / p;
	// Float noise: 0.3 / 0.1 is 2.9999999999999996.
	const m = NICE.find((n) => n >= f - 1e-9) ?? 10;
	return clean(m * p);
}

function nextNice(step: number): number {
	const p = 10 ** Math.floor(Math.log10(step));
	const f = Math.round((step / p) * 1e9) / 1e9;
	const i = NICE.indexOf(f);
	return clean(i >= 0 && i < NICE.length - 1 ? NICE[i + 1] * p : 2 * step);
}

const clean = (x: number) => Number(x.toPrecision(12));

/**
 * Three y-axis ticks (DESIGN.md §4, TrendChart) evenly spaced on a nice step, covering
 * [min, max]. With `zero` the axis starts at 0 (bars always do; trend lines may not, and then
 * the chart says so).
 */
export function yTicks(min: number, max: number, zero = false): [number, number, number] {
	if (zero) min = Math.min(0, min);
	if (max === min) {
		const pad = Math.abs(max) > 0 ? Math.abs(max) * 0.1 : 1;
		max += pad;
		if (!zero) min -= pad;
	}
	let step = niceStep((max - min) / 2);
	for (let guard = 0; guard < 40; guard++) {
		const lo = zero && min >= 0 ? 0 : clean(Math.floor(min / step + 1e-9) * step);
		if (lo + 2 * step >= max - 1e-9) return [lo, clean(lo + step), clean(lo + 2 * step)];
		step = nextNice(step);
	}
	return [min, (min + max) / 2, max];
}

/**
 * Whether two series read honestly on one y axis. When one series' own range would be squeezed
 * into under a quarter of the shared axis (a search index near 100 beside a count of 1–5), the
 * chart draws one panel per series instead of a second axis.
 */
export function shareAxis(a: number[], b: number[]): boolean {
	const span = (v: number[]) => Math.max(...v) - Math.min(...v);
	const all = [...a, ...b];
	const union = span(all);
	if (union === 0) return true;
	return span(a) / union >= 0.25 && span(b) / union >= 0.25;
}

/** Show every `n`th x label so labels of `labelPx` don't collide across `plotPx`. */
export function labelEvery(count: number, plotPx: number, labelPx: number): number {
	if (count <= 1 || plotPx <= 0) return 1;
	const gap = plotPx / (count - 1);
	return Math.max(1, Math.ceil(labelPx / gap));
}

/** The index of the point nearest `x` px, for points spread evenly over [left, left + width]. */
export function nearestIndex(x: number, count: number, left: number, width: number): number {
	if (count <= 1 || width <= 0) return 0;
	const i = Math.round(((x - left) / width) * (count - 1));
	return Math.min(count - 1, Math.max(0, i));
}

/** Lines of at most `chars` characters, broken at spaces (a word longer than that keeps its line). */
export function wrapWords(text: string, chars: number): string[] {
	const lines: string[] = [];
	let line = '';
	for (const word of text.split(/\s+/).filter(Boolean)) {
		if (line && (line + ' ' + word).length > chars) {
			lines.push(line);
			line = word;
		} else line = line ? line + ' ' + word : word;
	}
	if (line) lines.push(line);
	return lines;
}

/** Nudge label y positions apart so no two are closer than `gap`, keeping their order. */
export function spread(ys: number[], gap: number): number[] {
	const order = ys.map((y, i) => [y, i] as const).sort((p, q) => p[0] - q[0]);
	const out = [...ys];
	let prev = -Infinity;
	for (const [y, i] of order) {
		const v = Math.max(y, prev + gap);
		out[i] = v;
		prev = v;
	}
	return out;
}

export interface ColumnGroup {
	/** The header over these columns; null for columns outside any group. */
	label: string | null;
	columns: Column[];
}

/** Consecutive runs of columns with the same `group`, in order (the table's top header row). */
export function splitGroups(columns: Column[]): ColumnGroup[] {
	const out: ColumnGroup[] = [];
	for (const c of columns) {
		const label = c.group ?? null;
		const last = out.at(-1);
		if (last && last.label === label) last.columns.push(c);
		else out.push({ label, columns: [c] });
	}
	return out;
}

/** The distinct named groups, in order: the switcher's options. */
export function groupNames(columns: Column[]): string[] {
	return [...new Set(columns.flatMap((c) => (c.group ? [c.group] : [])))];
}

/** The columns shown when one group is picked: that group's, plus any ungrouped (key) columns. */
export function columnsFor(columns: Column[], group: string | null): Column[] {
	return group === null ? columns : columns.filter((c) => !c.group || c.group === group);
}

/**
 * The roomiest density (0 roomy, 1 compact, 2 tight) at which the chosen columns fit in `room` px,
 * or null when none does. `mins[d]` holds each column's least width at density d, the row labels
 * first; `cols` are indexes into the data columns (null = all of them).
 */
export function densityFor(mins: number[][], cols: number[] | null, room: number): number | null {
	const d = mins.findIndex((m) => {
		const need = cols ? cols.reduce((s, i) => s + (m[i + 1] ?? 0), m[0] ?? 0) : m.reduce((s, x) => s + x, 0);
		return need <= room + 0.5;
	});
	return d < 0 ? null : d;
}

export interface TableView {
	id: string;
	label: string;
	columns: Column[];
	/** The density it fits at; null when it can't. */
	density: number | null;
}

const isShare = (c: Column) => c.format === 'pct1' || c.format === 'pct2';

/** A group's columns in two: counts and shares when it holds both, else down the middle. */
function halves(own: Column[]): { suffix: string; columns: Column[] }[] {
	const shares = own.filter(isShare);
	const counts = own.filter((c) => !isShare(c));
	if (shares.length && counts.length)
		return [
			{ suffix: '', columns: counts },
			{ suffix: ', share', columns: shares }
		];
	const mid = Math.ceil(own.length / 2);
	return [
		{ suffix: ', 1 of 2', columns: own.slice(0, mid) },
		{ suffix: ', 2 of 2', columns: own.slice(mid) }
	];
}

/** The switcher's views: one per named group, or two for a group that doesn't fit at any density. */
export function tableViews(columns: Column[], mins: number[][], room: number): TableView[] {
	const at = (cols: Column[]) => densityFor(mins, cols.map((c) => columns.indexOf(c)), room);
	return groupNames(columns).flatMap((g) => {
		const cols = columnsFor(columns, g);
		const density = at(cols);
		const own = cols.filter((c) => c.group === g);
		if (density !== null || own.length < 2) return [{ id: g, label: g, columns: cols, density }];
		return halves(own).map((h) => {
			const part = cols.filter((c) => !c.group || h.columns.includes(c));
			return { id: g + h.suffix, label: g + h.suffix, columns: part, density: at(part) };
		});
	});
}
