// The case workspace, steps 1–2 (PLAN chunk 5b): start, open cuts to the budget with the two-tap
// confirm, commit, resume after a reload, Back between steps, the version-mismatch and
// storage-unavailable banners, and the layout of each state in every project.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { isTouch, layoutFaults, THEMES, useTheme, settle } from './helpers.ts';
import { ATTEMPT_KEY, CASE, CASE_VERSION, CUT_TITLES, CUTS, dockFaults, expectView, isStack, meter, openCut, start, unfoldNotes, workspace } from './workspace-helpers.ts';

test.use({ reducedMotion: 'reduce' });

async function layoutOk(page: Page, info: Parameters<typeof isTouch>[0], state: string) {
	// SvelteKit's own route announcer (visually hidden) appears after the first shallow navigation.
	const faults = (await layoutFaults(page, isTouch(info))).filter((f) => !f.includes('#svelte-announcer'));
	expect(faults, `layout: ${state}`).toEqual([]);
	if (isStack(info)) expect(await dockFaults(page), `dock overlap: ${state}`).toEqual([]);
}

test.describe('with motion', () => {
	// The token flight and step cross-fade run here; the rest of the file uses reduced motion.
	test.use({ reducedMotion: 'no-preference' });

	test('opens cuts to the budget, dims the rest, and commits', async ({ page }, info) => {
		await page.goto(CASE);
		await expectView(page, 'brief');
		await expect(page.locator('h1')).toHaveText('Checkout conversion slipped while orders grew');
		await expect(page.getByRole('heading', { name: 'How a case works' })).toBeVisible();
		await layoutOk(page, info, 'brief');

		await start(page);
		await expect(meter(page)).toHaveText(/4 tokens left/);
		if (info.project.name === 'desktop-1024') await page.getByRole('tab', { name: /Evidence/ }).click();
		await expect(page.getByText('Nothing opened yet. You have 4 tokens for 7 cuts')).toBeVisible();
		// No commit before the first cut.
		await expect(page.getByRole('button', { name: 'Commit to answers' })).toHaveCount(0);
		await layoutOk(page, info, 'investigate, 0 opened');

		await openCut(page, 'platform', 4);
		await expect(page.locator('[data-announce]')).toHaveText(`Opened: ${CUT_TITLES.platform}. 3 tokens left.`);
		await openCut(page, 'funnel', 3);
		if (info.project.name === 'desktop-1024') await expect(page.getByRole('tab', { name: 'Evidence (2)' })).toHaveAttribute('aria-selected', 'true');
		await layoutOk(page, info, 'investigate, 2 opened');

		await openCut(page, 'gateway', 2);
		await openCut(page, 'buyers', 1);
		// Spent: every remaining card says so, has no button, and is dimmed.
		for (const id of CUTS.slice(4)) {
			const card = page.locator(`[data-cut-card="${id}"]`);
			await expect(card).toContainText('No tokens left');
			await expect(card.getByRole('button')).toHaveCount(0);
			await expect(card).toHaveClass(/dim/);
		}
		const commit = page.getByRole('button', { name: 'Commit to answers' });
		await expect(commit).toHaveClass(/btn--primary/);
		// Opened cuts in the order opened.
		await expect(page.locator('[id^="cut-"][id$="-h"]')).toHaveText([/Sessions and conversion/, /Checkout funnel/, /Payment gateway/, /New against repeat/]);
		await layoutOk(page, info, 'investigate, all spent');

		// Spent: no warning.
		await commit.click();
		await expectView(page, 'answer');
		await expect(page.locator('#q-h')).toHaveText('Question 1 of 4');
		await expect(page.locator('#desk-h')).toBeFocused();
		await layoutOk(page, info, 'after commit');
	});
});

test('a confirm lapses after 4 s and keeps focus', async ({ page }) => {
	await page.goto(CASE);
	await start(page);
	const button = page.locator('[data-cut-card="supply"] button');
	await button.focus();
	await page.keyboard.press('Enter');
	await expect(button).toHaveText('Spend 1 of 4 left?');
	await page.waitForTimeout(4300);
	await expect(button).toHaveText(/Open · 1/);
	await expect(button).toBeFocused();
	await expect(meter(page)).toHaveText(/4 tokens left/);
	// Enter twice opens it (DESIGN.md §8).
	await page.keyboard.press('Enter');
	await page.keyboard.press('Enter');
	await expect(page.locator('#cut-supply-h')).toBeFocused();
});

test('committing with tokens left warns once, and commits after', async ({ page }, info) => {
	await page.goto(CASE);
	await start(page);
	await openCut(page, 'platform', 4);
	await page.getByRole('button', { name: 'Commit to answers' }).click();
	await expect(page.getByText('You have 3 tokens left. Unspent tokens earn nothing. Commit anyway?')).toBeVisible();
	await page.getByRole('button', { name: 'Keep investigating' }).click();
	await expect(page.getByText('Unspent tokens earn nothing')).toHaveCount(0);
	await page.getByRole('button', { name: 'Commit to answers' }).click();
	await page.getByRole('button', { name: 'Commit anyway' }).click();
	await expectView(page, 'answer');

	// Looking back at Investigate: committed, nothing more can open.
	await page.goBack();
	await expectView(page, 'investigate');
	await expect(meter(page)).toContainText('Committed');
	await expect(page.locator('[data-cut-card] button')).toHaveCount(0);
	await expect(page.locator('[data-cut-card="funnel"]')).toContainText('Not opened');
	await expect(page.getByRole('button', { name: /Commit/ })).toHaveCount(0);
	await layoutOk(page, info, 'investigate after commit');
});

test('a reload resumes at the same step with the same cuts', async ({ page }) => {
	await page.goto(CASE);
	await start(page);
	await openCut(page, 'gateway', 4);
	await openCut(page, 'platform', 3);
	await page.reload();
	await expectView(page, 'investigate');
	await expect(meter(page)).toHaveText(/2 tokens left/);
	await expect(page.locator('[id^="cut-"][id$="-h"]')).toHaveText([/Payment gateway/, /Sessions and conversion/]);
	// The intro strip went for good on Start.
	await expect(page.getByRole('heading', { name: 'How a case works' })).toHaveCount(0);

	await page.getByRole('button', { name: 'Commit to answers' }).click();
	await page.getByRole('button', { name: 'Commit anyway' }).click();
	await page.goto(CASE);
	await expectView(page, 'answer');
	const saved = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), ATTEMPT_KEY))!);
	expect(saved).toMatchObject({ version: 1, caseVersion: CASE_VERSION, step: 'answer', cuts: ['gateway', 'platform'] });
	const progress = JSON.parse((await page.evaluate(() => localStorage.getItem('case-atlas:v1:progress')))!);
	expect(progress.cases['checkout-conversion-drop']).toMatchObject({ status: 'in-progress', caseVersion: CASE_VERSION, completions: 0 });
});

test('Back returns to the previous step; a step not reached falls back', async ({ page }) => {
	await page.goto(`${CASE}#answer`);
	await expectView(page, 'brief');
	await start(page);
	await page.goBack();
	await expectView(page, 'brief');
	// The attempt is still there: Brief offers the way back, not a new start.
	await expect(page.getByRole('button', { name: 'Back to Investigate' })).toBeVisible();
	await page.goForward();
	await expectView(page, 'investigate');
	await expect(page.locator('[data-cut-card="platform"] button')).toBeVisible();
});

test('steps move by the stepper or the dock', async ({ page }, info) => {
	await page.goto(CASE);
	await start(page);
	await openCut(page, 'platform', 4);
	if (isStack(info)) {
		const dock = page.getByRole('navigation', { name: 'Case sections' });
		await expect(dock.getByRole('button', { name: /Data/ })).toHaveAttribute('aria-current', 'true');
		await expect(dock.getByRole('button', { name: /Data/ })).toContainText('1/4');
		await expect(dock.getByRole('button', { name: 'Answer' })).toHaveAttribute('aria-disabled', 'true');
		await dock.getByRole('button', { name: 'Brief' }).click();
		await expectView(page, 'brief');
		await expect(page.locator('#casefile-h')).toBeFocused();
		await dock.getByRole('button', { name: /Data/ }).click();
		await expectView(page, 'investigate');
		await expect(page.locator('[data-step-chip]')).toContainText('2 / 4');
	} else {
		const steps = page.getByRole('navigation', { name: 'Case steps' });
		await expect(steps.getByRole('button', { name: /Investigate/ })).toHaveAttribute('aria-current', 'step');
		await expect(steps.getByRole('button', { name: /Answer/ })).toHaveAttribute('aria-disabled', 'true');
		await steps.getByRole('button', { name: /Brief/ }).click();
		await expectView(page, 'brief');
		// The brief is the page at ≥ 1280, so focus starts there.
		await expect(page.locator(info.project.name === 'desktop-1024' ? '#desk-h' : '#casefile-h')).toBeFocused();
		// Shortcuts: 2 goes to Investigate, 3 is not reached yet.
		await page.keyboard.press('2');
		await expectView(page, 'investigate');
		await page.keyboard.press('3');
		await expectView(page, 'investigate');
		await page.keyboard.press('1');
		await expectView(page, 'brief');
	}
});

test('#cut-<id> scrolls to an opened cut', async ({ page }, info) => {
	await page.goto(CASE);
	await start(page);
	await openCut(page, 'platform', 4);
	await openCut(page, 'funnel', 3);
	await page.goto('about/');
	await page.goto(`${CASE}#cut-platform`);
	if (isStack(info)) await expect(workspace(page)).toHaveAttribute('data-view', 'investigate');
	await expect(page.locator('#cut-platform-h')).toBeInViewport();
});

test('restart and reset from the menu are two-step', async ({ page }) => {
	await page.goto(CASE);
	await start(page);
	await openCut(page, 'platform', 4);
	await page.getByRole('button', { name: 'Case menu' }).click();
	await page.getByRole('button', { name: 'Restart attempt' }).click();
	await expect(page.getByText('Your opened cuts and answers go.')).toBeVisible();
	await page.getByRole('button', { name: 'Yes, restart' }).click();
	await expectView(page, 'brief');
	await expect(page.getByRole('button', { name: 'Start investigating' })).toBeVisible();
	expect(await page.evaluate((k) => localStorage.getItem(k), ATTEMPT_KEY)).toBeNull();

	await start(page);
	await page.getByRole('button', { name: 'Case menu' }).click();
	await page.getByRole('button', { name: 'Reset this case' }).click();
	await page.getByRole('button', { name: 'Yes, reset this case' }).click();
	await expectView(page, 'brief');
	const progress = JSON.parse((await page.evaluate(() => localStorage.getItem('case-atlas:v1:progress')))!);
	expect(progress.cases).toEqual({});
});

test('an attempt saved on an older case version restarts with a notice', async ({ page }) => {
	await page.addInitScript((key) => {
		if (sessionStorage.getItem('seeded')) return;
		sessionStorage.setItem('seeded', '1');
		const at = '2026-12-01T10:00:00.000Z';
		const old = { version: 1, caseVersion: 0, startedAt: at, updatedAt: at, step: 'investigate', cuts: ['platform'], answers: {}, drafts: {}, optionOrder: {}, rubric: {} };
		localStorage.setItem(key, JSON.stringify(old));
	}, ATTEMPT_KEY);
	await page.goto(CASE);
	await expect(page.locator('[data-banner="notice"]')).toContainText('This case was updated; your attempt restarted.');
	await expectView(page, 'brief');
	await expect(page.getByRole('button', { name: 'Start investigating' })).toBeVisible();
	expect(await page.evaluate((k) => localStorage.getItem(k), ATTEMPT_KEY)).toBeNull();
	await page.getByRole('button', { name: 'Dismiss' }).click();
	await expect(page.locator('[data-banner="notice"]')).toHaveCount(0);
});

test('unreadable saved data goes to a backup key', async ({ page }) => {
	await page.addInitScript((key) => {
		if (!sessionStorage.getItem('seeded')) {
			sessionStorage.setItem('seeded', '1');
			localStorage.setItem(key, '{"version":1,"step":');
		}
	}, ATTEMPT_KEY);
	await page.goto(CASE);
	await expectView(page, 'brief');
	const backups = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('case-atlas:v1:progress:backup:')));
	expect(backups).toHaveLength(1);
});

test('without storage, a banner says so and the case still works', async ({ page }) => {
	await page.addInitScript(() => {
		Storage.prototype.setItem = function () {
			throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
		};
	});
	await page.goto(CASE);
	await expect(page.locator('[data-banner="storage"]')).toContainText("Progress can't be saved in this browser");
	await start(page);
	await openCut(page, 'platform', 4);
	await page.getByRole('button', { name: 'Commit to answers' }).click();
	await page.getByRole('button', { name: 'Commit anyway' }).click();
	await expectView(page, 'answer');
});

test('panes and bars per layout', async ({ page }, info) => {
	await page.goto(CASE);
	const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
	const w = page.viewportSize()!.width;
	await expect(page.locator('.site-header')).toHaveCount(0);
	await expect(page.locator('footer')).toHaveCount(0);
	if (w >= 1280) {
		await start(page);
		await settle(page);
		const [a, b, c] = [await box('.casefile'), await box('.evidence'), await box('.desk')];
		expect(a.x + a.width).toBeLessThan(b.x);
		expect(b.x + b.width).toBeLessThan(c.x);
		expect(Math.round(a.width)).toBe(w >= 1440 ? 340 : 320);
		expect(Math.round(c.width)).toBe(w >= 1440 ? 440 : 400);
		expect(b.width).toBeGreaterThanOrEqual(480);
		await expect(page.locator('[data-dock]')).toBeHidden();
	} else if (w >= 1024) {
		await expect(page.getByRole('tab', { name: 'Brief' })).toHaveAttribute('aria-selected', 'true');
		expect(Math.round((await box('.desk')).width)).toBe(380);
		await expect(page.locator('.evidence')).toBeHidden();
		await expect(page.locator('[data-dock]')).toBeHidden();
	} else {
		// Hydrated: the landscape bar and the action's height are settled.
		await expect(workspace(page)).toHaveAttribute('data-ready', 'true');
		await expect(page.locator('[data-dock]')).toBeVisible();
		await expect(page.locator('[data-action-bar]')).toBeVisible();
		await expect(page.locator('.desk')).toBeHidden();
		// The bar: 48 px under 600, 44 px on landscape phones (where it scrolls away), else 52.
		const bar = await box('.bar');
		const h = page.viewportSize()!.height;
		expect(Math.round(bar.height)).toBe(h < 500 ? 44 : w < 600 ? 48 : 52);
		await page.evaluate(() => scrollTo(0, 400));
		if (h < 500) expect((await box('.bar')).y).toBeLessThan(0);
		else expect(Math.round((await box('.bar')).y)).toBe(0);
	}
});

const NOTES_KEY = 'case-atlas:v1:notes:checkout-conversion-drop';

/** Opens the notes where this layout keeps them: the card from 1024, else the bar's sheet. */
async function notesField(page: Page, w: number) {
	if (w >= 1024) {
		await expect(page.locator('[data-notes-open]')).toBeHidden();
		await unfoldNotes(page);
		return page.locator('#notes-card');
	}
	await expect(page.locator('[data-notes]')).toBeHidden();
	await page.getByRole('button', { name: /^Notes/ }).click();
	await expect(page.getByRole('dialog', { name: 'Notes' })).toBeVisible();
	return page.locator('#notes-sheet');
}
async function closeNotes(page: Page, w: number) {
	if (w >= 1024) return;
	await page.getByRole('dialog', { name: 'Notes' }).getByRole('button', { name: 'Close', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Notes' })).toBeHidden();
}

test('notes are kept through reload and restart, and cleared by reset', async ({ page }, info) => {
	const w = page.viewportSize()!.width;
	await page.goto(CASE);
	await start(page);
	let field = await notesField(page, w);
	await field.fill('Android build 7.4?\nopen the gateway logs');
	// Typing a step number in the notes doesn't switch steps.
	await field.press('End');
	await field.pressSequentially(' 1');
	await expectView(page, 'investigate');
	await field.blur();
	await expect.poll(() => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.text, NOTES_KEY)).toBe('Android build 7.4?\nopen the gateway logs 1');
	await closeNotes(page, w);
	if (w < 1024) await expect(page.getByRole('button', { name: 'Notes (has notes)' })).toBeVisible();
	await layoutOk(page, info, 'notes written');

	await page.reload();
	await expect(workspace(page)).toHaveAttribute('data-ready', 'true');
	field = await notesField(page, w);
	await expect(field).toHaveValue('Android build 7.4?\nopen the gateway logs 1');
	await closeNotes(page, w);

	if (w >= 1024) {
		// Folding keeps the card's heading and remembers the choice.
		await page.locator('.notes-fold').click();
		await expect(page.locator('#notes-card')).toBeHidden();
		await expect(page.locator('[data-notes]')).toContainText('Has notes');
		await page.reload();
		await expect(workspace(page)).toHaveAttribute('data-ready', 'true');
		await expect(page.locator('#notes-card')).toBeHidden();
		await page.locator('.notes-fold').click();
		await expect(page.locator('#notes-card')).toBeVisible();
	}

	await page.getByRole('button', { name: 'Case menu' }).click();
	await page.getByRole('button', { name: 'Restart attempt' }).click();
	await page.getByRole('button', { name: 'Yes, restart' }).click();
	await expectView(page, 'brief');
	expect(await page.evaluate((k) => localStorage.getItem(k), NOTES_KEY)).not.toBeNull();

	await page.getByRole('button', { name: 'Case menu' }).click();
	await page.getByRole('button', { name: 'Reset this case' }).click();
	await page.getByRole('button', { name: 'Yes, reset this case' }).click();
	expect(await page.evaluate((k) => localStorage.getItem(k), NOTES_KEY)).toBeNull();
	field = await notesField(page, w);
	await expect(field).toHaveValue('');
});

test('panes leave room for the notes card at 1024 and up', async ({ page }) => {
	const w = page.viewportSize()!.width;
	test.skip(w < 1024, 'the card is a sheet under 1024');
	await page.goto(CASE);
	await start(page);
	await unfoldNotes(page);
	await settle(page);
	const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
	const [file, notes, desk] = [await box('.casefile'), await box('[data-notes]'), await box('.desk')];
	// Under the case file (or under both tabs), never over the desk, inside the window.
	expect(notes.y).toBeGreaterThanOrEqual(file.y + file.height - 1);
	expect(notes.x + notes.width).toBeLessThan(desk.x);
	expect(notes.y + notes.height).toBeLessThanOrEqual(page.viewportSize()!.height);
	if (w >= 1280) {
		const ev = await box('.evidence');
		expect(Math.round(notes.width)).toBe(Math.round(file.width));
		expect(ev.y + ev.height).toBeCloseTo(notes.y + notes.height, 0);
	} else {
		await page.getByRole('tab', { name: /Evidence/ }).click();
		await expect(page.locator('[data-notes]')).toBeVisible();
	}
});

test('Notes start folded on a first visit, then open small until written in', async ({ page }) => {
	test.skip(page.viewportSize()!.width < 1024, 'the card is a sheet under 1024');
	await page.goto(CASE);
	await expect(workspace(page)).toHaveAttribute('data-ready', 'true');
	const height = async () => (await page.locator('[data-notes]').boundingBox())!.height;
	await expect(page.locator('#notes-card')).toBeHidden();
	expect(await height()).toBeLessThanOrEqual(48);
	await start(page);
	// Not a first visit any more, and never folded or shown by hand: open, and small while empty.
	await page.reload();
	await expect(page.locator('#notes-card')).toBeVisible();
	expect(await height()).toBeLessThanOrEqual(140);
	await page.locator('#notes-card').fill('1\n2\n3\n4\n5\n6\n7\n8\n9');
	const written = await height();
	expect(written).toBeGreaterThan(180);
	expect(written).toBeLessThan(240);
	// A stored choice wins.
	await page.locator('.notes-fold').click();
	await page.reload();
	await expect(workspace(page)).toHaveAttribute('data-ready', 'true');
	await expect(page.locator('#notes-card')).toBeHidden();
});

test('at 1280 and up the brief takes the centre until Start investigating', async ({ page }, info) => {
	test.skip(page.viewportSize()!.width < 1280, 'three panes only');
	const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
	const centred = async () => {
		await expect(page.locator('.evidence')).toBeHidden();
		const [file, prose, kpis, desk] = [await box('.casefile'), await box('.brief'), await box('.kpis'), await box('.desk')];
		expect(file.width).toBeGreaterThan(800);
		expect(file.x + file.width).toBeLessThan(desk.x);
		// A readable measure, near the middle, under one row of headline numbers.
		expect(prose.width).toBeGreaterThan(560);
		expect(prose.width).toBeLessThan(690);
		expect(kpis.y + kpis.height).toBeLessThan(prose.y);
		expect(kpis.height).toBeLessThan(160);
		expect(Math.abs(kpis.x + kpis.width / 2 - file.x - file.width / 2)).toBeLessThan(12);
	};
	await page.goto(CASE);
	await expect(workspace(page)).toHaveAttribute('data-ready', 'true');
	await centred();
	// The ask is in the brief; the Desk doesn't say it again.
	await expect(page.getByText(/what is driving the drop, how much of it is a real problem/i).filter({ visible: true })).toHaveCount(1);
	await expect(page.getByRole('heading', { name: 'Your move' })).toBeVisible();
	await start(page);
	await settle(page);
	expect((await box('.casefile')).width).toBeLessThanOrEqual(340);
	await expect(page.locator('.evidence')).toBeVisible();
	// Back to Brief: the same page again.
	await page.getByRole('navigation', { name: 'Case steps' }).getByRole('button', { name: /Brief/ }).click();
	await expectView(page, 'brief');
	await settle(page);
	expect(await page.locator('.casefile').evaluate((el) => el.scrollTop)).toBe(0);
	await centred();
	await layoutOk(page, info, 'brief, returned to');
});

test('a resume is laid out for its step before the app loads', async ({ page }) => {
	test.skip(page.viewportSize()!.width < 1280, 'the Brief layout differs at 1280 and up');
	const fileWidth = async () => Math.round((await page.locator('.casefile').boundingBox())?.width ?? 0);
	await page.goto(CASE);
	await start(page);
	await settle(page);
	const wide = await fileWidth();
	// Only the prerendered page and its inline scripts from here on.
	await page.route('**/_app/**/*.js', (r) => r.abort());
	await page.goto('about:blank');
	await page.goto(CASE);
	await expect(workspace(page)).toHaveAttribute('data-boot', 'steps');
	expect(await fileWidth()).toBe(wide);
	await expect(page.locator('.evidence')).toBeVisible();
	await page.goto('about:blank');
	await page.goto(`${CASE}#brief`);
	await expect(workspace(page)).not.toHaveAttribute('data-boot');
	await expect(page.locator('.evidence')).toBeHidden();
	await page.evaluate(() => localStorage.setItem('case-atlas:v1:prefs', JSON.stringify({ fileFolded: true })));
	await page.goto('about:blank');
	await page.goto(CASE);
	await expect(workspace(page)).toHaveAttribute('data-boot', 'rail');
	await expect(page.locator('.casefile')).toBeHidden();
	await expect(page.locator('[data-rail-bar]')).toBeVisible();
});

test('the Case file folds to a rail for a wider Evidence pane', async ({ page }, info) => {
	const w = page.viewportSize()!.width;
	await page.goto(CASE);
	await start(page);
	const toggle = page.locator('[data-widen]');
	if (w < 1280) {
		await expect(toggle).toBeHidden();
		await expect(page.locator('[data-rail-bar]')).toBeHidden();
		return;
	}
	await settle(page);
	const width = async () => (await page.locator('.evidence').boundingBox())!.width;
	const before = await width();
	await expect(toggle).toHaveText('Hide case file');
	await expect(toggle).toHaveAttribute('aria-expanded', 'true');
	await toggle.click();
	await expect(toggle).toHaveText('Show case file');
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await expect(toggle).toBeFocused();
	await expect(page.locator('.casefile')).toBeHidden();
	await settle(page);
	expect((await width()) - before).toBeGreaterThan(260);
	expect(Math.round((await page.locator('[data-rail-bar]').boundingBox())!.width)).toBe(48);
	await layoutOk(page, info, 'case file folded');

	// Notes from the rail: the same notes, in a dialog.
	await page.locator('[data-rail-notes]').click();
	await page.getByRole('dialog', { name: 'Notes' }).locator('#notes-sheet').fill('From the rail');
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog', { name: 'Notes' })).toBeHidden();
	await expect(page.locator('[data-rail-notes]')).toBeFocused();
	await expect(page.locator('[data-rail-notes]')).toHaveAccessibleName('Notes (has notes)');

	// Remembered; the Brief step still shows the whole brief.
	await page.reload();
	await expect(workspace(page)).toHaveAttribute('data-ready', 'true');
	await expect(page.locator('.casefile')).toBeHidden();
	await page.keyboard.press('1');
	await expectView(page, 'brief');
	await expect(page.locator('.brief')).toBeVisible();
	await page.keyboard.press('2');
	await expect(page.locator('.casefile')).toBeHidden();
	await page.locator('[data-rail-bar]').getByRole('button', { name: 'Show case file' }).click();
	await expect(page.locator('.casefile')).toBeVisible();
	await expect(page.locator('#casefile-h')).toBeFocused();
	await settle(page);
	expect(Math.abs((await width()) - before)).toBeLessThan(1);
});

test('stack: the budget bar goes to the cards still closed, then to Commit', async ({ page }, info) => {
	test.skip(!isStack(info), 'the sticky budget bar is the stack layout');
	await page.goto(CASE);
	await start(page);
	const jump = page.locator('[data-meter-jump]');
	await expect(jump).toHaveCount(0);
	await openCut(page, 'platform', 4);
	await openCut(page, 'funnel', 3);
	await expect(jump).toHaveText(/^5 more cuts/);
	await page.evaluate(() => scrollTo(0, 0));
	await jump.click();
	await expect(page.locator('#desk-h')).toBeFocused();
	const bar = (await page.locator('.sticky-meter').boundingBox())!;
	const head = (await page.locator('#desk-h').boundingBox())!;
	expect(head.y).toBeGreaterThanOrEqual(bar.y + bar.height);
	// Under the bar, or as far as the page goes (a tall tablet shows the whole list).
	const end = await page.evaluate(() => scrollY + innerHeight >= document.scrollingElement!.scrollHeight - 1);
	if (end) await expect(page.locator('[data-cut-card]').last()).toBeInViewport();
	else expect(head.y).toBeLessThan(bar.y + bar.height + 40);
	await openCut(page, 'gateway', 2);
	await openCut(page, 'buyers', 1);
	await expect(jump).toHaveText(/^Commit/);
	await jump.click();
	await expect(page.getByRole('button', { name: 'Commit to answers' })).toBeFocused();
	await page.getByRole('button', { name: 'Commit to answers' }).click();
	await page.goBack();
	await expectView(page, 'investigate');
	await expect(jump).toHaveCount(0);
});

test('landscape phones: the tabs and the action share one bar', async ({ page }, info) => {
	test.skip(info.project.name !== 'phone-landscape', 'landscape phones only');
	await page.goto(CASE);
	await expect(workspace(page)).toHaveAttribute('data-ready', 'true');
	const oneBar = async () => {
		const [dock, action] = [(await page.locator('[data-dock]').boundingBox())!, (await page.locator('[data-action-bar]').boundingBox())!];
		expect(Math.round(dock.height)).toBe(52);
		expect(action.y).toBeGreaterThanOrEqual(dock.y - 0.5);
		expect(action.y + action.height).toBeLessThanOrEqual(dock.y + dock.height + 0.5);
		const last = (await page.locator('[data-dock] button').last().boundingBox())!;
		const button = (await page.locator('[data-action-bar] button').first().boundingBox())!;
		expect(last.x + last.width).toBeLessThanOrEqual(button.x);
	};
	await oneBar();
	// Icons only, with their names kept.
	const dock = page.getByRole('navigation', { name: 'Case sections' });
	for (const name of ['Brief', /^Data/, 'Answer']) await expect(dock.getByRole('button', { name })).toBeVisible();
	await start(page);
	await openCut(page, 'platform', 4);
	await oneBar();
	await expect(dock.getByRole('button', { name: 'Data , 1 of 4 tokens spent' })).toBeVisible();
	// The unspent-token warning opens above the bar, and nothing is covered.
	await page.getByRole('button', { name: 'Commit to answers' }).click();
	await expect(page.getByText('Unspent tokens earn nothing')).toBeVisible();
	// WebKit moves the bar a frame or two after the class lands, so wait for it to settle.
	const overlap = () =>
		page.evaluate(
			() =>
				document.querySelector('[data-action-bar]')!.getBoundingClientRect().bottom -
				document.querySelector('[data-dock]')!.getBoundingClientRect().top
		);
	await expect.poll(overlap, { timeout: 1000 }).toBeLessThanOrEqual(0.5);
	await layoutOk(page, info, 'landscape, commit warning');
});

for (const theme of THEMES) {
	test(`workspace states pass axe (${theme})`, async ({ page }, info) => {
		test.skip(!['desktop-1280', 'phone-390'].includes(info.project.name), 'axe runs at 1280 and 390');
		await useTheme(page, theme);
		const scan = async (state: string) => {
			await settle(page);
			const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
			const found = violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}\n    ${n.failureSummary?.replace(/\n/g, '\n    ')}`));
			expect.soft(found, `axe violations on ${state} (${theme})`).toEqual([]);
		};
		await page.goto(CASE);
		await scan('brief');
		await start(page);
		await scan('investigate, 0 opened');
		await openCut(page, 'platform', 4);
		await openCut(page, 'funnel', 3);
		await scan('investigate, 2 opened');
		await openCut(page, 'gateway', 2);
		await openCut(page, 'buyers', 1);
		await scan('investigate, all spent');
		await page.getByRole('button', { name: 'Commit to answers' }).click();
		await expectView(page, 'answer');
		await scan('after commit');
		await page.getByRole('button', { name: 'Case menu' }).click();
		await page.getByRole('button', { name: 'Restart attempt' }).click();
		await scan('menu open, restart armed');
		await page.keyboard.press('Escape');
		if (page.viewportSize()!.width < 1024) {
			await page.getByRole('button', { name: /^Notes/ }).click();
			await page.locator('#notes-sheet').fill('A note');
			await scan('notes sheet open');
		} else {
			await unfoldNotes(page);
			await page.locator('#notes-card').fill('A note');
			await scan('notes typed');
			await page.locator('[data-widen]').click();
			await scan('case file folded');
		}
	});
}
