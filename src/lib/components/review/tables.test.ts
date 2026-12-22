import { describe, expect, it } from 'vitest';
import { alignTables, figureColumns } from './tables.ts';

describe('figureColumns', () => {
	it('finds figures with signs, currencies and units, and never the first column', () => {
		expect(figureColumns([['1', '−142 bps', '$1.07M', '+4.0%', 'mix'], ['2', '+45 bps', '−$2.02M', '−5.1% relative', 'rate']])).toEqual([false, true, true, true, false]);
	});
	it('allows gaps and "none", but not prose or an all-empty column', () => {
		expect(figureColumns([['a', '728', 'none', '', 'Goal'], ['b', '', '5.0%', '', '12']])).toEqual([false, true, true, false, false]);
	});
	it('leaves a column of ranges or sums as text', () => {
		expect(figureColumns([['a', '−1.9 to 7.8', '5.04% → 2.94%']])).toEqual([false, false, false]);
	});
});

describe('alignTables', () => {
	it('marks head and body cells of figure columns and boxes the table', () => {
		const html = '<p>x</p><table><thead><tr><th>Part</th><th>Net</th></tr></thead><tbody><tr><td>Mix</td><td><strong>−64 bps</strong></td></tr></tbody></table>';
		expect(alignTables(html)).toBe(
			'<p>x</p><div class="table-box"><table><thead><tr><th>Part</th><th class="num">Net</th></tr></thead><tbody><tr><td>Mix</td><td class="num"><strong>−64 bps</strong></td></tr></tbody></table></div>'
		);
	});
});
