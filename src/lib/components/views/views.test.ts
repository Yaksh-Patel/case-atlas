import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CutData, TableData } from '#lib/case-kit/types.ts';
import { change, compact, direction } from './fmt.ts';
import { columnsFor, densityFor, groupNames, labelEvery, nearestIndex, niceStep, shareAxis, splitGroups, spread, tableViews, wrapWords, yTicks } from './scale.ts';
import { barsTable, funnelTable, tilesTable, trendTable } from './tables.ts';

describe('compact', () => {
	it('abbreviates counts and money from 10,000, to 3 significant figures', () => {
		expect(compact(912_652, 'int')).toBe('913K');
		expect(compact(1_240_000, 'int')).toBe('1.24M');
		expect(compact(412_300, 'usd0')).toBe('$412K');
		expect(compact(-56_592, 'int')).toBe('−56.6K');
		expect(compact(9_999, 'int')).toBe('9,999');
	});
	it('says 1M, not 1000K', () => {
		expect(compact(999_700, 'int')).toBe('1M');
	});
	it('never abbreviates rates, deltas or indices', () => {
		expect(compact(0.14653, 'pct2')).toBe('14.65%');
		expect(compact(-76.2, 'bps')).toBe('−76 bps');
		expect(compact(0.12, 'rel1')).toBe('+12.0%');
		expect(compact(101.3, 'idx1')).toBe('101.3');
		expect(compact(null, 'int')).toBe('—');
	});
});

describe('direction and change', () => {
	it('reads direction from the displayed value', () => {
		expect(direction(11.2, 'bps')).toBe('up');
		expect(direction(-0.4, 'bps')).toBe('flat');
		expect(direction(-75.7, 'bps')).toBe('down');
		expect(direction(null, 'bps')).toBe('flat');
	});
	it('moves rates in pp and counts in relative percent, from displayed figures', () => {
		const pp = change(0.96067, 0.96307, 'pct1');
		expect(pp.fmt).toBe('pp1');
		expect(pp.value).toBeCloseTo(0.2, 9); // 96.1% → 96.3%
		const rel = change(18_261.48, 18_381.68, 'int');
		expect(rel.fmt).toBe('rel1');
		expect(rel.value).toBeCloseTo(18_382 / 18_261 - 1, 12);
		expect(change(0, 5, 'int').value).toBeNull();
	});
});

describe('scales', () => {
	it('picks nice steps', () => {
		expect(niceStep(6.15)).toBe(10);
		expect(niceStep(0.3)).toBe(0.5);
		expect(niceStep(2)).toBe(2);
		expect(niceStep(0.021)).toBe(0.025);
	});
	it('gives three ticks covering the data', () => {
		expect(yTicks(93.7, 106.0)).toEqual([90, 100, 110]);
		expect(yTicks(1, 5)).toEqual([0, 2.5, 5]);
		expect(yTicks(0.10, 0.16, true)).toEqual([0, 0.1, 0.2]);
		for (const [lo, hi] of [
			[3, 3],
			[-4, 7],
			[0.1013, 0.1062],
			[1234, 98765]
		]) {
			const t = yTicks(lo, hi);
			expect(t[0]).toBeLessThanOrEqual(lo);
			expect(t[2]).toBeGreaterThanOrEqual(hi);
			expect(t[2] - t[1]).toBeCloseTo(t[1] - t[0], 9);
		}
	});
	it('splits series onto panels when one would be squeezed flat', () => {
		expect(shareAxis([93, 99, 106], [1, 3, 5])).toBe(false);
		expect(shareAxis([0.1, 0.12], [0.11, 0.13])).toBe(true);
	});
	it('spaces x labels and finds the nearest point', () => {
		expect(labelEvery(14, 290, 36)).toBe(2);
		expect(labelEvery(14, 900, 36)).toBe(1);
		expect(nearestIndex(0, 14, 40, 260)).toBe(0);
		expect(nearestIndex(40 + 130, 14, 40, 260)).toBe(7);
		expect(nearestIndex(999, 14, 40, 260)).toBe(13);
	});
	it('wraps labels at spaces and spreads close labels apart', () => {
		expect(wrapWords('Competitor promotions live', 12)).toEqual(['Competitor', 'promotions', 'live']);
		expect(wrapWords('Treatment', 4)).toEqual(['Treatment']);
		expect(spread([50, 52, 10], 14)).toEqual([50, 64, 10]);
	});
});

describe('column groups', () => {
	const columns: TableData['columns'] = [
		{ id: 'key', label: 'Build', format: 'text' },
		{ id: 'sB', label: 'Last week', group: 'Sessions', format: 'int' },
		{ id: 'sA', label: 'This week', group: 'Sessions', format: 'int' },
		{ id: 'cB', label: 'Last week', group: 'Conversion', format: 'pct2' },
		{ id: 'ch', label: 'Change', group: 'Conversion', format: 'bps' }
	];
	it('splits consecutive runs, ungrouped columns in their own run', () => {
		expect(splitGroups(columns).map((g) => [g.label, g.columns.length])).toEqual([
			[null, 1],
			['Sessions', 2],
			['Conversion', 2]
		]);
		expect(groupNames(columns)).toEqual(['Sessions', 'Conversion']);
	});
	it('keeps ungrouped columns when one group is picked', () => {
		expect(columnsFor(columns, 'Conversion').map((c) => c.id)).toEqual(['key', 'cB', 'ch']);
		expect(columnsFor(columns, null)).toHaveLength(5);
	});
});

describe('table densities and views', () => {
	const columns: TableData['columns'] = [
		{ id: 'n0', label: 'Last week', group: 'Sessions', format: 'int' },
		{ id: 'n1', label: 'This week', group: 'Sessions', format: 'int' },
		{ id: 's0', label: 'Share, last week', group: 'Sessions', format: 'pct1' },
		{ id: 's1', label: 'Share, this week', group: 'Sessions', format: 'pct1' },
		{ id: 'o0', label: 'Last week', group: 'Orders', format: 'int' }
	];
	// Row labels first, then the five columns.
	const mins = [
		[100, 80, 80, 80, 80, 80],
		[80, 60, 60, 60, 60, 60],
		[70, 50, 50, 50, 50, 50]
	];
	it('takes the roomiest density that fits', () => {
		expect(densityFor(mins, null, 500)).toBe(0);
		expect(densityFor(mins, null, 499)).toBe(1);
		expect(densityFor(mins, null, 320)).toBe(2);
		expect(densityFor(mins, null, 319)).toBeNull();
		expect(densityFor(mins, [4], 180)).toBe(0);
	});
	it('offers one view per group while each fits', () => {
		expect(tableViews(columns, mins, 270).map((v) => [v.label, v.columns.length, v.density])).toEqual([
			['Sessions', 4, 2],
			['Orders', 1, 0]
		]);
	});
	it('splits a group that never fits: counts and shares, else in half', () => {
		expect(tableViews(columns, mins, 200).map((v) => [v.label, v.columns.map((c) => c.id), v.density])).toEqual([
			['Sessions', ['n0', 'n1'], 1],
			['Sessions, share', ['s0', 's1'], 1],
			['Orders', ['o0'], 0]
		]);
		const counts = columns.map((c) => ({ ...c, format: 'int' as const }));
		expect(tableViews(counts, mins, 200).map((v) => v.label)).toEqual(['Sessions, 1 of 2', 'Sessions, 2 of 2', 'Orders']);
	});
	it('loses no column when it splits', () => {
		const ids = tableViews(columns, mins, 200).flatMap((v) => v.columns.map((c) => c.id));
		expect(ids).toEqual(columns.map((c) => c.id));
	});
});

describe('chart tables match the case data', () => {
	const json = JSON.parse(readFileSync(new URL('../../../../generated/cases/checkout-conversion-drop.json', import.meta.url), 'utf8'));
	const cut = (id: string) => json.cuts.find((c: { id: string }) => c.id === id).data as CutData;

	it('funnel: counts and step conversion', () => {
		const f = cut('funnel');
		if (f.view !== 'funnel') throw new Error('funnel');
		const t = funnelTable(f.segments[0]);
		expect(t.data.rows).toHaveLength(f.segments[0].steps.length);
		expect(t.data.rows[0].values.convAfter).toBeNull();
		const s = f.segments[0].steps;
		expect(t.data.rows[1].values.convAfter).toBeCloseTo(s[1].after / s[0].after, 12);
	});
	it('bars: one row per bucket, with the base when given', () => {
		const b = cut('buyers');
		if (b.view !== 'bars') throw new Error('bars');
		const t = barsTable(b);
		expect(t.data.columns.map((c) => c.id)).toEqual(['before', 'after', 'nBefore', 'nAfter']);
		expect(t.data.rows.map((r) => r.values.after)).toEqual(b.categories.map((c) => c.after));
	});
	it('tiles: each row in its own unit', () => {
		const d = cut('supply');
		if (d.view !== 'tiles') throw new Error('tiles');
		const t = tilesTable(d);
		expect(t.formats?.inStock).toEqual({ before: 'pct1', after: 'pct1', change: 'pp1' });
		expect(t.formats?.sellers.change).toBe('rel1');
	});
	it('trend: a row per point, a column per series', () => {
		const d = cut('demand');
		if (d.view !== 'trend') throw new Error('trend');
		const t = trendTable(d);
		expect(t.data.rows).toHaveLength(d.series[0].points.length);
		expect(t.data.rows[7].label).toBe('Mon · After');
		expect(Object.keys(t.data.rows[0].values)).toEqual(d.series.map((s) => s.id));
	});
});
