import { readPrefs, writePrefs, type Theme } from './prefs.ts';

// The first theme is set before paint by the inline script in src/app.html (same rules as
// here). This module takes over after hydration: the toggle, and following the OS while
// the user hasn't chosen.

class ThemeState {
	current = $state<Theme | null>(null);

	/** Call once in the root layout's onMount. Returns a cleanup function. */
	init(): () => void {
		this.current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
		const media = matchMedia('(prefers-color-scheme: dark)');
		const follow = (e: MediaQueryListEvent) => {
			if (!readPrefs().theme) this.#apply(e.matches ? 'dark' : 'light');
		};
		media.addEventListener('change', follow);
		return () => media.removeEventListener('change', follow);
	}

	/** Switch theme; the new one grows as a circle from `from` (the toggle button). */
	toggle(from?: HTMLElement): void {
		const next: Theme = this.current === 'dark' ? 'light' : 'dark';
		const commit = () => {
			this.#apply(next);
			writePrefs({ theme: next });
		};
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (reduced || !document.startViewTransition || !from) return commit();

		const box = from.getBoundingClientRect();
		const x = box.left + box.width / 2;
		const y = box.top + box.height / 2;
		const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
		const transition = document.startViewTransition(commit);
		transition.ready
			.then(() =>
				document.documentElement.animate(
					{ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
					{
						duration: 480,
						easing: 'cubic-bezier(.22, .61, .36, 1)',
						pseudoElement: '::view-transition-new(root)'
					}
				)
			)
			.catch(() => {
				// Skipped transitions still commit the change.
			});
	}

	#apply(theme: Theme) {
		document.documentElement.dataset.theme = theme;
		this.current = theme;
	}
}

export const theme = new ThemeState();
