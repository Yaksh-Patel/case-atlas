/**
 * npm run build:seo
 *
 * Runs before `vite build` (part of build:site), after build:cases. Reads generated/cases/ and
 * writes, under static/ (all gitignored):
 *   og/<slug>.png   one 1200×630 Open Graph card per case
 *   og/site.png     the card for every other page
 *   sitemap.xml     home, list, drills, about and every case, as absolute URLs
 * URLs use SITE_ORIGIN (src/lib/site.ts) and BASE_PATH, the same variable vite.config.ts reads,
 * so run it with the deploy's BASE_PATH.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { caseCard, loadFonts, renderPng, siteCard, type Difficulty } from './lib/og.ts';
import { normalizeBase, ogImagePath, pageUrl, sitemapXml } from '../src/lib/site.ts';

interface Entry {
	id: string;
	slug: string;
	title: string;
	type: string;
	industry: string;
	difficulty: Difficulty;
	minutes: number;
}
interface Taxonomy {
	types: { code: string; name: string }[];
	industries: { slug: string; name: string }[];
}

const OUT = 'static';
const t0 = performance.now();
const base = normalizeBase(process.env.BASE_PATH);
const read = <T>(f: string) => JSON.parse(readFileSync(join('generated/cases', f), 'utf8')) as T;
const cases = read<Entry[]>('index.json');
const tax = read<Taxonomy>('taxonomy.json');
const home = new URL(pageUrl(base, '/'));
const host = `${home.host}${home.pathname}`.replace(/\/$/, '');

const typeName = (code: string) => tax.types.find((t) => t.code === code)?.name ?? code;
const industryName = (slug: string) => tax.industries.find((i) => i.slug === slug)?.name ?? slug;

// Start clean, so a renamed case leaves no stale card behind.
rmSync(join(OUT, 'og'), { recursive: true, force: true });
mkdirSync(join(OUT, 'og'), { recursive: true });

const fonts = loadFonts();
const count = (key: 'type' | 'industry') => new Set(cases.map((c) => c[key])).size;
const jobs: [string, ReturnType<typeof siteCard>][] = [
	[ogImagePath(), siteCard({ cases: cases.length, types: count('type'), industries: count('industry') }, host)],
	...cases.map((c): [string, ReturnType<typeof siteCard>] => [
		ogImagePath(c.slug),
		caseCard({ ...c, type: typeName(c.type), industry: industryName(c.industry) }, host)
	])
];
for (const [path, card] of jobs) writeFileSync(join(OUT, path), await renderPng(card, fonts));
writeFileSync(join(OUT, 'sitemap.xml'), sitemapXml(base, cases.map((c) => c.slug)));

const secs = ((performance.now() - t0) / 1000).toFixed(1);
console.log(`${jobs.length} Open Graph images + sitemap.xml (base '${base}') in ${secs} s → ${OUT}/`);
