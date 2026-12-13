<script lang="ts">
	// An unopened data cut (DESIGN.md §4 → CutCard; PRODUCT.md → Investigate). Title, what it
	// breaks down and its chart type; never how useful it is. Opening takes two presses: "Open ·
	// 1 ●", then "Spend 1 of 3 left?", which lapses after 4 s. The button stays the same element
	// through both, so focus never moves while confirming or when the confirm lapses.
	import { onDestroy } from 'svelte';
	import type { CaseJson } from '#lib/cases/data.ts';
	import ViewIcon from './ViewIcon.svelte';

	const CONFIRM_MS = 4000;
	const VIEW_NAME: Record<string, string> = { table: 'Table', funnel: 'Funnel', bars: 'Bars', tiles: 'Tiles', trend: 'Trend' };

	interface Props {
		cut: CaseJson['cuts'][number];
		/** Tokens left. */
		left: number;
		committed?: boolean;
		onopen: (id: string) => void;
	}
	let { cut, left, committed = false, onopen }: Props = $props();

	let confirming = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	function press() {
		if (confirming) {
			clearTimeout(timer);
			confirming = false;
			onopen(cut.id);
			return;
		}
		confirming = true;
		timer = setTimeout(() => (confirming = false), CONFIRM_MS);
	}
	onDestroy(() => clearTimeout(timer));

	const unavailable = $derived(committed || left === 0);
</script>

<article class="cut-card" class:dim={unavailable} class:confirming data-cut-card={cut.id}>
	<h3 id="card-{cut.id}-t">{cut.title}</h3>
	<p class="breaks">{cut.breaksDown}</p>
	<div class="foot">
		<span class="view"><ViewIcon view={cut.view} />{VIEW_NAME[cut.view] ?? cut.view}</span>
		{#if committed}
			<span class="state">Not opened</span>
		{:else if left === 0}
			<span class="state">No tokens left</span>
		{:else}
			<button type="button" class="open" aria-describedby="card-{cut.id}-t" onclick={press}>
				{#if confirming}
					Spend 1 of {left} left?
				{:else}
					Open · 1 <span class="pip" aria-hidden="true"></span><span class="visually-hidden" data-clip-ok>token</span>
				{/if}
			</button>
		{/if}
	</div>
</article>

<style>
	/* The foot sits at the bottom, so buttons line up across a 2-up row. */
	.cut-card {
		display: grid;
		grid-template-rows: auto 1fr auto;
		align-content: start;
		gap: var(--sp-1);
		padding: var(--sp-3) var(--sp-4);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--card-depth);
		transition:
			opacity var(--dur-entry) var(--ease),
			border-color var(--dur-feedback) var(--ease);
	}
	.cut-card.confirming {
		border-color: var(--accent);
	}
	/* Dimmed by colour, not opacity, so the text keeps its contrast (it stays readable). */
	.cut-card.dim {
		background: var(--surface-2);
		border-style: dashed;
		box-shadow: none;
	}
	.dim h3 {
		color: var(--text-muted);
	}
	h3 {
		font-size: var(--fs-16);
		font-weight: 500;
		line-height: 1.3;
		letter-spacing: -0.01em;
	}
	.breaks {
		font-size: var(--fs-14);
		line-height: 1.5;
		color: var(--text-muted);
	}
	.foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: var(--sp-2) var(--sp-3);
		margin-top: var(--sp-2);
	}
	.view {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.state {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.open {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		min-height: 32px;
		padding: 0 14px;
		border: 1px solid var(--accent);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--accent);
		font-size: var(--fs-14);
		font-weight: 500;
		cursor: pointer;
		transition:
			background var(--dur-feedback) var(--ease),
			color var(--dur-feedback) var(--ease);
	}
	.open:hover {
		background: var(--accent-soft);
	}
	.confirming .open {
		background: var(--accent);
		color: var(--on-accent);
	}
	.pip {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: currentColor;
	}
	/* Touch layouts: the button is full width and 48 px (DESIGN.md §4 → CutCard, phone). */
	@media (max-width: 1023px) {
		.foot {
			display: grid;
			justify-content: stretch;
			gap: var(--sp-2);
		}
		.open {
			width: 100%;
			min-height: 48px;
		}
	}
</style>
