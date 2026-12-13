import { largestRemainder, round } from './format.ts';
import type { CutData, Displayed, TableData } from './types.ts';

/** Displayed (rounded) values of a table, with share columns rounded by largest remainder. */
export function displayedTable(t: TableData): Record<string, Record<string, number | null>> {
	const out: Record<string, Record<string, number | null>> = {};
	for (const r of [...t.rows, ...(t.total ? [t.total] : [])]) out[r.id] = {};
	for (const c of t.columns) {
		if (c.share) {
			const vals = t.rows.map((r) => r.values[c.id] ?? 0);
			const lr = largestRemainder(vals, c.format === 'pct2' ? 2 : 1);
			t.rows.forEach((r, i) => (out[r.id][c.id] = lr[i]));
			if (t.total) out[t.total.id][c.id] = t.total.values[c.id] == null ? null : 1;
		} else {
			for (const r of [...t.rows, ...(t.total ? [t.total] : [])]) {
				const v = r.values[c.id];
				out[r.id][c.id] = v == null ? null : round(v, c.format);
			}
		}
	}
	return out;
}

export function makeDisplayed(cuts: Record<string, CutData>): Displayed {
	const tables = new Map<string, ReturnType<typeof displayedTable>>();
	const get = (id: string): CutData => {
		const c = cuts[id];
		if (!c) throw new Error(`no cut "${id}"`);
		return c;
	};
	return {
		cell(cut, row, column) {
			const c = get(cut);
			if (c.view !== 'table') throw new Error(`cut "${cut}" is not a table`);
			if (!tables.has(cut)) tables.set(cut, displayedTable(c));
			const v = tables.get(cut)![row]?.[column];
			if (v == null) throw new Error(`no displayed value ${cut}/${row}/${column}`);
			return v;
		},
		bar(cut, category, period) {
			const c = get(cut);
			if (c.view !== 'bars') throw new Error(`cut "${cut}" is not bars`);
			const cat = c.categories.find((x) => x.id === category);
			if (!cat) throw new Error(`no category ${cut}/${category}`);
			return round(cat[period], c.format);
		},
		step(cut, segment, step, period) {
			const c = get(cut);
			if (c.view !== 'funnel') throw new Error(`cut "${cut}" is not a funnel`);
			const s = c.segments.find((x) => x.id === segment)?.steps.find((x) => x.id === step);
			if (!s) throw new Error(`no step ${cut}/${segment}/${step}`);
			return s[period];
		}
	};
}
