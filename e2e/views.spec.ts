// The cut views (chunk 5a) on the noindex gallery pages, in every project: layout checks, the
// View as table toggle, the table's metric-group switcher in narrow containers, the funnel's
// segment switcher, the trend readout (keyboard on desktop, tap and drag on touch), the accordion,
// and axe at 1280 and 390 in both themes.
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { isPhone, isTouch, layoutFaults, THEMES, useTheme, settle } from './helpers.ts';

const GALLERY = 'gallery/';
/** Case 0001's own gallery page: the click-by-click tests load one case, not all of them. */
const FIRST = 'checkout-conversion-drop';
/** Every built case, in gallery order. */
const GALLERY_CASES: { id: string; slug: string }[] = JSON.parse(readFileSync(new URL('../generated/cases/index.json', import.meta.url), 'utf8'));
/** Case 0001's funnel, from the built JSON: first-step counts this week, all platforms and Android. */
const FUNNEL = (() => {
	const c = JSON.parse(readFileSync(new URL('../generated/cases/checkout-conversion-drop.json', import.meta.url), 'utf8'));
	const f = c.cuts.find((x: { id: string }) => x.id === 'funnel').data;
	const first = (id: string) => f.segments.find((s: { id: string }) => s.id === id).steps[0].after.toLocaleString('en-US');
	return { all: first(f.segments[0].id), android: first('android') };
})();

// The reveal is motion; reduced motion shows every card in its final state at once.
test.use({ reducedMotion: 'reduce' });

/** One case's gallery page (case 0001 unless given). */
async function gallery(page: Page, slug = FIRST) {
	await page.goto(`${GALLERY}${slug}/`);
	await expect(page.locator('h1')).toHaveText('Cut view gallery');
	// The page is prerendered; its controls work once hydrated.
	await expect(page.locator('.gallery[data-ready]')).toHaveCount(1);
}

/** The group headers a table shows right now (its metric groups). */
const groupHeaders = (card: Locator) => card.locator('.dt th.grp').allInnerTexts();

test('gallery: layout holds and every cut renders', async ({ page }, info) => {
	// The full page, every case: rendering and layout only (no clicks; it is long).
	await page.goto(GALLERY);
	await expect(page.locator('h1')).toHaveText('Cut view gallery');
	await expect(page.locator('section.case')).toHaveCount(GALLERY_CASES.length);
	await expect(page.getByRole('navigation', { name: 'One case per page' }).getByRole('link')).toHaveCount(GALLERY_CASES.length);
	const opened = page.locator('[data-mode="open"] > section');
	expect(await opened.count()).toBeGreaterThanOrEqual(5 * GALLERY_CASES.length);
	expect(await layoutFaults(page, isTouch(info))).toEqual([]);
	// The noindex tag keeps the page out of search results; a one-case page too.
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
	await gallery(page);
	await expect(page.locator('section.case')).toHaveCount(1);
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
});

test('reduced motion: nothing animates, the final state shows at once', async ({ page }) => {
	await gallery(page);
	// No reveal animation (CSS transitions elsewhere on the page are reduced to 0.01 ms instead).
	const reveals = () =>
		page.evaluate(
			() => document.getAnimations().filter((a) => a instanceof CSSAnimation && (a.effect as KeyframeEffect)?.target?.closest('.slice')).length
		);
	expect(await reveals()).toBe(0);
	const bar = page.locator('#c0001-cut-funnel .b--after').first();
	expect((await bar.boundingBox())?.width).toBeGreaterThan(50);
});

test('the reveal plays and settles', async ({ page }, info) => {
	test.skip(info.project.name !== 'desktop-1280', 'motion once, at 1280');
	await page.emulateMedia({ reducedMotion: 'no-preference' });
	await gallery(page);
	await expect(page.locator('#c0001-cut-platform .body')).not.toHaveClass(/unfolding/);
	await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length), { timeout: 5000 }).toBe(0);
});

test('slice cards keep the workspace contract', async ({ page }) => {
	await gallery(page);
	const card = page.locator('#c0001-cut-platform');
	await expect(card).toHaveAttribute('aria-labelledby', 'c0001-cut-platform-h');
	const heading = page.locator('#c0001-cut-platform-h');
	await expect(heading).toHaveAttribute('tabindex', '-1');
	await expect(heading).toContainText('1');
	await heading.focus();
	await expect(heading).toBeFocused();
	// Open mode shows no takeaway or role; Review does.
	await expect(card.locator('.takeaway, .tag--role')).toHaveCount(0);
	await expect(page.locator('#c0001-review-cut-platform .takeaway')).toBeVisible();
	await expect(page.locator('#c0001-review-cut-platform .tag--role')).toContainText('Decisive');
	await expect(page.locator('#c0001-exhibit-cut-funnel .tag--not')).toHaveText('Not opened by you');
});

test('View as table swaps the chart for the same numbers', async ({ page }) => {
	await gallery(page);
	for (const id of ['funnel', 'buyers', 'supply', 'demand']) {
		const card = page.locator(`#c0001-cut-${id}`);
		const toggle = card.getByRole('button', { name: 'View as table' });
		await expect(toggle).toHaveAttribute('aria-pressed', 'false');
		// Before: the chart and its visually hidden table.
		await expect(card.locator('.visually-hidden table')).toHaveCount(1);
		await expect(card.locator('.dt table')).toHaveCount(0);
		await toggle.click();
		await expect(toggle).toHaveAttribute('aria-pressed', 'true');
		await expect(card.locator('.dt table')).toBeVisible();
		await expect(card.locator('.dt tbody tr').first()).toBeVisible();
		await toggle.click();
		await expect(card.locator('.dt table')).toHaveCount(0);
	}
});

test('narrow tables switch metric groups', async ({ page }, info) => {
	await gallery(page);
	// The 480 px pane is narrow in every project; the full-width card only on phones.
	const cards = [page.locator('#c0001-pane-cut-platform')];
	if (isPhone(info)) cards.push(page.locator('#c0001-cut-platform'));
	else await expect(page.locator('#c0001-cut-platform').getByRole('group', { name: 'Columns to show' })).toHaveCount(0);

	for (const card of cards) {
		const switcher = card.getByRole('group', { name: 'Columns to show' });
		await expect(switcher).toBeVisible();
		await expect(switcher.getByRole('button', { name: 'Checkout sessions' })).toHaveAttribute('aria-pressed', 'true');
		expect(await groupHeaders(card)).toEqual(['Checkout sessions']);

		await switcher.getByRole('button', { name: 'Conversion' }).click();
		await expect(switcher.getByRole('button', { name: 'Conversion' })).toHaveAttribute('aria-pressed', 'true');
		expect(await groupHeaders(card)).toEqual(['Conversion']);
		await expect(card.locator('.dt tbody th').first()).toHaveText('Desktop web');

		// All: the whole table, scrolling sideways in a focusable, labelled region.
		await switcher.getByRole('button', { name: 'All' }).click();
		expect(await groupHeaders(card)).toEqual(['Checkout sessions', 'Orders', 'Conversion']);
		const scroller = card.getByRole('region', { name: /scrolls sideways/ });
		await expect(scroller).toHaveAttribute('tabindex', '0');
		expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
		await expect(card.locator('.frame')).toHaveClass(/fade-r/);
		await scroller.evaluate((el) => (el.scrollLeft = el.scrollWidth));
		await expect(card.locator('.frame')).toHaveClass(/fade-l/);
		await expect(card.locator('.frame')).not.toHaveClass(/fade-r/);
	}
	expect(await layoutFaults(page, isTouch(info))).toEqual([]);
});

/** Every table on a case's page, each switcher option pressed in turn: does what shows scroll? */
async function tableStates(page: Page) {
	return page.evaluate(async () => {
		const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
		// Let the resize observers settle after a width change.
		await frames();
		await frames();
		const out: { id: string; view: string; switcher: boolean; over: number; cue: boolean; headers: number }[] = [];
		for (const card of document.querySelectorAll('[data-mode="open"] > section')) {
			const dt = card.querySelector('.dt');
			if (!dt) continue;
			const state = (view: string, switcher: boolean) => {
				const s = dt.querySelector('.scroll')!;
				out.push({
					id: card.id,
					view,
					switcher,
					over: s.scrollWidth - s.clientWidth,
					cue: !!dt.querySelector('.frame.fade-r'),
					headers: dt.querySelectorAll('thead th[scope="col"]').length
				});
			};
			const labels = [...dt.querySelectorAll('.switch button')].map((b) => b.textContent!);
			if (!labels.length) state('whole table', false);
			for (const l of labels) {
				[...dt.querySelectorAll<HTMLElement>('.switch button')].find((b) => b.textContent === l)!.click();
				await frames();
				state(l, true);
			}
		}
		return out;
	});
}

// At 544 px only these cases' widest table still scrolls (nine or ten columns).
const WIDE_AT_544 = ['0005', '0007', '0010'];

// One test per case: a single walk over all of them outgrew its timeout on CI's WebKit.
for (const c of GALLERY_CASES) {
	test(`tables in ${c.id}: a picked group never scrolls, and a cut-off table says so`, async ({ page }, info) => {
		// Container widths: a phone's own, the Evidence pane at 1280 (444) and at 1440 (544).
		const width = { 'desktop-1280': 444, 'desktop-1440': 544 }[info.project.name];
		test.skip(!width && !isPhone(info), 'phones, and the two desktop panes');
		await gallery(page, c.slug);
		if (width) await page.addStyleTag({ content: `[data-mode="open"] .dt { width: ${width}px; }` });
		await page.evaluate(() => document.fonts.ready);
		const bad: string[] = [];
		let scrolling = 0;
		for (const s of await tableStates(page)) {
			const where = `${s.id} · ${s.view}: +${s.over} px`;
			if (s.switcher && width && width >= 480) bad.push(`${where} (a switcher at ${width} px)`);
			if (s.over <= 1) continue;
			if (s.switcher && s.view !== 'All') bad.push(where);
			if (!s.cue) bad.push(`${where}, no fade`);
			if (!s.switcher) scrolling++;
		}
		expect(bad).toEqual([]);
		expect(scrolling).toBeLessThanOrEqual(width === 544 && WIDE_AT_544.includes(c.id) ? 1 : 0);
	});
}

test('case 0001 shows every group at once in the 1440 Evidence pane', async ({ page }, info) => {
	test.skip(info.project.name !== 'desktop-1440', 'the pane is 544 px wide at 1440');
	await gallery(page);
	await page.addStyleTag({ content: '[data-mode="open"] .dt { width: 544px; }' });
	const card = page.locator('#c0001-cut-platform');
	await expect.poll(() => card.locator('.scroll').evaluate((s) => s.scrollWidth - s.clientWidth)).toBeLessThanOrEqual(1);
	expect(await groupHeaders(card)).toEqual(['Checkout sessions', 'Orders', 'Conversion']);
	// Never below the 12 px floor.
	expect(await card.locator('td.num').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(12);
});

test('stat tiles show changes as neutral chips', async ({ page }) => {
	await gallery(page);
	const chips = page.locator('#c0001-cut-supply .tile [data-delta]');
	await expect(chips).toHaveCount(4);
	await expect(page.locator('#c0001-cut-supply .tile .chip:not(.neutral)')).toHaveCount(0);
	await expect(chips.first()).toHaveText('+0.2 pp');
});

test('the funnel switches segment', async ({ page }) => {
	await gallery(page);
	const card = page.locator('#c0001-cut-funnel');
	const seg = card.getByRole('group', { name: 'Funnel for' });
	await expect(seg.getByRole('button', { name: 'All platforms' })).toHaveAttribute('aria-pressed', 'true');
	await expect(card.locator('.vals .now').first()).toHaveText(FUNNEL.all);

	await seg.getByRole('button', { name: 'Android app' }).click();
	await expect(seg.getByRole('button', { name: 'Android app' })).toHaveAttribute('aria-pressed', 'true');
	await expect(seg.getByRole('button', { name: 'All platforms' })).toHaveAttribute('aria-pressed', 'false');
	await expect(card.locator('.vals .now').first()).toHaveText(FUNNEL.android);
	// The screen-reader table follows the switch too.
	await expect(card.locator('.visually-hidden tbody tr').first()).toContainText(FUNNEL.android);
	// And the visible table keeps the chosen segment.
	await card.getByRole('button', { name: 'View as table' }).click();
	await expect(card.locator('.dt tbody tr').first()).toContainText(FUNNEL.android);
});

test('the trend readout follows the keyboard', async ({ page }, info) => {
	test.skip(isTouch(info), 'keyboard scrubbing is the desktop path');
	await gallery(page);
	const card = page.locator('#c0001-cut-demand');
	const slider = card.getByRole('slider');
	const readout = card.locator('.readout .rx');
	await expect(readout).toHaveText('Sun · This week');
	await slider.focus();
	await page.keyboard.press('Home');
	await expect(readout).toHaveText('Mon · Last week');
	await expect(slider).toHaveAttribute('aria-valuenow', '1');
	await page.keyboard.press('ArrowRight');
	await expect(readout).toHaveText('Tue · Last week');
	await expect(slider).toHaveAttribute('aria-valuetext', /^Tue, Last week: Category demand index/);
	await page.keyboard.press('End');
	await expect(readout).toHaveText('Sun · This week');
	// Hover picks the point under the pointer.
	const box = (await slider.boundingBox())!;
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await expect(readout).not.toHaveText('Sun · This week');
});

test('the trend readout follows a tap and a drag', async ({ page }, info) => {
	test.skip(!isTouch(info), 'touch scrubbing is the phone and tablet path');
	await gallery(page);
	const card = page.locator('#c0001-cut-demand');
	const slider = card.getByRole('slider');
	const readout = card.locator('.readout .rx');
	await slider.scrollIntoViewIfNeeded();
	const box = (await slider.boundingBox())!;
	const y = box.y + box.height / 2;

	// Tap at the far left of the plot: the first day.
	await page.touchscreen.tap(box.x + 4, y);
	await expect(readout).toHaveText('Mon · Last week');

	// Drag right across the plot: the readout follows to the last day.
	const ev = { pointerType: 'touch', pointerId: 7, isPrimary: true, clientY: y };
	await slider.dispatchEvent('pointerdown', { ...ev, clientX: box.x + 4 });
	await slider.dispatchEvent('pointermove', { ...ev, clientX: box.x + box.width / 2 });
	await expect(readout).not.toHaveText('Mon · Last week');
	await slider.dispatchEvent('pointermove', { ...ev, clientX: box.x + box.width - 2 });
	await slider.dispatchEvent('pointerup', { ...ev, clientX: box.x + box.width - 2 });
	await expect(readout).toHaveText('Sun · This week');
});

test('accordion cards toggle', async ({ page }, info) => {
	await gallery(page);
	const collapsed = page.locator('#c0001-acc-cut-platform');
	const toggle = collapsed.getByRole('button', { name: /Sessions and conversion by platform/ });
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await expect(page.locator('#c0001-acc-cut-platform-body')).toHaveCount(0);
	if (isTouch(info)) expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(48);

	await toggle.click();
	await expect(toggle).toHaveAttribute('aria-expanded', 'true');
	await expect(toggle).toHaveAttribute('aria-controls', 'c0001-acc-cut-platform-body');
	await expect(page.locator('#c0001-acc-cut-platform-body')).toBeVisible();
	await toggle.click();
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await expect(page.locator('#c0001-acc-cut-platform-body')).toHaveCount(0);

	const open = page.locator('#c0001-acc-cut-buyers').getByRole('button', { name: /New against repeat buyers/ });
	await expect(open).toHaveAttribute('aria-expanded', 'true');
});

test.describe('axe', () => {
	test.beforeEach(({}, info) => {
		test.skip(!['desktop-1280', 'phone-390'].includes(info.project.name), 'axe runs at 1280 and 390');
	});

	/** Scans the page, or only `include` (one case's section), leaving out `exclude`. */
	async function scan(page: Page, state: string, opts: { include?: string; exclude?: string } = {}) {
		await settle(page);
		let axe = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
		if (opts.include) axe = axe.include(opts.include);
		if (opts.exclude) axe = axe.exclude(opts.exclude);
		const { violations } = await axe.analyze();
		const found = violations.flatMap((v) =>
			v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')}\n    ${n.failureSummary?.replace(/\n/g, '\n    ')}`)
		);
		expect.soft(found, `axe violations on ${state}`).toEqual([]);
	}
	// The full gallery grows with every case (every cut in five modes), too big for CI's WebKit:
	// each case is scanned on its own page, the page chrome on 0001's.
	const section = (slug: string) => `section[aria-labelledby="g-${slug}"]`;
	const [first, ...rest] = GALLERY_CASES;

	for (const theme of THEMES) {
		test(`the gallery passes axe: page and ${first.id} with tables and toggles (${theme})`, async ({ page }) => {
			test.slow(); // three scans; CI's WebKit runs several times slower than a laptop
			await useTheme(page, theme);
			await gallery(page);
			await scan(page, `gallery page (${theme})`, { exclude: 'section.case' });
			await scan(page, `gallery ${first.id} (${theme})`, { include: section(first.slug) });
			// The other states: tables shown, a segment and a group switched, an accordion opened.
			for (const id of ['funnel', 'buyers', 'supply', 'demand'])
				await page.locator(`#c0001-cut-${id}`).getByRole('button', { name: 'View as table' }).click();
			await page.locator('#c0001-cut-funnel').getByRole('button', { name: 'iOS app' }).click();
			await page.locator('#c0001-pane-cut-platform').getByRole('button', { name: 'All' }).click();
			await page.locator('#c0001-acc-cut-platform').getByRole('button', { name: /Sessions and conversion/ }).click();
			await scan(page, `gallery ${first.id}, tables and toggles (${theme})`, { include: section(first.slug) });
		});
		for (const c of rest)
			test(`the gallery passes axe: ${c.id} (${theme})`, async ({ page }) => {
				await useTheme(page, theme);
				await gallery(page, c.slug);
				await scan(page, `gallery ${c.id} (${theme})`, { include: section(c.slug) });
			});
	}
});
