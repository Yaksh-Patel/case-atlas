<script lang="ts">
	// Phones and tablets, Answer step (DESIGN.md §3 stack → Answer tab): the opened cuts in a bottom
	// sheet, one per tab, so the data can be checked without leaving the question. The panels sit
	// side by side in a scroll-snap strip: a sideways swipe moves between them (native scrolling,
	// so it never fights the page) and the tabs follow; a tab tap scrolls to its panel.
	import { tick } from 'svelte';
	import type { CaseJson } from '#lib/cases/data.ts';
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import SliceCard from '#lib/components/views/SliceCard.svelte';
	import type { Periods } from '#lib/components/views/tables.ts';

	type Cut = CaseJson['cuts'][number];

	let {
		open = $bindable(false),
		cuts,
		periods,
		trigger = null
	}: { open?: boolean; cuts: Cut[]; periods: Periods; trigger?: HTMLElement | null } = $props();

	const uid = $props.id();
	let at = $state(0);
	let strip: HTMLDivElement | undefined = $state();

	async function pick(i: number, focus = false) {
		at = i;
		await tick();
		strip?.children[i]?.scrollIntoView({ block: 'nearest', inline: 'start', behavior: 'instant' as ScrollBehavior });
		if (focus) document.getElementById(`${uid}-tab-${i}`)?.focus();
	}

	function onscroll() {
		if (!strip) return;
		const i = Math.round(strip.scrollLeft / Math.max(1, strip.clientWidth));
		if (i !== at && i >= 0 && i < cuts.length) at = i;
	}

	function onkey(e: KeyboardEvent) {
		const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
		if (!d) return;
		e.preventDefault();
		pick((at + d + cuts.length) % cuts.length, true);
	}
</script>

<BottomSheet bind:open id="evidence" title="Evidence ({cuts.length})" {trigger}>
	{#if cuts.length > 1}
		<div class="tabs" role="tablist" aria-label="Opened cuts">
			{#each cuts as cut, i (cut.id)}
				<button
					type="button"
					role="tab"
					id="{uid}-tab-{i}"
					aria-selected={i === at}
					aria-controls="{uid}-panel-{i}"
					tabindex={i === at ? 0 : -1}
					onclick={() => pick(i)}
					onkeydown={onkey}
				>
					<span class="n">{i + 1}</span>
					<span class="t">{cut.title}</span>
				</button>
			{/each}
		</div>
	{/if}
	<div class="strip" bind:this={strip} {onscroll} data-evidence-strip>
		{#each cuts as cut, i (cut.id)}
			<div
				class="panel"
				id="{uid}-panel-{i}"
				role={cuts.length > 1 ? 'tabpanel' : undefined}
				aria-labelledby={cuts.length > 1 ? `${uid}-tab-${i}` : undefined}
				inert={i !== at}
			>
				<SliceCard {cut} order={i + 1} {periods} mode="open" level={3} idPrefix="sheet-" />
			</div>
		{/each}
	</div>
</BottomSheet>

<style>
	.tabs {
		display: flex;
		gap: var(--sp-1);
		margin: calc(-1 * var(--sp-2)) 0 var(--sp-3);
		overflow-x: auto;
		scrollbar-width: none;
	}
	.tabs button {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		max-width: 220px;
		min-height: 44px;
		padding: 0 var(--sp-3);
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text-muted);
		font-size: var(--fs-13);
		text-align: left;
		cursor: pointer;
	}
	.tabs button[aria-selected='true'] {
		border-color: var(--accent);
		background: var(--accent-soft);
		color: var(--text);
	}
	.n {
		font-family: var(--font-mono);
		font-weight: 600;
		color: var(--accent);
	}
	.t {
		line-height: 1.25;
		overflow-wrap: anywhere;
	}
	.strip {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: 100%;
		gap: 0;
		overflow-x: auto;
		overscroll-behavior-x: contain;
		scroll-snap-type: x mandatory;
		scrollbar-width: none;
	}
	.strip::-webkit-scrollbar,
	.tabs::-webkit-scrollbar {
		display: none;
	}
	.panel {
		/* Positioned, so each panel's visually hidden text stays inside the strip's scroll rather
		   than widening the sheet. */
		position: relative;
		min-width: 0;
		scroll-snap-align: start;
		scroll-snap-stop: always;
		padding: 0 1px;
	}
</style>
