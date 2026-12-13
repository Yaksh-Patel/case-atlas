// DESIGN.md §9: on every page, in every project, no sideways page scroll, 44 px targets on touch
// devices, no clipped text. In both themes (a theme can't change layout, but it's cheap to check).
import { expect, test } from '@playwright/test';
import { isTouch, layoutFaults, PAGES } from './helpers.ts';

test.use({ reducedMotion: 'reduce' });

for (const path of PAGES) {
	test(`layout holds: /${path}`, async ({ page }, info) => {
		await page.goto(path);
		await expect(page.locator('h1')).toBeVisible();
		expect(await layoutFaults(page, isTouch(info))).toEqual([]);
	});
}

test('layout holds: 404', async ({ page }, info) => {
	const res = await page.goto('no-such-page/');
	expect(res?.status()).toBe(404);
	await expect(page.locator('h1')).toHaveText("This cut isn't in the case file");
	expect(await layoutFaults(page, isTouch(info))).toEqual([]);
});
