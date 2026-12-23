import { describe, expect, it } from 'vitest';
import {
	absoluteUrl,
	normalizeBase,
	ogImagePath,
	ogImageUrl,
	pageUrl,
	SITE_ORIGIN,
	sitemapRoutes,
	sitemapXml
} from './site.ts';

describe('normalizeBase', () => {
	it('accepts empty and /name, trims trailing slashes', () => {
		expect(normalizeBase(undefined)).toBe('');
		expect(normalizeBase('  ')).toBe('');
		expect(normalizeBase('/')).toBe('');
		expect(normalizeBase('/case-atlas/')).toBe('/case-atlas');
	});
	it('rejects a base without a leading slash', () => {
		expect(() => normalizeBase('case-atlas')).toThrow(/must start with/);
	});
});

describe('URLs', () => {
	it('builds absolute page URLs with a trailing slash', () => {
		expect(pageUrl('/case-atlas', '/')).toBe(`${SITE_ORIGIN}/case-atlas/`);
		expect(pageUrl('/case-atlas', '/cases')).toBe(`${SITE_ORIGIN}/case-atlas/cases/`);
		expect(pageUrl('', '/about/')).toBe(`${SITE_ORIGIN}/about/`);
		expect(pageUrl('', '/', 'https://example.com/')).toBe('https://example.com/');
	});
	it('prefixes a pathname with the origin', () => {
		expect(absoluteUrl('/case-atlas/cases/x/')).toBe(`${SITE_ORIGIN}/case-atlas/cases/x/`);
		expect(() => absoluteUrl('cases/')).toThrow();
	});
	it('points og images at /og/<slug>.png, or the site image', () => {
		expect(ogImagePath('checkout-drop')).toBe('/og/checkout-drop.png');
		expect(ogImagePath()).toBe('/og/site.png');
		expect(ogImageUrl('/case-atlas', 'a-b')).toBe(`${SITE_ORIGIN}/case-atlas/og/a-b.png`);
		expect(() => ogImagePath('../x')).toThrow();
	});
});

describe('sitemap', () => {
	it('lists home, list, drills, about and every case, but not /progress/ or /gallery/', () => {
		expect(sitemapRoutes(['a', 'b'])).toEqual(['/', '/cases/', '/drills/', '/about/', '/cases/a/', '/cases/b/']);
	});
	it('writes absolute URLs under the base path', () => {
		const xml = sitemapXml('/case-atlas', ['first-case']);
		expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset')).toBe(true);
		expect(xml).toContain(`<loc>${SITE_ORIGIN}/case-atlas/</loc>`);
		expect(xml).toContain(`<loc>${SITE_ORIGIN}/case-atlas/cases/first-case/</loc>`);
		expect(xml.match(/<url>/g)).toHaveLength(5);
	});
});
