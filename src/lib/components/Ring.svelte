<script lang="ts">
	// A progress ring (ported from SQL Atlas): `value` of `total`, drawn in `color`. The arc draws
	// from empty whenever `value` changes (the pages pass 0 until they have read storage). With
	// nothing in it the track is dashed and `empty` says how to start it (DESIGN.md §7).
	// `children` replaces the centre's percentage.
	import type { Snippet } from 'svelte';

	let {
		value,
		total,
		color = 'var(--accent)',
		size = 92,
		label,
		empty,
		children
	}: {
		value: number;
		total: number;
		color?: string;
		size?: number;
		/** For screen readers: "Cases completed" → "Cases completed: 7 of 15". */
		label: string;
		/** Shown under an empty ring ("Finish a case to start the ring"). */
		empty?: string;
		children?: Snippet;
	} = $props();

	const R = 40;
	const C = 2 * Math.PI * R;
	const frac = $derived(total ? Math.min(1, Math.max(0, value / total)) : 0);
	const dashed = $derived(value <= 0);
	// Rounded down, so "100 %" means every case.
	const pct = $derived(Math.floor(frac * 100));
</script>

<figure class="ring" class:dashed style:--size="{size}px" style:--c={color} data-ring>
	<div class="dial">
		<svg viewBox="0 0 100 100" role="img" aria-label="{label}: {value} of {total}">
			<circle class="track" cx="50" cy="50" r={R} />
			<circle class="arc" cx="50" cy="50" r={R} stroke-dasharray={C} stroke-dashoffset={C * (1 - frac)} />
		</svg>
		<span class="mid" aria-hidden="true"
			>{#if children}{@render children()}{:else}<span><b>{pct}</b><span class="unit">%</span></span>{/if}</span
		>
	</div>
	{#if dashed && empty}<figcaption>{empty}</figcaption>{/if}
</figure>

<style>
	.ring {
		display: grid;
		justify-items: center;
		gap: var(--sp-2);
		margin: 0;
	}
	svg {
		display: block;
		width: 100%;
		height: 100%;
		transform: rotate(-90deg);
	}
	circle {
		fill: none;
		stroke-width: 8;
	}
	.track {
		stroke: var(--bg-alt);
	}
	/* Nothing in it yet: dashes march into place once, in a stronger grey than the track. */
	.dashed .track {
		stroke: var(--series-before);
		stroke-width: 3;
		stroke-dasharray: 6.1 4.37;
		animation: dash-in 0.9s var(--ease) both;
	}
	.dashed .arc {
		visibility: hidden;
	}
	@keyframes dash-in {
		from {
			opacity: 0;
			stroke-dashoffset: 31;
		}
	}
	.arc {
		stroke: var(--c);
		stroke-linecap: round;
		transition: stroke-dashoffset 0.9s var(--ease);
	}
	.dial {
		position: relative;
		width: var(--size);
		height: var(--size);
	}
	.mid {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		font-family: var(--font-display);
		color: var(--text-muted);
		line-height: 1;
	}
	.mid b {
		font-size: calc(var(--size) * 0.24);
		font-weight: 600;
		color: var(--text);
		font-variant-numeric: tabular-nums;
	}
	.unit {
		font-size: calc(var(--size) * 0.13);
	}
	figcaption {
		max-width: 16ch;
		font-size: var(--fs-13);
		line-height: 1.35;
		text-align: center;
		color: var(--text-muted);
	}
</style>
