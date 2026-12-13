/**
 * Where the site lives, for absolute URLs (canonical links, Open Graph tags, later the sitemap).
 * Pure (no `$app/*` imports), so vite.config.ts and the build tools can use it too.
 */
export const SITE_ORIGIN = 'https://yaksh-patel.github.io';
export const SITE_NAME = 'Case Atlas';
export const REPO_URL = 'https://github.com/Yaksh-Patel/case-atlas';

/** BASE_PATH must be '' or '/name' (leading slash, no trailing slash). */
export function normalizeBase(raw: string | undefined): '' | `/${string}` {
	const value = (raw ?? '').trim().replace(/\/+$/, '');
	if (value === '') return '';
	if (!value.startsWith('/')) throw new Error(`BASE_PATH must start with '/': got '${raw}'`);
	return value as `/${string}`;
}

/** `origin` + a pathname that already includes the base path, e.g. page.url.pathname. */
export function absoluteUrl(pathname: string, origin: string = SITE_ORIGIN): string {
	if (!pathname.startsWith('/')) throw new Error(`Expected a pathname starting with '/': '${pathname}'`);
	return `${origin.replace(/\/+$/, '')}${pathname}`;
}
