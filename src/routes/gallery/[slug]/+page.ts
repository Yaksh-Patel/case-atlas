// One case's cut-view gallery, prerendered for every case (the e2e specs load these).
import { error } from '@sveltejs/kit';
import { cases, loadCaseJson } from '#lib/cases/data.ts';
import type { EntryGenerator, PageLoad } from './$types';

export const entries: EntryGenerator = () => cases.map((c) => ({ slug: c.slug }));

export const load: PageLoad = async ({ params }) => {
	const c = await loadCaseJson(params.slug);
	if (!c) error(404, 'No such case');
	return { c };
};
