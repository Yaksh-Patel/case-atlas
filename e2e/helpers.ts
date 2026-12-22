import type { Page, TestInfo } from '@playwright/test';

/** Every prerendered page (chunk 3). Later chunks add workspace steps. */
export const PAGES = ['', 'cases/', 'cases/checkout-conversion-drop/', 'cases/refund-claim-hold-rule/', 'drills/', 'progress/', 'about/'] as const;

/** Projects that emulate a touch device (DESIGN.md §9). */
export const isTouch = (info: TestInfo) => ['tablet-768', 'phone-390', 'phone-360', 'phone-landscape'].includes(info.project.name);
export const isPhone = (info: TestInfo) => info.project.name.startsWith('phone-') && info.project.name !== 'phone-landscape';

export const THEMES = ['light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** Pins the theme before any page script runs (the no-flash script reads the same key). */
export async function useTheme(page: Page, theme: Theme) {
	await page.addInitScript((t) => {
		const key = 'case-atlas:v1:prefs';
		let prefs: Record<string, unknown> = {};
		try {
			prefs = JSON.parse(localStorage.getItem(key) ?? '{}') ?? {};
		} catch {
			/* a broken value is replaced */
		}
		localStorage.setItem(key, JSON.stringify({ ...prefs, theme: t }));
	}, theme);
}

/** Layout faults on the page as it is now (DESIGN.md §9, checks 1–3). Empty when all is well. */
export async function layoutFaults(page: Page, touch: boolean): Promise<string[]> {
	return page.evaluate((touch) => {
		const faults: string[] = [];
		const root = document.scrollingElement!;
		if (root.scrollWidth > root.clientWidth)
			faults.push(`page scrolls sideways: scrollWidth ${root.scrollWidth} > clientWidth ${root.clientWidth}`);

		const describe = (el: Element) => {
			const label = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
			return `<${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).join('.')}` : ''}> "${label}"`;
		};
		const visible = (el: Element) => {
			const r = el.getBoundingClientRect();
			if (r.width === 0 || r.height === 0) return false;
			const cs = getComputedStyle(el);
			if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false;
			// Off-screen (the skip link before it is focused).
			return r.bottom > 0 - scrollY && r.right > 0 && r.left < innerWidth && r.top + scrollY > -1;
		};

		if (touch) {
			// 2. Touch targets: the hit box is ≥ 44 × 44. Links inside running text are exempt
			// (WCAG 2.5.8's inline exception), as is anything marked data-tap-exempt.
			const targets = document.querySelectorAll('a[href], button, input, select, textarea, [role="button"], [data-handle]');
			for (const el of targets) {
				if (!visible(el) || el.closest('.prose, [data-tap-exempt]')) continue;
				if (el.closest('[aria-hidden="true"]')) continue;
				const r = el.getBoundingClientRect();
				if (r.width < 43.5 || r.height < 43.5) faults.push(`small target ${Math.round(r.width)}×${Math.round(r.height)}: ${describe(el)}`);
			}
		}

		// 3. Text clipped by a box that hides overflow (the workspace bar title is allowed).
		for (const el of document.querySelectorAll('body *')) {
			if (!visible(el) || el.closest('[data-clip-ok]')) continue;
			// Visually hidden text (screen-reader copies, SvelteKit's route announcer) is a 1 px box
			// on purpose.
			const box = el.getBoundingClientRect();
			if (box.width <= 1 || box.height <= 1) continue;
			const cs = getComputedStyle(el);
			if (!['hidden', 'clip'].includes(cs.overflowX) && !['hidden', 'clip'].includes(cs.overflowY)) continue;
			if (!el.textContent?.trim()) continue;
			if (el.scrollWidth > el.clientWidth + 1 && ['hidden', 'clip'].includes(cs.overflowX))
				faults.push(`text clipped sideways: ${describe(el)}`);
		}
		return faults;
	}, touch);
}

/**
 * Waits for running animations and transitions to finish (at most 2 s). Call before axe: on a slow
 * runner it can read a colour halfway through a fade (CI caught the dock's current label at 2.95:1).
 */
export async function settle(page: Page) {
	await page.evaluate(() =>
		Promise.race([
			Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
			new Promise((r) => setTimeout(r, 2000))
		])
	);
}
