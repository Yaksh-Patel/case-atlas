import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PREFS_KEY } from './prefs.ts';

describe('prefs', () => {
	it('the no-flash script in app.html reads the same key', () => {
		const html = readFileSync(new URL('../app.html', import.meta.url), 'utf8');
		expect(html).toContain(`localStorage.getItem('${PREFS_KEY}')`);
	});
	it('is namespaced for the shared github.io origin', () => {
		expect(PREFS_KEY.startsWith('case-atlas:v1:')).toBe(true);
	});
});
