// The full case run (DESIGN.md §9; PLAN chunk 6): spend the budget, commit, answer a numeric, a
// choice, a numeric and a ranking question, reload mid-way, write the summary, show the score,
// mark the rubric, complete; then the list shows the result, reopening shows the Review and Retry
// starts over. Plus: invalid and wrong answers, drag ranking (1280 and 390), the Evidence sheet on
// phones, reduced motion, and layout + axe on every state.
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { isTouch, layoutFaults, THEMES, useTheme, settle } from './helpers.ts';
import { ATTEMPT_KEY, CASE, dockFaults, expectView, isStack, meter, openCut, start, workspace } from './workspace-helpers.ts';

interface Q {
	id: string;
	type: string;
	keyText?: string;
	options?: { id: string; text: string; correct?: boolean }[];
	items?: { id: string; text: string }[];
	order?: string[];
}
const data = JSON.parse(readFileSync(new URL('../generated/cases/checkout-conversion-drop.json', import.meta.url), 'utf8')) as {
	questions: Q[];
	synthesis: { rubric: { id: string }[] };
};
const [Q1, Q2, Q3, Q4] = data.questions;
/** The key as a person would type it: "−47 bps" → "−47", "3,366" → "3,366". */
const typed = (q: Q) => q.keyText!.replace(/[^\d.,−-]/g, '');
const CORRECT = Q2.options!.find((o) => o.correct)!;
const WRONG = Q2.options!.find((o) => !o.correct)!;

/** Waits for running animations and transitions, so a layout check sees the settled page. */
async function settled(page: Page) {
	await page.evaluate(() =>
		Promise.race([
			Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
			new Promise((r) => setTimeout(r, 2500))
		])
	);
}

async function layoutOk(page: Page, info: TestInfo, state: string) {
	await settled(page);
	const faults = (await layoutFaults(page, isTouch(info))).filter((f) => !f.includes('#svelte-announcer'));
	expect(faults, `layout: ${state}`).toEqual([]);
	if (isStack(info)) expect(await dockFaults(page), `dock overlap: ${state}`).toEqual([]);
}

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const heading = (page: Page) => page.locator('#q-h');

/** Start, open four cuts (the budget), commit. */
async function toAnswer(page: Page) {
	await page.goto(CASE);
	await start(page);
	await openCut(page, 'platform', 4);
	await openCut(page, 'funnel', 3);
	await openCut(page, 'gateway', 2);
	await openCut(page, 'buyers', 1);
	await button(page, 'Commit to answers').click();
	await expectView(page, 'answer');
	await expect(heading(page)).toHaveText('Question 1 of 4');
}

async function lockIn(page: Page, verdict: 'Correct' | 'Close' | 'Not quite') {
	await button(page, 'Lock in').click();
	await expect(page.locator('[data-verdict]')).toContainText(verdict);
}

async function next(page: Page, n: number) {
	await button(page, 'Next question').click();
	await expect(heading(page)).toHaveText(`Question ${n} of 4`);
	await expect(heading(page)).toBeFocused();
}

/** The ranking rows' ids, top to bottom. */
const rowOrder = (page: Page) => page.locator('[data-ranking] [data-row]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.row!));

/** Puts the ranking in the key's order with the Move up buttons only. */
async function rankByButtons(page: Page) {
	const key = Q4.order!;
	for (let t = 0; t < key.length; t++) {
		const at = (await rowOrder(page)).indexOf(key[t]);
		for (let k = at; k > t; k--) await page.locator(`[data-row="${key[t]}"] [data-move="up"]`).click();
	}
	expect(await rowOrder(page)).toEqual(key);
}

/** Puts the ranking in the key's order by dragging handles (pointer events through the mouse). */
async function rankByDrag(page: Page) {
	const key = Q4.order!;
	for (let t = 0; t < key.length; t++) {
		const order = await rowOrder(page);
		if (order.indexOf(key[t]) === t) continue;
		const handle = page.locator(`[data-row="${key[t]}"] [data-handle]`);
		await handle.scrollIntoViewIfNeeded();
		const h = (await handle.boundingBox())!;
		const target = (await page.locator(`[data-row="${order[t]}"]`).boundingBox())!;
		await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
		await page.mouse.down();
		await page.mouse.move(h.x + h.width / 2, target.y + 6, { steps: 8 });
		await page.mouse.up();
		await expect.poll(async () => (await rowOrder(page)).indexOf(key[t])).toBe(t);
	}
	expect(await rowOrder(page)).toEqual(key);
}

async function storedAttempt(page: Page) {
	return JSON.parse((await page.evaluate((k) => localStorage.getItem(k), ATTEMPT_KEY)) ?? 'null');
}

test('full case run: answer, reload mid-way, review, complete, list, reopen, retry', async ({ page }, info) => {
	test.setTimeout(120_000);
	await toAnswer(page);
	await layoutOk(page, info, 'q1 numeric, before Lock in');

	// Q1, numeric: digits, then the ± toggle for the sign.
	const input = page.locator('[data-numeric-input]');
	await input.fill(typed(Q1).replace(/^[−-]/, ''));
	await page.getByRole('button', { name: 'Negative number' }).click();
	await expect(input).toHaveValue(typed(Q1).replace(/^-/, '−'));
	await lockIn(page, 'Correct');
	await expect(page.locator('[data-announce]')).toHaveText('Correct. 12.5 of 12.5 points.');
	await expect(page.locator('[data-verdict]')).toContainText(Q1.keyText!);
	await expect(page.locator('[data-numeric-input]')).toHaveCount(0);
	await expect(page.getByRole('img', { name: /Number line/ })).toBeVisible();
	await layoutOk(page, info, 'q1 numeric, locked');
	await next(page, 2);

	// Q2, choice.
	await expect(page.getByRole('radio')).toHaveCount(4);
	await layoutOk(page, info, 'q2 choice, before Lock in');
	await page.getByRole('radio', { name: CORRECT.text }).check();
	await lockIn(page, 'Correct');
	await expect(page.locator(`[data-option="${CORRECT.id}"]`)).toHaveClass(/correct/);
	// Every wrong option names its mistake.
	await expect(page.locator('.mistake')).toHaveCount(3);
	await layoutOk(page, info, 'q2 choice, locked');
	await next(page, 3);

	// Q3: a half-typed answer, then a reload: same question, locked answers and the draft intact.
	await page.locator('[data-numeric-input]').fill('3,3');
	await page.reload();
	await expectView(page, 'answer');
	await expect(heading(page)).toHaveText('Question 3 of 4');
	await expect(page.locator('[data-numeric-input]')).toHaveValue('3,3');
	const saved = await storedAttempt(page);
	expect(saved.step).toBe('answer');
	expect(Object.keys(saved.answers)).toEqual([Q1.id, Q2.id]);
	expect(saved.answers[Q2.id]).toMatchObject({ value: CORRECT.id, credit: 1 });
	expect([...saved.optionOrder[Q2.id]].sort()).toEqual(Q2.options!.map((o) => o.id).sort());
	// The locked ones stay locked: their pips are done and reopen read-only.
	await page.getByRole('button', { name: 'Question 1, correct' }).click();
	await expect(heading(page)).toHaveText('Question 1 of 4');
	await expect(page.locator('[data-numeric-input]')).toHaveCount(0);
	await button(page, 'Next question').click();
	await expect(heading(page)).toHaveText('Question 3 of 4');

	await page.locator('[data-numeric-input]').fill(typed(Q3));
	await lockIn(page, 'Correct');
	await next(page, 4);

	// Q4, ranking by the buttons; it never starts in the key's order.
	expect(await rowOrder(page)).not.toEqual(Q4.order);
	await layoutOk(page, info, 'q4 ranking, before Lock in');
	await rankByButtons(page);
	await lockIn(page, 'Correct');
	await expect(page.locator('[data-move-badge]')).toHaveCount(4);
	await expect(page.locator('[data-move-badge]').first()).toHaveText(/✓/);
	await page.locator('[data-model-order]').click();
	await expect(page.locator('[data-model-order]')).toHaveText('Show your order');
	await layoutOk(page, info, 'q4 ranking, locked');
	if (isStack(info)) await expect(page.getByRole('navigation', { name: 'Case sections' }).getByRole('button', { name: 'Review' })).toBeVisible();

	// Review: the summary, then the score.
	await button(page, 'Continue to review').click();
	await expectView(page, 'review');
	await page.locator('[data-summary-text]').fill('Most of the drop is mix from the Android campaign; the rest is 3-D Secure timing out on the new Android build.');
	await layoutOk(page, info, 'review, summary');
	await button(page, 'Show the score').click();
	const card = page.locator('[data-score-card]');
	await expect(card).toContainText('Checked answers');
	await expect(card.locator('[data-score-open]')).toHaveText('up to 30 more from your self-grade');
	await expect(page.locator('[data-announce]')).toContainText('Your score: 68 out of 100, Solid.');
	await expect(page.locator('[data-model-answer]')).toBeVisible();
	await expect(page.locator('[data-hypothesis-board]')).toBeVisible();
	await expect(page.locator('[data-your-answers] [data-answer]')).toHaveCount(4);
	// Every cut, opened or not, now with its role.
	await expect(page.locator('[id^="rv-cut-"][id$="-h"]')).toHaveCount(7);
	await layoutOk(page, info, 'review, revealed');

	// The rubric: each mark nudges the score; the last completes the case.
	const items = page.locator('[data-rubric-item]');
	await expect(items).toHaveCount(data.synthesis.rubric.length);
	for (let i = 0; i < data.synthesis.rubric.length; i++) {
		await items.nth(i).getByRole('radio', { name: /^Hit/ }).check();
		await expect(page.locator('[data-rubric-count]')).toHaveText(`${i + 1} of ${data.synthesis.rubric.length} marked`);
	}
	await expect(page.locator('[data-announce]')).toHaveText('Case completed. Your score: 98 out of 100, Sharp.');
	await expect(page.locator('[data-tier]')).toHaveText('Sharp');
	await expect(page.locator('[data-completed]')).toBeVisible();
	// The first completion at 85+ throws confetti (it's aria-hidden and gone in a moment).
	await expect(page.locator('[data-confetti]')).toHaveCount(1);
	if (!isStack(info)) {
		// The panes scroll the finished score into view; the mark keeps focus.
		await expect(page.locator('[data-score-ring]')).toBeInViewport({ ratio: 1 });
		await expect(items.last().getByRole('radio', { name: /^Hit/ })).toBeFocused();
	}
	expect(await storedAttempt(page)).toBeNull();
	// What next: case 0002 follows by number.
	await expect(page.locator('[data-next-case]:visible')).toHaveAttribute('href', '/case-atlas/cases/refund-claim-hold-rule/');
	const progress = JSON.parse((await page.evaluate(() => localStorage.getItem('case-atlas:v1:progress')))!);
	expect(progress.cases['checkout-conversion-drop']).toMatchObject({ status: 'completed', completions: 1, best: { total: 98 }, first: { total: 98 } });
	await layoutOk(page, info, 'review, completed');

	// A changed mark after completion updates the stored result.
	await items.nth(0).getByRole('radio', { name: /^Partly/ }).check();
	await expect(page.locator('[data-tier]')).toHaveText('Sharp');
	await expect.poll(async () => JSON.parse((await page.evaluate(() => localStorage.getItem('case-atlas:v1:progress')))!).cases['checkout-conversion-drop'].best.total).toBe(94);
	const history = JSON.parse((await page.evaluate(() => localStorage.getItem('case-atlas:v1:history:checkout-conversion-drop')))!);
	expect(history).toHaveLength(1);
	expect(history[0].score.total).toBe(94);

	// The list shows it completed with the score.
	await page.goto('cases/');
	await expect(page.locator('[data-status="completed"]')).toContainText('94');

	// Reopening shows its latest Review, read-only, with Retry.
	await page.goto(CASE);
	await expectView(page, 'review');
	await expect(page.locator('[data-completed]')).toHaveText('Completed');
	await expect(page.locator('[data-tier]')).toHaveText('Sharp');
	await expect(items.first().getByRole('radio').first()).toBeDisabled();
	await layoutOk(page, info, 'review, reopened');
	await button(page, 'Retry case').click();
	await expectView(page, 'investigate');
	await expect(meter(page)).toHaveText(/4 tokens left/);
	await expect(page.locator('[data-cut-card]')).toHaveCount(7);
	expect((await storedAttempt(page)).cuts).toEqual([]);
});

test('invalid input is refused before locking; wrong answers say so', async ({ page }) => {
	await toAnswer(page);
	const input = page.locator('[data-numeric-input]');
	await button(page, 'Lock in').click();
	await expect(page.locator('[data-numeric-error]')).toHaveText('Enter a number');
	await expect(input).toBeFocused();
	await input.fill('about 40');
	await button(page, 'Lock in').click();
	await expect(page.locator('[data-numeric-error]')).toHaveText('Enter a number');
	expect((await storedAttempt(page)).answers).toEqual({});

	// The right size with the wrong sign earns nothing, and the feedback says why.
	await input.fill(typed(Q1).replace(/^[−-]/, ''));
	await expect(page.locator('[data-numeric-error]')).toHaveCount(0);
	await lockIn(page, 'Not quite');
	await expect(page.locator('[data-verdict]')).toContainText('Right size, wrong sign');
	await expect(page.locator('[data-verdict]')).toContainText('0 of 12.5 points');
	await next(page, 2);

	// Choice: nothing picked is refused; a wrong pick is marked and its mistake named.
	await button(page, 'Lock in').click();
	await expect(page.locator('[data-choice-error]')).toHaveText('Pick an answer');
	await page.getByRole('radio', { name: WRONG.text }).check();
	await lockIn(page, 'Not quite');
	await expect(page.locator(`[data-option="${WRONG.id}"]`)).toHaveClass(/wrong/);
	await expect(page.locator(`[data-option="${CORRECT.id}"]`)).toHaveClass(/correct/);
	await expect(page.getByRole('radio')).toHaveCount(4);
	for (const r of await page.getByRole('radio').all()) await expect(r).toBeDisabled();
});

test('ranking by drag, and by keyboard at 1280', async ({ page }, info) => {
	test.skip(!['desktop-1280', 'phone-390'].includes(info.project.name), 'drag runs at 1280 and 390');
	await toAnswer(page);
	// Through to question 4.
	await page.locator('[data-numeric-input]').fill(typed(Q1));
	await lockIn(page, 'Correct');
	await next(page, 2);
	await page.getByRole('radio', { name: CORRECT.text }).check();
	await lockIn(page, 'Correct');
	await next(page, 3);
	await page.locator('[data-numeric-input]').fill(typed(Q3));
	await lockIn(page, 'Correct');
	await next(page, 4);

	if (info.project.name === 'desktop-1280') {
		// Keyboard: Space lifts, an arrow moves, Escape puts it back; Space drops.
		const before = await rowOrder(page);
		const first = page.locator(`[data-row="${before[0]}"] [data-handle]`);
		await first.focus();
		await page.keyboard.press('Space');
		await expect(page.locator('[data-announce]')).toContainText('Lifted');
		await page.keyboard.press('ArrowDown');
		await expect.poll(() => rowOrder(page)).toEqual([before[1], before[0], ...before.slice(2)]);
		await expect(page.locator(`[data-row="${before[0]}"] [data-handle]`)).toBeFocused();
		await page.keyboard.press('Escape');
		await expect.poll(() => rowOrder(page)).toEqual(before);
		await page.locator(`[data-row="${before[0]}"] [data-handle]`).focus();
		await page.keyboard.press('Space');
		await page.keyboard.press('ArrowDown');
		await page.keyboard.press('Space');
		await expect(page.locator('[data-announce]')).toContainText('Dropped');
		await expect.poll(() => rowOrder(page)).toEqual([before[1], before[0], ...before.slice(2)]);
	}

	await rankByDrag(page);
	// The draft survives a reload before Lock in.
	await page.reload();
	await expect(heading(page)).toHaveText('Question 4 of 4');
	expect(await rowOrder(page)).toEqual(Q4.order);
	if (info.project.name === 'desktop-1280') {
		// ⌘/Ctrl+Enter locks in at ≥ 1024.
		await page.locator('[data-ranking] [data-handle]').first().focus();
		await page.keyboard.press('Control+Enter');
		await expect(page.locator('[data-verdict]')).toContainText('Correct');
	} else {
		await lockIn(page, 'Correct');
	}
});

test('phones: Evidence (n) opens the opened cuts in a sheet', async ({ page }, info) => {
	test.skip(!isStack(info), 'the Evidence sheet is the stack layout');
	await toAnswer(page);
	const opener = page.locator('[data-evidence-button]');
	await expect(opener).toHaveText(/Evidence \(4\)/);
	// Exhibits collapse to a title row on phones.
	if (page.viewportSize()!.width < 600) await expect(page.locator('#ex-q1-cut-platform-h button')).toHaveAttribute('aria-expanded', 'false');
	await opener.click();
	const sheet = page.getByRole('dialog', { name: 'Evidence (4)' });
	await expect(sheet).toBeVisible();
	await expect(sheet.getByRole('tab')).toHaveCount(4);
	await expect(sheet.getByRole('tab').first()).toHaveAttribute('aria-selected', 'true');
	await sheet.getByRole('tab').nth(2).click();
	await expect(sheet.getByRole('tab').nth(2)).toHaveAttribute('aria-selected', 'true');
	await expect(sheet.locator('#sheet-cut-gateway-h')).toBeInViewport();
	await layoutOk(page, info, 'evidence sheet');
	await sheet.getByRole('button', { name: 'Close', exact: true }).click();
	await expect(sheet).toBeHidden();
	await expect(opener).toBeFocused();
	await expectView(page, 'answer');
});

test('panes: an opened exhibit is folded beside Evidence, and goes to its card there', async ({ page }, info) => {
	test.skip(isStack(info), 'the pane layouts');
	await page.goto(CASE);
	await start(page);
	// Question 1 uses the platform cut; leave it closed for the second half.
	const exhibits = (data.questions as (Q & { exhibits: string[] })[]).map((q) => q.exhibits);
	expect(exhibits[0]).toEqual(['platform']);
	await openCut(page, 'platform', 4);
	await openCut(page, 'gateway', 3);
	await button(page, 'Commit to answers').click();
	await button(page, 'Commit anyway').click();
	const toggle = page.locator('#ex-q1-cut-platform-h button');
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	// Folded, the field is on screen without scrolling the Desk.
	await expect(page.locator('[data-numeric-input]')).toBeInViewport();
	await layoutOk(page, info, 'exhibit folded');
	await toggle.click();
	await expect(toggle).toHaveAttribute('aria-expanded', 'true');
	await expect(page.locator('#ex-q1-cut-platform table').first()).toBeVisible();
	await toggle.click();

	// Its card in Evidence, folded and scrolled away, comes back open, at the top and marked.
	if (info.project.name === 'desktop-1024') await page.getByRole('tab', { name: 'Brief' }).click();
	else await page.locator('#cut-platform-h button').click();
	await page.getByRole('button', { name: /^Show in Evidence/ }).click();
	await expect(page.locator('#cut-platform-h')).toBeFocused();
	await expect(page.locator('#cut-platform-h button')).toHaveAttribute('aria-expanded', 'true');
	await expect(page.locator('#cut-platform-h')).toBeInViewport();
	await expect.poll(() => page.locator('#cut-platform').evaluate((el) => el.getAnimations().some((a) => a.id === 'flash'))).toBe(true);
});

test('panes: an exhibit you did not open stays unfolded', async ({ page }, info) => {
	test.skip(isStack(info), 'the pane layouts');
	await page.goto(CASE);
	await start(page);
	await openCut(page, 'supply', 4);
	await button(page, 'Commit to answers').click();
	await button(page, 'Commit anyway').click();
	const card = page.locator('#ex-q1-cut-platform');
	await expect(card).toContainText('Not opened by you');
	await expect(card.locator('table').first()).toBeVisible();
	await expect(page.locator('[data-show-exhibit]')).toHaveCount(0);
});

test('a policy answer: the net and its curve come into view, then the curve draws', async ({ page }, info) => {
	const policy = JSON.parse(readFileSync(new URL('../generated/cases/refund-claim-hold-rule.json', import.meta.url), 'utf8')) as {
		slug: string;
		budget: number;
		cuts: { id: string }[];
		questions: (Q & { policy?: unknown })[];
	};
	await page.goto(`cases/${policy.slug}/`);
	await start(page);
	for (let i = 0; i < policy.budget; i++) await openCut(page, policy.cuts[i].id, policy.budget - i);
	await button(page, 'Commit to answers').click();
	for (const q of policy.questions) {
		if (q.policy) break;
		if (q.type === 'numeric') await page.locator('[data-numeric-input]').fill('1');
		else await page.getByRole('radio').first().check();
		await button(page, 'Lock in').click();
		await button(page, 'Next question').click();
	}
	const reveal = page.locator('[data-policy-reveal]');
	await button(page, 'Lock in').click();
	await expect(reveal).toHaveClass(/revealed/);
	// Clear of the workspace bar, at the top of what scrolls.
	const y = (await reveal.boundingBox())!.y;
	const bar = (await page.locator('header.bar').boundingBox())!;
	const under = Math.max(0, bar.y + bar.height);
	expect(y).toBeGreaterThanOrEqual(under);
	// (A tall tablet can run out of page first; then the whole reveal is on screen.)
	const end = isStack(info) && (await page.evaluate(() => scrollY + innerHeight >= document.scrollingElement!.scrollHeight - 1));
	if (end) await expect(reveal).toBeInViewport({ ratio: 1 });
	else expect(y).toBeLessThan(under + 40);
	// One verdict, announced once; focus stays on the action.
	await expect(page.locator('[data-question] .chip').filter({ hasText: /^\s*(Correct|Close|Not quite)\s*$/, visible: true })).toHaveCount(1);
	await expect(page.locator('[data-announce]')).toHaveText(/^(Correct|Close|Not quite)\. [\d.]+ of [\d.]+ points\.$/);
	await expect(button(page, /Next question|Continue to review/)).toBeFocused();
	await layoutOk(page, info, 'policy, locked');

	// Looked at again later, the curve is there at once and nothing scrolls.
	await page.reload();
	await page.getByRole('button', { name: new RegExp(`^Question ${policy.questions.findIndex((q) => q.policy) + 1}, `) }).click();
	await expect(reveal).toHaveClass(/revealed/);
	await expect(heading(page)).toBeInViewport();
});

test.describe('reduced motion', () => {
	test.use({ reducedMotion: 'reduce' });
	test('final states appear without waiting', async ({ page }) => {
		await toAnswer(page);
		await page.locator('[data-numeric-input]').fill(typed(Q1));
		await button(page, 'Lock in').click();
		// No count-up, no drop: read once, no polling.
		expect(await page.locator('[data-verdict]').textContent()).toContain('Correct');
		await next(page, 2);
		await page.getByRole('radio', { name: CORRECT.text }).check();
		await button(page, 'Lock in').click();
		await next(page, 3);
		await page.locator('[data-numeric-input]').fill(typed(Q3));
		await button(page, 'Lock in').click();
		await next(page, 4);
		await rankByButtons(page);
		await button(page, 'Lock in').click();
		await button(page, 'Continue to review').click();
		await button(page, 'Show the score').click();
		const num = page.locator('[data-score-ring] .num');
		await expect(num).toBeVisible();
		expect(await num.textContent()).toBe('68');
		const bar = page.locator('.part--answers .fill');
		expect(await bar.evaluate((el) => (el as HTMLElement).style.width)).toBe('100%');
		await expect(page.locator('[data-confetti] .c')).toHaveCount(0);
	});
});

for (const theme of THEMES) {
	test(`answer and review states pass axe (${theme})`, async ({ page }, info) => {
		test.skip(!['desktop-1280', 'phone-390'].includes(info.project.name), 'axe runs at 1280 and 390');
		test.setTimeout(90_000);
		await useTheme(page, theme);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		const scan = async (state: string) => {
			await settle(page);
			const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
			const found = violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}\n    ${n.failureSummary?.replace(/\n/g, '\n    ')}`));
			expect.soft(found, `axe violations on ${state} (${theme})`).toEqual([]);
		};
		await toAnswer(page);
		await scan('q1 numeric');
		await button(page, 'Lock in').click();
		await scan('q1 numeric, invalid');
		await page.locator('[data-numeric-input]').fill('47');
		await button(page, 'Lock in').click();
		await scan('q1 numeric, locked wrong');
		await next(page, 2);
		await scan('q2 choice');
		await page.getByRole('radio', { name: CORRECT.text }).check();
		await button(page, 'Lock in').click();
		await scan('q2 choice, locked');
		await next(page, 3);
		await page.locator('[data-numeric-input]').fill(typed(Q3));
		await button(page, 'Lock in').click();
		await next(page, 4);
		await scan('q4 ranking');
		if (isStack(info)) {
			await page.locator('[data-evidence-button]').click();
			await scan('evidence sheet');
			await page.keyboard.press('Escape');
		}
		await button(page, 'Lock in').click();
		await scan('q4 ranking, locked');
		await button(page, 'Continue to review').click();
		await scan('review, summary');
		await button(page, 'Show the score').click();
		await scan('review, revealed');
		for (const item of await page.locator('[data-rubric-item]').all()) await item.getByRole('radio', { name: /^Hit/ }).check();
		await expect(page.locator('[data-completed]')).toBeVisible();
		await scan('review, completed');
		await page.reload();
		await expect(workspace(page)).toHaveAttribute('data-view', 'review');
		await scan('review, reopened');
	});
}
