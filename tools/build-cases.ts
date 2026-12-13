// Build every case: run its seeded model, validate it (CONTENT.md §6) on its own seed and three
// others, check the rebuild is deterministic, and write the JSON the site loads.
//
//   npm run build:cases                 build + validate, write generated/cases/
//   npm run build:cases -- --check      also print each case's computed figures
//   npm run build:cases -- --case <slug> --seed <n>   one case, another seed (variants hook)

import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { parse } from 'yaml';
import { readFileSync } from 'node:fs';
import { buildCase, extraSeeds } from '../src/lib/case-kit/build.ts';
import { caseDirs, loadCase, loadTaxonomy } from '../src/lib/case-kit/load.ts';
import { printReport } from '../src/lib/case-kit/report.ts';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string) => {
	const i = args.indexOf(`--${name}`);
	return i >= 0 ? args[i + 1] : undefined;
};

const root = resolve(opt('cases') ?? 'cases');
const out = resolve(opt('out') ?? 'generated/cases');
const only = opt('case');
const seedOverride = opt('seed') ? Number(opt('seed')) : undefined;

const tax = loadTaxonomy(root);
let failed = 0;
const index = [];
mkdirSync(out, { recursive: true });

for (const dir of caseDirs(root)) {
	// Filter by folder name before importing the model, so another case's broken model.ts can't stop this one.
	const name = basename(dir);
	if (only && !name.startsWith(`${only}-`) && name.slice(5) !== only) continue;
	const lc = await loadCase(dir);
	if (only && lc.spec.slug !== only && lc.spec.id !== only) continue;
	const seed = seedOverride ?? lc.spec.seed;
	const main = buildCase(lc, tax, seed);
	const failures = [...main.validation.failures];

	// determinism: the same seed builds the same case
	const again = buildCase(lc, tax, seed);
	if (JSON.stringify(again.json) !== JSON.stringify(main.json) || JSON.stringify(again.build.cells) !== JSON.stringify(main.build.cells))
		failures.push('rebuilding from the same seed gave different output');

	// variants hook: nothing may depend on one lucky seed
	if (seedOverride === undefined)
		for (const s of extraSeeds(lc.spec.seed)) for (const f of buildCase(lc, tax, s).validation.failures) failures.push(`[seed ${s}] ${f}`);

	if (flag('check')) printReport(lc, main);
	const label = `${lc.spec.id} ${lc.spec.slug}`;
	if (failures.length) {
		failed++;
		console.error(`✗ ${label}: ${failures.length} failure(s)`);
		for (const f of failures) console.error(`    ${f}`);
	} else {
		console.log(`✓ ${label} (seed ${seed}${seedOverride === undefined ? ` + ${extraSeeds(lc.spec.seed).join(', ')}` : ''})`);
	}
	writeFileSync(join(out, `${lc.spec.slug}.json`), JSON.stringify(main.json));
	index.push(main.summary);
}

writeFileSync(join(out, 'index.json'), JSON.stringify(index, null, '\t'));
// Type and industry names for the site (the build already checked every case uses known slugs).
writeFileSync(join(out, 'taxonomy.json'), JSON.stringify(parse(readFileSync(join(root, '_taxonomy.yaml'), 'utf8')), null, '\t'));
if (failed) {
	console.error(`\n${failed} case(s) failed.`);
	process.exit(1);
}
console.log(`\n${index.length} case(s) built → ${out}`);
