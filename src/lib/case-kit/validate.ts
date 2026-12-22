import { makeDisplayed, displayedTable } from './displayed.ts';
import { designChecks, didChecks, planChecks, pricingChecks } from './designchecks.ts';
import { round, type Fmt } from './format.ts';
import { analyseBudget, type BudgetAnalysis, type EvidenceMatrix, type Strength } from './information.ts';
import { analysePolicy, type PolicyAnalysis } from './policy.ts';
import { numericCredit, type Tolerance } from './scoring.ts';
import { bareNumerals, render } from './text.ts';
import { experimentChecks, metricChecks, requiredExports, sizingChecks } from './typechecks.ts';
import type { CaseSpec, LoadedCase, ModelBuild, PolicyExport, PolicyQuestion, TableData } from './types.ts';

export interface Taxonomy {
	types: string[];
	industries: string[];
}

export interface NumericReport {
	id: string;
	key: number;
	unit: string;
	fromDisplay: number;
	tolerance: Tolerance;
	wrong: { name: string; value: number; credit: number; acceptable: boolean }[];
}

export interface Validation {
	failures: string[];
	matrix: EvidenceMatrix;
	budget: BudgetAnalysis;
	numeric: NumericReport[];
	/** Tolerances after `acceptable` wrong methods widen them. */
	tolerances: Record<string, Tolerance>;
	roles: Record<string, 'decisive' | 'partial' | 'rule-out'>;
	rendered: { brief: string; answer: string };
	/** POL / PRC: each policy question's optimum, current policy and full-credit band. */
	policy: Record<string, PolicyAnalysis>;
}

const TYPES = ['RCA', 'EXP', 'POL', 'PRC', 'MET', 'SIZ'];

export function evidenceMatrix(spec: CaseSpec): EvidenceMatrix {
	return {
		hypotheses: spec.hypotheses.map((h) => ({ id: h.id, weight: h.weight })),
		cuts: spec.cuts.map((c) => ({
			id: c.id,
			evidence: Object.fromEntries(Object.entries(c.evidence).map(([h, [s]]) => [h, s])) as Record<string, Strength>
		}))
	};
}

/** Every prose string in a spec, with a label for error messages. */
export function proseOf(spec: CaseSpec): [string, string][] {
	const out: [string, string][] = [
		['title', spec.title],
		['company.blurb', spec.company.blurb],
		['synthesis.prompt', spec.synthesis.prompt]
	];
	spec.kpis.forEach((k) => out.push([`kpi ${k.id}`, k.label]));
	spec.definitions.forEach((d) => out.push([`definition ${d.term}`, d.term + ' ' + d.text]));
	spec.hypotheses.forEach((h) => out.push([`hypothesis ${h.id}`, h.text]));
	spec.cuts.forEach((c) => {
		out.push([`cut ${c.id} title`, c.title], [`cut ${c.id} breaksDown`, c.breaksDown]);
		out.push([`cut ${c.id} caption`, c.caption], [`cut ${c.id} takeaway`, c.takeaway]);
	});
	spec.questions.forEach((q) => {
		out.push([`${q.id} prompt`, q.prompt], [`${q.id} why`, q.why]);
		if (q.type === 'choice') q.options.forEach((o) => out.push([`${q.id}/${o.id}`, o.text + ' ' + (o.explain ?? '')]));
		if (q.type === 'ranking') q.items.forEach((i) => out.push([`${q.id}/${i.id}`, i.text]));
		if (q.type === 'policy') {
			out.push([`${q.id} slider`, `${q.slider.label} ${q.slider.unit} ${q.slider.valueText}`]);
			q.toggles?.forEach((t) => out.push([`${q.id}/${t.id}`, `${t.label} ${t.help ?? ''}`]));
			q.components.forEach((c) => out.push([`${q.id}/${c.id}`, `${c.label} ${c.unit}`]));
		}
	});
	spec.synthesis.rubric.forEach((r) => out.push([`rubric ${r.id}`, r.text]));
	return out;
}

export function validate(lc: LoadedCase, build: ModelBuild, tax: Taxonomy): Validation {
	const { spec } = lc;
	const f: string[] = [];
	const fail = (msg: string) => f.push(msg);
	const facts = build.facts;
	const num = (name: string, where: string): number => {
		const v = facts[name]?.value;
		if (typeof v !== 'number' || !Number.isFinite(v)) {
			fail(`${where}: fact "${name}" is missing or not a number`);
			return NaN;
		}
		return v;
	};

	// ── header and taxonomy
	if (!/^\d{4}$/.test(spec.id)) fail(`id "${spec.id}" is not four digits`);
	if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(spec.slug)) fail(`slug "${spec.slug}" is not kebab-case`);
	if (!lc.dir.endsWith(`${spec.id}-${spec.slug}`)) fail(`folder should be ${spec.id}-${spec.slug}`);
	if (!TYPES.includes(spec.type) || !tax.types.includes(spec.type)) fail(`unknown type ${spec.type}`);
	if (!tax.industries.includes(spec.industry)) fail(`unknown industry ${spec.industry}`);
	if (!['easy', 'medium', 'hard'].includes(spec.difficulty)) fail(`unknown difficulty ${spec.difficulty}`);
	if (!(spec.skills.length >= 1 && spec.skills.length <= 3)) fail('1–3 skill tags');
	if (!Number.isInteger(spec.version) || spec.version < 1) fail('version must be a positive integer');

	// ── hypotheses
	const hyps = spec.hypotheses;
	if (hyps.length < 4 || hyps.length > 6) fail(`4–6 hypotheses (has ${hyps.length})`);
	if (!hyps.some((h) => !h.truth && h.weight === 2)) fail('needs a false hypothesis of weight 2 (a decoy)');
	if (hyps.filter((h) => h.truth).length > 2) fail('at most two true causes');
	if (hyps.filter((h) => h.truth).length < 1) fail('at least one true cause');
	for (const h of hyps) if (h.truth && h.weight !== 3) fail(`true cause ${h.id} must weigh 3`);

	// ── cuts and evidence
	const hypIds = new Set(hyps.map((h) => h.id));
	const cutIds = new Set(spec.cuts.map((c) => c.id));
	if (cutIds.size !== spec.cuts.length) fail('duplicate cut ids');
	if (spec.cuts.length > 0) {
		if (spec.cuts.length < 5 || spec.cuts.length > 8) fail(`5–8 cuts (has ${spec.cuts.length})`);
		if (!(spec.budget < spec.cuts.length)) fail('budget must be smaller than the number of cuts');
	}
	for (const id of Object.keys(build.cuts)) if (!cutIds.has(id)) fail(`model exports cut "${id}" that case.yaml doesn't list`);
	const roles: Validation['roles'] = {};
	for (const c of spec.cuts) {
		const data = build.cuts[c.id];
		if (!data) fail(`cut ${c.id}: model exports no data`);
		else if (data.view !== c.view) fail(`cut ${c.id}: view ${c.view} in yaml, ${data.view} in model`);
		for (const [h, [s, ...sigs]] of Object.entries(c.evidence)) {
			if (!hypIds.has(h)) fail(`cut ${c.id}: evidence on unknown hypothesis ${h}`);
			if (![0, 1, 2].includes(s)) fail(`cut ${c.id}: strength ${s} on ${h}`);
			if (s > 0 && sigs.length === 0) fail(`cut ${c.id}: strength ${s} on ${h} names no signal`);
			for (const sig of sigs) {
				if (!(sig in build.signals)) fail(`cut ${c.id}: unknown signal ${sig}`);
				else if (!build.signals[sig]) fail(`cut ${c.id}: signal ${sig} (evidence on ${h}) is false`);
			}
		}
		const on = Object.entries(c.evidence).filter(([, [s]]) => s > 0);
		const decisiveOnTrue = on.some(([h, [s]]) => s === 2 && hyps.find((x) => x.id === h)?.truth);
		const onlyFalse = on.length > 0 && on.every(([h]) => !hyps.find((x) => x.id === h)?.truth);
		roles[c.id] = decisiveOnTrue ? 'decisive' : onlyFalse ? 'rule-out' : 'partial';
		if (on.length === 0) fail(`cut ${c.id} speaks to no hypothesis`);
	}
	const matrix = evidenceMatrix(spec);
	for (const h of hyps) {
		if (!spec.cuts.some((c) => (c.evidence[h.id]?.[0] ?? 0) === 2)) fail(`hypothesis ${h.id} is not resolvable (no cut is decisive on it)`);
	}
	if (spec.cuts.length > 0 && !Object.values(roles).includes('rule-out')) fail('needs at least one rule-out cut');
	const budget = analyseBudget(matrix, spec.budget);
	if (spec.cuts.length > 0) {
		if (budget.bestSingle.info >= 0.6 * budget.best)
			fail(`cut ${budget.bestSingle.cut} alone reaches ${pct(budget.bestSingle.info / budget.best)} of the best (limit < 60%)`);
		const near = budget.sets.filter((s) => s.info >= 0.9 * budget.best);
		if (near.length < 2) fail('fewer than two cut sets reach 90% of the best in-budget information');
	}

	// ── cut data integrity (generic)
	for (const [id, data] of Object.entries(build.cuts)) {
		if (data.view === 'table') tableChecks(id, data, fail);
		if (data.view === 'funnel') {
			for (const seg of data.segments)
				for (let i = 1; i < seg.steps.length; i++)
					for (const p of ['before', 'after'] as const)
						if (seg.steps[i][p] > seg.steps[i - 1][p]) fail(`funnel ${id}/${seg.id}: step ${seg.steps[i].id} exceeds the previous (${p})`);
		}
	}

	// ── KPIs
	for (const k of spec.kpis) for (const ref of [k.before, k.after, k.change]) num(ref, `kpi ${k.id}`);
	if (spec.kpis.length < 3 || spec.kpis.length > 4) fail('3–4 KPIs');

	// ── questions
	const display = makeDisplayed(build.cuts);
	const numeric: NumericReport[] = [];
	const tolerances: Record<string, Tolerance> = {};
	const policy: Validation['policy'] = {};
	if (spec.questions.length < 3 || spec.questions.length > 5) fail('3–5 questions');
	if ((spec.type === 'POL' || spec.type === 'PRC') && !spec.questions.some((q) => q.type === 'policy'))
		fail(`a ${spec.type} case needs a policy question`);
	for (const id of Object.keys(build.policy ?? {}))
		if (!spec.questions.some((q) => q.id === id && q.type === 'policy')) fail(`model exports a policy for "${id}", which is not a policy question`);
	spec.questions.forEach((q, i) => {
		if (q.type !== 'policy') return;
		// CONTENT.md §4: a policy question is followed by a numeric or choice question on *why*.
		const next = spec.questions[i + 1];
		if (!next || (next.type !== 'numeric' && next.type !== 'choice'))
			fail(`${q.id}: a policy question must be followed by a numeric or choice question on why the optimum sits where it does`);
		const p = build.policy?.[q.id];
		if (!p) fail(`${q.id}: model exports no policy table for this question`);
		else policy[q.id] = policyChecks(q, p, spec.type === 'PRC', fail);
	});
	for (const q of spec.questions) {
		for (const e of q.exhibits ?? []) if (!cutIds.has(e)) fail(`${q.id}: exhibit ${e} is not a cut`);
		if (q.type === 'numeric') {
			const key = num(q.key, q.id);
			const m = build.methods[q.id];
			if (!m) {
				fail(`${q.id}: model exports no method for this numeric question`);
				continue;
			}
			let tol = { ...q.tolerance };
			if (!(tol.half >= tol.full)) fail(`${q.id}: half tolerance must be ≥ full`);
			const yamlWrong = Object.keys(q.wrongMethods ?? {});
			const modelWrong = Object.keys(m.wrong ?? {});
			for (const w of modelWrong) if (!yamlWrong.includes(w)) fail(`${q.id}: wrong method ${w} not described in case.yaml`);
			for (const w of yamlWrong) if (!modelWrong.includes(w)) fail(`${q.id}: wrong method ${w} has no model function`);
			const wrong = modelWrong.map((name) => {
				const value = m.wrong![name](display);
				const acceptable = !!q.wrongMethods?.[name]?.acceptable;
				return { name, value, acceptable, credit: 0 };
			});
			for (const w of wrong)
				if (w.acceptable) tol = widen(tol, w.value, key);
			const fromDisplay = m.fromDisplay(display);
			if (numericCredit(fromDisplay, key, tol) !== 1)
				fail(`${q.id}: working from displayed figures gives ${fromDisplay}, outside the full tolerance of key ${key}`);
			for (const w of wrong) {
				w.credit = numericCredit(w.value, key, tol);
				if (!w.acceptable && w.credit > 0) fail(`${q.id}: wrong method ${w.name} (${w.value}) earns credit ${w.credit}`);
			}
			tolerances[q.id] = tol;
			numeric.push({ id: q.id, key, unit: q.unit, fromDisplay, tolerance: tol, wrong });
		}
		if (q.type === 'choice') {
			if (q.options.length !== 4) fail(`${q.id}: four options`);
			if (q.options.filter((o) => o.correct).length !== 1) fail(`${q.id}: exactly one correct option`);
			for (const o of q.options) if (!o.correct && (!o.mistake || !o.explain)) fail(`${q.id}/${o.id}: a distractor needs a mistake id and an explanation`);
			const lens = q.options.map((o) => o.text.length);
			if (Math.max(...lens) > 1.25 * Math.min(...lens)) fail(`${q.id}: option lengths ${lens.join('/')} differ by more than ×1.25`);
		}
		if (q.type === 'ranking') {
			if (q.items.length < 4 || q.items.length > 6) fail(`${q.id}: 4–6 items`);
			const vals = q.items.map((i) => ({ id: i.id, v: num(i.value, `${q.id}/${i.id}`) }));
			vals.sort((a, b) => (q.direction === 'desc' ? b.v - a.v : a.v - b.v));
			for (let i = 1; i < vals.length; i++) {
				const a = vals[i - 1];
				const b = vals[i];
				const tied = q.tieGroup?.includes(a.id) && q.tieGroup?.includes(b.id);
				const gap = Math.abs(a.v - b.v);
				if (!tied && gap < 0.1 * Math.max(Math.abs(a.v), Math.abs(b.v)))
					fail(`${q.id}: ${a.id} and ${b.id} differ by less than 10% (${a.v} vs ${b.v}); declare a tie group or change the model`);
			}
		}
	}

	// ── synthesis
	const rub = spec.synthesis.rubric;
	if (rub.length < 4 || rub.length > 6) fail('4–6 rubric items');
	const wsum = rub.reduce((a, r) => a + r.weight, 0);
	if (Math.abs(wsum - 10) > 1e-9) fail(`rubric weights sum to ${wsum}, not 10`);

	// ── text: placeholders and the numeral lint
	const allow = spec.allowNumerals ?? [];
	const missing: string[] = [];
	const rendered = { brief: render(lc.brief, facts, missing), answer: render(lc.answer, facts, missing) };
	for (const [where, text] of proseOf(spec)) {
		render(text, facts, missing);
		for (const hit of bareNumerals(text, allow)) fail(`numeral in ${where}: "…${hit}…"`);
	}
	for (const [where, text] of [['brief.md', lc.brief], ['answer.md', lc.answer]] as const)
		for (const hit of bareNumerals(text, allow)) fail(`numeral in ${where}: "…${hit}…"`);
	for (const m of new Set(missing)) fail(`unresolved placeholder {{${m}}}`);
	// A YAML flow mapping cuts an unquoted string at its first comma and turns the rest into a key
	// with a null value ({ text: A, b. } → text "A", "b.": null). No case field is ever null.
	for (const path of nullPaths(spec)) fail(`case.yaml: ${path} is null (an unquoted comma inside { }? quote the string)`);
	// The Desk repeats the ask beside Start (build.ts extractAsk); every brief must state one.
	if (!/\*\*The ask:\*\*\s*\S/.test(lc.brief)) fail('brief.md has no "**The ask:** …" paragraph');

	// ── identities by case type (EXP, MET, SIZ; POL is checked with its policy question above)
	requiredExports(spec, build, fail);
	for (const [id, e] of Object.entries(build.experiments ?? {})) {
		experimentChecks(id, e, facts, fail);
		designChecks(id, e, facts, fail);
	}
	for (const [id, p] of Object.entries(build.plans ?? {})) planChecks(id, p, facts, fail);
	for (const [id, d] of Object.entries(build.did ?? {})) didChecks(id, d, facts, fail);
	if (build.metrics) metricChecks(build.metrics, fail);
	if (build.sizing) sizingChecks(build.sizing, spec, facts, fail);

	// ── the model's own identity checks
	for (const c of build.checks) if (!c.ok) fail(`model check failed: ${c.name}${c.detail ? ` (${c.detail})` : ''}`);
	for (const [name, fact] of Object.entries(facts)) {
		if (typeof fact.value === 'number' && !Number.isFinite(fact.value)) fail(`fact ${name} is not finite`);
	}

	return { failures: f, matrix, budget, numeric, tolerances, roles, rendered, policy };
}

/** A policy table must look like this before its numbers are read (CONTENT.md §6, POL). */
function policyShape(q: PolicyQuestion, p: PolicyExport, fail: (m: string) => void): boolean {
	const n = p.stops.length;
	let ok = true;
	const bad = (m: string) => {
		fail(`${q.id}: ${m}`);
		ok = false;
	};
	if (n < 3 || n > 31) bad(`the slider has ${n} stops (3–31)`);
	for (let i = 1; i < n; i++) if (!(p.stops[i] > p.stops[i - 1])) bad('slider stops must be strictly ascending');
	const yamlToggles = (q.toggles ?? []).map((t) => t.id);
	if (p.toggles.length > 2) bad(`${p.toggles.length} toggles (at most two)`);
	if (yamlToggles.join() !== p.toggles.join()) bad(`toggles ${p.toggles.join(', ') || 'none'} in the model, ${yamlToggles.join(', ') || 'none'} in case.yaml`);
	if (q.components.length < 3 || q.components.length > 5) bad(`${q.components.length} outcome components (3–5)`);
	if (p.outcomes.length !== 2 ** p.toggles.length) bad(`${p.outcomes.length} toggle combinations, expected ${2 ** p.toggles.length}`);
	p.outcomes.forEach((row, c) => {
		if (row.length !== n) bad(`combination ${c} has ${row.length} outcomes for ${n} stops`);
		for (const o of row) for (const comp of q.components) if (!o.components[comp.id]) bad(`combination ${c}: no component "${comp.id}"`);
	});
	if (!Number.isInteger(p.current.stop) || p.current.stop < 0 || p.current.stop >= n) bad(`current policy stop ${p.current.stop} is not a stop`);
	for (const t of Object.keys(p.current.toggles)) if (!p.toggles.includes(t)) bad(`current policy names unknown toggle ${t}`);
	return ok;
}

function policyChecks(q: PolicyQuestion, p: PolicyExport, pricing: boolean, fail: (m: string) => void): PolicyAnalysis {
	if (!policyShape(q, p, fail)) return analysePolicy({ toggles: [], outcomes: [], current: { stop: 0, toggles: {} } });
	const n = p.stops.length;
	const label = (c: number, s: number) => `${q.id} [combination ${c}, stop ${p.stops[s]}]`;
	const known = pricing ? ['volume', 'price', 'extra', 'displaced'] : ['flagged', 'population', 'precision', 'recall'];
	for (const [, t] of (q.readout ?? '').matchAll(/\{(\w+)\}/g)) if (!known.includes(t)) fail(`${q.id}: the readout has an unknown token {${t}} (use ${known.join(', ')})`);
	if (!q.readout) fail(`${q.id}: a policy question needs a readout line`);
	if (pricing) pricingChecks(q.id, p, fail);
	const isCount = (x: number) => Number.isInteger(x) && x >= 0;
	p.outcomes.forEach((row, c) => {
		let prevFlagged = Infinity;
		row.forEach((o, s) => {
			const sum = q.components.reduce((a, comp) => a + (o.components[comp.id]?.money ?? 0), 0);
			if (Math.abs(sum - o.net) > 1e-6) fail(`${label(c, s)}: net ${o.net} ≠ the sum of the money components ${sum}`);
			if (!Number.isFinite(o.net)) fail(`${label(c, s)}: net is not finite`);
			if (pricing) return;
			const { tp, fp, tn, fn } = o.counts;
			if (![tp, fp, tn, fn].every(isCount)) fail(`${label(c, s)}: counts must be whole and non-negative`);
			if (tp + fp + tn + fn !== p.population) fail(`${label(c, s)}: TP + FP + TN + FN = ${tp + fp + tn + fn}, not the population ${p.population}`);
			const flagged = tp + fp;
			if (flagged > prevFlagged) fail(`${label(c, s)}: flagged count rises with the threshold (${prevFlagged} → ${flagged})`);
			prevFlagged = flagged;
			const precision = flagged ? tp / flagged : 0;
			const recall = tp + fn ? tp / (tp + fn) : 0;
			if (Math.abs(o.precision - precision) > 1e-12) fail(`${label(c, s)}: precision ${o.precision} ≠ TP ÷ (TP + FP) = ${precision}`);
			if (Math.abs(o.recall - recall) > 1e-12) fail(`${label(c, s)}: recall ${o.recall} ≠ TP ÷ (TP + FN) = ${recall}`);
		});
	});

	const a = analysePolicy(p);
	const span = a.best.net - a.current.net;
	if (!(span > 0)) fail(`${q.id}: the optimum (${a.best.net}) is no better than the current policy (${a.current.net})`);
	if (a.best.stop === 0 || a.best.stop === n - 1) fail(`${q.id}: the optimum sits at the end of the slider (stop ${p.stops[a.best.stop]}); it must be interior`);
	const band = a.bands[a.best.combo];
	if (band.length > 0.2 * n) fail(`${q.id}: the full-credit band covers ${band.length} of ${n} stops (limit 20%)`);
	// On its own setting the current policy has regret 1; it must also sit outside the band the
	// reveal draws (the optimum's curve), or "keep the threshold, flip a toggle" would score full.
	if (a.bands[a.current.combo].includes(a.current.stop) || band.includes(a.current.stop))
		fail(`${q.id}: the current policy (stop ${p.stops[a.current.stop]}) is inside the full-credit band`);

	// A scored toggle must matter: it moves the best reachable net, or the best stop.
	const min = q.toggleEffect ?? 0.1;
	p.toggles.forEach((id, i) => {
		const spec = q.toggles?.find((t) => t.id === id);
		if (spec?.scored === false) return;
		const bestWith = (on: boolean) => {
			let b = { stop: -1, net: -Infinity };
			a.bestByCombo.forEach((x, c) => {
				if (((c & (1 << i)) !== 0) === on && x.net > b.net) b = x;
			});
			return b;
		};
		const on = bestWith(true);
		const off = bestWith(false);
		const moved = on.stop !== off.stop;
		const effect = span > 0 ? Math.abs(on.net - off.net) / span : 0;
		if (!moved && effect < min)
			fail(`${q.id}: toggle ${id} moves the best net by ${(100 * effect).toFixed(1)}% of (best − current) and not the optimum stop (needs ${(100 * min).toFixed(0)}%)`);
	});
	return a;
}

/**
 * Widen a tolerance to take in an accepted method. A tenth is added on top, because the same method
 * worked from other displayed figures, or rounded as the prompt asks, lands a little further out.
 */
function widen(tol: Tolerance, value: number, key: number): Tolerance {
	const m = 1.1;
	const to = (r: number) => ({ ...tol, full: Math.max(tol.full, r), half: Math.max(tol.half, r) });
	switch (tol.kind) {
		case 'abs':
			return to(m * Math.abs(value - key));
		case 'rel':
			return to((m * Math.abs(value - key)) / Math.abs(key));
		case 'factor':
			return to(1 + m * (Math.max(value / key, key / value) - 1));
	}
}

function tableChecks(id: string, t: TableData, fail: (m: string) => void) {
	const shown = displayedTable(t);
	const rows = [...t.rows, ...(t.total ? [t.total] : [])];
	for (const c of t.columns) {
		if (c.rate) {
			const num = t.columns.find((x) => x.id === c.rate!.num);
			const den = t.columns.find((x) => x.id === c.rate!.den);
			if (!num || !den) {
				fail(`table ${id}: rate column ${c.id} names a missing column`);
				continue;
			}
			for (const r of rows) {
				const v = r.values[c.id];
				const n = r.values[num.id];
				const d = r.values[den.id];
				if (v == null || n == null || d == null) continue;
				if (Math.abs(v - n / d) > 1e-12) fail(`table ${id}/${r.id}: ${c.id} ≠ ${num.id} ÷ ${den.id}`);
				const fromShown = (shown[r.id][num.id] as number) / (shown[r.id][den.id] as number);
				if (round(fromShown, c.format) !== shown[r.id][c.id]) fail(`table ${id}/${r.id}: displayed ${c.id} doesn't equal displayed ${num.id} ÷ ${den.id}`);
			}
		}
		if (c.share) {
			const raw = t.rows.reduce((a, r) => a + (r.values[c.id] ?? 0), 0);
			if (Math.abs(raw - 1) > 1e-9) fail(`table ${id}: shares in ${c.id} sum to ${raw}`);
			const disp = t.rows.reduce((a, r) => a + ((shown[r.id][c.id] as number) ?? 0), 0);
			if (Math.abs(disp - 1) > 1e-9) fail(`table ${id}: displayed shares in ${c.id} sum to ${disp}`);
		}
	}
	// segment rows sum to the total row for additive (count / money) columns
	if (t.total) {
		for (const c of t.columns) {
			if (c.rate || c.share || !additive(c.format)) continue;
			const sum = t.rows.reduce((a, r) => a + (r.values[c.id] ?? 0), 0);
			const tot = t.total.values[c.id];
			if (tot != null && Math.abs(sum - tot) > 1e-6) fail(`table ${id}: rows of ${c.id} sum to ${sum}, total says ${tot}`);
		}
	}
}

function additive(fmt: Fmt): boolean {
	return fmt === 'int' || fmt === 'usd0' || fmt === 'usdc';
}

function pct(x: number): string {
	return (100 * x).toFixed(0) + '%';
}

/** Paths of null values in the parsed case.yaml. */
export function nullPaths(x: unknown, path = ''): string[] {
	if (x === null) return [path || '(root)'];
	if (typeof x !== 'object') return [];
	return Object.entries(x as Record<string, unknown>).flatMap(([k, v]) => nullPaths(v, path ? `${path}.${k}` : k));
}
