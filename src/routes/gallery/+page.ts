// Every built case, loaded at build time: the gallery is prerendered like every other page.
import { cases, loadCaseJson, type CaseJson } from '#lib/cases/data.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = async () => {
	const all = await Promise.all(cases.map((c) => loadCaseJson(c.slug)));
	return { cases: all.filter((c): c is CaseJson => c !== null) };
};
