import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';
import type { CaseModel, CaseSpec, LoadedCase } from './types.ts';
import type { Taxonomy } from './validate.ts';

export function caseDirs(root: string): string[] {
	return readdirSync(root, { withFileTypes: true })
		.filter((d) => d.isDirectory() && /^\d{4}-/.test(d.name))
		.map((d) => join(root, d.name))
		.sort();
}

export async function loadCase(dir: string): Promise<LoadedCase> {
	const abs = resolve(dir);
	const need = ['case.yaml', 'model.ts', 'brief.md', 'answer.md'];
	for (const f of need) if (!existsSync(join(abs, f))) throw new Error(`${dir}: missing ${f}`);
	const spec = parse(readFileSync(join(abs, 'case.yaml'), 'utf8')) as CaseSpec;
	spec.id = String(spec.id).padStart(4, '0');
	const mod = (await import(pathToFileURL(join(abs, 'model.ts')).href)) as { default: CaseModel };
	return {
		dir: abs,
		spec,
		brief: readFileSync(join(abs, 'brief.md'), 'utf8'),
		answer: readFileSync(join(abs, 'answer.md'), 'utf8'),
		model: mod.default
	};
}

export function loadTaxonomy(root: string): Taxonomy {
	const t = parse(readFileSync(join(root, '_taxonomy.yaml'), 'utf8')) as {
		types: { code: string }[];
		industries: { slug: string }[];
	};
	return { types: t.types.map((x) => x.code), industries: t.industries.map((x) => x.slug) };
}
