<script lang="ts">
	import { theme } from '#lib/theme.svelte.ts';

	let button: HTMLButtonElement;
	// Unknown during prerender; the icons switch by CSS from data-theme, so nothing flashes.
	const label = $derived(
		theme.current === null
			? 'Toggle colour theme'
			: theme.current === 'dark'
				? 'Switch to light theme'
				: 'Switch to dark theme'
	);
</script>

<button
	bind:this={button}
	class="toggle"
	type="button"
	aria-label={label}
	title={label}
	onclick={() => theme.toggle(button)}
>
	<svg class="sun" viewBox="0 0 24 24" aria-hidden="true">
		<circle cx="12" cy="12" r="4" />
		<path
			d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"
		/>
	</svg>
	<svg class="moon" viewBox="0 0 24 24" aria-hidden="true">
		<path d="M21 12.8A8.5 8.5 0 1111.2 3a6.6 6.6 0 009.8 9.8z" />
	</svg>
</button>

<style>
	.toggle {
		position: relative;
		width: 34px;
		height: 34px;
		display: grid;
		place-items: center;
		background: transparent;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		color: var(--text-muted);
		cursor: pointer;
		overflow: hidden;
		transition:
			border-color 0.18s var(--ease),
			color 0.18s var(--ease);
	}
	@media (max-width: 1023px) {
		.toggle {
			width: var(--tap);
			height: var(--tap);
		}
	}
	.toggle:hover {
		border-color: var(--accent);
		color: var(--accent);
	}
	svg {
		grid-area: 1 / 1;
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.7;
		stroke-linecap: round;
		transition:
			transform 0.45s var(--ease),
			opacity 0.3s var(--ease);
	}
	/* Show the theme you'd switch to: moon in light, sun in dark. */
	.sun {
		opacity: 0;
		transform: rotate(-90deg) scale(0.5);
	}
	:global([data-theme='dark']) .sun {
		opacity: 1;
		transform: none;
	}
	:global([data-theme='dark']) .moon {
		opacity: 0;
		transform: rotate(90deg) scale(0.5);
	}
</style>
