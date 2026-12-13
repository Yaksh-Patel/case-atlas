// The built cases (tools/build-cases.ts writes generated/cases/). The index and taxonomy are
// small and bundled into every page; each case's JSON is its own chunk, loaded by its route.
import type { CaseJson, CaseSummary } from '#lib/case-kit/build.ts';
import type { CaseType } from '#lib/case-kit/types.ts';
import index from '../../../generated/cases/index.json';
import taxonomy from '../../../generated/cases/taxonomy.json';

export type { CaseJson, CaseSummary };

export const cases = index as CaseSummary[];

export interface TypeInfo {
	code: CaseType;
	name: string;
	skill: string;
}
export interface IndustryInfo {
	slug: string;
	name: string;
}
export const caseTypes = taxonomy.types as TypeInfo[];
export const industries = taxonomy.industries as IndustryInfo[];

export const typeInfo = (code: string) => caseTypes.find((t) => t.code === code);
export const industryName = (slug: string) => industries.find((i) => i.slug === slug)?.name ?? slug;

const files = import.meta.glob<CaseJson>(['/generated/cases/*.json', '!**/index.json', '!**/taxonomy.json'], {
	import: 'default'
});

/** A case's full JSON, or null for an unknown slug. */
export async function loadCaseJson(slug: string): Promise<CaseJson | null> {
	if (slug === 'index' || slug === 'taxonomy') return null;
	const load = files[`/generated/cases/${slug}.json`];
	return load ? await load() : null;
}
