<script lang="ts">
	// Paired bars per bucket (DESIGN.md §4): before (thin, muted) above after (thick, accent),
	// the value at each bar's end, bars from zero on one scale. Label column 160 px; in a narrow
	// container the label sits above its bars so they get the full width (§5.2), and large counts
	// abbreviate there, their full values one tap away in View as table (§5.3).
	import { display } from '#lib/case-kit/format.ts';
	import type { BarsData } from '#lib/case-kit/types.ts';
	import ChartFrame from './ChartFrame.svelte';
	import { compact } from './fmt.ts';
	import Legend from './Legend.svelte';
	import { barsTable, PERIODS, type Periods } from './tables.ts';

	let {
		data,
		label,
		periods = PERIODS,
		animate = false,
		delay = 120
	}: {
		data: BarsData;
		label: string;
		periods?: Periods;
		animate?: boolean;
		delay?: number;
	} = $props();

	const table = $derived(barsTable(data, periods));
	const max = $derived(Math.max(...data.categories.flatMap((c) => [c.before, c.after]), 0) || 1);
	/** Room kept at each bar's end for its value, in the mono font's ch. */
	const valueCh = $derived(Math.max(...data.categories.flatMap((c) => [display(c.before, data.format).length, display(c.after, data.format).length])) + 1);
</script>

{#snippet value(v: number)}
	{@const full = display(v, data.format)}
	{@const short = compact(v, data.format)}
	{#if short === full}{full}{:else}<span class="full">{full}</span><span class="short">{short}</span>{/if}
{/snippet}

<ChartFrame {label} {table}>
	{#snippet legend()}<Legend {periods} />{/snippet}
	<div class="bars-chart" class:animate aria-hidden="true" style:--d0="{delay}ms" style:--vw="{valueCh}ch">
		<p class="measure">{data.measure}</p>
		{#each data.categories as c, i (c.id)}
			<div class="row" style:--i={i}>
				<p class="label">{c.label}</p>
				<div class="pair">
					<div class="line">
						<span class="b b--before" style:--f={Math.max(0, c.before) / max}></span>
						<span class="v v--before">{@render value(c.before)}</span>
					</div>
					<div class="line">
						<span class="b b--after" style:--f={Math.max(0, c.after) / max}></span>
						<span class="v">{@render value(c.after)}</span>
					</div>
				</div>
			</div>
		{/each}
	</div>
</ChartFrame>

<style>
	.bars-chart {
		container-type: inline-size;
	}
	.measure {
		margin-bottom: var(--sp-1);
		font-size: var(--fs-13);
		font-weight: 600;
	}
	.row {
		display: grid;
		grid-template-columns: 160px minmax(0, 1fr);
		align-items: center;
		column-gap: var(--sp-4);
		padding: var(--sp-2) 0;
	}
	.row + .row {
		border-top: 1px solid var(--border-soft);
	}
	.label {
		font-size: var(--fs-14);
		line-height: 1.3;
	}
	.pair {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	.line {
		display: flex;
		align-items: center;
		gap: 6px;
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		font-variant-numeric: tabular-nums;
	}
	/* Width relative to the line minus the room kept for the value (both in the mono's ch). */
	.b {
		flex: none;
		width: max(2px, calc((100% - var(--vw)) * var(--f)));
		border-radius: 3px;
		transition: width var(--dur-reveal) var(--ease);
	}
	.b--before {
		height: 8px;
		background: var(--series-before);
	}
	.b--after {
		height: 14px;
		background: var(--series-after);
	}
	.v {
		white-space: nowrap;
		font-weight: 600;
		line-height: 1.2;
	}
	.v--before {
		font-weight: 400;
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.short {
		display: none;
	}

	@container (max-width: 599px) {
		.row {
			grid-template-columns: minmax(0, 1fr);
			row-gap: var(--sp-1);
		}
		.full {
			display: none;
		}
		.short {
			display: inline;
		}
	}

	@media (prefers-reduced-motion: no-preference) {
		.animate .b {
			animation: grow var(--dur-reveal) var(--ease) backwards;
			animation-delay: calc(var(--d0, 120ms) + var(--i, 0) * 40ms);
		}
	}
	@keyframes grow {
		from {
			width: 0;
		}
	}
</style>
