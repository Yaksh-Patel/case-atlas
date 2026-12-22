// Helpers for the case workspace specs (chunk 5). The shared ones (layoutFaults, isTouch,
// useTheme) stay in helpers.ts.
import { readFileSync } from 'node:fs';
import { expect, type Page, type TestInfo } from '@playwright/test';

export const CASE = 'cases/checkout-conversion-drop/';
export const ATTEMPT_KEY = 'case-atlas:v1:attempt:checkout-conversion-drop';
/** Case 0001's current version, from the built JSON (bumped whenever its figures change). */
export const CASE_VERSION: number = JSON.parse(readFileSync(new URL('../generated/cases/checkout-conversion-drop.json', import.meta.url), 'utf8')).version;
/** Case 0001's cuts, in the order the specs open them. */
export const CUTS = ['platform', 'funnel', 'gateway', 'buyers', 'tiers', 'supply', 'demand'] as const;
export const CUT_TITLES: Record<string, string> = {
	platform: 'Sessions and conversion by platform',
	funnel: 'Checkout funnel by step and platform',
	gateway: 'Payment gateway logs by app build'
};

/** The stack layout (< 1024): dock, action bar, one step at a time. */
export const isStack = (info: TestInfo) => ['tablet-768', 'phone-390', 'phone-360', 'phone-landscape'].includes(info.project.name);

export const workspace = (page: Page) => page.locator('[data-ws]');
export const meter = (page: Page) => page.locator('[data-budget-meter]:visible');

export async function expectView(page: Page, step: string) {
	await expect(workspace(page)).toHaveAttribute('data-view', step);
	await expect(page).toHaveURL(new RegExp(`#${step}$`));
}

export async function start(page: Page) {
	// Buttons in the prerendered HTML do nothing until the page has hydrated and read storage.
	await expect(workspace(page)).toHaveAttribute('data-ready', 'true');
	await page.getByRole('button', { name: 'Start investigating' }).click();
	await expectView(page, 'investigate');
}

/** ≥ 1024: shows the Notes card's field, which starts folded on a first visit. */
export async function unfoldNotes(page: Page) {
	const fold = page.locator('.notes-fold');
	if ((await fold.getAttribute('aria-expanded')) === 'false') await fold.click();
	await expect(page.locator('#notes-card')).toBeVisible();
}

/** Opens a cut with the two presses, and checks focus lands on its new card's heading. */
export async function openCut(page: Page, id: string, leftBefore: number) {
	const button = page.locator(`[data-cut-card="${id}"] button`);
	await expect(button).toHaveText(/Open · 1/);
	await button.click();
	await expect(button).toHaveText(`Spend 1 of ${leftBefore} left?`);
	await button.click();
	await expect(page.locator(`[data-cut-card="${id}"]`)).toHaveCount(0);
	await expect(page.locator(`#cut-${id}-h`)).toBeFocused();
	const left = leftBefore - 1;
	await expect(meter(page)).toContainText(left ? `${left} token${left === 1 ? '' : 's'} left` : 'No tokens left');
}

/**
 * Stack layout: with the page scrolled to the end, nothing in the content runs under the action
 * bar or the dock (DESIGN.md §9, check 3), and both bars sit inside the viewport.
 */
export async function dockFaults(page: Page): Promise<string[]> {
	// Opened slice cards unfold (height grows) and their rows stagger in; measure the settled page,
	// or the scroll lands short of the end and the last card reads as "under the bars".
	await page.evaluate(() =>
		Promise.race([
			Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
			new Promise((r) => setTimeout(r, 2000))
		])
	);
	await page.evaluate(() => scrollTo(0, document.scrollingElement!.scrollHeight));
	await page.waitForTimeout(50);
	return page.evaluate(() => {
		const faults: string[] = [];
		const shown = (el: Element) => {
			const r = el.getBoundingClientRect();
			const cs = getComputedStyle(el);
			return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
		};
		const bars = [...document.querySelectorAll('[data-action-bar], [data-dock]')].filter(shown);
		if (!bars.length) return ['no dock or action bar shown'];
		for (const b of bars) {
			const r = b.getBoundingClientRect();
			if (r.bottom > innerHeight + 0.5 || r.left < -0.5 || r.right > innerWidth + 0.5)
				faults.push(`${b.getAttribute('data-dock') !== null ? 'dock' : 'action bar'} leaves the viewport`);
		}
		const top = Math.min(...bars.map((b) => b.getBoundingClientRect().top));
		const leaves = [...document.querySelectorAll('#main *')].filter(
			(el) => shown(el) && (el.children.length === 0 || el.matches('button, a, h2, h3, p')) && !el.closest('[aria-hidden="true"]')
		);
		// The part of a box its scrolling or clipping ancestors let show: rows further down a table
		// that scrolls inside its card, or a chart's visually hidden table, aren't on screen at all.
		const seen = (el: Element) => {
			let { top: t, bottom: b } = el.getBoundingClientRect();
			for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
				if (getComputedStyle(a).overflowY === 'visible') continue;
				const ar = a.getBoundingClientRect();
				t = Math.max(t, ar.top);
				b = Math.min(b, ar.bottom);
			}
			return { top: t, bottom: b };
		};
		for (const el of leaves) {
			const r = seen(el);
			if (r.bottom <= r.top) continue;
			if (r.bottom > top + 0.5 && r.top < innerHeight)
				faults.push(`under the bars: <${el.tagName.toLowerCase()}> "${(el.textContent ?? '').trim().slice(0, 40)}" bottom ${Math.round(r.bottom)} > ${Math.round(top)}`);
		}
		return faults;
	});
}
