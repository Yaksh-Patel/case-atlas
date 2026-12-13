import { marked } from 'marked';
import { display } from './format.ts';
import { render } from './text.ts';
import type { CaseSpec, CutSpec, LoadedCase, ModelBuild } from './types.ts';
import { validate, type Taxonomy, type Validation } from './validate.ts';

/** The three extra seeds every case must also pass with (CONTENT.md §6, check 8). */
export function extraSeeds(seed: number): number[] {
	return [seed + 1000, seed + 2000, seed + 3000];
}

export interface Built {
	build: ModelBuild;
	validation: Validation;
	json: CaseJson;
	summary: CaseSummary;
}

/** What the site loads for one case (generated/cases/<slug>.json). */
export type CaseJson = ReturnType<typeof caseJson>['json'];
/** One entry of generated/cases/index.json. */
export type CaseSummary = ReturnType<typeof caseJson>['summary'];

/** Markdown to HTML, at build time, so the site ships no markdown parser. */
const html = (md: string) => marked.parse(md, { async: false, gfm: true });

/** The brief's "**The ask:** …" paragraph, as inline HTML (the Desk repeats it beside Start). */
export function extractAsk(brief: string): string | null {
	const m = brief.match(/\*\*The ask:\*\*\s*([\s\S]*?)(?:\n\s*\n|$)/);
	if (!m) return null;
	const text = m[1].trim().replace(/\s+/g, ' ');
	return marked.parseInline(text.charAt(0).toUpperCase() + text.slice(1), { async: false });
}

export function buildCase(lc: LoadedCase, tax: Taxonomy, seed: number): Built {
	const build = lc.model.build(seed);
	const validation = validate(lc, build, tax);
	const { summary, json } = caseJson(lc, build, validation, seed);
	return { build, validation, json, summary };
}

function caseJson(lc: LoadedCase, build: ModelBuild, validation: Validation, seed: number) {
	const { spec } = lc;
	const r = (s: string) => render(s, build.facts);
	const fact = (name: string) => {
		const f = build.facts[name];
		return f ? { value: f.value, text: display(f.value, f.format) } : null;
	};

	const summary = {
		id: spec.id,
		slug: spec.slug,
		version: spec.version,
		title: r(spec.title),
		type: spec.type,
		industry: spec.industry,
		difficulty: spec.difficulty,
		minutes: spec.minutes,
		skills: spec.skills,
		company: spec.company.name,
		// The list shows "Investigate 2/4" for an attempt in progress.
		budget: spec.budget
	};

	const cut = (c: CutSpec) => ({
		id: c.id,
		title: r(c.title),
		breaksDown: r(c.breaksDown),
		view: c.view,
		caption: r(c.caption),
		data: build.cuts[c.id],
		// Review only:
		takeaway: r(c.takeaway),
		role: validation.roles[c.id],
		evidence: Object.fromEntries(Object.entries(c.evidence).map(([h, [s]]) => [h, s]))
	});

	const json = {
		...summary,
		seed,
		currency: spec.currency,
		companyBlurb: r(spec.company.blurb),
		budget: spec.budget,
		kpis: spec.kpis.map((k) => ({ id: k.id, label: r(k.label), goodWhen: k.goodWhen, before: fact(k.before), after: fact(k.after), change: fact(k.change) })),
		definitions: spec.definitions.map((d) => ({ term: r(d.term), text: r(d.text) })),
		/** Labels for the two periods every cut compares ("Last week" / "This week"). */
		periods: spec.periods ?? { before: 'Before', after: 'After' },
		ask: extractAsk(validation.rendered.brief),
		brief: validation.rendered.brief,
		briefHtml: html(validation.rendered.brief),
		cuts: spec.cuts.map(cut),
		hypotheses: spec.hypotheses.map((h) => ({ ...h, text: r(h.text) })),
		bestInformation: validation.budget.best,
		questions: spec.questions.map((q) => questionJson(q, spec, build, validation, r)),
		synthesis: { prompt: r(spec.synthesis.prompt), rubric: spec.synthesis.rubric.map((x) => ({ ...x, text: r(x.text) })) },
		answer: validation.rendered.answer,
		answerHtml: html(validation.rendered.answer)
	};
	return { summary, json };
}

function questionJson(q: CaseSpec['questions'][number], _spec: CaseSpec, build: ModelBuild, v: Validation, r: (s: string) => string) {
	const base = { id: q.id, type: q.type, prompt: r(q.prompt), points: q.points ?? 10, exhibits: q.exhibits ?? [], why: r(q.why) };
	if (q.type === 'numeric') {
		const f = build.facts[q.key];
		return {
			...base,
			unit: q.unit,
			key: f?.value,
			keyText: f ? display(f.value, f.format) : null,
			tolerance: v.tolerances[q.id] ?? q.tolerance,
			mistakes: Object.fromEntries(Object.entries(q.wrongMethods ?? {}).map(([k, w]) => [k, { label: r(w.label), acceptable: !!w.acceptable }]))
		};
	}
	if (q.type === 'choice') return { ...base, options: q.options.map((o) => ({ ...o, text: r(o.text), explain: o.explain ? r(o.explain) : undefined })) };
	const items = q.items.map((i) => {
		const f = build.facts[i.value];
		return { id: i.id, text: r(i.text), value: f?.value as number, valueText: f ? display(f.value, f.format) : '' };
	});
	const order = [...items].sort((a, b) => (q.direction === 'desc' ? b.value - a.value : a.value - b.value)).map((i) => i.id);
	return { ...base, quantity: r(q.quantity), direction: q.direction, items, order, tieGroup: q.tieGroup ?? [] };
}
