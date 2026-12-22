import { marked } from 'marked';
import { display } from './format.ts';
import { analysePolicy, comboStates } from './policy.ts';
import { render } from './text.ts';
import type { CaseSpec, CutSpec, LoadedCase, ModelBuild, PolicyExport, PolicyOutcome, PolicyQuestion } from './types.ts';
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
	if (q.type === 'policy') return { ...base, ...policyJson(q, build, r) };
	const items = q.items.map((i) => {
		const f = build.facts[i.value];
		return { id: i.id, text: r(i.text), value: f?.value as number, valueText: f ? display(f.value, f.format) : '' };
	});
	const order = [...items].sort((a, b) => (q.direction === 'desc' ? b.value - a.value : a.value - b.value)).map((i) => i.id);
	return { ...base, quantity: r(q.quantity), direction: q.direction, items, order, tieGroup: q.tieGroup ?? [] };
}

function readoutValues(o: PolicyOutcome, p: PolicyExport): Record<string, string> {
	if (o.trade) {
		const t = o.trade;
		const price = Number.isInteger(t.price) ? display(t.price, 'usd0') : `$${t.price.toFixed(2)}`;
		return { price, volume: display(t.volume, 'int'), extra: display(t.extra, 'int'), displaced: display(t.displaced, 'int') };
	}
	const c = o.counts;
	return {
		flagged: display(c.tp + c.fp, 'int'),
		population: display(p.population, 'int'),
		precision: display(o.precision, 'pct1'),
		recall: display(o.recall, 'pct1')
	};
}

/**
 * The simulator's data: every outcome at every stop × toggle combination (units and money per
 * component, the readout's figures, the net), the policy running today, the optimum and the
 * full-credit band per combination. The net ships, but the widget keeps it hidden until Lock in.
 */
function policyJson(q: PolicyQuestion, build: ModelBuild, r: (s: string) => string) {
	const p = build.policy?.[q.id];
	if (!p) return { policy: null };
	const a = analysePolicy(p);
	const comps = q.components;
	return {
		policy: {
			slider: {
				label: r(q.slider.label),
				unit: r(q.slider.unit),
				valueText: r(q.slider.valueText),
				stops: p.stops.map((v) => ({ value: v, text: display(v, p.stopFormat) }))
			},
			toggles: p.toggles.map((id) => {
				const t = q.toggles?.find((x) => x.id === id);
				return { id, label: r(t?.label ?? id), help: t?.help ? r(t.help) : null };
			}),
			components: comps.map((c) => ({
				id: c.id,
				label: r(c.label),
				unit: r(c.unit),
				// A gain never costs; the stacked bar puts gains and costs on two rows.
				kind: p.outcomes.every((row) => row.every((o) => (o.components[c.id]?.money ?? 0) >= 0)) ? ('gain' as const) : ('cost' as const)
			})),
			readout: r(q.readout),
			rows: q.rows ?? { gain: 'Saved', cost: 'Spent' },
			per: q.per ?? 'a month',
			moneyFormat: p.moneyFormat,
			/** outcomes[combo][stop]. */
			outcomes: p.outcomes.map((row) =>
				row.map((o) => ({
					/** The figures the readout line may name, already formatted. */
					says: readoutValues(o, p),
					units: comps.map((c) => o.components[c.id]?.units ?? 0),
					money: comps.map((c) => o.components[c.id]?.money ?? 0),
					net: o.net
				}))
			),
			current: { stop: a.current.stop, combo: a.current.combo, net: a.current.net },
			best: { stop: a.best.stop, combo: a.best.combo, net: a.best.net, toggles: comboStates(p.toggles, a.best.combo) },
			bands: a.bands
		}
	};
}
