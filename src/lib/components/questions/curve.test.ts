import { describe, expect, it } from 'vitest';
import { around, pathAbove, placeLabels, samples, ticksIn, yWindow, type Box } from './curve.ts';

const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('yWindow', () => {
	it('stops four gains under the best when the curve falls far away (case 0011)', () => {
		const w = yWindow([-7_797_612, -900_000, -236_314, -500_000], -236_314, -622_698);
		expect(w.clipped).toBe(true);
		expect(w.lo).toBeCloseTo(-236_314 - 4 * (622_698 - 236_314));
		expect(w.hi).toBeGreaterThan(-236_314);
	});
	it('shows everything when the curve stays near', () => {
		const w = yWindow([62_556, 117_370, 136_272], 136_272, 117_370);
		expect(w.clipped).toBe(false);
		expect(w.lo).toBeLessThan(62_556);
	});
	it("always holds today's net and the best one", () => {
		for (const [best, today] of [[10, 0], [-5, -900], [3, 3], [0, 0]]) {
			const w = yWindow([best, today, today - 5000], best, today);
			expect(w.lo).toBeLessThanOrEqual(today);
			expect(w.hi).toBeGreaterThan(best);
		}
	});
});

describe('ticksIn', () => {
	it('gives two to five nice values inside the range', () => {
		for (const [lo, hi] of [[-1_781_850, 0], [-114_746, 41_760], [56_000, 146_000], [-0.4, 0.7]]) {
			const t = ticksIn(lo, hi);
			expect(t.length).toBeGreaterThanOrEqual(2);
			expect(t.length).toBeLessThanOrEqual(5);
			expect(t.every((v) => v >= lo - 1e-9 && v <= hi + 1e-9)).toBe(true);
		}
		expect(ticksIn(-114_746, 41_760)).toEqual([-100_000, -50_000, 0]);
	});
});

describe('pathAbove', () => {
	const line = [{ x: 0, y: 200 }, { x: 10, y: 100 }, { x: 20, y: 50 }, { x: 30, y: 250 }, { x: 40, y: 300 }];
	it('cuts the line where it crosses the floor, on the way up and down', () => {
		expect(pathAbove(line, 150)).toBe('M5.0 150.0 L10.0 100.0 L20.0 50.0 L25.0 150.0');
	});
	it('draws it whole when nothing is under the floor, and nothing when all is', () => {
		expect(pathAbove(line, 400)).toBe('M0.0 200.0 L10.0 100.0 L20.0 50.0 L30.0 250.0 L40.0 300.0');
		expect(pathAbove(line, 40)).toBe('');
	});
});

describe('placeLabels', () => {
	const area = { x: 50, y: 0, w: 300, h: 170 };
	const dot = (p: { x: number; y: number }) => ({ x: p.x - 8, y: p.y - 8, w: 16, h: 16 });
	it('keeps You, Today and Full credit apart when the points nearly meet', () => {
		const line = samples([{ x: 50, y: 160 }, { x: 180, y: 30 }, { x: 350, y: 90 }]);
		for (const [a, b] of [
			[{ x: 180, y: 30 }, { x: 190, y: 33 }],
			[{ x: 180, y: 30 }, { x: 180, y: 30 }],
			[{ x: 50, y: 160 }, { x: 60, y: 150 }],
			[{ x: 350, y: 90 }, { x: 340, y: 88 }]
		]) {
			const sizes = [22, 37, 80].map((w) => ({ w, h: 15 }));
			const at = placeLabels(
				[
					{ ...sizes[0], spots: around(a, 22, 15) },
					{ ...sizes[1], spots: around(b, 37, 15) },
					{ ...sizes[2], spots: [0, 1, 2, 3, 4, 5].map((k) => ({ x: 140, y: 152 - k * 15 })) }
				],
				[dot(a), dot(b)],
				line,
				area
			).map((p, i) => ({ ...p, ...sizes[i] }));
			for (const box of at) {
				expect(box.x).toBeGreaterThanOrEqual(area.x);
				expect(box.x + box.w).toBeLessThanOrEqual(area.x + area.w);
				expect([dot(a), dot(b)].some((d) => overlap(box, d))).toBe(false);
			}
			expect(overlap(at[0], at[1]) || overlap(at[0], at[2]) || overlap(at[1], at[2])).toBe(false);
		}
	});
});
