/**
 * Case list filters (PRODUCT.md → Case list), ported from SQL Atlas's filters.ts. Pure functions
 * only: the page keeps the state in the URL query and calls these. AND across filters, OR within
 * one; an option's count ignores its own filter's picks, so it says what picking it would add.
 */
import type { CaseType, Difficulty } from './case-kit/types.ts';
import type { CaseRecord } from './progress/status.ts';

/** The fields of a case summary the list reads (CaseSummary has these and more). */
export interface ListCase {
	id: string;
	slug: string;
	title: string;
	type: CaseType;
	industry: string;
	difficulty: Difficulty;
	minutes: number;
	skills: readonly string[];
	company: string;
}

/** The taxonomy the filters are checked against (generated/cases/taxonomy.json). */
export interface ListTaxonomy {
	types: readonly { code: CaseType; name: string }[];
	industries: readonly { slug: string; name: string }[];
}

export type Status = 'not-started' | 'in-progress' | 'completed';
export type SortKey = 'default' | 'difficulty' | 'shortest' | 'recent' | 'score';

export const STATUSES: { slug: Status; label: string }[] = [
	{ slug: 'not-started', label: 'Not started' },
	{ slug: 'in-progress', label: 'In progress' },
	{ slug: 'completed', label: 'Completed' }
];

export const DIFFICULTIES: { slug: Difficulty; label: string }[] = [
	{ slug: 'easy', label: 'Easy' },
	{ slug: 'medium', label: 'Medium' },
	{ slug: 'hard', label: 'Hard' }
];

export const SORTS: { slug: SortKey; label: string }[] = [
	{ slug: 'default', label: 'Default (#)' },
	{ slug: 'difficulty', label: 'Difficulty' },
	{ slug: 'shortest', label: 'Shortest first' },
	{ slug: 'recent', label: 'Recently worked on' },
	{ slug: 'score', label: 'Lowest score first' }
];

export interface FilterState {
	type: CaseType[];
	industry: string[];
	difficulty: Difficulty[];
	status: Status[];
	q: string;
	sort: SortKey;
}

export const EMPTY_FILTERS: FilterState = { type: [], industry: [], difficulty: [], status: [], q: '', sort: 'default' };

/** The facets that the counts are computed for. */
export type Facet = 'type' | 'industry' | 'difficulty' | 'status';

/** Per-case records by slug. A case missing from it is not started (the prerendered view). */
export type Records = Readonly<Record<string, CaseRecord>>;

const DIFF_ORDER: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };

export function statusOf(slug: string, records: Records): Status {
	return records[slug]?.status.kind ?? 'not-started';
}

// ---- URL query ----------------------------------------------------------------------------

/** The order each facet's values keep in the URL and the chips (taxonomy order). */
export function facetOrder(tax: ListTaxonomy): { type: CaseType[]; industry: string[]; difficulty: Difficulty[]; status: Status[] } {
	return {
		type: tax.types.map((t) => t.code),
		industry: tax.industries.map((i) => i.slug),
		difficulty: DIFFICULTIES.map((d) => d.slug),
		status: STATUSES.map((s) => s.slug)
	};
}

/**
 * Reads filters from a query string. Unknown values are dropped (an old link naming a retired
 * industry still opens), duplicates removed, and lists put in taxonomy order so that two links
 * for the same view look the same. Type codes are lower case in the URL, upper case in the state.
 */
export function parseQuery(params: Pick<URLSearchParams, 'get'>, tax: ListTaxonomy): FilterState {
	const order = facetOrder(tax);
	const picked = (name: string) =>
		new Set(
			(params.get(name) ?? '')
				.split(',')
				.map((s) => s.trim().toLowerCase())
				.filter(Boolean)
		);
	const list = <T extends string>(name: string, allowed: readonly T[]): T[] => {
		const p = picked(name);
		return allowed.filter((a) => p.has(a.toLowerCase()));
	};
	const sort = params.get('sort') as SortKey | null;
	return {
		type: list('type', order.type),
		industry: list('industry', order.industry),
		difficulty: list('difficulty', order.difficulty),
		status: list('status', order.status),
		q: (params.get('q') ?? '').trim().slice(0, 200),
		sort: sort && SORTS.some((s) => s.slug === sort) ? sort : 'default'
	};
}

/** The canonical query string for a state, without the leading `?`. Defaults are left out. */
export function toQuery(state: FilterState): string {
	const parts: string[] = [];
	const add = (name: string, value: string) => parts.push(`${name}=${encodeURIComponent(value).replace(/%2C/gi, ',')}`);
	if (state.type.length) add('type', state.type.map((t) => t.toLowerCase()).join(','));
	if (state.industry.length) add('industry', state.industry.join(','));
	if (state.difficulty.length) add('difficulty', state.difficulty.join(','));
	if (state.status.length) add('status', state.status.join(','));
	if (state.q.trim()) add('q', state.q.trim());
	if (state.sort !== 'default') add('sort', state.sort);
	return parts.join('&');
}

/** Whether anything narrows the list (sort doesn't). */
export function isFiltered(state: FilterState): boolean {
	return pickCount(state) > 0 || state.q.trim() !== '';
}

/** Options picked in the sheet's facets: the n of **Filters (n)** (search stays on the page). */
export function pickCount(state: FilterState): number {
	return state.type.length + state.industry.length + state.difficulty.length + state.status.length;
}

/** Adds or removes one value of a list facet; keeps taxonomy order via `order`. */
export function toggle<T extends string>(list: readonly T[], value: T, order: readonly T[]): T[] {
	const set = new Set(list);
	if (set.has(value)) set.delete(value);
	else set.add(value);
	return order.filter((o) => set.has(o));
}

// ---- Matching -----------------------------------------------------------------------------

/**
 * Lower-case text a search term can match: title, id (0001 and 1), company, industry slug and
 * name, type code and name, skill tags with and without their hyphens.
 */
function haystack(c: ListCase, tax: ListTaxonomy): string {
	const typeName = tax.types.find((t) => t.code === c.type)?.name ?? '';
	const industry = tax.industries.find((i) => i.slug === c.industry)?.name ?? '';
	const skills = c.skills.map((s) => `${s} ${s.replace(/-/g, ' ')}`).join(' ');
	return [c.title, c.id, String(Number(c.id)), c.company, c.industry, industry, c.type, typeName, skills].join(' ').toLowerCase();
}

/** Every whitespace-separated term must appear somewhere (`#1` matches case 0001 too). */
export function matchesSearch(c: ListCase, q: string, tax: ListTaxonomy): boolean {
	const terms = q
		.toLowerCase()
		.split(/\s+/)
		.map((t) => t.replace(/^#/, ''))
		.filter(Boolean);
	if (terms.length === 0) return true;
	const text = haystack(c, tax);
	return terms.every((t) => text.includes(t));
}

function matches(c: ListCase, s: FilterState, records: Records, tax: ListTaxonomy, skip?: Facet): boolean {
	if (skip !== 'type' && s.type.length && !s.type.includes(c.type)) return false;
	if (skip !== 'industry' && s.industry.length && !s.industry.includes(c.industry)) return false;
	if (skip !== 'difficulty' && s.difficulty.length && !s.difficulty.includes(c.difficulty)) return false;
	if (skip !== 'status' && s.status.length && !s.status.includes(statusOf(c.slug, records))) return false;
	return matchesSearch(c, s.q, tax);
}

/** The cases that pass every filter, sorted. */
export function applyFilters<C extends ListCase>(cases: readonly C[], state: FilterState, records: Records, tax: ListTaxonomy): C[] {
	return sortCases(
		cases.filter((c) => matches(c, state, records, tax)),
		state.sort,
		records
	);
}

const byId = (a: ListCase, b: ListCase) => a.id.localeCompare(b.id, 'en', { numeric: true });

/**
 * Sorts, every key falling back to # order:
 * - difficulty: easy → hard;
 * - shortest: fewest minutes, then easier first;
 * - recent: latest activity first; never-touched cases after, in # order;
 * - score: lowest best score first; then cases in progress (no score yet); not started last.
 */
export function sortCases<C extends ListCase>(cases: readonly C[], sort: SortKey, records: Records): C[] {
	const out = [...cases];
	switch (sort) {
		case 'difficulty':
			return out.sort((a, b) => DIFF_ORDER[a.difficulty] - DIFF_ORDER[b.difficulty] || byId(a, b));
		case 'shortest':
			return out.sort((a, b) => a.minutes - b.minutes || DIFF_ORDER[a.difficulty] - DIFF_ORDER[b.difficulty] || byId(a, b));
		case 'recent': {
			const at = (c: ListCase) => records[c.slug]?.lastActiveAt ?? '';
			return out.sort((a, b) => (at(b) > at(a) ? 1 : at(b) < at(a) ? -1 : byId(a, b)));
		}
		case 'score': {
			// Rank: 0 scored, 1 in progress, 2 not started. Within scored, lowest first.
			const key = (c: ListCase): [number, number] => {
				const st = records[c.slug]?.status;
				if (st?.kind === 'completed') return [0, st.best.total];
				return [st?.kind === 'in-progress' ? 1 : 2, 0];
			};
			return out.sort((a, b) => {
				const [ra, sa] = key(a);
				const [rb, sb] = key(b);
				return ra - rb || sa - sb || byId(a, b);
			});
		}
		default:
			return out.sort(byId);
	}
}

/**
 * How many cases each option of a facet would leave if picked, given every other filter. Every
 * facet is an OR filter, so an option's count ignores the facet's own picks.
 */
export function facetCounts(
	facet: Facet,
	options: readonly string[],
	cases: readonly ListCase[],
	state: FilterState,
	records: Records,
	tax: ListTaxonomy
): Record<string, number> {
	const counts: Record<string, number> = Object.fromEntries(options.map((o) => [o, 0]));
	for (const c of cases) {
		if (!matches(c, state, records, tax, facet)) continue;
		const v = facet === 'status' ? statusOf(c.slug, records) : c[facet];
		if (v in counts) counts[v]++;
	}
	return counts;
}

/**
 * A random case from the filtered list, preferring ones not completed. `rand` returns a number
 * in [0, 1), like Math.random (tests pass a fixed one).
 */
export function pickRandom<C extends ListCase>(cases: readonly C[], records: Records, rand: () => number = Math.random): C | undefined {
	const open = cases.filter((c) => statusOf(c.slug, records) !== 'completed');
	const from = open.length ? open : cases;
	if (from.length === 0) return undefined;
	return from[Math.min(from.length - 1, Math.floor(rand() * from.length))];
}

/**
 * The empty list's title, in the 404's voice (DESIGN.md §7): the filters as the cut that came
 * back empty, e.g. `Cases where type = RCA, difficulty in (easy, hard) and search ~ "zzz"`.
 */
export function emptyCutTitle(state: FilterState, tax: ListTaxonomy): string {
	const oneOf = (name: string, vs: readonly string[]) => (vs.length === 1 ? `${name} = ${vs[0]}` : `${name} in (${vs.join(', ')})`);
	const industry = (slug: string) => tax.industries.find((i) => i.slug === slug)?.name ?? slug;
	const where: string[] = [];
	if (state.type.length) where.push(oneOf('type', state.type));
	if (state.industry.length) where.push(oneOf('industry', state.industry.map(industry)));
	if (state.difficulty.length) where.push(oneOf('difficulty', state.difficulty));
	if (state.status.length) where.push(oneOf('status', state.status.map((s) => s.replace('-', ' '))));
	if (state.q.trim()) where.push(`search ~ "${state.q.trim()}"`);
	if (where.length === 0) return 'Cases';
	const last = where.pop()!;
	return `Cases where ${where.length ? `${where.join(', ')} and ${last}` : last}`;
}
