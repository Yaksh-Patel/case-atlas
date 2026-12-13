// The site shell: header links (or the phone menu sheet), theme toggle, footer, the case page's
// prerendered brief, and the 404.
import { expect, test } from '@playwright/test';
import { isPhone } from './helpers.ts';

test.use({ reducedMotion: 'reduce' });

test('primary navigation reaches every section', async ({ page }, info) => {
	await page.goto('');
	for (const [label, path, h1] of [
		['Cases', '/case-atlas/cases/', 'Cases'],
		['Progress', '/case-atlas/progress/', 'Your progress'],
		['About', '/case-atlas/about/', 'About Case Atlas']
	] as const) {
		if (isPhone(info)) {
			// Under 600 px the links live in the menu sheet.
			await expect(page.locator('.wide-nav')).toBeHidden();
			await page.getByRole('button', { name: 'Open menu' }).click();
			await expect(page.locator('#site-menu')).toBeVisible();
		}
		const nav = page.locator(isPhone(info) ? '#site-menu' : '.wide-nav');
		await nav.getByRole('link', { name: label }).click();
		await expect(page).toHaveURL(path);
		await expect(page.locator('h1')).toHaveText(h1);
		if (!isPhone(info)) await expect(nav.getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page');
		else {
			// The sheet closed on navigation; it opens again from the button.
			await expect(page.locator('#site-menu')).toBeHidden();
			await page.getByRole('button', { name: 'Open menu' }).click();
			await expect(nav.getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page');
			await page.keyboard.press('Escape');
			await expect(page.locator('#site-menu')).toBeHidden();
		}
	}
});

test('the theme toggle switches and is remembered', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto('');
	const html = page.locator('html');
	await expect(html).toHaveAttribute('data-theme', 'light');
	await page.getByRole('button', { name: 'Switch to dark theme' }).click();
	await expect(html).toHaveAttribute('data-theme', 'dark');
	await page.reload();
	await expect(html).toHaveAttribute('data-theme', 'dark');
	const stored = await page.evaluate(() => localStorage.getItem('case-atlas:v1:prefs'));
	expect(JSON.parse(stored!)).toMatchObject({ theme: 'dark' });
});

test('a case page shows its brief, KPIs and definitions', async ({ page }) => {
	await page.goto('cases/');
	await page.getByRole('link', { name: /Checkout conversion slipped/ }).click();
	await expect(page).toHaveURL('/case-atlas/cases/checkout-conversion-drop/');
	await expect(page.locator('h1')).toHaveText('Checkout conversion slipped while orders grew');
	await expect(page.locator('.kpis li')).toHaveCount(4);
	await expect(page.locator('.brief')).toContainText('The ask:');
	await expect(page.getByRole('heading', { name: 'Definitions' })).toBeVisible();
});

test('the case brief is readable without JavaScript', async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto('cases/checkout-conversion-drop/');
	await expect(page.locator('h1')).toHaveText('Checkout conversion slipped while orders grew');
	await expect(page.locator('.brief')).toContainText('Brindlemart');
	await context.close();
});

test('an unknown case slug is a 404', async ({ page }) => {
	const res = await page.goto('cases/no-such-case/');
	expect(res?.status()).toBe(404);
	await expect(page.getByRole('link', { name: 'Browse cases' })).toBeVisible();
});
