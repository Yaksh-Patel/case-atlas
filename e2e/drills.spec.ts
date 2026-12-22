// The quick-maths drills page (PRODUCT.md → Drills): a right, a close and a wrong answer, the
// named wrong methods, skills and Mixed, tallies that survive a reload and travel with an export,
// keyboard use, blocked storage. Questions are random, so expectations come from the page's own
// kind and seed through the generator. Layout runs in every project, axe at 1280 and 390.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { drillCredit, KIND_LABEL, makeDrill, wrongMethod } from '../src/lib/drills/generate.ts';
import { DRILL_KINDS, type Drill, type DrillKind } from '../src/lib/drills/types.ts';
import { isTouch, layoutFaults, settle, THEMES, useTheme } from './helpers.ts';

test.use({ reducedMotion: 'reduce' });

const KEY = 'case-atlas:v1:drills';
const card = (page: Page) => page.locator('[data-drill]');
const input = (page: Page) => page.locator('[data-numeric-input]');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const stored = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY);

async function open(page: Page) {
	await page.goto('drills/');
	await expect(page.locator('[data-ready="true"]')).toBeVisible();
}
/** The question on the page, rebuilt from its kind and seed. */
async function current(page: Page): Promise<Drill> {
	const kind = (await card(page).getAttribute('data-drill')) as DrillKind;
	return makeDrill(kind, Number(await card(page).getAttribute('data-seed')));
}
async function answer(page: Page, value: number | string) {
	await input(page).fill(String(value));
	await button(page, 'Check').click();
}
async function pick(page: Page, kind: DrillKind | 'mixed') {
	const select = page.locator('[data-skill-select]');
	if (await select.isVisible()) await select.selectOption(kind);
	else await page.locator(`[data-skill="${kind}"]`).click();
	if (kind !== 'mixed') await expect(card(page)).toHaveAttribute('data-drill', kind);
}

test('every skill: a right answer, its working, and the tally', async ({ page }) => {
	await open(page);
	for (const kind of DRILL_KINDS) {
		await pick(page, kind);
		const d = await current(page);
		await expect(page.locator('#drill-h')).toHaveText(KIND_LABEL[kind]);
		await expect(card(page)).toContainText(d.ask);
		for (const figure of Object.values(d.given)) await expect(card(page)).toContainText(figure);
		// The working isn't on the page before the answer is.
		await expect(page.locator('[data-steps]')).toHaveCount(0);
		await answer(page, d.answerText);
		await expect(page.locator('[data-verdict="pass"]')).toBeVisible();
		await expect(page.locator('[data-announce]')).toContainText('Correct. The answer is');
		await expect(page.locator('[data-steps] li')).toHaveCount(d.steps.length);
		await expect(page.locator('[data-steps]')).toContainText(d.steps.at(-1)!.calc);
		await expect(page.locator(`[data-skill="${kind}"] [data-tally-text]`)).toHaveText('1/1');
		await expect(button(page, `${KIND_LABEL[kind]} 1 of 1 right`)).toBeVisible();
	}
	const file = await stored(page);
	expect(file.version).toBe(1);
	expect(Object.keys(file.kinds).sort()).toEqual([...DRILL_KINDS].sort());
	// Nothing else was written: drills never touch case progress.
	expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => !k.endsWith(':prefs')))).toEqual([KEY]);
	await page.reload();
	await expect(page.locator('[data-total]')).toContainText('7 of 7 right');
});

test('a named wrong method, a close answer and a wrong sign each say so', async ({ page }) => {
	await open(page);
	await pick(page, 'break-even');
	let d = await current(page);
	await answer(page, d.wrong[0].value.toFixed(3));
	await expect(page.locator('[data-verdict="fail"]')).toContainText(d.wrong[0].message);

	await button(page, 'Another one').click();
	await expect(input(page)).toHaveValue('');
	// Focus moved to the new question's heading.
	await expect(page.locator('#drill-h')).toBeFocused();
	d = await current(page);
	const { full, half, kind } = d.tolerance;
	const off = (full + half) / 2;
	const near = d.answer + (kind === 'rel' ? off * Math.abs(d.answer) : off);
	expect(drillCredit(d, near)).toBe(0.5);
	await answer(page, near);
	await expect(page.locator('[data-verdict="partial"]')).toContainText('Close');

	await pick(page, 'expected');
	d = await current(page);
	// In some draws the flipped answer is also a named wrong method, whose message then wins.
	while (wrongMethod(d, -d.answer)) {
		await button(page, 'Skip').click();
		await expect(card(page)).not.toHaveAttribute('data-seed', String(d.seed));
		d = await current(page);
	}
	await answer(page, -d.answer);
	await expect(page.locator('[data-verdict="fail"]')).toContainText('Right size, wrong sign');
	expect(await stored(page)).toMatchObject({ kinds: { 'break-even': { attempts: 2, right: 0 }, expected: { attempts: 1, right: 0 } } });
});

test('Mixed changes kind each time and names it only after the check; Skip costs nothing', async ({ page }) => {
	await open(page);
	await expect(page.locator('#drill-h')).toHaveText('Mixed');
	let last = await card(page).getAttribute('data-drill');
	for (let i = 0; i < 4; i++) {
		await button(page, 'Skip').click();
		const now = await card(page).getAttribute('data-drill');
		expect(now).not.toBe(last);
		last = now;
	}
	expect(await stored(page)).toBeNull();
	await answer(page, '1');
	await expect(page.locator('#drill-h')).toHaveText(KIND_LABEL[last as DrillKind]);
});

test('money: "$" in front of the field, and figures as money', async ({ page }) => {
	await open(page);
	await pick(page, 'fee');
	const d = await current(page);
	expect(d.unit).toBe('$');
	await expect(page.locator('.field')).toHaveText('$');
	await answer(page, '-3500.5');
	await expect(page.locator('.yours')).toHaveText('Your answer −$3,500.50');
	await expect(page.locator('[data-verdict]')).toContainText(d.answerText);
	await expect(page.locator('[data-announce]')).toContainText(`The answer is ${d.answerText}.`);
	// Other units keep their place after the figure.
	await pick(page, 'share');
	await expect(page.locator('.field')).toHaveText('%');
});

test('text that is not a number is refused, not counted', async ({ page }) => {
	await open(page);
	await answer(page, 'about ten');
	await expect(page.locator('[data-numeric-error]')).toHaveText('Enter a number');
	await expect(input(page)).toBeFocused();
	expect(await stored(page)).toBeNull();
});

test('the whole loop works from the keyboard', async ({ page }, info) => {
	test.skip(isTouch(info), 'keyboard run on the desktop projects');
	await open(page);
	await page.locator('[data-skill="average"]').focus();
	await page.keyboard.press('Enter');
	await expect(page.locator('#drill-h')).toBeFocused();
	const d = await current(page);
	await page.keyboard.press('Tab'); // the sign button
	await page.keyboard.press('Tab');
	await expect(input(page)).toBeFocused();
	await page.keyboard.type(d.answerText);
	await page.keyboard.press('Enter');
	await expect(page.getByRole('group', { name: 'Result' })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(button(page, 'Another one')).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(input(page)).toBeVisible();
});

test('tallies go into a transfer link and come out in another browser', async ({ page, browser }) => {
	await open(page);
	await pick(page, 'mix');
	await answer(page, (await current(page)).answer);
	await expect(page.locator('[data-verdict="pass"]')).toBeVisible();
	await page.goto('progress/');
	await expect(page.locator('[data-ready="true"]')).toBeVisible();
	await button(page, 'Copy transfer link').click();
	const link = await page.locator('[data-link]').inputValue();

	const other = await browser.newContext();
	const page2 = await other.newPage();
	await page2.goto(link);
	await expect(page2.locator('[data-incoming]')).toContainText('1 drill answer');
	await button(page2, 'Import').click();
	await expect(page2.locator('[data-note="ok"]')).toHaveText('Imported the tally of 1 drill skill.');
	expect(await stored(page2)).toEqual(await stored(page));
	// Start over clears them.
	await page2.locator('[data-reset-input]').fill('reset');
	await button(page2, 'Start over').click();
	await expect(page2.locator('[data-note="ok"]')).toContainText('Started over');
	expect(await stored(page2)).toBeNull();
	await other.close();
});

test('blocked storage: a notice, and the drills still count in memory', async ({ page }) => {
	await page.addInitScript(() => {
		Storage.prototype.setItem = () => {
			throw new DOMException('full', 'QuotaExceededError');
		};
	});
	await open(page);
	await expect(page.locator('[data-banner="storage"]')).toContainText('Drills still work');
	await answer(page, (await current(page)).answer);
	await expect(page.locator('[data-total]')).toContainText('1 of 1 right');
});

test('layout holds for every skill, before and after the answer', async ({ page }, info) => {
	await open(page);
	for (const kind of DRILL_KINDS) {
		await pick(page, kind);
		expect(await layoutFaults(page, isTouch(info)), kind).toEqual([]);
		// The table fits its card: nothing to scroll sideways.
		const d = await current(page);
		await answer(page, d.wrong[0].value.toFixed(2));
		const verdict = page.locator('[data-verdict]');
		await expect(verdict).toBeVisible();
		await expect(verdict).toBeInViewport();
		expect(await layoutFaults(page, isTouch(info)), `${kind}, answered`).toEqual([]);
		// Polled: the number line draws one frame at its default width before it is measured.
		const spill = () =>
			card(page).evaluate((el) => [...el.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > el.getBoundingClientRect().right + 0.5).length);
		await expect.poll(spill, `${kind}: content past the card's edge`).toBe(0);
	}
});

for (const theme of THEMES) {
	test(`answered drills pass axe (${theme})`, async ({ page }, info) => {
		test.skip(!['desktop-1280', 'phone-390'].includes(info.project.name), 'axe runs at 1280 and 390');
		await useTheme(page, theme);
		await open(page);
		for (const kind of ['mix', 'break-even'] as const) {
			await pick(page, kind);
			await answer(page, (await current(page)).wrong[0].value.toFixed(2));
			await expect(page.locator('[data-verdict]')).toBeVisible();
			await settle(page);
			const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
			expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
		}
	});
}
