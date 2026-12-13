// Seed probe: a case's signals must hold on hundreds of seeds, not four (CLAUDE.md, CONTENT.md §3).
// Builds each case on a run of seeds and reports every distinct failure with how often it hit.
//
//   npm run probe:cases                                  every case, 300 seeds from its own seed
//   npm run probe:cases -- --case <slug|id> --from 1000 --count 500
//
// Exits 1 if any seed fails. Failure messages are grouped with their numbers masked, so
// "routes disagree by ×1.62" and "×1.71" count as one kind.

import { basename, resolve } from 'node:path';
import { buildCase } from '../src/lib/case-kit/build.ts';
import { caseDirs, loadCase, loadTaxonomy } from '../src/lib/case-kit/load.ts';

const args = process.argv.slice(2);
const opt = (name: string) => {
	const i = args.indexOf(`--${name}`);
	return i >= 0 ? args[i + 1] : undefined;
};
const root = resolve(opt('cases') ?? 'cases');
const only = opt('case');
const count = Number(opt('count') ?? 300);
const tax = loadTaxonomy(root);

let bad = 0;
for (const dir of caseDirs(root)) {
	// Filter by folder name before importing the model, so another case's broken model.ts can't stop this one.
	const name = basename(dir);
	if (only && !name.startsWith(`${only}-`) && name.slice(5) !== only) continue;
	const lc = await loadCase(dir);
	if (only && lc.spec.slug !== only && lc.spec.id !== only) continue;
	const from = opt('from') ? Number(opt('from')) : lc.spec.seed;
	const kinds = new Map<string, { n: number; seeds: number[]; example: string }>();
	let failedSeeds = 0;
	for (let s = from; s < from + count; s++) {
		let failures: string[];
		try {
			failures = buildCase(lc, tax, s).validation.failures;
		} catch (e) {
			failures = [`threw: ${(e as Error).message}`];
		}
		if (failures.length) failedSeeds++;
		for (const f of new Set(failures.map((x) => x.replace(/−?-?\d[\d,.]*(e-?\d+)?/g, '#')))) {
			const k = kinds.get(f) ?? { n: 0, seeds: [], example: failures.find((x) => x.replace(/−?-?\d[\d,.]*(e-?\d+)?/g, '#') === f)! };
			k.n++;
			if (k.seeds.length < 5) k.seeds.push(s);
			kinds.set(f, k);
		}
	}
	const label = `${lc.spec.id} ${lc.spec.slug}`;
	if (failedSeeds === 0) console.log(`✓ ${label}: seeds ${from}–${from + count - 1} all pass`);
	else {
		bad++;
		console.log(`✗ ${label}: ${failedSeeds} of ${count} seeds fail`);
		for (const [, k] of [...kinds].sort((a, b) => b[1].n - a[1].n)) console.log(`    ${String(k.n).padStart(4)}×  ${k.example}   (e.g. seeds ${k.seeds.join(', ')})`);
	}
}
process.exit(bad ? 1 : 0);
