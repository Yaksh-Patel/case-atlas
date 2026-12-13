// axe (WCAG 2.1 A/AA) on every page, in both themes, at 1280 and on the 390 phone (DESIGN.md §9).
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { PAGES, THEMES, useTheme, settle } from './helpers.ts';

// Rows and panels fade in; reduced motion makes the scan see the settled page.
test.use({ reducedMotion: 'reduce' });

test.beforeEach(({}, info) => {
	test.skip(!['desktop-1280', 'phone-390'].includes(info.project.name), 'axe runs at 1280 and 390');
});

async function scan(page: Page, state: string) {
	await settle(page);
	const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
	const found = violations.flatMap((v) =>
		v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')}\n    ${n.failureSummary?.replace(/\n/g, '\n    ')}`)
	);
	expect.soft(found, `axe violations on ${state}`).toEqual([]);
}

for (const theme of THEMES) {
	test(`every page passes axe (${theme})`, async ({ page }) => {
		await useTheme(page, theme);
		for (const path of [...PAGES, 'no-such-page/']) {
			await page.goto(path);
			await expect(page.locator('h1')).toBeVisible();
			await scan(page, `/${path} (${theme})`);
		}
	});
}

test('the phone menu sheet passes axe', async ({ page }, info) => {
	test.skip(info.project.name !== 'phone-390', 'the menu sheet is phone-only');
	await page.goto('');
	await page.getByRole('button', { name: 'Open menu' }).click();
	await expect(page.locator('#site-menu')).toBeVisible();
	await scan(page, 'menu sheet open');
});
