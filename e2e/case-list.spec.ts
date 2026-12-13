// The case list (PRODUCT.md → Case list): filtering and counts, the URL round trip, the query
// remembered in prefs, the empty state, Random, status marks, and under 1024 the filters sheet
// (Esc, Back, scrim, swipe, "Show n cases"). Layout checks in every project; axe at 1280 and 390.
// There are two cases so far, both Brindlemart, e-commerce and medium: 0001 (RCA) and 0002 (POL).
// The type facet splits them; the other filters are exercised by narrowing to zero and back.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { isTouch, layoutFaults, THEMES, useTheme, settle } from './helpers.ts';

test.use({ reducedMotion: 'reduce' });

const SLUG = 'checkout-conversion-drop';
const POL_SLUG = 'refund-claim-hold-rule';
const TOTAL = 2;
const LIST = '/case-atlas/cases/';

/** ≥ 1024: the facets are inline; under it they live in the filters sheet. */
const wide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024;

async function open(page: Page, path = 'cases/') {
	await page.goto(path);
	await expect(page.locator('[data-ready]')).toBeAttached();
}

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Filters' });
const filtersButton = (page: Page) => page.getByRole('button', { name: /^Filters/ });
const cards = (page: Page) => page.locator('[data-case]');
const shown = (page: Page) => page.locator('[data-shown]');

/** The count an option shows, in either layout. */
async function optionCount(page: Page, group: string, option: string): Promise<string> {
	if (wide(page)) {
		if (group === 'Case type') return (await page.getByRole('group', { name: 'Case type' }).getByRole('button', { name: new RegExp(`^${option}`) }).locator('.n').textContent()) ?? '';
		await page.getByRole('button', { name: new RegExp(`^${group}`) }).click();
		const text = (await page.getByRole('group', { name: `${group} filter` }).locator('label', { hasText: option }).locator('.count').textContent()) ?? '';
		await page.keyboard.press('Escape');
		return text;
	}
	return (await sheet(page).getByRole('group', { name: group }).getByRole('button', { name: new RegExp(`^${option}`) }).locator('.n').textContent()) ?? '';
}

/** Picks one option of a facet, in either layout (the sheet is opened first by the caller). */
async function pick(page: Page, group: string, option: string) {
	if (wide(page)) {
		if (group === 'Case type') {
			await page.getByRole('group', { name: 'Case type' }).getByRole('button', { name: new RegExp(`^${option}`) }).click();
			return;
		}
		await page.getByRole('button', { name: new RegExp(`^${group}`) }).click();
		await page.getByRole('group', { name: `${group} filter` }).getByRole('checkbox', { name: new RegExp(`^${option}`) }).check();
		await page.keyboard.press('Escape');
		return;
	}
	await sheet(page).getByRole('group', { name: group }).getByRole('button', { name: new RegExp(`^${option}`) }).click();
}

async function openSheet(page: Page) {
	await filtersButton(page).click();
	await expect(sheet(page)).toBeVisible();
}

/** "Show n cases" closes the sheet; under 1024 only. */
async function showResults(page: Page, n: number) {
	const button = sheet(page).getByRole('button', { name: `Show ${n} ${n === 1 ? 'case' : 'cases'}` });
	await button.click();
	await expect(sheet(page)).toBeHidden();
}

/** Seeds this browser's progress before any page script runs. */
async function seedCompleted(page: Page, total = 78) {
	await page.addInitScript(
		([slug, total]) => {
			const at = '2026-12-10T10:00:00.000Z';
			const score = { total, investigation: 16, answers: 40, synthesis: 22, at };
			localStorage.setItem(
				'case-atlas:v1:progress',
				JSON.stringify({ version: 1, cases: { [slug]: { status: 'completed', caseVersion: 1, best: score, latest: score, first: score, completions: 1, startedAt: at, lastActiveAt: at } } })
			);
		},
		[SLUG, total] as const
	);
}

test('first visit: every case, no status marks', async ({ page }) => {
	// The prerendered HTML is the first-visit view.
	const html = await (await page.request.get('cases/')).text();
	expect(html).toContain('data-case');
	expect(html).not.toContain('data-status');
	await open(page);
	await expect(cards(page)).toHaveCount(TOTAL);
	await expect(shown(page)).toHaveText(`${TOTAL} cases`);
	// Numbered order by default.
	expect(await cards(page).evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.case))).toEqual([SLUG, POL_SLUG]);
	await expect(page.locator('[data-status]')).toHaveCount(0);
	await expect(page.locator('[data-active-filters]')).toHaveCount(0);
	// The whole card is the link.
	await page.locator(`[data-case="${SLUG}"]`).click();
	await expect(page).toHaveURL(new RegExp(`${LIST}${SLUG}/(#brief)?$`)); // the workspace adds its step
});

test('filters narrow to zero and back; counts ignore their own picks', async ({ page }) => {
	await open(page);
	if (!wide(page)) await openSheet(page);
	expect(await optionCount(page, 'Difficulty', 'Medium')).toBe(String(TOTAL));
	expect(await optionCount(page, 'Difficulty', 'Hard')).toBe('0');
	await pick(page, 'Difficulty', 'Hard');
	if (!wide(page)) {
		// Counts update live in the sheet, and the button says what it will show.
		expect(await optionCount(page, 'Case type', 'RCA')).toBe('0');
		expect(await optionCount(page, 'Difficulty', 'Medium')).toBe(String(TOTAL));
		await showResults(page, 0);
		await expect(filtersButton(page)).toHaveText(/Filters\s*1/);
	} else {
		// The type chip counts with the difficulty pick; Medium's count ignores it.
		expect(await optionCount(page, 'Case type', 'RCA')).toBe('0');
		expect(await optionCount(page, 'Difficulty', 'Medium')).toBe(String(TOTAL));
	}
	await expect(page).toHaveURL(`${LIST}?difficulty=hard`);
	await expect(cards(page)).toHaveCount(0);
	await expect(shown(page)).toHaveText(`0 of ${TOTAL} cases`);
	await expect(page.getByRole('heading', { name: 'No cases match' })).toBeVisible();
	await expect(page.locator('[data-empty-cut]')).toContainText('Cases where difficulty = hard');

	// Widen again with an OR inside the same filter.
	if (!wide(page)) await openSheet(page);
	await pick(page, 'Difficulty', 'Medium');
	if (!wide(page)) await showResults(page, TOTAL);
	await expect(page).toHaveURL(`${LIST}?difficulty=medium,hard`);
	await expect(cards(page)).toHaveCount(TOTAL);
	await expect(shown(page)).toHaveText(`${TOTAL} of ${TOTAL} cases`);

	// The type facet splits the two: POL alone, then POL or RCA.
	if (!wide(page)) await openSheet(page);
	expect(await optionCount(page, 'Case type', 'POL')).toBe('1');
	await pick(page, 'Case type', 'POL');
	if (!wide(page)) await showResults(page, 1);
	await expect(page).toHaveURL(`${LIST}?type=pol&difficulty=medium,hard`);
	await expect(cards(page)).toHaveCount(1);
	await expect(page.locator(`[data-case="${POL_SLUG}"]`)).toBeVisible();
	await expect(shown(page)).toHaveText(`1 of ${TOTAL} cases`);
	await page.getByRole('button', { name: /^Remove filter: POL/ }).click();
	await expect(cards(page)).toHaveCount(TOTAL);

	// Active chips remove one filter at a time; Clear all empties the URL.
	await page.getByRole('button', { name: 'Remove filter: Medium' }).click();
	await expect(cards(page)).toHaveCount(0);
	await page.getByRole('button', { name: 'Clear filters' }).click();
	await expect(cards(page)).toHaveCount(TOTAL);
	await expect(page).toHaveURL(LIST);
	await expect(page.locator('[data-active-filters]')).toHaveCount(0);
	await expect(page.getByRole('searchbox', { name: 'Search cases' })).toBeFocused();
});

test('type and industry filters AND together', async ({ page }) => {
	await open(page, 'cases/?type=rca&industry=payments');
	await expect(cards(page)).toHaveCount(0);
	await expect(page.locator('[data-empty-cut]')).toContainText('type = RCA and industry = Payments');
	await page.getByRole('button', { name: 'Remove filter: Payments' }).click();
	await expect(cards(page)).toHaveCount(1);
	await expect(page).toHaveURL(`${LIST}?type=rca`);
});

test('the URL round-trips: unknown values dropped, canonical order, state restored', async ({ page }) => {
	await open(page, 'cases/?sort=shortest&q=checkout&industry=nowhere,ecommerce&difficulty=insane,medium&type=RCA,zzz&status=finished');
	await expect(page).toHaveURL(`${LIST}?type=rca&industry=ecommerce&difficulty=medium&q=checkout&sort=shortest`);
	await expect(cards(page)).toHaveCount(1);
	await expect(page.getByRole('searchbox', { name: 'Search cases' })).toHaveValue('checkout');
	await expect(page.getByRole('combobox', { name: 'Sort cases' })).toHaveValue('shortest');
	for (const chip of ['RCA (Metric diagnosis)', 'E-commerce and marketplaces', 'Medium', 'search checkout']) {
		await expect(page.getByRole('button', { name: `Remove filter: ${chip}` })).toBeVisible();
	}
	// Sorting alone isn't filtering: no chips row, but the URL keeps it.
	await page.getByRole('button', { name: 'Clear all' }).click();
	await expect(page).toHaveURL(`${LIST}?sort=shortest`);
	await expect(page.locator('[data-active-filters]')).toHaveCount(0);
	await page.getByRole('combobox', { name: 'Sort cases' }).selectOption('default');
	await expect(page).toHaveURL(LIST);
});

test('search matches title, company and skills; Esc clears it', async ({ page }) => {
	await open(page);
	const box = page.getByRole('searchbox', { name: 'Search cases' });
	// Both cases are Brindlemart's; the rest pick one out.
	const terms: [string, string[]][] = [
		['brindlemart', [SLUG, POL_SLUG]],
		['mix vs rate', [SLUG]],
		['#1', [SLUG]],
		['metric diagnosis', [SLUG]],
		['hold rule', [POL_SLUG]],
		['carve-outs', [POL_SLUG]]
	];
	for (const [term, want] of terms) {
		await box.fill(term);
		await expect(page).toHaveURL(new RegExp(`\\?q=${encodeURIComponent(term)}$`));
		await expect(cards(page), term).toHaveCount(want.length);
		for (const slug of want) await expect(page.locator(`[data-case="${slug}"]`), term).toBeVisible();
	}
	await box.fill('zzz');
	await expect(page.getByRole('heading', { name: 'No cases match' })).toBeVisible();
	await expect(page.locator('[data-empty-cut]')).toContainText('search ~ "zzz"');
	await box.press('Escape');
	await expect(box).toHaveValue('');
	await expect(cards(page)).toHaveCount(TOTAL);
	await expect(page).toHaveURL(LIST);
});

test('a bare /cases/ restores the last query from prefs', async ({ page }) => {
	await open(page, 'cases/?difficulty=hard');
	await expect(cards(page)).toHaveCount(0);
	await page.goto('');
	await open(page, 'cases/');
	await expect(page).toHaveURL(`${LIST}?difficulty=hard`);
	await expect(cards(page)).toHaveCount(0);
	const prefs = await page.evaluate(() => JSON.parse(localStorage.getItem('case-atlas:v1:prefs') ?? '{}'));
	expect(prefs.listQuery).toBe('difficulty=hard');
	// Clearing is remembered too: the next bare visit stays bare.
	await page.getByRole('button', { name: 'Clear filters' }).click();
	await expect(page).toHaveURL(LIST);
	await open(page, 'cases/');
	await expect(page).toHaveURL(LIST);
	await expect(cards(page)).toHaveCount(TOTAL);
});

test('status marks and the status filter follow this browser’s progress', async ({ page }) => {
	await seedCompleted(page, 78);
	await open(page);
	const card = page.locator(`[data-case="${SLUG}"]`);
	await expect(card.locator('[data-status="completed"]')).toContainText('78');
	await expect(card).toContainText('Solid');
	await expect(page.locator(`[data-case="${POL_SLUG}"] [data-status]`)).toHaveCount(0);
	if (!wide(page)) await openSheet(page);
	expect(await optionCount(page, 'Status', 'Completed')).toBe('1');
	await pick(page, 'Status', 'Not started');
	if (!wide(page)) await showResults(page, 1);
	await expect(cards(page)).toHaveCount(1);
	await expect(page.locator(`[data-case="${POL_SLUG}"]`)).toBeVisible();
	await expect(page).toHaveURL(`${LIST}?status=not-started`);
});

test('an attempt in progress shows its step', async ({ page }) => {
	await page.addInitScript((slug) => {
		const at = '2026-12-12T10:00:00.000Z';
		localStorage.setItem(
			`case-atlas:v1:attempt:${slug}`,
			JSON.stringify({ version: 1, caseVersion: 1, startedAt: at, updatedAt: at, step: 'investigate', cuts: ['a', 'b'], answers: {}, drafts: {}, optionOrder: {}, rubric: {} })
		);
	}, SLUG);
	await open(page);
	await expect(page.locator(`[data-case="${SLUG}"] [data-status="in-progress"]`)).toHaveText(/In progress · Investigate\s2\/\d/);
});

test('garbled progress does not break the list', async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.setItem('case-atlas:v1:progress', '{oops');
		localStorage.setItem('case-atlas:v1:attempt:checkout-conversion-drop', '[1,2]');
	});
	await open(page);
	await expect(cards(page)).toHaveCount(TOTAL);
	await expect(page.locator('[data-status]')).toHaveCount(0);
});

test('Random opens a case from the filtered list, completed ones as a last resort', async ({ page }) => {
	await seedCompleted(page);
	// Unfiltered, a case not yet completed wins every time (0001 is completed, 0002 isn't).
	for (let i = 0; i < 3; i++) {
		await open(page);
		await page.getByRole('button', { name: 'Random case' }).click();
		await expect(page).toHaveURL(new RegExp(`${LIST}${POL_SLUG}/(#brief)?$`));
	}
	// Filtered to completed cases only, it still opens one.
	await open(page, 'cases/?type=rca');
	await page.getByRole('button', { name: 'Random case' }).click();
	await expect(page).toHaveURL(new RegExp(`${LIST}${SLUG}/(#brief)?$`)); // the workspace adds its step
	await open(page, 'cases/?difficulty=hard');
	await expect(page.getByRole('button', { name: 'Random case' })).toBeDisabled();
});

test.describe('the filters sheet (under 1024)', () => {
	test.beforeEach(({ page }) => {
		test.skip(wide(page), 'the facets are inline at ≥ 1024');
	});

	test('opens with focus inside, traps Tab, and Esc returns focus', async ({ page }) => {
		await open(page);
		await openSheet(page);
		await expect(sheet(page).getByRole('button', { name: 'Close', exact: true })).toBeFocused();
		for (let i = 0; i < 14; i++) {
			await page.keyboard.press('Tab');
			expect(await page.evaluate(() => !!document.activeElement?.closest('dialog'))).toBe(true);
		}
		await page.keyboard.press('Escape');
		await expect(sheet(page)).toBeHidden();
		await expect(filtersButton(page)).toBeFocused();
	});

	test('Back closes it without leaving the page, and keeps what was picked', async ({ page }) => {
		await open(page);
		await openSheet(page);
		await pick(page, 'Difficulty', 'Hard');
		await page.goBack();
		await expect(sheet(page)).toBeHidden();
		await expect(page).toHaveURL(`${LIST}?difficulty=hard`);
		await expect(page.getByRole('heading', { name: 'No cases match' })).toBeVisible();
	});

	test('closing never leaves a history entry behind', async ({ page }) => {
		await page.goto('about/');
		await open(page);
		await openSheet(page);
		await sheet(page).getByRole('button', { name: 'Close', exact: true }).click();
		await expect(sheet(page)).toBeHidden();
		await openSheet(page);
		await pick(page, 'Difficulty', 'Medium');
		await showResults(page, TOTAL);
		await expect(page).toHaveURL(`${LIST}?difficulty=medium`);
		await page.goBack();
		await expect(page).toHaveURL('/case-atlas/about/');
	});

	test('a scrim tap or a swipe down closes it', async ({ page }) => {
		await open(page);
		await openSheet(page);
		// The scrim shows above the sheet.
		await page.mouse.click(20, 20);
		await expect(sheet(page)).toBeHidden();

		await openSheet(page);
		const handle = sheet(page).locator('.grab');
		const box = (await handle.boundingBox())!;
		await page.mouse.move(box.x + box.width / 2, box.y + 8);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width / 2, box.y + 80, { steps: 4 });
		await page.mouse.move(box.x + box.width / 2, box.y + 260, { steps: 4 });
		await page.mouse.up();
		await expect(sheet(page)).toBeHidden();
	});
});

// ---- Layout and axe on the states this page adds ----

const STATES: { name: string; path: string; sheet?: boolean }[] = [
	{ name: 'filtered', path: 'cases/?type=rca&industry=ecommerce&difficulty=medium&status=completed&q=checkout' },
	{ name: 'empty', path: 'cases/?difficulty=hard&q=a%20much%20longer%20search%20that%20matches%20nothing' },
	{ name: 'sheet open', path: 'cases/?difficulty=medium', sheet: true }
];

for (const s of STATES) {
	test(`layout holds: case list ${s.name}`, async ({ page }, info) => {
		await seedCompleted(page);
		await open(page, s.path);
		if (s.sheet) {
			test.skip(wide(page), 'the sheet is for touch layouts');
			await openSheet(page);
		}
		// SvelteKit's route announcer (added after the sheet's shallow navigation) is clipped to
		// 1 px on purpose: it's for screen readers.
		const faults = (await layoutFaults(page, isTouch(info))).filter((f) => !f.includes('#svelte-announcer'));
		expect(faults).toEqual([]);
	});
}

async function scan(page: Page, state: string) {
	await settle(page);
	const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
	const found = violations.flatMap((v) => v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')}\n    ${n.failureSummary?.replace(/\n/g, '\n    ')}`));
	expect.soft(found, `axe violations on ${state}`).toEqual([]);
}

for (const theme of THEMES) {
	test(`case list states pass axe (${theme})`, async ({ page }, info) => {
		test.skip(!['desktop-1280', 'phone-390'].includes(info.project.name), 'axe runs at 1280 and 390');
		await useTheme(page, theme);
		await seedCompleted(page);
		for (const s of STATES) {
			if (s.sheet && wide(page)) continue;
			await open(page, s.path);
			if (s.sheet) await openSheet(page);
			await scan(page, `case list ${s.name} (${theme})`);
		}
		if (wide(page)) {
			// The open dropdown at ≥ 1024.
			await open(page);
			await page.getByRole('button', { name: /^Industry/ }).click();
			await scan(page, `industry dropdown (${theme})`);
		}
	});
}
