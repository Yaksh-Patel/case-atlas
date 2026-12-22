// Home and Progress (chunk 8): first visit, an attempt in progress, completed cases, export →
// import, transfer links, Start over, garbled and unavailable storage; layout in every project,
// axe at 1280 and 390 in both themes. Completions are seeded (progress-fixtures.ts): the seeds
// finish 0001, or every case. Expected counts come from the built index.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { isTouch, layoutFaults, THEMES, useTheme, settle } from './helpers.ts';
import { allCompletedSeed, completedSeed, inProgressSeed, INDEX, nextOpen, POL_SLUG, seed, SLUG, type Seed } from './progress-fixtures.ts';

const TOTAL = INDEX.length;
const count = (k: 'type' | 'industry', v: string) => INDEX.filter((c) => c[k] === v).length;

test.use({ reducedMotion: 'reduce' });

const PROGRESS_KEY = 'case-atlas:v1:progress';
const PREFS_KEY = 'case-atlas:v1:prefs';

/** Opens a page and waits until it has read this browser's progress. */
async function open(page: Page, path: '' | 'progress/') {
	await page.goto(path);
	await expect(page.locator('[data-ready="true"]')).toBeVisible();
}

const CASE_LINE = 'Pick which data to open, commit to an answer, then see how the numbers work out.';
const hero = (page: Page) => page.locator('[data-next]');
const storageKeys = (page: Page) => page.evaluate(() => Object.keys(localStorage).sort());

/** What the seeded progress says, so expectations follow the real scoring. */
function seeded(s: Seed) {
	const p = JSON.parse(s[PROGRESS_KEY]).cases[SLUG];
	const parts = p.best;
	return {
		best: Math.round(p.best.total),
		first: Math.round(p.first.total),
		parts: [parts.investigation / 20, parts.answers / 50, parts.synthesis / 30].map((x: number) => `${Math.round(x * 100)}%`),
		history: JSON.parse(s[`case-atlas:v1:history:${SLUG}`]).length as number
	};
}

test('first visit: home offers the easiest case first and the ring is waiting', async ({ page }) => {
	// The prerendered HTML is the first-visit view.
	const html = await (await page.request.get('')).text();
	expect(html).toContain('Start with');
	expect(html).toContain('Finish a case to start the ring');

	await open(page, '');
	await expect(page.locator('h1')).toHaveText('Practise analytics cases');
	await expect(page.getByRole('link', { name: 'Browse cases' })).toHaveAttribute('href', '/case-atlas/cases/');
	// One primary action: the hero's. The line beside or under the h1 says what a case is.
	await expect(page.locator('main .btn--primary, .home .btn--primary')).toHaveCount(1);
	expect(html).toContain(CASE_LINE);
	await expect(page.locator('.home .sub')).toHaveText(CASE_LINE);
	await expect(hero(page)).toHaveAttribute('data-next', 'start');
	await expect(hero(page)).toContainText('Start with');
	await expect(hero(page).getByRole('link', { name: 'Start case' })).toHaveAttribute('href', `/case-atlas/cases/${nextOpen()}/`);
	const yours = page.locator('[data-your-progress]');
	await expect(yours.locator('figcaption')).toHaveText('Finish a case to start the ring');
	await expect(yours.locator('[data-fig="completed"]')).toContainText(`0 / ${TOTAL} completed`);
	await expect(page.locator('[data-type-tile="RCA"]')).toContainText(`0 / ${count('type', 'RCA')}`);
	await expect(page.locator('[data-type-tile="RCA"]')).toHaveAttribute('href', '/case-atlas/cases/?type=rca');
	await expect(page.locator('[data-type-tile="POL"]')).toContainText(`0 / ${count('type', 'POL')}`);
	await expect(page.locator('[data-type-tile="POL"]')).toHaveAttribute('href', '/case-atlas/cases/?type=pol');
	await expect(page.locator('[data-industry="ecommerce"]')).toContainText(`0 / ${count('industry', 'ecommerce')}`);
	await expect(page.locator('[data-industry="ecommerce"]')).toHaveAttribute('href', '/case-atlas/cases/?industry=ecommerce');
	// The progress card is one link, named by its heading.
	await page.getByRole('link', { name: 'Your progress' }).click();
	await expect(page).toHaveURL('/case-atlas/progress/');
});

test('first visit: progress shows the empty state and Your data', async ({ page }) => {
	await open(page, 'progress/');
	await expect(page.locator('h1')).toHaveText('Your progress');
	await expect(page.locator('[data-empty]')).toContainText('No attempts yet.');
	await expect(page.locator('[data-empty]').getByRole('link', { name: 'Browse cases' })).toBeVisible();
	await expect(page.locator('[data-ring] figcaption')).toHaveText('Finish a case to start the ring');
	await expect(page.locator('[data-part]')).toHaveCount(3);
	for (const v of await page.locator('[data-part] .value').allTextContents()) expect(v).toBe('–');
	await expect(page.locator('[data-streak="current"]')).toContainText('0 days');
	for (const name of ['Export progress', 'Import a file', 'Copy transfer link'])
		await expect(page.getByRole('button', { name })).toBeVisible();
	await expect(page.getByText('Progress is saved in this browser only.')).toBeVisible();
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
});

test('an attempt in progress: home picks up where you left off', async ({ page }) => {
	await seed(page, inProgressSeed());
	await open(page, '');
	await expect(hero(page)).toHaveAttribute('data-next', 'continue');
	await expect(hero(page)).toContainText('Pick up where you left off');
	await expect(page.locator('[data-hero-step]')).toHaveText(/Step: Investigate\s*·\s*cuts used 2 \/ 4/);
	await expect(hero(page).getByRole('link', { name: 'Continue' })).toHaveAttribute('href', `/case-atlas/cases/${SLUG}/`);
	await expect(page.locator('[data-your-progress] [data-fig="going"] .visually-hidden')).toHaveText('1');

	await open(page, 'progress/');
	await expect(page.locator('[data-fig="going"] .visually-hidden')).toHaveText('1');
	// Starting counts as activity: today is shaded and the streak is one day.
	await expect(page.locator('[data-streak="current"]')).toContainText('1 day');
	await expect(page.locator('[data-empty]')).toBeVisible();
});

test('completed cases: ring, averages, part bars, groups and attempts', async ({ page }) => {
	const s = completedSeed();
	const want = seeded(s);
	await seed(page, s);
	await open(page, '');
	// 0001 is done, so home offers the next case.
	await expect(hero(page)).toHaveAttribute('data-next', 'start');
	await expect(hero(page)).toContainText('Up next');
	await expect(hero(page).getByRole('link', { name: 'Start case' })).toHaveAttribute('href', `/case-atlas/cases/${nextOpen([SLUG])}/`);
	const yours = page.locator('[data-your-progress]');
	await expect(yours.locator('[data-ring] svg')).toHaveAttribute('aria-label', `Cases completed: 1 of ${TOTAL}`);
	await expect(yours.locator('[data-ring] figcaption')).toHaveCount(0);
	await expect(yours.locator('[data-fig="best"] .visually-hidden')).toHaveText(String(want.best));
	await expect(page.locator('[data-type-tile="RCA"]')).toContainText(`1 / ${count('type', 'RCA')}`);
	// The bar along the tile's foot fills to the same share.
	const filled = (code: string) =>
		page.locator(`[data-type-tile="${code}"] [data-type-bar]`).evaluate((el) => el.firstElementChild!.getBoundingClientRect().width / el.getBoundingClientRect().width);
	await expect.poll(() => filled('RCA')).toBeCloseTo(1 / count('type', 'RCA'), 2);
	expect(await filled('POL')).toBe(0);
	await expect(page.locator('[data-type-tile="POL"]')).toContainText(`0 / ${count('type', 'POL')}`);
	await expect(page.locator('[data-industry="ecommerce"]')).toContainText(`1 / ${count('industry', 'ecommerce')}`);

	await open(page, 'progress/');
	await expect(page.locator('[data-sub]')).toHaveText(`1 of ${TOTAL} cases completed`);
	await expect(page.locator('[data-fig="best"] .visually-hidden')).toHaveText(String(want.best));
	await expect(page.locator('[data-fig="first"] .visually-hidden')).toHaveText(String(want.first));
	await expect(page.locator('[data-part] .value')).toHaveText(want.parts);
	// The synthesis bar is drawn hatched (self-graded).
	expect(await page.locator('[data-part="synthesis"] .fill').evaluate((el) => getComputedStyle(el).backgroundImage)).toContain(
		'repeating-linear-gradient'
	);
	const types = page.locator('[data-groups="By case type"]');
	await expect(types.locator('[data-group="RCA"]')).toContainText(`1/${count('type', 'RCA')}`);
	await expect(types.locator('[data-group="POL"]')).toContainText(`0/${count('type', 'POL')}`);
	await expect(types.getByRole('link', { name: 'Metric diagnosis' })).toHaveAttribute('href', '/case-atlas/cases/?type=rca');
	await expect(page.locator('[data-groups="By industry"]').getByRole('link', { name: 'E-commerce and marketplaces' })).toHaveAttribute('href', '/case-atlas/cases/?industry=ecommerce');
	const attempts = page.locator('[data-attempts] li');
	await expect(attempts).toHaveCount(want.history);
	await expect(attempts.first().getByRole('link')).toHaveAttribute('href', `/case-atlas/cases/${SLUG}/#review`);
	await expect(page.locator('[data-streak="current"]')).toContainText('3 days');
	await expect(page.locator('[data-active-days]')).toHaveText('Active on 6 days in the last year');
	await expect(page.locator('[data-calendar] .cell[data-level="2"]')).toHaveCount(5);
	await expect(page.locator('[data-calendar] .cell[data-level="1"]')).toHaveCount(1);
});

test('every case completed: home says All done and offers the lowest score', async ({ page }) => {
	const s = allCompletedSeed();
	await seed(page, s);
	const cases: Record<string, { best: { total: number } }> = JSON.parse(s[PROGRESS_KEY]).cases;
	const totals = INDEX.map((c) => cases[c.slug].best.total);
	const low = Math.min(...totals.map(Math.round));
	const lowest = INDEX.filter((c) => Math.round(cases[c.slug].best.total) === low).map((c) => `/case-atlas/cases/${c.slug}/`);
	await open(page, '');
	await expect(hero(page)).toHaveAttribute('data-next', 'done');
	await expect(hero(page)).toContainText('All done');
	await expect(hero(page)).toContainText(`Average score ${Math.round(totals.reduce((a, b) => a + b, 0) / TOTAL)}`);
	expect(lowest).toContain(await hero(page).getByRole('link', { name: 'Retry your lowest score' }).getAttribute('href'));
	await expect(page.locator('[data-your-progress] [data-ring] svg')).toHaveAttribute('aria-label', `Cases completed: ${TOTAL} of ${TOTAL}`);
	await expect(page.locator('[data-type-tile="POL"]')).toContainText(`${count('type', 'POL')} / ${count('type', 'POL')}`);
	await expect(page.locator('[data-industry="ecommerce"]')).toContainText(`${count('industry', 'ecommerce')} / ${count('industry', 'ecommerce')}`);
	await open(page, 'progress/');
	await expect(page.locator('[data-sub]')).toHaveText(`${TOTAL} of ${TOTAL} cases completed`);
	await expect(page.locator('[data-groups="By case type"] [data-group="POL"]')).toContainText(`${count('type', 'POL')}/${count('type', 'POL')}`);
	await expect(page.locator(`[data-attempts] li a[href="/case-atlas/cases/${POL_SLUG}/#review"]`)).toHaveCount(1);
});

test('export, then import into another browser', async ({ page, browser, baseURL }) => {
	await seed(page, completedSeed());
	await open(page, 'progress/');
	const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export progress' }).click()]);
	expect(download.suggestedFilename()).toMatch(/^case-atlas-progress-\d{4}-\d{2}-\d{2}\.json$/);
	await expect(page.locator('[data-note="ok"]')).toContainText('(1 case)');
	const file = await download.path();

	const other = await browser.newContext({ baseURL, viewport: page.viewportSize(), reducedMotion: 'reduce' });
	const page2 = await other.newPage();
	await open(page2, 'progress/');
	await expect(page2.locator('[data-empty]')).toBeVisible();
	await page2.locator('[data-import-input]').setInputFiles(file);
	await expect(page2.locator('[data-note="ok"]')).toHaveText(/^Imported 1 new case, 5 past attempts, 6 days of activity\.$/);
	await expect(page2.locator('[data-attempts] li')).toHaveCount(5);
	// A second import of the same file changes nothing.
	await page2.locator('[data-import-input]').setInputFiles(file);
	await expect(page2.locator('[data-note="ok"]')).toHaveText('Nothing new: this browser already had everything in it.');
	// Not a progress file.
	await page2.locator('[data-import-input]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
	await expect(page2.locator('[data-note="error"]')).toHaveText("This isn't a Case Atlas progress file.");
	await open(page2, '');
	await expect(hero(page2)).toHaveAttribute('data-next', 'start');
	await expect(hero(page2)).toContainText('Up next');
	await other.close();
});

test('a transfer link asks before importing', async ({ page, browser, baseURL }) => {
	await seed(page, completedSeed());
	await open(page, 'progress/');
	await page.getByRole('button', { name: 'Copy transfer link' }).click();
	const link = await page.locator('[data-link]').inputValue();
	expect(link).toMatch(/\/case-atlas\/progress\/#t=1[A-Za-z0-9_-]+$/);

	const other = await browser.newContext({ baseURL, viewport: page.viewportSize(), reducedMotion: 'reduce' });
	const page2 = await other.newPage();
	await page2.goto(link);
	const ask = page2.locator('[data-incoming]');
	await expect(ask).toContainText('Import from a transfer link?');
	await expect(ask).toContainText('1 case (1 completed) and 5 past attempts');
	// The hash is gone, and nothing is imported until asked.
	await expect(page2).toHaveURL('/case-atlas/progress/');
	expect(await page2.evaluate((k) => localStorage.getItem(k), PROGRESS_KEY)).toBeNull();
	await ask.getByRole('button', { name: 'Import' }).click();
	await expect(ask).toHaveCount(0);
	await expect(page2.locator('[data-note="ok"]')).toContainText('Imported 1 new case');
	await expect(page2.locator('[data-attempts] li')).toHaveCount(5);

	// Not now leaves the browser alone; a damaged link says so.
	const page3 = await other.newPage();
	await page3.goto('progress/#t=1AAAA');
	await expect(page3.locator('[data-note="error"]')).toHaveText('This transfer link is damaged. Copy the whole link and try again.');
	await other.close();
});

test('Start over needs the word reset, keeps prefs and a backup', async ({ page }) => {
	await seed(page, { ...completedSeed(), [PREFS_KEY]: JSON.stringify({ theme: 'dark', listQuery: 'type=rca' }) });
	await open(page, 'progress/');
	const button = page.getByRole('button', { name: 'Start over' });
	await expect(button).toBeDisabled();
	await page.locator('[data-reset-input]').fill('rest');
	await expect(button).toBeDisabled();
	await page.locator('[data-reset-input]').fill('reset');
	await expect(button).toBeEnabled();
	await button.click();
	await expect(page.locator('[data-note="ok"]')).toContainText('Started over.');
	await expect(page.locator('[data-empty]')).toBeVisible();
	const keys = await storageKeys(page);
	expect(keys.filter((k) => !k.includes(':backup:'))).toEqual([PREFS_KEY]);
	expect(keys.filter((k) => k.endsWith(':start-over'))).toHaveLength(1);
	expect(JSON.parse((await page.evaluate((k) => localStorage.getItem(k), PREFS_KEY))!)).toEqual({ theme: 'dark', listQuery: 'type=rca' });
	await page.reload();
	await expect(page.locator('[data-ready="true"] [data-empty]')).toBeVisible();
	await open(page, '');
	await expect(hero(page)).toContainText('Start with');
});

test('garbled storage breaks neither page and is backed up', async ({ page }) => {
	await seed(page, {
		[PROGRESS_KEY]: '{oops',
		'case-atlas:v1:activity': '[1,2]',
		[`case-atlas:v1:history:${SLUG}`]: '"nope"',
		[`case-atlas:v1:attempt:${SLUG}`]: 'garbage'
	});
	await open(page, '');
	await expect(hero(page)).toHaveAttribute('data-next', 'start');
	await open(page, 'progress/');
	await expect(page.locator('[data-empty]')).toBeVisible();
	const backups = (await storageKeys(page)).filter((k) => k.includes(':backup:'));
	expect(backups).toHaveLength(3);
});

test('storage that refuses writes shows the banner', async ({ page }) => {
	await page.addInitScript(() => {
		Storage.prototype.setItem = () => {
			throw new DOMException('full', 'QuotaExceededError');
		};
	});
	for (const path of ['', 'progress/'] as const) {
		await open(page, path);
		await expect(page.locator('[data-banner="storage"]')).toHaveText(/Progress can't be saved in this browser/);
	}
	await page.locator('[data-reset-input]').fill('reset');
	await page.getByRole('button', { name: 'Start over' }).click();
	await expect(page.locator('[data-note="error"]')).toContainText('nothing was cleared');
});

const STATES: Record<string, () => Seed> = { empty: () => ({}), 'in progress': inProgressSeed, completed: completedSeed, 'all completed': allCompletedSeed };

for (const [state, make] of Object.entries(STATES)) {
	test(`layout holds on home and progress: ${state}`, async ({ page }, info) => {
		await seed(page, make());
		for (const path of ['', 'progress/'] as const) {
			await open(page, path);
			expect(await layoutFaults(page, isTouch(info)), `/${path}`).toEqual([]);
		}
	});
}

test('the calendar shows the latest weeks first and scrolls sideways on phones', async ({ page }, info) => {
	await seed(page, completedSeed());
	await open(page, 'progress/');
	const scroller = page.locator('[data-cal-scroller]');
	await expect(scroller).toHaveAttribute('aria-label', /Active on 6 days/);
	const m = await scroller.evaluate((el) => ({ left: el.scrollLeft, max: el.scrollWidth - el.clientWidth, width: el.clientWidth }));
	// Scrolled to today.
	expect(m.max - m.left).toBeLessThanOrEqual(1);
	if (info.project.name === 'phone-390' || info.project.name === 'phone-360') {
		// 18 of 53 weeks fill the width.
		expect(m.max / m.width).toBeGreaterThan(1.5);
		// Keyboard: focus it, arrow back a week, and the day is announced.
		await scroller.focus();
		await page.keyboard.press('ArrowLeft');
		await expect(page.locator('[data-cal-live]')).toHaveText(/·/);
	}
});

test('the line under the h1 stays put when progress is read', async ({ page }, info) => {
	await seed(page, completedSeed());
	await open(page, '');
	await expect(page.locator('.home .sub')).toHaveText(CASE_LINE);
	const [h1, sub] = [await page.locator('h1').boundingBox(), await page.locator('.home .sub').boundingBox()];
	if (['desktop-1440', 'desktop-1280'].includes(info.project.name)) expect(sub!.x).toBeGreaterThan(h1!.x + h1!.width);
	else expect(sub!.y).toBeGreaterThanOrEqual(h1!.y + h1!.height);
});

test('the calendar fits whole weeks at a readable size, with no cut month label', async ({ page }, info) => {
	await seed(page, completedSeed());
	await open(page, 'progress/');
	const scroller = page.locator('[data-cal-scroller]');
	const read = () =>
		scroller.evaluate((el) => {
			const box = el.getBoundingClientRect();
			const days = el.querySelector('.corner')!.getBoundingClientRect().right;
			const cells = [...el.querySelectorAll('[data-i]')].map((c) => c.getBoundingClientRect());
			const labels = [...el.querySelectorAll<HTMLElement>('.month')].filter((m) => getComputedStyle(m).opacity !== '0');
			const text = (m: HTMLElement) => {
				const r = document.createRange();
				r.selectNodeContents(m);
				return r.getBoundingClientRect();
			};
			return {
				cell: cells[0].width,
				over: el.scrollWidth - el.clientWidth,
				halfHidden: cells.filter((c) => c.left < days - 1 && c.right > days + 1).length,
				labels: labels.length,
				cutLabels: labels.filter((m) => text(m).left < days - 1 || text(m).right > box.right + 1).length
			};
		});
	await expect.poll(async () => (await read()).cutLabels).toBe(0);
	await expect.poll(async () => (await read()).labels).toBeGreaterThanOrEqual(3);
	const m = await read();
	expect(m.cell).toBeGreaterThanOrEqual(9.9);
	expect(m.halfHidden).toBe(0);
	if (info.project.name.startsWith('desktop')) {
		expect(m.over).toBeLessThanOrEqual(1);
		expect(m.cell).toBeGreaterThan(13);
	} else {
		// Scrolled anywhere, a label tucked under the weekdays goes rather than leaving a fragment.
		for (const left of [40, 47, 55]) {
			await scroller.evaluate((el, x) => {
				el.dispatchEvent(new Event('touchstart'));
				el.scrollLeft = x;
			}, left);
			await expect.poll(async () => (await read()).cutLabels, `scrolled to ${left}`).toBe(0);
		}
	}
});

for (const theme of THEMES) {
	test(`home and progress pass axe, empty and completed (${theme})`, async ({ page }, info) => {
		test.skip(!['desktop-1280', 'phone-390'].includes(info.project.name), 'axe runs at 1280 and 390');
		await useTheme(page, theme);
		for (const state of ['empty', 'completed'] as const) {
			if (state === 'completed')
				await page.evaluate((entries) => {
					for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v);
				}, completedSeed());
			for (const path of ['', 'progress/'] as const) {
				await open(page, path);
				await settle(page);
				const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
				const found = violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.failureSummary ?? ''}`));
				expect.soft(found, `/${path} ${state} (${theme})`).toEqual([]);
			}
		}
	});
}
