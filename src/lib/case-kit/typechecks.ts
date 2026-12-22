// Identity checks by case type (CONTENT.md §6, "By type") for EXP, MET and SIZ. POL lives in
// validate.ts with the simulator; RCA identities are the model's own `checks`. Each function
// reports through `fail` and never throws, so one broken export still yields a full list.
import { compareArms, srmTest, type ArmStats } from './stats.ts';
import type { CaseSpec, ExperimentExport, Fact, MetricExport, ModelBuild, SizingExport } from './types.ts';

type Fail = (msg: string) => void;
const close = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));

function factMatches(facts: Record<string, Fact>, name: string | undefined, value: number, where: string, fail: Fail) {
	if (!name) return;
	const f = facts[name];
	if (!f || typeof f.value !== 'number') fail(`${where}: linked fact "${name}" is missing or not a number`);
	else if (!close(f.value, value)) fail(`${where}: fact ${name} = ${f.value}, but the computed value is ${value}`);
}

/** Which type-specific export a case type requires, and that it is there. */
export function requiredExports(spec: CaseSpec, build: ModelBuild, fail: Fail) {
	if (spec.type === 'EXP' && ![build.experiments, build.plans, build.did].some((x) => Object.keys(x ?? {}).length > 0))
		fail('an EXP case must export at least one experiment (or a plan, or a difference-in-differences reading)');
	if (spec.type === 'MET' && !build.metrics) fail('a MET case must export its metric tree (metrics)');
	if (spec.type === 'SIZ' && !build.sizing) fail('a SIZ case must export its sizing routes (sizing)');
}

// ───────────────────────── EXP ─────────────────────────

const sumArms = (xs: ArmStats[]): ArmStats => ({
	n: xs.reduce((a, s) => a + s.n, 0),
	x: xs.reduce((a, s) => a + (s.x ?? 0), 0),
	sum: xs.reduce((a, s) => a + (s.sum ?? 0), 0),
	sumSq: xs.reduce((a, s) => a + (s.sumSq ?? 0), 0)
});

function sameCounts(a: ArmStats, b: ArmStats, kind: 'proportion' | 'mean'): boolean {
	if (a.n !== b.n) return false;
	if (kind === 'proportion') return (a.x ?? 0) === (b.x ?? 0);
	return close(a.sum ?? 0, b.sum ?? 0, 1e-9) && close(a.sumSq ?? 0, b.sumSq ?? 0, 1e-9);
}

export function experimentChecks(id: string, e: ExperimentExport, facts: Record<string, Fact>, fail: Fail) {
	const at = `experiment ${id}`;
	const alpha = e.alpha ?? 0.05;
	const { control, treatment } = e.arms;
	for (const [arm, a] of [['control', control], ['treatment', treatment]] as const)
		if (!Number.isInteger(a.units) || a.units <= 0) fail(`${at}: ${arm} units must be a positive whole number`);
	if (control.units + treatment.units !== e.enrolled) fail(`${at}: arm units sum to ${control.units + treatment.units}, not the enrolled ${e.enrolled}`);
	if (!close(control.expectedShare + treatment.expectedShare, 1)) fail(`${at}: planned arm shares sum to ${control.expectedShare + treatment.expectedShare}`);
	const srm = srmTest(control.units, treatment.units, control.expectedShare);
	if (!close(srm.chi2, e.srm.chi2) || !close(srm.p, e.srm.p)) fail(`${at}: sample-ratio test says chi² ${e.srm.chi2}, p ${e.srm.p}; recomputed chi² ${srm.chi2}, p ${srm.p}`);
	factMatches(facts, e.srm.fact, srm.p, `${at} srm`, fail);
	if (e.metrics.length === 0) fail(`${at}: no metrics`);

	const ids = new Set<string>();
	for (const m of e.metrics) {
		const where = `${at}/${m.id}`;
		if (ids.has(m.id)) fail(`${where}: duplicate metric id`);
		ids.add(m.id);
		for (const [arm, s] of [['control', m.control], ['treatment', m.treatment]] as const) {
			if (!Number.isInteger(s.n) || s.n <= 1) fail(`${where}: ${arm} n must be a whole number above 1`);
			if (m.kind === 'proportion' && !(Number.isInteger(s.x) && (s.x ?? -1) >= 0 && (s.x ?? 0) <= s.n)) fail(`${where}: ${arm} successes must be whole and between 0 and n`);
			if (m.kind === 'mean' && !(Number.isFinite(s.sum) && Number.isFinite(s.sumSq))) fail(`${where}: ${arm} needs sum and sumSq`);
		}
		if (m.perUnit !== false) {
			if (m.control.n !== control.units) fail(`${where}: control n ${m.control.n} ≠ control units ${control.units} (set perUnit: false if counted per session)`);
			if (m.treatment.n !== treatment.units) fail(`${where}: treatment n ${m.treatment.n} ≠ treatment units ${treatment.units} (set perUnit: false if counted per session)`);
		}
		const r = compareArms(m.kind, m.control, m.treatment, alpha);
		const pairs: [string, number, number][] = [
			['control', r.control, m.result.control],
			['treatment', r.treatment, m.result.treatment],
			['diff', r.diff, m.result.diff],
			['lift', r.lift, m.result.lift],
			['ci low', r.ci[0], m.result.ci[0]],
			['ci high', r.ci[1], m.result.ci[1]],
			['z', r.z, m.result.z],
			['p', r.p, m.result.p]
		];
		for (const [name, want, got] of pairs) if (!close(want, got)) fail(`${where}: ${name} is ${got}; computed from the counts it is ${want}`);
		if (m.result.significant !== r.p < alpha) fail(`${where}: "significant" is ${m.result.significant} but p = ${r.p} against alpha ${alpha}`);
		const links = m.facts ?? {};
		factMatches(facts, links.control, r.control, where, fail);
		factMatches(facts, links.treatment, r.treatment, where, fail);
		factMatches(facts, links.diff, r.diff, where, fail);
		factMatches(facts, links.lift, r.lift, where, fail);
		factMatches(facts, links.ciLow, r.ci[0], where, fail);
		factMatches(facts, links.ciHigh, r.ci[1], where, fail);
		factMatches(facts, links.p, r.p, where, fail);
		for (const [part, rows] of [['segments', m.segments], ['daily series', m.daily]] as const) {
			if (!rows) continue;
			for (const arm of ['control', 'treatment'] as const) {
				const total = sumArms(rows.map((s) => s[arm]));
				if (!sameCounts(total, m[arm], m.kind)) fail(`${where}: ${part} don't sum to the ${arm} totals`);
			}
		}
	}
}

// ───────────────────────── MET ─────────────────────────

export function metricChecks(m: MetricExport, fail: Fail) {
	const byId = new Map(m.tree.map((n) => [n.id, n]));
	if (byId.size !== m.tree.length) fail('metric tree: duplicate node ids');
	if (!byId.has(m.goal)) fail(`metric tree: goal ${m.goal} is not a node`);
	const parentOf = new Map<string, string>();
	for (const n of m.tree) {
		const kids = n.children ?? [];
		if (kids.length && !n.combine) fail(`metric tree: ${n.id} has children but no combine rule`);
		if (n.combine && kids.length < 2) fail(`metric tree: ${n.id} combines fewer than two children`);
		if ((n.combine === 'ratio' || n.combine === 'difference') && kids.length !== 2) fail(`metric tree: ${n.id} (${n.combine}) needs exactly two children`);
		for (const k of kids) {
			if (!byId.has(k)) fail(`metric tree: ${n.id} names unknown child ${k}`);
			if (parentOf.has(k)) fail(`metric tree: ${k} has two parents (${parentOf.get(k)}, ${n.id})`);
			parentOf.set(k, n.id);
		}
	}
	// No cycles: walking up from any node must end.
	for (const n of m.tree) {
		let cur: string | undefined = n.id;
		for (let steps = 0; cur; steps++) {
			if (steps > m.tree.length) {
				fail(`metric tree: a cycle through ${n.id}`);
				break;
			}
			cur = parentOf.get(cur);
		}
	}
	if (parentOf.has(m.goal)) fail(`metric tree: goal ${m.goal} must be the root, not a child`);
	for (const n of m.tree) {
		const kids = (n.children ?? []).map((k) => byId.get(k)).filter((x) => !!x);
		if (!n.combine || kids.length !== (n.children ?? []).length) continue;
		for (const [key, v] of Object.entries(n.values)) {
			const vals = kids.map((k) => k.values[key]);
			if (vals.some((x) => typeof x !== 'number')) {
				fail(`metric tree: a child of ${n.id} has no "${key}" value`);
				continue;
			}
			const want =
				n.combine === 'sum' ? vals.reduce((a, b) => a + b, 0)
				: n.combine === 'product' ? vals.reduce((a, b) => a * b, 1)
				: n.combine === 'ratio' ? vals[0] / vals[1]
				: vals[0] - vals[1];
			if (!close(v, want)) fail(`metric tree: ${n.id} [${key}] = ${v}, but ${n.combine} of its children = ${want}`);
		}
	}
	const cands = new Map(m.candidates.map((c) => [c.id, c]));
	if (!m.candidates.some((c) => c.role === 'north-star')) fail('metric candidates: none is the north star');
	if (!m.candidates.some((c) => c.role === 'bad')) fail('metric candidates: none is a bad metric (a Goodhart trap to break)');
	const better = (dir: 'up' | 'down', a: number, b: number) => (dir === 'up' ? b > a : b < a);
	for (const s of m.scenarios) {
		const c = cands.get(s.candidate);
		if (!c) {
			fail(`metric scenario ${s.id}: unknown candidate ${s.candidate}`);
			continue;
		}
		if (!byId.has(s.goal)) fail(`metric scenario ${s.id}: goal ${s.goal} is not a tree node`);
		if (!better(c.goodWhen, s.candidateBefore, s.candidateAfter)) fail(`metric scenario ${s.id}: ${c.id} does not improve (${s.candidateBefore} → ${s.candidateAfter})`);
		if (better(m.goalGoodWhen, s.goalBefore, s.goalAfter) || s.goalBefore === s.goalAfter) fail(`metric scenario ${s.id}: the goal does not get worse (${s.goalBefore} → ${s.goalAfter})`);
	}
	for (const c of m.candidates)
		if (c.role === 'bad' && !m.scenarios.some((s) => s.candidate === c.id)) fail(`metric candidate ${c.id} is called bad but no scenario shows it improving while the goal worsens`);
}

// ───────────────────────── SIZ ─────────────────────────

export function sizingChecks(z: SizingExport, spec: CaseSpec, facts: Record<string, Fact>, fail: Fail) {
	const answer = facts[z.answer]?.value;
	if (typeof answer !== 'number' || !(answer > 0)) {
		fail(`sizing: answer fact ${z.answer} is missing or not a positive number`);
		return;
	}
	if (!z.routes.some((r) => r.kind === 'top-down')) fail('sizing: needs a top-down route');
	if (!z.routes.some((r) => r.kind === 'bottom-up')) fail('sizing: needs a bottom-up route');
	for (const r of z.routes) {
		const want = r.terms.reduce((acc, term) => acc + term.reduce((p, f) => p * f.value, 1), 0);
		if (r.terms.length === 0 || r.terms.some((t) => t.length === 0)) fail(`sizing route ${r.id}: empty term`);
		if (!close(r.value, want)) fail(`sizing route ${r.id}: value ${r.value} ≠ the sum of its factor products ${want}`);
		if (!(r.value > 0)) fail(`sizing route ${r.id}: value must be positive`);
		factMatches(facts, r.fact, r.value, `sizing route ${r.id}`, fail);
		for (const f of r.terms.flat()) factMatches(facts, f.fact, f.value, `sizing route ${r.id}/${f.id}`, fail);
	}
	const vals = z.routes.map((r) => r.value).filter((v) => v > 0);
	if (vals.length) {
		const lo = Math.min(...vals);
		const hi = Math.max(...vals);
		const max = z.maxDisagreement ?? 1.5;
		if (hi / lo > max + 1e-9) fail(`sizing: routes disagree by ×${(hi / lo).toFixed(2)} (limit ×${max})`);
		if (answer < lo * (1 - 1e-9) || answer > hi * (1 + 1e-9)) fail(`sizing: the answer ${answer} lies outside the routes' range ${lo}–${hi}`);
	}
	if (z.bounds.length === 0) fail('sizing: needs at least one sanity bound');
	for (const b of z.bounds) {
		if (!(b.lo < b.hi)) fail(`sizing bound ${b.id}: lo must be below hi`);
		if (answer < b.lo || answer > b.hi) fail(`sizing bound ${b.id}: the answer ${answer} is outside ${b.lo}–${b.hi}`);
	}
	const q = spec.questions.find((x) => x.type === 'numeric' && x.key === z.answer);
	if (!q) fail(`sizing: no numeric question asks for the estimate (${z.answer})`);
	else if (q.type === 'numeric' && q.tolerance.kind !== 'factor') fail(`sizing: ${q.id} must use a factor tolerance`);
}
