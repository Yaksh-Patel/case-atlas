import { display } from './format.ts';
import type { Built } from './build.ts';
import type { LoadedCase } from './types.ts';

/** The --check printout: computed figures, evidence matrix, best sets, numeric landings. */
export function printReport(lc: LoadedCase, b: Built) {
	const { spec } = lc;
	const { build, validation: v } = b;
	const line = (s = '') => console.log(s);
	const fact = (n: string) => (build.facts[n] ? display(build.facts[n].value, build.facts[n].format) : `?${n}`);
	line(`\n━━ ${spec.id} ${spec.title} (${spec.type}, ${spec.industry}, ${spec.difficulty})`);
	line('KPIs');
	for (const k of spec.kpis) line(`  ${k.label.padEnd(26)} ${fact(k.before).padStart(10)} → ${fact(k.after).padStart(10)}   ${fact(k.change)}`);
	line('Facts');
	for (const [n, f] of Object.entries(build.facts)) line(`  ${n.padEnd(28)} ${display(f.value, f.format)}`);
	line('Evidence matrix (strength per hypothesis; resolution = strongest single opened cut)');
	const hs = spec.hypotheses;
	line('  ' + 'cut'.padEnd(10) + hs.map((h) => `${h.id}(${h.weight}${h.truth ? '✓' : ''})`.padStart(16)).join('') + '   role');
	for (const c of spec.cuts) line('  ' + c.id.padEnd(10) + hs.map((h) => String(c.evidence[h.id]?.[0] ?? '·').padStart(16)).join('') + `   ${v.roles[c.id]}`);
	const best = v.budget.best;
	line(`Best in budget (${spec.budget}): ${best} of ${hs.reduce((a, h) => a + h.weight, 0)}; best single cut ${v.budget.bestSingle.cut} = ${v.budget.bestSingle.info} (${((100 * v.budget.bestSingle.info) / best).toFixed(0)}%)`);
	const shown = v.budget.sets.slice(0, 8);
	for (const s of shown) line(`  ${s.cuts.join(', ').padEnd(36)} ${String(s.info).padStart(5)}  → ${((20 * s.info) / best).toFixed(1)} / 20`);
	line(`  … ${v.budget.sets.length} sets; worst ${v.budget.sets.at(-1)!.cuts.join(', ')} = ${v.budget.sets.at(-1)!.info}`);
	line('Numeric questions (key, working from displayed figures, where each wrong method lands)');
	for (const n of v.numeric) {
		const t = n.tolerance;
		line(`  ${n.id}: key ${n.key.toFixed(2)} ${n.unit}; from display ${n.fromDisplay.toFixed(2)}; tolerance ${t.kind} full ${round4(t.full)} half ${round4(t.half)}`);
		for (const w of n.wrong) line(`      ${w.name.padEnd(20)} ${w.value.toFixed(2).padStart(10)}  credit ${w.credit}${w.acceptable ? ' (acceptable)' : ''}`);
	}
	line('Signals');
	line('  ' + Object.entries(build.signals).map(([k, x]) => `${x ? '✓' : '✗'} ${k}`).join('  '));
	if (build.report?.length) {
		line('Model notes');
		for (const r of build.report) line(`  ${r}`);
	}
}

function round4(x: number) {
	return Math.round(x * 10000) / 10000;
}
