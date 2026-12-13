// Case 0002 end to end (PLAN chunk 7): the policy simulator in the Answer step. Spend the budget,
// commit, answer the numeric and the choice, set the hold rule (by keyboard at 1280, by touch
// drag and the − / + buttons at 390, by the buttons or keys elsewhere), reload mid-way and keep
// the draft, lock in at the optimum for full credit, answer the why question, review, mark the
// rubric, complete; the list and Progress show the result. A second run locks in today's rule
// and earns nothing. Layout, dock and axe checks on the simulator before and after Lock in.
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { isTouch, layoutFaults, settle, THEMES, useTheme } from './helpers.ts';
import { dockFaults, expectView, isStack, openCut, start } from './workspace-helpers.ts';

const SLUG = 'refund-claim-hold-rule';
const CASE = `cases/${SLUG}/`;
const ATTEMPT_KEY = `case-atlas:v1:attempt:${SLUG}`;
const INDEX: { type: string }[] = JSON.parse(readFileSync(new URL('../generated/cases/index.json', import.meta.url), 'utf8'));

interface Q {
	id: string;
	type: string;
	keyText?: string;
	options?: { id: string; text: string; correct?: boolean }[];
	policy?: {
		slider: { stops: { value: number; text: string }[] };
		toggles: { id: string; label: string }[];
		current: { stop: number; combo: number; net: number };
		best: { stop: number; combo: number; net: number; toggles: Record<string, boolean> };
		bands: number[][];
	};
}
const data = JSON.parse(readFileSync(new URL(`../generated/cases/${SLUG}.json`, import.meta.url), 'utf8')) as {
	questions: Q[];
	synthesis: { rubric: { id: string }[] };
};
const [Q1, Q2, Q3, Q4] = data.questions;
const P = Q3.policy!;
const N = P.slider.stops.length;
const BEST = P.best.stop;
const TODAY = P.current.stop;
const CORRECT = Q2.options!.find((o) => o.correct)!;
/** The key as a person would type it: "427" → "427", "33.2" → "33.2". */
const typed = (q: Q) => q.keyText!.replace(/[^\d.,−-]/g, '');
/** The best rule's toggles that differ from today's (all off today). */
const BEST_ON = P.toggles.filter((t) => P.best.toggles[t.id]).map((t) => t.id);
const valueText = (stop: number) => `Hold claims scoring ${P.slider.stops[stop].text} or more`;

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const heading = (page: Page) => page.locator('#q-h');
const range = (page: Page) => page.locator('[data-policy-range]');

async function layoutOk(page: Page, info: TestInfo, state: string) {
	await settle(page);
	const faults = (await layoutFaults(page, isTouch(info))).filter((f) => !f.includes('#svelte-announcer'));
	expect(faults, `layout: ${state}`).toEqual([]);
	if (isStack(info)) expect(await dockFaults(page), `dock overlap: ${state}`).toEqual([]);
}

async function storedAttempt(page: Page) {
	return JSON.parse((await page.evaluate((k) => localStorage.getItem(k), ATTEMPT_KEY)) ?? 'null');
}

async function next(page: Page, n: number) {
	await button(page, 'Next question').click();
	await expect(heading(page)).toHaveText(`Question ${n} of 4`);
}

async function lockIn(page: Page, verdict: 'Correct' | 'Close' | 'Not quite') {
	await button(page, 'Lock in').click();
	await expect(page.locator('[data-verdict]')).toContainText(verdict);
}

/** Start, open the four cuts that carry the most evidence, commit, answer q1 and q2. */
async function toSimulator(page: Page) {
	await page.goto(CASE);
	await start(page);
	await openCut(page, 'category', 4);
	await openCut(page, 'links', 3);
	await openCut(page, 'listings', 2);
	await openCut(page, 'carrier', 1);
	await button(page, 'Commit to answers').click();
	await expectView(page, 'answer');
	await page.locator('[data-numeric-input]').fill(typed(Q1));
	await lockIn(page, 'Correct');
	await next(page, 2);
	await page.getByRole('radio', { name: CORRECT.text }).check();
	await lockIn(page, 'Correct');
	await next(page, 3);
	await expect(page.locator('[data-policy-sim]')).toBeVisible();
}

/** The slider's stop as the page has it. */
const stopNow = async (page: Page) => Number(await range(page).inputValue());

/** Keyboard: Home, PageUp (five), arrows (one), End, back to the stop. */
async function byKeyboard(page: Page, target: number) {
	await range(page).focus();
	await page.keyboard.press('End');
	await expect(range(page)).toHaveAttribute('aria-valuetext', valueText(N - 1));
	await page.keyboard.press('Home');
	await expect(range(page)).toHaveAttribute('aria-valuetext', valueText(0));
	await expect(page.locator('[data-step="-1"]')).toBeDisabled();
	for (let i = 0; i < Math.floor(target / 5); i++) await page.keyboard.press('PageUp');
	expect(await stopNow(page)).toBe(Math.floor(target / 5) * 5);
	await page.keyboard.press('PageDown');
	expect(await stopNow(page)).toBe(Math.max(0, Math.floor(target / 5) * 5 - 5));
	await page.keyboard.press('PageUp');
	for (let i = 0; i < target % 5; i++) await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowLeft');
	await expect(range(page)).toHaveAttribute('aria-valuetext', valueText(target));
}

/** The − / + buttons, one stop a press. */
async function byButtons(page: Page, target: number) {
	let at = await stopNow(page);
	while (at !== target) {
		await page.locator(`[data-step="${target > at ? '+1' : '-1'}"]`).click();
		at += target > at ? 1 : -1;
		await expect(range(page)).toHaveValue(String(at));
	}
}

/** A touch drag on the slider row (pointer events, as a finger sends them). */
async function byTouchDrag(page: Page, target: number) {
	const track = page.locator('[data-policy-track]');
	await track.scrollIntoViewIfNeeded();
	const r = (await track.boundingBox())!;
	// The thumb's centre runs over [left + 14, right − 14] (a 28 px thumb).
	const xAt = (stop: number) => r.x + 14 + (stop / (N - 1)) * (r.width - 28);
	const y = r.y + r.height / 2;
	const at = (x: number) => ({ pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y });
	await track.dispatchEvent('pointerdown', at(xAt(TODAY)));
	for (const s of [TODAY - 2, TODAY - 6, target + 3, target]) await track.dispatchEvent('pointermove', at(xAt(s)));
	await track.dispatchEvent('pointerup', { ...at(xAt(target)), buttons: 0 });
	await expect(range(page)).toHaveValue(String(target));
}

async function setToggles(page: Page, on: string[]) {
	for (const t of P.toggles) {
		const sw = page.locator(`[data-toggle="${t.id}"]`);
		if (on.includes(t.id)) await sw.check();
		else await sw.uncheck();
	}
}

test('case 0002: set the hold rule, reload, lock in at the optimum, review, complete', async ({ page }, info) => {
	test.setTimeout(150_000);
	await toSimulator(page);
	const project = info.project.name;

	// Today's rule until the first change; the tiles show no change against it.
	await expect(range(page)).toHaveValue(String(TODAY));
	await expect(range(page)).toHaveAttribute('aria-valuetext', valueText(TODAY));
	await expect(page.locator('[data-policy-bubble]')).toHaveText(P.slider.stops[TODAY].text);
	await expect(page.locator('[data-tile]')).toHaveCount(4);
	for (const c of await page.locator('[data-tile-change]').allTextContents()) expect(c).toMatch(/^\s*\$0\s*\(0\)\s*vs today\s*$/);
	// No net before Lock in.
	await expect(page.locator('[data-policy-net]')).toHaveCount(0);
	await expect(page.locator('[data-policy-bar]')).toBeVisible();
	await layoutOk(page, info, 'simulator, before Lock in');

	// Move the slider the way each device would.
	const mid = BEST + 4;
	if (project === 'desktop-1280' || project === 'desktop-1440' || project === 'desktop-1024') await byKeyboard(page, mid);
	else if (project === 'phone-390') {
		await byTouchDrag(page, mid + 2);
		await byButtons(page, mid);
	} else await byButtons(page, mid);
	await setToggles(page, BEST_ON);
	await expect(page.locator(`[data-toggle="${BEST_ON[0]}"]`)).toBeChecked();
	// The tiles say what changed against today, and the announcement settles once.
	await expect(page.locator('[data-tile-change]').first()).toContainText('▲');
	await expect(page.locator('[data-policy-live]')).toContainText(valueText(mid));

	// The draft is the setting: it is saved, and a reload brings it back.
	await expect.poll(async () => (await storedAttempt(page))?.drafts?.[Q3.id]).toEqual({ slider: mid, toggles: expect.objectContaining(P.best.toggles) });
	await page.reload();
	await expectView(page, 'answer');
	await expect(heading(page)).toHaveText('Question 3 of 4');
	await expect(range(page)).toHaveValue(String(mid));
	await expect(page.locator(`[data-toggle="${BEST_ON[0]}"]`)).toBeChecked();

	// To the optimum, then Lock in.
	if (project === 'desktop-1280') {
		await range(page).focus();
		for (let i = 0; i < mid - BEST; i++) await page.keyboard.press('ArrowLeft');
		await expect(range(page)).toHaveValue(String(BEST));
	} else await byButtons(page, BEST);
	await layoutOk(page, info, 'simulator, at the optimum');
	await lockIn(page, 'Correct');
	await expect(page.locator('[data-announce]')).toHaveText('Correct. 12.5 of 12.5 points.');
	await expect(page.locator('[data-verdict-key]')).toContainText(valueText(BEST));
	// The reveal: no controls, the curve with the band, today and you, the net counting up.
	await expect(page.locator('[data-policy-range]')).toHaveCount(0);
	await expect(page.locator('[data-policy-curve] svg')).toHaveAttribute('aria-label', /^Net value a month across the slider/);
	await expect(page.locator('[data-policy-curve] .band')).toBeAttached();
	// The net counts up to the value screen readers get at once.
	const net = (await page.locator('[data-policy-net] .visually-hidden').textContent())!;
	expect(net).toMatch(/^\$\d+(\.\d+)?K$/);
	await expect(page.locator('[data-policy-net] .count')).toHaveText(net);
	// View as table swaps the curve for its numbers, one row a stop.
	await page.locator('[data-policy-reveal]').getByRole('button', { name: 'View as table' }).click();
	await expect(page.locator('[data-policy-reveal] table tbody tr')).toHaveCount(N);
	await layoutOk(page, info, 'simulator, locked, as a table');
	await page.locator('[data-policy-reveal]').getByRole('button', { name: 'View as table' }).click();
	await expect(page.locator('[data-policy-curve] svg')).toBeVisible();
	await layoutOk(page, info, 'simulator, locked');
	const saved = await storedAttempt(page);
	expect(saved.answers[Q3.id]).toMatchObject({ value: { slider: BEST }, credit: 1 });
	await next(page, 4);

	// The why question: break-even precision, in percent.
	await page.locator('[data-numeric-input]').fill(typed(Q4));
	await lockIn(page, 'Correct');

	// Review, the score, the rubric, completion.
	await button(page, 'Continue to review').click();
	await expectView(page, 'review');
	await page.locator('[data-summary-text]').fill('A ring of linked new accounts and thin listings drove the rise; hold from score 52 and refund loyal buyers at once.');
	await button(page, 'Show the score').click();
	await expect(page.locator('[data-your-answers] [data-answer]')).toHaveCount(4);
	await expect(page.locator('[data-your-answers]')).toContainText(valueText(BEST));
	await layoutOk(page, info, 'review, revealed');
	const items = page.locator('[data-rubric-item]');
	await expect(items).toHaveCount(data.synthesis.rubric.length);
	for (const item of await items.all()) await item.getByRole('radio', { name: /^Hit/ }).check();
	await expect(page.locator('[data-completed]')).toBeVisible();
	await expect(page.locator('[data-announce]')).toHaveText(/^Case completed\. Your score: \d+ out of 100, \w+\.$/);
	const progress = JSON.parse((await page.evaluate(() => localStorage.getItem('case-atlas:v1:progress')))!);
	const total = Math.round(progress.cases[SLUG].best.total);
	expect(progress.cases[SLUG]).toMatchObject({ status: 'completed', completions: 1 });
	expect(progress.cases[SLUG].best.answers).toBe(50);
	expect(await storedAttempt(page)).toBeNull();
	await layoutOk(page, info, 'review, completed');

	// The list shows it completed with the score; Progress counts it under POL.
	await page.goto('cases/');
	await expect(page.locator(`[data-case="${SLUG}"] [data-status="completed"]`)).toContainText(String(total));
	await page.goto('progress/');
	await expect(page.locator('[data-ready="true"]')).toBeVisible();
	await expect(page.locator('[data-sub]')).toHaveText(`1 of ${INDEX.length} cases completed`);
	await expect(page.locator('[data-groups="By case type"] [data-group="POL"]')).toContainText(`1/${INDEX.filter((c) => c.type === 'POL').length}`);
	await expect(page.locator('[data-attempts] li')).toHaveCount(1);
	await expect(page.locator('[data-attempts] li').first().getByRole('link')).toHaveAttribute('href', `/case-atlas/${CASE}#review`);
});

test('locking in today’s rule earns nothing', async ({ page }, info) => {
	test.skip(!['desktop-1280', 'phone-390', 'tablet-768'].includes(info.project.name), 'one desktop, one phone, one tablet');
	await toSimulator(page);
	// Wander off and come back: today's stop with every switch off.
	await byButtons(page, TODAY - 2);
	await setToggles(page, BEST_ON);
	await setToggles(page, []);
	await byButtons(page, TODAY);
	await lockIn(page, 'Not quite');
	await expect(page.locator('[data-verdict]')).toContainText('0 of 12.5 points');
	await expect(page.locator('[data-verdict-key]')).toContainText(valueText(BEST));
	expect((await storedAttempt(page)).answers[Q3.id]).toMatchObject({ credit: 0 });
	await layoutOk(page, info, 'simulator, locked at today');
});

test.describe('reduced motion', () => {
	test.use({ reducedMotion: 'reduce' });
	test('the reveal shows its final state at once', async ({ page }, info) => {
		test.skip(!['desktop-1280', 'phone-390'].includes(info.project.name), '1280 and 390');
		await toSimulator(page);
		await byButtons(page, BEST);
		await setToggles(page, BEST_ON);
		await button(page, 'Lock in').click();
		// Read once, no polling: the net is final and nothing is animating.
		const best = await page.locator('[data-policy-reveal] .vs').evaluate((el) => el.textContent!.match(/best (\S+)/)![1]);
		expect(await page.locator('[data-policy-net] .count').textContent()).toBe(best);
		// No draw-in: anything still running on the line is the global 0.01 ms reduced-motion step.
		const longest = await page.locator('[data-policy-curve] path.line').first().evaluate((el) => Math.max(0, ...el.getAnimations().map((a) => Number(a.effect?.getComputedTiming().duration ?? 0))));
		expect(longest).toBeLessThan(1);
	});
});

for (const theme of THEMES) {
	test(`the simulator passes axe before and after Lock in (${theme})`, async ({ page }, info) => {
		test.skip(!['desktop-1280', 'phone-390'].includes(info.project.name), 'axe runs at 1280 and 390');
		test.setTimeout(90_000);
		await useTheme(page, theme);
		const scan = async (state: string) => {
			await settle(page);
			const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
			const found = violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}\n    ${n.failureSummary?.replace(/\n/g, '\n    ')}`));
			expect.soft(found, `axe violations on ${state} (${theme})`).toEqual([]);
		};
		await toSimulator(page);
		await scan('simulator, today');
		await byButtons(page, BEST - 2);
		await setToggles(page, BEST_ON);
		await scan('simulator, changed');
		await button(page, 'Lock in').click();
		await expect(page.locator('[data-verdict]')).toBeVisible();
		await scan('simulator, locked');
	});
}
