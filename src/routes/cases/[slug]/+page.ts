import { error } from '@sveltejs/kit';
import { cases, loadCaseJson } from '#lib/cases/data.ts';
import type { EntryGenerator, PageLoad } from './$types';

export const entries: EntryGenerator = () => cases.map((c) => ({ slug: c.slug }));

export const load: PageLoad = async ({ params }) => {
	const data = await loadCaseJson(params.slug);
	if (!data) error(404, 'No such case');
	return { c: data };
};
