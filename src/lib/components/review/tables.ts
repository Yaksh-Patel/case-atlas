// The working's tables (DESIGN.md §4 → ModelAnswerCard). Their markdown has no column alignment, so
// figure columns are found here: every filled body cell is a number with its sign, currency or
// short unit ("−142 bps", "$1.07M", "+4.0%"). Those cells get class="num" (prose.css), and each
// table gets a box to scroll in, so the table itself can fill the card's width. Works on the HTML
// tools/build-cases.ts makes from the case's own markdown, which has no nested or merged cells.

const text = (cell: string) =>
	cell
		.replace(/<[^>]+>/g, '')
		.replace(/&nbsp;/g, ' ')
		.trim();
const FIGURE = /^[+−-]?[$£€₹]?\d[\d,]*(\.\d+)?\s?(%|[KMB]|bps|pp)?( relative)?$/;
/** Words that stand for a missing figure in a figure column. */
const NONE = /^(|–|—|none|no check)$/i;

/** Which columns hold figures: at least one, and nothing else. The first column never does. */
export function figureColumns(rows: string[][]): boolean[] {
	const n = Math.max(0, ...rows.map((r) => r.length));
	return Array.from({ length: n }, (_, c) => {
		const cells = rows.map((r) => r[c] ?? '');
		return c > 0 && cells.some((x) => FIGURE.test(x)) && cells.every((x) => FIGURE.test(x) || NONE.test(x));
	});
}

export function alignTables(html: string): string {
	return html.replace(/<table>([\s\S]*?)<\/table>/g, (_, inner: string) => {
		const body = inner.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] ?? '';
		const rows = [...body.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(c[1])));
		const figures = figureColumns(rows);
		const marked = inner.replace(/<tr>([\s\S]*?)<\/tr>/g, (_row, cells: string) => {
			let c = 0;
			return `<tr>${cells.replace(/<(t[hd])>/g, (_cell, tag: string) => (figures[c++] ? `<${tag} class="num">` : `<${tag}>`))}</tr>`;
		});
		return `<div class="table-box"><table>${marked}</table></div>`;
	});
}
