<script lang="ts">
	// Ring of cases completed plus the figures beside it (DESIGN.md §4, Browsing). `compact` is
	// home's card (completed, average best, in progress) with the figures beside the ring; the
	// progress page adds the average first-attempt score in a row under it. `o` is null before
	// the page has read storage: the first-visit view, a dashed ring and no figures yet.
	import type { Overview } from '#lib/progress/stats.ts';
	import CountUp from './CountUp.svelte';
	import Ring from './Ring.svelte';

	let { o, total, compact = false }: { o: Overview | null; total: number; compact?: boolean } = $props();

	const completed = $derived(o?.completed ?? 0);
	const round = (v: number) => String(Math.round(v));
</script>

<div class="summary" class:compact data-summary>
	<div class="ring"><Ring value={completed} {total} size={compact ? 104 : 112} label="Cases completed" empty="Finish a case to start the ring" /></div>
	<p class="lead" data-fig="completed"><b><CountUp value={completed} /></b> / {total} completed</p>
	<dl class="figures">
		<div>
			<dt>Average best</dt>
			<dd data-fig="best">{#if o?.averageBest != null}<b><CountUp value={o.averageBest} format={round} delay={60} /></b>{:else}<b class="none">–</b>{/if}</dd>
		</div>
		{#if !compact}
			<div>
				<dt>Average first attempt</dt>
				<dd data-fig="first">{#if o?.averageFirst != null}<b><CountUp value={o.averageFirst} format={round} delay={120} /></b>{:else}<b class="none">–</b>{/if}</dd>
			</div>
		{/if}
		<div>
			<dt>In progress</dt>
			<dd data-fig="going"><b><CountUp value={o?.inProgress ?? 0} delay={180} /></b></dd>
		</div>
	</dl>
</div>

<style>
	/* Progress page: ring and the completed count side by side, three figures in a row below. */
	.summary {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		grid-template-areas: 'ring lead' 'figs figs';
		align-items: center;
		gap: var(--sp-4) var(--sp-5);
	}
	/* Home: the figures sit beside the ring, under the count. */
	.compact {
		grid-template-areas: 'ring lead' 'ring figs';
		align-items: end;
		row-gap: var(--sp-3);
	}
	.compact .lead {
		align-self: end;
	}
	.compact .figures {
		align-self: start;
	}
	.ring {
		grid-area: ring;
	}
	.lead {
		grid-area: lead;
		margin: 0;
		font-size: var(--fs-16);
		color: var(--text-muted);
	}
	.figures {
		grid-area: figs;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(5.5rem, 1fr));
		gap: var(--sp-3) var(--sp-4);
		margin: 0;
	}
	.figures div {
		display: grid;
		grid-template-rows: 1fr auto;
		align-items: end;
	}
	.summary:not(.compact) .figures {
		padding-top: var(--sp-4);
		border-top: 1px solid var(--border-soft);
	}
	dt {
		font-size: var(--fs-13);
		line-height: 1.3;
		color: var(--text-muted);
	}
	dd {
		margin: 0;
	}
	b {
		font-family: var(--font-display);
		font-size: var(--fs-26);
		font-weight: 600;
		color: var(--text);
		font-variant-numeric: tabular-nums;
	}
	.lead b {
		font-size: var(--fs-34);
	}
	b.none {
		color: var(--text-muted);
	}
	/* Phones: the count beside the ring, the figures in a row under both. */
	@media (max-width: 599px) {
		.compact {
			grid-template-areas: 'ring lead' 'figs figs';
			align-items: center;
		}
		.compact .lead {
			align-self: center;
		}
		.compact .figures {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			padding-top: var(--sp-3);
			border-top: 1px solid var(--border-soft);
		}
	}
</style>
