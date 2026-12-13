<script lang="ts">
	// An opened cut (DESIGN.md §4, SliceCard): header (order, title, chart-type icon, tags), the
	// view for its data, the caption. Review adds the takeaway and the role chip; in 'open' mode
	// nothing hints at how useful the cut is. Collapsible cards are accordion items whose header
	// is a 48 px toggle. Layout follows the card's own width (container queries), since the same
	// card sits in panes of different widths.
	//
	// Contract with the workspace (chunk 5b): the root is #cut-<id>; the title heading is
	// #cut-<id>-h with tabindex -1, where focus goes after a cut opens.
	import { slide } from 'svelte/transition';
	import type { CaseJson } from '#lib/cases/data.ts';
	import { ms } from '#lib/motion.ts';
	import DataTable from './DataTable.svelte';
	import DistributionBars from './DistributionBars.svelte';
	import Funnel from './Funnel.svelte';
	import StatTiles from './StatTiles.svelte';
	import { PERIODS, type Periods } from './tables.ts';
	import TrendChart from './TrendChart.svelte';
	import ViewIcon from './ViewIcon.svelte';

	type Cut = CaseJson['cuts'][number];

	let {
		cut,
		order,
		mode = 'open',
		notOpened = false,
		collapsible = false,
		expanded = $bindable(true),
		animate = false,
		level = 3,
		periods = PERIODS,
		idPrefix = ''
	}: {
		cut: Cut;
		/** 1-based order in which the cut was opened, shown before the title ("1 · title"). */
		order?: number;
		/** open: investigating. review: adds takeaway and role. exhibit: a compact header. */
		mode?: 'open' | 'review' | 'exhibit';
		/** Tags the card "Not opened by you" (exhibits and Review). */
		notOpened?: boolean;
		/** An accordion item (phones): the header is a 48 px toggle. */
		collapsible?: boolean;
		expanded?: boolean;
		/** Play the reveal on mount: the card unfolds, then rows stagger in or bars grow. */
		animate?: boolean;
		/** Heading level of the title (the card sits under a pane's h2 by default). */
		level?: 2 | 3 | 4;
		/** What the two periods are called ("Last week" / "This week"); cut data doesn't say. */
		periods?: Periods;
		/** Prefix for the card's ids, when one cut appears twice on a page (the gallery). */
		idPrefix?: string;
	} = $props();

	const ROLE = {
		decisive: { label: 'Decisive', glyph: '●' },
		partial: { label: 'Partial', glyph: '◐' },
		'rule-out': { label: 'Rule-out', glyph: '○' }
	} as const;

	const rootId = $derived(`${idPrefix}cut-${cut.id}`);
	const headId = $derived(`${rootId}-h`);
	const bodyId = $derived(`${rootId}-body`);
	const role = $derived(cut.role ? ROLE[cut.role as keyof typeof ROLE] : undefined);
	const d = $derived(cut.data);
	/** The views start their rows / bars while the card is still unfolding (data readable by ~400 ms). */
	const VIEW_DELAY = 160;
	const viewDelay = $derived(animate ? VIEW_DELAY : 0);

	// The unfold clips its content only while it runs (the clip would cut focus rings after).
	let unfolded = $state(false);
	let bodyEl: HTMLDivElement | undefined = $state();
	function onanimationend(e: AnimationEvent) {
		if (e.target === e.currentTarget) unfolded = true;
	}
	// A prerendered card can finish its unfold before hydration attaches the handler (a long page
	// such as the gallery), and would then stay clipped: after mount, no running unfold = unfolded.
	$effect(() => {
		if (bodyEl && animate && !unfolded && !bodyEl.getAnimations().some((a) => a.playState === 'running' || a.playState === 'paused')) unfolded = true;
	});
</script>

{#snippet headInner()}
	<ViewIcon view={cut.view} />
	<span class="title">
		{#if order}<span class="n">{order}</span><span class="sep" aria-hidden="true">·</span>{/if}{cut.title}
	</span>
	{#if notOpened || (mode === 'review' && role)}
		<span class="tags">
			{#if notOpened}<span class="tag tag--not">Not opened by you</span>{/if}
			{#if mode === 'review' && role}
				<span class="tag tag--role tag--{cut.role}"
					><span class="visually-hidden" data-clip-ok>Role: </span><span aria-hidden="true">{role.glyph}</span>
					{role.label}</span
				>
			{/if}
		</span>
	{/if}
{/snippet}

<section id={rootId} class="slice slice--{mode}" class:animate class:collapsible aria-labelledby={headId}>
	{#if collapsible}
		<svelte:element this={`h${level}`} id={headId} tabindex="-1" class="head head--toggle">
			<button
				type="button"
				class="toggle"
				aria-expanded={expanded}
				aria-controls={expanded ? bodyId : undefined}
				onclick={() => (expanded = !expanded)}
			>
				{@render headInner()}
				<svg class="chev" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
					<path d="M4 6l4 4 4-4" />
				</svg>
			</button>
		</svelte:element>
	{:else}
		<svelte:element this={`h${level}`} id={headId} tabindex="-1" class="head">
			{@render headInner()}
		</svelte:element>
	{/if}

	{#if !collapsible || expanded}
		<div class="body" class:unfolding={animate && !unfolded} id={bodyId} bind:this={bodyEl} {onanimationend} transition:slide={{ duration: ms(280) }}>
			<div class="inner">
				{#if d.view === 'table'}
					<DataTable data={d} label={cut.title} {animate} delay={viewDelay} />
				{:else if d.view === 'funnel'}
					<Funnel data={d} label={cut.title} {periods} {animate} delay={viewDelay} />
				{:else if d.view === 'bars'}
					<DistributionBars data={d} label={cut.title} {periods} {animate} delay={viewDelay} />
				{:else if d.view === 'tiles'}
					<StatTiles data={d} label={cut.title} {periods} {animate} delay={viewDelay} />
				{:else}
					<TrendChart data={d} label={cut.title} {periods} {animate} delay={viewDelay} />
				{/if}
				<p class="caption">{cut.caption}</p>
				{#if mode === 'review' && cut.takeaway}
					<p class="takeaway"><span class="tk">Takeaway</span>{cut.takeaway}</p>
				{/if}
			</div>
		</div>
	{/if}
</section>

<style>
	.slice {
		container: slice / inline-size;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--card-depth);
		scroll-margin-top: var(--sp-4);
	}
	.head {
		display: flex;
		align-items: flex-start;
		flex-wrap: wrap;
		gap: var(--sp-2) var(--sp-3);
		padding: var(--sp-4) var(--sp-5) 0;
		font-family: var(--font-display);
		font-size: var(--fs-20);
		font-weight: 500;
		line-height: 1.25;
		letter-spacing: -0.01em;
	}
	.head:focus-visible {
		outline-offset: -2px;
		border-radius: var(--radius);
	}
	/* The icon sits on the title's first line. */
	.head :global(.view-icon) {
		margin-top: 0.2em;
		color: var(--text-muted);
	}
	.title {
		flex: 1 1 14em;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.n {
		font-family: var(--font-mono);
		font-size: 0.8em;
		font-weight: 500;
		color: var(--text-muted);
	}
	.sep {
		margin: 0 0.35em;
		color: var(--text-faint);
	}
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-1) var(--sp-2);
		margin-top: 0.15em;
	}
	.tag {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		min-height: 22px;
		padding: 1px 9px;
		border-radius: 999px;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 500;
		letter-spacing: 0.01em;
		white-space: nowrap;
		color: var(--text-muted);
	}
	/* Dashed: "not yours", the same voice as the empty slice card. */
	.tag--not {
		border: 1px dashed var(--series-before);
	}
	.tag--role {
		border: 1px solid var(--border);
		color: var(--text);
	}
	.tag--decisive {
		background: var(--accent-soft);
		border-color: var(--accent);
	}

	.body {
		display: grid;
		grid-template-rows: 1fr;
	}
	.inner {
		min-width: 0;
		min-height: 0;
		padding: var(--sp-4) var(--sp-5) var(--sp-4);
	}
	.caption {
		margin-top: var(--sp-3);
		font-size: var(--fs-13);
		line-height: 1.5;
		color: var(--text-muted);
		max-width: var(--measure);
	}
	.takeaway {
		margin-top: var(--sp-3);
		padding: var(--sp-2) var(--sp-3);
		border-left: 3px solid var(--accent);
		background: var(--surface-2);
		border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
		font-size: var(--fs-14);
		line-height: 1.55;
		max-width: var(--measure);
	}
	.tk {
		display: block;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-muted);
	}

	/* Exhibit: a compact header (it sits inside a question). */
	.slice--exhibit .head {
		padding: var(--sp-3) var(--sp-4) 0;
		font-size: var(--fs-16);
	}
	.slice--exhibit .inner {
		padding: var(--sp-3) var(--sp-4);
	}

	/* Accordion item: the whole header row is the toggle, 48 px tall. */
	.head--toggle {
		padding: 0;
	}
	.toggle {
		display: flex;
		align-items: flex-start;
		flex-wrap: wrap;
		gap: var(--sp-2) var(--sp-3);
		width: 100%;
		min-height: 48px;
		padding: var(--sp-3) var(--sp-4);
		border: 0;
		border-radius: var(--radius);
		background: none;
		font: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
	}
	.toggle:focus-visible {
		outline-offset: -2px;
	}
	.chev {
		flex: none;
		margin-top: 0.3em;
		margin-left: auto;
		fill: none;
		stroke: var(--text-muted);
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
		transition: transform var(--dur-feedback) var(--ease);
	}
	.toggle[aria-expanded='false'] .chev {
		transform: rotate(-90deg);
	}
	.collapsible .inner {
		padding-top: var(--sp-1);
	}

	@container slice (max-width: 599px) {
		.head {
			padding: var(--sp-3) var(--sp-4) 0;
			font-size: 1.125rem;
		}
		.inner {
			padding: var(--sp-3) var(--sp-4);
		}
		.head--toggle {
			padding: 0;
		}
	}

	/* The reveal (DESIGN.md §6, "Opening a cut"): the card unfolds (height and fade, 280 ms) while
	   its rows or bars start. Motion only; reduced motion shows the open card at once. */
	@media (prefers-reduced-motion: no-preference) {
		.animate .body {
			animation: unfold 280ms var(--ease) backwards;
		}
		.unfolding > .inner {
			overflow: hidden;
		}
	}
	@keyframes unfold {
		from {
			grid-template-rows: 0fr;
			opacity: 0;
		}
	}
</style>
