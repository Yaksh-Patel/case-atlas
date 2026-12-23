// Launch (PLAN chunk 12): canonical, Open Graph and Twitter tags, the generated preview images and
// the sitemap (tools/build-seo.ts, PageMeta.svelte). The suite serves the build under /case-atlas,
// the same base as github.io, so the absolute URLs match production. No layout, so one project.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { SITE_ORIGIN } from '../src/lib/site.ts';

const ROOT = `${SITE_ORIGIN}/case-atlas`;
const cases = JSON.parse(readFileSync(new URL('../generated/cases/index.json', import.meta.url), 'utf8')) as { slug: string; title: string }[];

test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop-1280', 'head tags are the same at every width'));

/** A head meta tag's content, or null when the tag is absent (no auto-wait). */
const meta = (page: Page, key: string) =>
	page.evaluate((k) => document.head.querySelector(`meta[property="${k}"], meta[name="${k}"]`)?.getAttribute('content') ?? null, key);

test('a case page has canonical, Open Graph and Twitter tags, and its own image', async ({ page, request }) => {
	const { slug, title } = cases[0];
	const url = `${ROOT}/cases/${slug}/`;
	await page.goto(`cases/${slug}/`);
	await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute('href', url);
	expect(await meta(page, 'og:url')).toBe(url);
	expect(await meta(page, 'og:type')).toBe('article');
	expect(await meta(page, 'og:title')).toContain(title);
	expect(await meta(page, 'og:image:alt')).toContain(title);
	expect(await meta(page, 'twitter:card')).toBe('summary_large_image');
	expect(await meta(page, 'robots')).toBeNull();
	const image = await meta(page, 'og:image');
	expect(image).toBe(`${ROOT}/og/${slug}.png`);
	// Crawlers read the prerendered HTML, not the hydrated page.
	const html = await (await request.get(`cases/${slug}/`)).text();
	expect(html).toContain(`href="${url}"`);
	expect(html).toContain(`content="${image}"`);
});

test('every preview image is in the build; other pages use the site image', async ({ page, request }) => {
	for (const name of ['site', ...cases.map((c) => c.slug)]) {
		const res = await request.get(`og/${name}.png`);
		expect(res.status(), name).toBe(200);
		expect(res.headers()['content-type']).toContain('image/png');
	}
	for (const route of ['', 'cases/', 'drills/', 'about/']) {
		await page.goto(route);
		expect(await meta(page, 'og:image'), route).toBe(`${ROOT}/og/site.png`);
		expect(await meta(page, 'robots'), route).toBeNull();
	}
	for (const route of ['progress/', 'gallery/']) {
		await page.goto(route);
		expect(await meta(page, 'robots'), route).toBe('noindex');
	}
});

test('sitemap.xml lists the pages worth indexing, and each one loads', async ({ request }) => {
	const res = await request.get('sitemap.xml');
	expect(res.status()).toBe(200);
	const locs = [...(await res.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
	const routes = ['', 'cases/', 'drills/', 'about/', ...cases.map((c) => `cases/${c.slug}/`)];
	expect(locs).toEqual(routes.map((r) => `${ROOT}/${r}`));
	for (const r of routes) expect((await request.get(`./${r}`)).status(), r).toBe(200);
});
