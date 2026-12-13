import { describe, expect, it } from 'vitest';
import type { CaseType, Difficulty } from './case-kit/types.ts';
import {
	EMPTY_FILTERS,
	applyFilters,
	emptyCutTitle,
	facetCounts,
	isFiltered,
	matchesSearch,
	parseQuery,
	pickCount,
	pickRandom,
	sortCases,
	toQuery,
	toggle,
	type FilterState,
	type ListCase,
	type ListTaxonomy,
	type Records
} from './filters.ts';
import type { CaseRecord } from './progress/status.ts';

const tax: ListTaxonomy = {
	types: [
		{ code: 'RCA', name: 'Metric diagnosis' },
		{ code: 'EXP', name: 'Experiment readout and design' },
		{ code: 'POL', name: 'Policy and threshold tuning' },
		{ code: 'PRC', name: 'Pricing and promotion' },
		{ code: 'MET', name: 'Metric design' },
		{ code: 'SIZ', name: 'Sizing and estimation' }
	],
	industries: [
		{ slug: 'ecommerce', name: 'E-commerce and marketplaces' },
		{ slug: 'payments', name: 'Payments' },
		{ slug: 'lending', name: 'Lending' },
		{ slug: 'saas', name: 'SaaS' }
	]
};

function c(id: string, title: string, type: CaseType, industry: string, difficulty: Difficulty, minutes: number, skills: string[] = [], company = 'Quillfern'): ListCase {
	return { id, slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), title, type, industry, difficulty, minutes, skills, company };
}

// Synthetic cases (fictional companies), out of # order on purpose.
const cases: ListCase[] = [
	c('0003', 'Refund rate doubled', 'RCA', 'payments', 'hard', 25, ['rule-outs'], 'Tallowpay'),
	c('0001', 'Checkout conversion slipped', 'RCA', 'ecommerce', 'medium', 15, ['mix-vs-rate', 'funnel-isolation'], 'Brindlemart'),
	c('0002', 'Free shipping test readout', 'EXP', 'ecommerce', 'easy', 12, ['sample-ratio', 'guardrails'], 'Brindlemart'),
	c('0004', 'Approval threshold for small loans', 'POL', 'lending', 'medium', 20, ['asymmetric-costs'], 'Corvid Credit'),
	c('0010', 'Seat expansion north star', 'MET', 'saas', 'easy', 12, ['north-star'], 'Plinthware')
];

const at = (d: number) => `2026-12-${String(d).padStart(2, '0')}T09:00:00.000Z`;
const done = (total: number, day: number): CaseRecord => ({
	status: { kind: 'completed', best: { total, investigation: 10, answers: 40, synthesis: 20, at: at(day) } },
	lastActiveAt: at(day)
});
const going = (day: number): CaseRecord => ({ status: { kind: 'in-progress', step: 'answer', cutsUsed: 2, budget: 4 }, lastActiveAt: at(day) });

const records: Records = {
	'refund-rate-doubled': done(58, 3),
	'checkout-conversion-slipped': done(90, 9),
	'free-shipping-test-readout': going(11),
	'approval-threshold-for-small-loans': done(58, 1)
};

const state = (patch: Partial<FilterState>): FilterState => ({ ...EMPTY_FILTERS, ...patch });
const ids = (list: ListCase[]) => list.map((x) => x.id);
const q = (s: string) => new URLSearchParams(s);

describe('URL query', () => {
	it('parses every parameter, type codes in lower case', () => {
		expect(parseQuery(q('type=rca,exp&industry=payments&difficulty=medium&status=not-started&q=funnel&sort=difficulty'), tax)).toEqual({
			type: ['RCA', 'EXP'],
			industry: ['payments'],
			difficulty: ['medium'],
			status: ['not-started'],
			q: 'funnel',
			sort: 'difficulty'
		});
	});

	it('ignores unknown values, dedupes and orders by the taxonomy', () => {
		const s = parseQuery(q('type=exp,zzz,RCA,exp&industry=mars,saas,ecommerce&difficulty=insane&status=done&sort=sideways'), tax);
		expect(s.type).toEqual(['RCA', 'EXP']);
		expect(s.industry).toEqual(['ecommerce', 'saas']);
		expect(s.difficulty).toEqual([]);
		expect(s.status).toEqual([]);
		expect(s.sort).toBe('default');
	});

	it('round-trips through toQuery, leaving defaults out', () => {
		const s = state({ type: ['RCA', 'POL'], industry: ['lending'], status: ['in-progress', 'completed'], q: 'loan approvals', sort: 'score' });
		const text = toQuery(s);
		expect(text).toBe('type=rca,pol&industry=lending&status=in-progress,completed&q=loan%20approvals&sort=score');
		expect(parseQuery(q(text), tax)).toEqual(s);
		expect(toQuery(EMPTY_FILTERS)).toBe('');
	});

	it('trims and caps the search text', () => {
		expect(parseQuery(q(`q=${'x'.repeat(300)}`), tax).q).toHaveLength(200);
		expect(parseQuery(q('q=%20%20funnel%20'), tax).q).toBe('funnel');
	});
});

describe('state helpers', () => {
	it('counts picks for Filters (n), not search or sort', () => {
		expect(pickCount(state({ type: ['RCA'], difficulty: ['easy', 'hard'], q: 'x', sort: 'recent' }))).toBe(3);
		expect(isFiltered(state({ sort: 'recent' }))).toBe(false);
		expect(isFiltered(state({ q: ' x ' }))).toBe(true);
		expect(isFiltered(state({ status: ['completed'] }))).toBe(true);
	});

	it('toggles keep taxonomy order', () => {
		const order = ['easy', 'medium', 'hard'] as Difficulty[];
		expect(toggle(['hard'], 'easy', order)).toEqual(['easy', 'hard']);
		expect(toggle(['easy', 'hard'], 'easy', order)).toEqual(['hard']);
	});
});

describe('search', () => {
	const one = cases[1];
	it('matches title, id, company, industry, type and skills', () => {
		for (const term of ['checkout', '0001', '#1', 'brindlemart', 'e-commerce', 'ecommerce', 'rca', 'metric diagnosis', 'mix-vs-rate', 'funnel isolation']) {
			expect(matchesSearch(one, term, tax), term).toBe(true);
		}
		expect(matchesSearch(one, 'payments', tax)).toBe(false);
	});

	it('needs every term', () => {
		expect(matchesSearch(one, 'checkout brindlemart', tax)).toBe(true);
		expect(matchesSearch(one, 'checkout tallowpay', tax)).toBe(false);
		expect(matchesSearch(one, '   ', tax)).toBe(true);
	});
});

describe('applyFilters', () => {
	it('ORs within a filter and ANDs across filters', () => {
		expect(ids(applyFilters(cases, state({ type: ['RCA', 'EXP'] }), {}, tax))).toEqual(['0001', '0002', '0003']);
		expect(ids(applyFilters(cases, state({ type: ['RCA', 'EXP'], industry: ['ecommerce'] }), {}, tax))).toEqual(['0001', '0002']);
		expect(ids(applyFilters(cases, state({ type: ['RCA', 'EXP'], industry: ['ecommerce'], difficulty: ['easy'] }), {}, tax))).toEqual(['0002']);
		expect(ids(applyFilters(cases, state({ type: ['SIZ'] }), {}, tax))).toEqual([]);
	});

	it('filters by status, treating unknown cases as not started', () => {
		expect(ids(applyFilters(cases, state({ status: ['not-started'] }), records, tax))).toEqual(['0010']);
		expect(ids(applyFilters(cases, state({ status: ['in-progress', 'not-started'] }), records, tax))).toEqual(['0002', '0010']);
		// The prerendered view: no records, everything not started.
		expect(applyFilters(cases, state({ status: ['not-started'] }), {}, tax)).toHaveLength(5);
	});

	it('combines search with the facets', () => {
		expect(ids(applyFilters(cases, state({ q: 'brindlemart', difficulty: ['medium'] }), {}, tax))).toEqual(['0001']);
	});
});

describe('facetCounts', () => {
	it("ignores the facet's own picks but applies the others", () => {
		const s = state({ type: ['RCA'], industry: ['ecommerce'] });
		// Type counts ignore type=RCA, keep industry=ecommerce.
		expect(facetCounts('type', ['RCA', 'EXP', 'POL'], cases, s, records, tax)).toEqual({ RCA: 1, EXP: 1, POL: 0 });
		// Industry counts ignore industry, keep type=RCA.
		expect(facetCounts('industry', ['ecommerce', 'payments', 'lending'], cases, s, records, tax)).toEqual({ ecommerce: 1, payments: 1, lending: 0 });
		expect(facetCounts('difficulty', ['easy', 'medium', 'hard'], cases, s, records, tax)).toEqual({ easy: 0, medium: 1, hard: 0 });
	});

	it('counts statuses from the records', () => {
		expect(facetCounts('status', ['not-started', 'in-progress', 'completed'], cases, EMPTY_FILTERS, records, tax)).toEqual({
			'not-started': 1,
			'in-progress': 1,
			completed: 3
		});
	});

	it('respects the search', () => {
		expect(facetCounts('type', ['RCA', 'EXP'], cases, state({ q: 'rate' }), {}, tax)).toEqual({ RCA: 2, EXP: 0 });
	});
});

describe('sortCases', () => {
	it('defaults to # order', () => {
		expect(ids(sortCases(cases, 'default', {}))).toEqual(['0001', '0002', '0003', '0004', '0010']);
	});

	it('sorts by difficulty, then #', () => {
		expect(ids(sortCases(cases, 'difficulty', {}))).toEqual(['0002', '0010', '0001', '0004', '0003']);
	});

	it('sorts shortest first, then easier, then #', () => {
		expect(ids(sortCases(cases, 'shortest', {}))).toEqual(['0002', '0010', '0001', '0004', '0003']);
		const tie = [c('0008', 'B', 'RCA', 'saas', 'hard', 10), c('0007', 'A', 'RCA', 'saas', 'easy', 10)];
		expect(ids(sortCases(tie, 'shortest', {}))).toEqual(['0007', '0008']);
	});

	it('sorts recently worked on first, untouched cases after in # order', () => {
		expect(ids(sortCases(cases, 'recent', records))).toEqual(['0002', '0001', '0003', '0004', '0010']);
	});

	it('sorts lowest score first, then in progress, then not started', () => {
		// 0003 and 0004 tie on 58: # order breaks it.
		expect(ids(sortCases(cases, 'score', records))).toEqual(['0003', '0004', '0001', '0002', '0010']);
		// With no records everything is "not started", in # order.
		expect(ids(sortCases(cases, 'score', {}))).toEqual(['0001', '0002', '0003', '0004', '0010']);
	});

	it('does not mutate its input', () => {
		const copy = [...cases];
		sortCases(cases, 'difficulty', {});
		expect(cases).toEqual(copy);
	});
});

describe('pickRandom', () => {
	it('prefers cases not completed', () => {
		for (const r of [0, 0.5, 0.999]) {
			expect(['0002', '0010']).toContain(pickRandom(cases, records, () => r)?.id);
		}
	});

	it('falls back to completed cases, and to nothing on an empty list', () => {
		const completed = cases.filter((x) => records[x.slug]?.status.kind === 'completed');
		expect(pickRandom(completed, records, () => 0.999)?.id).toBe(completed.at(-1)?.id);
		expect(pickRandom([], records)).toBeUndefined();
	});
});

describe('emptyCutTitle', () => {
	it('lists the active filters as the cut', () => {
		expect(emptyCutTitle(state({ type: ['RCA'] }), tax)).toBe('Cases where type = RCA');
		expect(emptyCutTitle(state({ type: ['RCA', 'EXP'], industry: ['saas'], q: 'zzz' }), tax)).toBe(
			'Cases where type in (RCA, EXP), industry = SaaS and search ~ "zzz"'
		);
		expect(emptyCutTitle(state({ status: ['not-started'], difficulty: ['easy', 'hard'] }), tax)).toBe(
			'Cases where difficulty in (easy, hard) and status = not started'
		);
		expect(emptyCutTitle(EMPTY_FILTERS, tax)).toBe('Cases');
	});
});
