// The site shell: header links (or the phone menu sheet), theme toggle, footer, the case page's
// prerendered brief, and the 404.
import { expect, test } from '@playwright/test';
import { isPhone } from './helpers.ts';

test.use({ reducedMotion: 'reduce' });

test('primary navigation reaches every section', async ({ page }, info) => {
	await page.goto('');
	for (const [label, path, h1] of [
		['Cases', '/case-atlas/cases/', 'Cases'],
		['Drills', '/case-atlas/drills/', 'Quick-maths drills'],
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
	// The workspace opens at Brief and records the step in the hash (chunk 5).
	await expect(page).toHaveURL('/case-atlas/cases/checkout-conversion-drop/#brief');
	await expect(page.locator('h1')).toHaveText('Checkout conversion slipped while orders grew');
	await expect(page.getByRole('list', { name: 'Headline numbers' }).getByRole('listitem')).toHaveCount(4);
	await expect(page.getByRole('listitem').filter({ hasText: 'Checkout conversion' }).first()).toBeVisible();
	await expect(page.locator('.brief')).toContainText('The ask:');
	await expect(page.getByRole('heading', { name: 'Definitions' })).toBeVisible();
});

test('the case brief is readable without JavaScript', async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto('cases/checkout-conversion-drop/');
	// The workspace's h1 is visually hidden with JavaScript; without it the title shows as a heading.
	const h1 = page.locator('h1');
	await expect(h1).toHaveText('Checkout conversion slipped while orders grew');
	expect((await h1.boundingBox())!.width).toBeGreaterThan(200);
	await expect(page.getByRole('list', { name: 'Headline numbers' }).getByRole('listitem')).toHaveCount(4);
	await expect(page.getByRole('list', { name: 'Headline numbers' })).toBeVisible();
	await expect(page.locator('.brief')).toContainText('Brindlemart');
	await expect(page.getByRole('heading', { name: 'Definitions' })).toBeVisible();
	// (Playwright's text engine skips <noscript>, so find the note by its class.)
	await expect(page.locator('p.note')).toHaveText('The investigation and questions need JavaScript.');
	await expect(page.locator('p.note')).toBeVisible();
	// Controls that need JavaScript are not shown.
	await expect(page.locator('[data-dock]')).toBeHidden();
	await expect(page.getByRole('button', { name: 'Start investigating' })).toHaveCount(0);
	await context.close();
});

test('an unknown case slug is a 404', async ({ page }) => {
	const res = await page.goto('cases/no-such-case/');
	expect(res?.status()).toBe(404);
	await expect(page.getByRole('link', { name: 'Browse cases' })).toBeVisible();
});

test('the footer links the other two Atlases and marks this one', async ({ page }) => {
	await page.goto('');
	const series = page.getByRole('navigation', { name: 'The Atlas series' });
	await series.scrollIntoViewIfNeeded();
	await expect(series.getByRole('listitem')).toHaveCount(3);
	await expect(series.getByRole('link', { name: /ML Atlas/ })).toHaveAttribute('href', 'https://yaksh-patel.github.io/ml-guide/');
	await expect(series.getByRole('link', { name: /SQL Atlas/ })).toHaveAttribute('href', 'https://yaksh-patel.github.io/sql-atlas/');
	await expect(series.getByRole('link', { name: /Case Atlas/ })).toHaveCount(0);
	await expect(series.locator('[aria-current="page"]')).toContainText('Case Atlas');
	await expect(series.getByRole('link', { name: 'All free resources' })).toHaveAttribute('href', 'https://yaksh-patel.github.io/resources/');
	// The cards stack on phones and sit in one row from 600 px.
	const boxes = await series.locator('.card').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
	const oneRow = (page.viewportSize()?.width ?? 0) >= 600;
	expect(new Set(boxes.map(Math.round)).size).toBe(oneRow ? 1 : 3);
});
