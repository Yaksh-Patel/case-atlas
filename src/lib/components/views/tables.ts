// Every chart's numbers as a table: the visually hidden table screen readers get, and the one
// "View as table" shows (DESIGN.md §4). Built from the same data the chart draws, so the two
// can't disagree.
import type { Fmt } from '#lib/case-kit/format.ts';
import type { BarsData, FunnelData, TableData, TilesData, TrendData } from '#lib/case-kit/types.ts';
import { change } from './fmt.ts';

/** What the two periods are called. Cut data doesn't name them, so the default is generic. */
export interface Periods {
	before: string;
	after: string;
}
export const PERIODS: Periods = { before: 'Before', after: 'After' };

/** Per-cell format overrides (row id → column id → format), for tables whose rows differ in unit. */
export type CellFormats = Record<string, Record<string, Fmt>>;

export interface ViewTable {
	data: TableData;
	formats?: CellFormats;
}

/** A funnel segment: counts at each step, then step conversion (this step over the one before). */
export function funnelTable(segment: FunnelData['segments'][number], p: Periods = PERIODS): ViewTable {
	const steps = segment.steps;
	const conv = (i: number, k: 'before' | 'after') => (i === 0 || !steps[i - 1][k] ? null : steps[i][k] / steps[i - 1][k]);
	return {
		data: {
			view: 'table',
			columns: [
				{ id: 'before', label: p.before, group: 'Reaching the step', format: 'int' },
				{ id: 'after', label: p.after, group: 'Reaching the step', format: 'int' },
				{ id: 'convBefore', label: p.before, group: 'Of the step before', format: 'pct1' },
				{ id: 'convAfter', label: p.after, group: 'Of the step before', format: 'pct1' }
			],
			rows: steps.map((s, i) => ({
				id: s.id,
				label: s.label,
				values: { before: s.before, after: s.after, convBefore: conv(i, 'before'), convAfter: conv(i, 'after') }
			}))
		}
	};
}

export function barsTable(d: BarsData, p: Periods = PERIODS): ViewTable {
	const hasN = d.categories.some((c) => c.nBefore !== undefined || c.nAfter !== undefined);
	return {
		data: {
			view: 'table',
			columns: [
				{ id: 'before', label: p.before, group: d.measure, format: d.format },
				{ id: 'after', label: p.after, group: d.measure, format: d.format },
				...(hasN
					? [
							{ id: 'nBefore', label: p.before, group: 'Base (n)', format: 'int' as const },
							{ id: 'nAfter', label: p.after, group: 'Base (n)', format: 'int' as const }
						]
					: [])
			],
			rows: d.categories.map((c) => ({
				id: c.id,
				label: c.label,
				values: { before: c.before, after: c.after, ...(hasN ? { nBefore: c.nBefore ?? null, nAfter: c.nAfter ?? null } : {}) }
			}))
		}
	};
}

/** Tiles differ in unit row by row, so each row carries its own formats. */
export function tilesTable(d: TilesData, p: Periods = PERIODS): ViewTable {
	const formats: CellFormats = {};
	const rows = d.tiles.map((t) => {
		const ch = change(t.before, t.after, t.format);
		formats[t.id] = { before: t.format, after: t.format, change: ch.fmt };
		return { id: t.id, label: t.label, values: { before: t.before, after: t.after, change: ch.value } };
	});
	return {
		data: {
			view: 'table',
			columns: [
				{ id: 'before', label: p.before, format: 'int' },
				{ id: 'after', label: p.after, format: 'int' },
				{ id: 'change', label: 'Change', format: 'rel1' }
			],
			rows
		},
		formats
	};
}

/** One row per point (its x label and period), one column per series. */
export function trendTable(d: TrendData, p: Periods = PERIODS): ViewTable {
	const first = d.series[0]?.points ?? [];
	return {
		data: {
			view: 'table',
			columns: d.series.map((s) => ({ id: s.id, label: s.label, format: d.format })),
			rows: first.map((pt, i) => ({
				id: `p${i}`,
				label: `${pt.x} · ${pt.period === 'before' ? p.before : p.after}`,
				values: Object.fromEntries(d.series.map((s) => [s.id, s.points[i]?.value ?? null]))
			}))
		}
	};
}
