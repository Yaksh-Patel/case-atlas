// The case list (PRODUCT.md → Case list): filtering and counts, the URL round trip, the query
// remembered in prefs, the empty state, Random, status marks, and under 1024 the filters sheet
// (Esc, Back, scrim, swipe, "Show n cases"). Layout checks in every project; axe at 1280 and 390.
// Expected counts come from the built index (generated/cases/index.json) and the site's own
// search function, so the tests hold however many cases there are.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { isTouch, layoutFaults, THEMES, useTheme, settle } from './helpers.ts';
import { readFileSync } from 'node:fs';
import { matchesSearch, type ListCase, type ListTaxonomy } from '../src/lib/filters.ts';
import { CASE_VERSION } from './workspace-helpers.ts';

test.use({ reducedMotion: 'reduce' });

const SLUG = 'checkout-conversion-drop';
const POL_SLUG = 'refund-claim-hold-rule';
const generated = (f: string) => JSON.parse(readFileSync(new URL(`../generated/cases/${f}`, import.meta.url), 'utf8'));
const INDEX: ListCase[] = generated('index.json');
const TAX: ListTaxonomy = generated('taxonomy.json');
const TOTAL = INDEX.length;
/** How many cases match every given field. */
const n = (where: Partial<Record<'type' | 'industry' | 'difficulty', string[]>>) =>
	INDEX.filter((c) => Object.entries(where).every(([k, vs]) => vs!.includes(c[k as 'type'] as string))).length;
/** A type × industry pair with no case (for the empty state), and the type's own count. */
const EMPTY_PAIR = (() => {
	for (const t of new Set(INDEX.map((c) => c.type))) for (const i of new Set(INDEX.map((c) => c.industry))) if (n({ type: [t], industry: [i] }) === 0) return { type: t, industry: i };
	throw new Error('every type × industry pair has a case; pick another empty-state probe');
})();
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
		([slug, total, v]) => {
			const at = '2026-12-10T10:00:00.000Z';
			const score = { total, investigation: 16, answers: 40, synthesis: 22, at };
			localStorage.setItem(
				'case-atlas:v1:progress',
				JSON.stringify({ version: 1, cases: { [slug]: { status: 'completed', caseVersion: v, best: score, latest: score, first: score, completions: 1, startedAt: at, lastActiveAt: at } } })
			);
		},
		[SLUG, total, CASE_VERSION] as const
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
	expect(await cards(page).evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.case))).toEqual(INDEX.map((c) => c.slug));
	await expect(page.locator('[data-status]')).toHaveCount(0);
	await expect(page.locator('[data-active-filters]')).toHaveCount(0);
	// The whole card is the link.
	await page.locator(`[data-case="${SLUG}"]`).click();
	await expect(page).toHaveURL(new RegExp(`${LIST}${SLUG}/(#brief)?$`)); // the workspace adds its step
});

test('the toolbar is one line inside the card grid', async ({ page }, info) => {
	test.skip(!['desktop-1280', 'desktop-1440'].includes(info.project.name), 'two lines at 1024, a sheet below');
	// Bare, then with every badge showing and the longest sort label.
	for (const path of ['cases/', 'cases/?type=rca,exp&industry=ecommerce,lending&difficulty=medium,hard&status=not-started,completed&sort=recent']) {
		await open(page, path);
		const m = await page.evaluate(() => {
			const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
			const tops = [...document.querySelectorAll('.bar button, .bar .searchbox, .bar .sort')].map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0);
			return {
				right: r('.bar .random').right,
				edge: r('.bar').right,
				rows: new Set(tops.map((b) => Math.round(b.top + b.height / 2))).size,
				search: r('.bar .searchbox').width
			};
		});
		expect(m.right, path).toBeLessThanOrEqual(m.edge + 0.5);
		expect(m.rows, path).toBe(1);
		expect(m.search, path).toBeGreaterThanOrEqual(path === 'cases/' ? 220 : 130);
	}
	await open(page);
	// Code and count are what shows; the name is still there for screen readers.
	await expect(page.getByRole('group', { name: 'Case type' }).getByRole('button', { name: /^RCA\s+Metric diagnosis\s+\d+$/ })).toBeVisible();
});

test('filters narrow to zero and back; counts ignore their own picks', async ({ page }) => {
	await open(page);
	if (!wide(page)) await openSheet(page);
	const medium = n({ difficulty: ['medium'] });
	const hard = n({ difficulty: ['hard'] });
	expect(await optionCount(page, 'Difficulty', 'Medium')).toBe(String(medium));
	expect(await optionCount(page, 'Difficulty', 'Hard')).toBe(String(hard));
	await pick(page, 'Difficulty', 'Hard');
	// The type chip counts with the difficulty pick; Medium's count ignores it.
	const rcaHard = String(n({ type: ['RCA'], difficulty: ['hard'] }));
	if (!wide(page)) {
		// Counts update live in the sheet, and the button says what it will show.
		expect(await optionCount(page, 'Case type', 'RCA')).toBe(rcaHard);
		expect(await optionCount(page, 'Difficulty', 'Medium')).toBe(String(medium));
		await showResults(page, hard);
		await expect(filtersButton(page)).toHaveText(/Filters\s*1/);
	} else {
		expect(await optionCount(page, 'Case type', 'RCA')).toBe(rcaHard);
		expect(await optionCount(page, 'Difficulty', 'Medium')).toBe(String(medium));
	}
	await expect(page).toHaveURL(`${LIST}?difficulty=hard`);
	await expect(cards(page)).toHaveCount(hard);
	await expect(shown(page)).toHaveText(`${hard} of ${TOTAL} cases`);

	// Widen again with an OR inside the same filter.
	if (!wide(page)) await openSheet(page);
	await pick(page, 'Difficulty', 'Medium');
	if (!wide(page)) await showResults(page, medium + hard);
	await expect(page).toHaveURL(`${LIST}?difficulty=medium,hard`);
	await expect(cards(page)).toHaveCount(medium + hard);
	await expect(shown(page)).toHaveText(`${medium + hard} of ${TOTAL} cases`);

	// A type pick ANDs with the difficulty picks.
	const pol = n({ type: ['POL'], difficulty: ['medium', 'hard'] });
	if (!wide(page)) await openSheet(page);
	expect(await optionCount(page, 'Case type', 'POL')).toBe(String(pol));
	await pick(page, 'Case type', 'POL');
	if (!wide(page)) await showResults(page, pol);
	await expect(page).toHaveURL(`${LIST}?type=pol&difficulty=medium,hard`);
	await expect(cards(page)).toHaveCount(pol);
	await expect(page.locator(`[data-case="${POL_SLUG}"]`)).toBeVisible();
	await expect(shown(page)).toHaveText(`${pol} of ${TOTAL} cases`);
	await page.getByRole('button', { name: /^Remove filter: POL/ }).click();
	await expect(cards(page)).toHaveCount(medium + hard);

	// Active chips remove one filter at a time; Clear all empties the URL.
	await page.getByRole('button', { name: 'Remove filter: Medium' }).click();
	await expect(cards(page)).toHaveCount(hard);
	await page.getByRole('button', { name: 'Clear all' }).click();
	await expect(cards(page)).toHaveCount(TOTAL);
	await expect(page).toHaveURL(LIST);
	await expect(page.locator('[data-active-filters]')).toHaveCount(0);
});

test('type and industry filters AND together; no match shows the empty state', async ({ page }) => {
	const { type, industry } = EMPTY_PAIR;
	const name = TAX.industries.find((i) => i.slug === industry)!.name;
	await open(page, `cases/?type=${type.toLowerCase()}&industry=${industry}`);
	await expect(cards(page)).toHaveCount(0);
	await expect(shown(page)).toHaveText(`0 of ${TOTAL} cases`);
	await expect(page.getByRole('heading', { name: 'No cases match' })).toBeVisible();
	await expect(page.locator('[data-empty-cut]')).toContainText(`type = ${type} and industry = ${name}`);
	await page.getByRole('button', { name: `Remove filter: ${name}` }).click();
	await expect(cards(page)).toHaveCount(n({ type: [type] }));
	await expect(page).toHaveURL(`${LIST}?type=${type.toLowerCase()}`);
	// The empty state's Clear filters empties the URL and keeps the keyboard on the page.
	await open(page, `cases/?type=${type.toLowerCase()}&industry=${industry}`);
	await page.getByRole('button', { name: 'Clear filters' }).click();
	await expect(cards(page)).toHaveCount(TOTAL);
	await expect(page).toHaveURL(LIST);
	await expect(page.getByRole('searchbox', { name: 'Search cases' })).toBeFocused();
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
	// Company, skill, number, type name, title words; the site's own matcher gives the expected set.
	const terms = ['brindlemart', 'mix vs rate', '#1', 'metric diagnosis', 'hold rule', 'carve-outs'];
	for (const term of terms) {
		const want = INDEX.filter((c) => matchesSearch(c, term, TAX)).map((c) => c.slug);
		expect(want.length, term).toBeGreaterThan(0);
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
	const hard = n({ difficulty: ['hard'] });
	await open(page, 'cases/?difficulty=hard');
	await expect(cards(page)).toHaveCount(hard);
	await page.goto('');
	await open(page, 'cases/');
	await expect(page).toHaveURL(`${LIST}?difficulty=hard`);
	await expect(cards(page)).toHaveCount(hard);
	const prefs = await page.evaluate(() => JSON.parse(localStorage.getItem('case-atlas:v1:prefs') ?? '{}'));
	expect(prefs.listQuery).toBe('difficulty=hard');
	// Clearing is remembered too: the next bare visit stays bare.
	await page.getByRole('button', { name: 'Clear all' }).click();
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
	if (!wide(page)) await showResults(page, TOTAL - 1);
	await expect(cards(page)).toHaveCount(TOTAL - 1);
	await expect(page.locator(`[data-case="${POL_SLUG}"]`)).toBeVisible();
	await expect(page).toHaveURL(`${LIST}?status=not-started`);
});

test('an attempt in progress shows its step', async ({ page }) => {
	await page.addInitScript(([slug, v]) => {
		const at = '2026-12-12T10:00:00.000Z';
		localStorage.setItem(
			`case-atlas:v1:attempt:${slug}`,
			JSON.stringify({ version: 1, caseVersion: v, startedAt: at, updatedAt: at, step: 'investigate', cuts: ['a', 'b'], answers: {}, drafts: {}, optionOrder: {}, rubric: {} })
		);
	}, [SLUG, CASE_VERSION] as const);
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
	// Unfiltered, a case not yet completed wins every time (only 0001 is completed).
	for (let i = 0; i < 3; i++) {
		await open(page);
		await page.getByRole('button', { name: 'Random case' }).click();
		await expect(page).toHaveURL(new RegExp(`${LIST}(?!${SLUG}/)[a-z0-9-]+/(#brief)?$`));
	}
	// Filtered to completed cases only (0001 is the only e-commerce RCA case), it still opens one.
	expect(n({ type: ['RCA'], industry: ['ecommerce'] })).toBe(1);
	await open(page, 'cases/?type=rca&industry=ecommerce');
	await page.getByRole('button', { name: 'Random case' }).click();
	await expect(page).toHaveURL(new RegExp(`${LIST}${SLUG}/(#brief)?$`)); // the workspace adds its step
	await open(page, `cases/?type=${EMPTY_PAIR.type.toLowerCase()}&industry=${EMPTY_PAIR.industry}`);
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
		await expect(cards(page)).toHaveCount(n({ difficulty: ['hard'] }));
	});

	test('closing never leaves a history entry behind', async ({ page }) => {
		await page.goto('about/');
		await open(page);
		await openSheet(page);
		await sheet(page).getByRole('button', { name: 'Close', exact: true }).click();
		await expect(sheet(page)).toBeHidden();
		await openSheet(page);
		await pick(page, 'Difficulty', 'Medium');
		await showResults(page, n({ difficulty: ['medium'] }));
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
