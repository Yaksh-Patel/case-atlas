<script lang="ts">
	// The site header (not the workspace bar). Cases · Drills · Progress · About and the theme toggle; under
	// 600 px the links move into a menu sheet opened from the menu button (DESIGN.md §4).
	import { resolve } from '$app/paths';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { ms } from '#lib/motion.ts';
	import { fly } from 'svelte/transition';
	import BrandMark from './BrandMark.svelte';
	import ThemeToggle from './ThemeToggle.svelte';

	const links = [
		{ route: '/cases', href: `${resolve('/cases')}/`, label: 'Cases' },
		{ route: '/drills', href: `${resolve('/drills')}/`, label: 'Drills' },
		{ route: '/progress', href: `${resolve('/progress')}/`, label: 'Progress' },
		{ route: '/about', href: `${resolve('/about')}/`, label: 'About' }
	];

	let stuck = $state(false);
	let open = $state(false);
	let menuButton: HTMLButtonElement | undefined = $state();
	let sheet: HTMLElement | undefined = $state();

	// Compare route ids: resolve() gives relative hrefs while prerendering.
	const isActive = (route: string) => page.route.id?.startsWith(route) ?? false;

	afterNavigate(() => (open = false));

	function toggleMenu() {
		open = !open;
		if (open) queueMicrotask(() => sheet?.querySelector('a')?.focus());
	}
	function close(returnFocus = true) {
		if (!open) return;
		open = false;
		if (returnFocus) menuButton?.focus();
	}
	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape' && open) {
			e.preventDefault();
			close();
		}
	}
</script>

<svelte:window onscroll={() => (stuck = scrollY > 4)} onkeydown={onKey} />

<header class="site-header" class:stuck>
	<div class="inner">
		<a href={resolve('/')} class="brand" aria-label="Case Atlas home">
			<span class="mark"><BrandMark /></span>
			<span class="name"><span class="case">Case</span> Atlas</span>
		</a>

		<nav class="wide-nav" aria-label="Primary">
			<ul>
				{#each links as link (link.href)}
					{@const active = isActive(link.route)}
					<li>
						<a href={link.href} class:active aria-current={active ? 'page' : undefined}>{link.label}</a>
					</li>
				{/each}
			</ul>
		</nav>

		<div class="controls">
			<ThemeToggle />
			<button
				bind:this={menuButton}
				class="menu-btn"
				type="button"
				aria-expanded={open}
				aria-controls="site-menu"
				aria-label={open ? 'Close menu' : 'Open menu'}
				onclick={toggleMenu}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					{#if open}
						<path d="M6 6l12 12M18 6 6 18" />
					{:else}
						<path d="M4 7h16M4 12h16M4 17h16" />
					{/if}
				</svg>
			</button>
		</div>
	</div>
</header>

{#if open}
	<button class="scrim" type="button" tabindex="-1" aria-label="Close menu" onclick={() => close(false)}></button>
	<nav
		id="site-menu"
		class="sheet"
		aria-label="Primary"
		bind:this={sheet}
		transition:fly={{ y: -8, duration: ms(200) }}
	>
		<ul>
			{#each links as link (link.href)}
				{@const active = isActive(link.route)}
				<li>
					<a href={link.href} class:active aria-current={active ? 'page' : undefined}>{link.label}</a>
				</li>
			{/each}
		</ul>
	</nav>
{/if}

<style>
	.site-header {
		position: sticky;
		top: 0;
		z-index: 60;
		background: var(--header-bg);
		backdrop-filter: saturate(150%) blur(12px);
		border-bottom: 1px solid transparent;
		padding-top: env(safe-area-inset-top);
		transition: border-color 0.25s var(--ease);
	}
	.site-header.stuck {
		border-bottom-color: var(--border-soft);
	}

	.inner {
		max-width: var(--wide);
		height: var(--header-h);
		margin: 0 auto;
		padding: 0 max(var(--gutter), env(safe-area-inset-right)) 0 max(var(--gutter), env(safe-area-inset-left));
		display: flex;
		align-items: center;
		gap: 28px;
	}

	.brand {
		display: inline-flex;
		align-items: center;
		gap: 11px;
		min-height: var(--tap);
		color: var(--text);
	}
	.brand:hover {
		color: var(--text);
	}

	/* Tile carries the colour; the glyph inherits currentColor (as on the personal site). */
	.mark {
		width: 34px;
		height: 34px;
		display: grid;
		place-items: center;
		border-radius: var(--radius);
		background: var(--mark-bg);
		color: var(--mark-fg);
		border: 1px solid var(--mark-border);
		flex-shrink: 0;
		transition:
			background 0.22s var(--ease),
			color 0.22s var(--ease),
			border-color 0.22s var(--ease),
			transform 0.22s var(--ease);
	}
	.mark :global(svg) {
		width: 24px;
		height: 24px;
	}
	.brand:hover .mark {
		background: var(--mark-hov-bg);
		color: var(--mark-hov-fg);
		border-color: var(--mark-hov-bg);
		transform: rotate(-4deg) scale(1.04);
	}

	.name {
		font-family: var(--font-mono);
		font-weight: 500;
		font-size: 1.05rem;
		letter-spacing: -0.01em;
	}
	.case {
		color: var(--accent);
	}

	.wide-nav {
		margin-left: auto;
	}
	ul {
		display: flex;
		gap: 4px;
		list-style: none;
	}
	.wide-nav a {
		position: relative;
		display: flex;
		align-items: center;
		min-height: 36px;
		padding: 0 13px;
		font-size: var(--fs-14);
		font-weight: 500;
		color: var(--text-muted);
		border-radius: var(--radius-sm);
		transition:
			color 0.18s var(--ease),
			background 0.18s var(--ease);
	}
	.wide-nav a:hover {
		color: var(--text);
		background: var(--bg-alt);
	}
	.wide-nav a::after {
		content: '';
		position: absolute;
		left: 13px;
		right: 13px;
		bottom: 1px;
		height: 2px;
		border-radius: 2px;
		background: var(--accent);
		transform: scaleX(0);
		transition: transform 0.3s var(--ease);
	}
	.wide-nav a.active {
		color: var(--text);
	}
	.wide-nav a.active::after {
		transform: scaleX(1);
	}

	.controls {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.menu-btn {
		display: none;
		width: var(--tap);
		height: var(--tap);
		place-items: center;
		background: transparent;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		color: var(--text);
		cursor: pointer;
	}
	.menu-btn svg {
		width: 20px;
		height: 20px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
	}

	@media (max-width: 1023px) {
		.wide-nav a {
			min-height: var(--tap);
		}
	}
	@media (max-width: 599px) {
		.inner {
			gap: 12px;
		}
		.wide-nav {
			display: none;
		}
		.controls {
			margin-left: auto;
		}
		.menu-btn {
			display: grid;
		}
	}

	.scrim {
		position: fixed;
		inset: 0;
		z-index: 58;
		border: 0;
		background: rgba(0, 0, 0, 0.28);
	}
	.sheet {
		position: fixed;
		top: calc(var(--header-h) + env(safe-area-inset-top));
		left: 0;
		right: 0;
		z-index: 59;
		padding: var(--sp-2) max(var(--gutter), env(safe-area-inset-right)) var(--sp-4)
			max(var(--gutter), env(safe-area-inset-left));
		background: var(--surface);
		border-bottom: 1px solid var(--border);
		box-shadow: 0 16px 30px -16px var(--shadow);
		border-radius: 0 0 var(--radius-lg) var(--radius-lg);
	}
	.sheet ul {
		flex-direction: column;
		gap: 2px;
	}
	.sheet a {
		display: flex;
		align-items: center;
		min-height: 48px;
		padding: 0 var(--sp-3);
		border-radius: var(--radius-sm);
		font-family: var(--font-display);
		font-size: var(--fs-20);
		font-weight: 500;
		color: var(--text);
	}
	.sheet a.active {
		color: var(--accent);
		background: var(--accent-soft);
	}
</style>
