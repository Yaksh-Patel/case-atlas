// The net curve's geometry (DESIGN.md §4 → PolicySimulator): the y window, its ticks and where the
// point labels go. Pure, so it is unit-tested in node; PolicySimulator.svelte draws the result.
import { niceStep } from '#lib/components/views/scale.ts';

export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}
export interface Pt {
	x: number;
	y: number;
}

/**
 * The y range to draw. Scoring happens between today's net and the best one, so the plot goes no
 * lower than four times that gap under the best: a curve that falls away to −$10M would otherwise
 * squash the part being judged into a flat line. `clipped` says that some values are lower than
 * drawn, which the chart then says too.
 */
export function yWindow(nets: number[], best: number, today: number): { lo: number; hi: number; clipped: boolean } {
	const min = Math.min(...nets, today);
	const max = Math.max(...nets, best);
	const room = best - today;
	const floor = best - 4 * room;
	// Not worth cutting for a sliver: half a gap more is simply shown.
	const clipped = room > 0 && min < floor - 0.5 * room;
	const lo = clipped ? floor : min;
	const span = max - lo || Math.abs(max) * 0.2 || 1;
	return { lo: lo - (clipped ? 0 : 0.08 * span), hi: max + 0.14 * span, clipped };
}

/** The nice values inside [lo, hi]: about three, and never fewer than two. */
export function ticksIn(lo: number, hi: number): number[] {
	let out: number[] = [];
	for (const parts of [3.2, 4.2, 6]) {
		const step = niceStep((hi - lo) / parts);
		out = [];
		for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + 1e-9 * step; k++) out.push(Number((k * step).toPrecision(12)) || 0);
		if (out.length > 1) break;
	}
	return out;
}

/** An SVG path through the points, cut where it goes under `floor` (y grows downwards). */
export function pathAbove(line: Pt[], floor: number): string {
	const at = (p: Pt) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
	const cross = (a: Pt, b: Pt): Pt => ({ x: a.x + ((b.x - a.x) * (floor - a.y)) / (b.y - a.y), y: floor });
	let d = '';
	line.forEach((b, i) => {
		const a = line[i - 1];
		const shown = b.y <= floor;
		if (!a || a.y > floor) {
			// Starting, or still under: come up through the floor if this point is above it.
			if (shown) d += a ? `M${at(cross(a, b))} L${at(b)} ` : `M${at(b)} `;
		} else d += `L${at(shown ? b : cross(a, b))} `;
	});
	return d.trim();
}

/** Points every few px along straight segments: what a label should keep clear of. */
export function samples(line: Pt[], every = 6): Pt[] {
	return line.flatMap((b, i) => {
		if (!i) return [b];
		const a = line[i - 1];
		const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / every));
		return Array.from({ length: n }, (_, k) => ({ x: a.x + ((b.x - a.x) * (k + 1)) / n, y: a.y + ((b.y - a.y) * (k + 1)) / n }));
	});
}

const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (p: Pt, b: Box) => p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h;

/** Places around a point for a label of w × h, best first; `gap` clears the marker. */
export function around(p: Pt, w: number, h: number, gap = 10): Pt[] {
	const up = p.y - gap - h;
	const down = p.y + gap;
	return [
		{ x: p.x - w / 2, y: up },
		{ x: p.x - w / 2, y: down },
		{ x: p.x + gap, y: p.y - h / 2 },
		{ x: p.x - gap - w, y: p.y - h / 2 },
		{ x: p.x + 4, y: up },
		{ x: p.x - 4 - w, y: up },
		{ x: p.x + 4, y: down },
		{ x: p.x - 4 - w, y: down },
		{ x: p.x - w / 2, y: up - h },
		{ x: p.x - w / 2, y: down + h }
	];
}

/**
 * Top-left corners for labels, placed in order. Each takes its first spot that is clear; running
 * into a marker or another label is far worse than crossing a line.
 */
export function placeLabels(labels: { w: number; h: number; spots: Pt[] }[], markers: Box[], line: Pt[], area: Box): Pt[] {
	const taken = [...markers];
	return labels.map(({ w, h, spots }) => {
		let best = { x: area.x, y: area.y };
		let least = Infinity;
		spots.forEach((s, i) => {
			const box = {
				x: Math.min(area.x + area.w - w, Math.max(area.x, s.x)),
				y: Math.min(area.y + area.h - h, Math.max(area.y, s.y)),
				w,
				h
			};
			const cost = 100 * taken.filter((t) => hits(box, t)).length + 2 * Math.min(8, line.filter((p) => inside(p, box)).length) + 0.1 * i;
			if (cost < least) {
				least = cost;
				best = { x: box.x, y: box.y };
			}
		});
		taken.push({ ...best, w, h });
		return best;
	});
}
