<script lang="ts">
	// A funnel (DESIGN.md §4): one row per step, bars from a common left edge, the step conversion
	// between rows, the comparison period as a thin muted bar above the current one. A switcher
	// picks the segment; bars tween to the new segment's sizes. The drawing is aria-hidden: the
	// table in ChartFrame carries the same numbers for screen readers.
	import { display } from '#lib/case-kit/format.ts';
	import type { FunnelData } from '#lib/case-kit/types.ts';
	import ChartFrame from './ChartFrame.svelte';
	import Legend from './Legend.svelte';
	import Segmented from './Segmented.svelte';
	import { funnelTable, PERIODS, type Periods } from './tables.ts';

	let {
		data,
		label,
		periods = PERIODS,
		animate = false,
		delay = 120
	}: {
		data: FunnelData;
		label: string;
		periods?: Periods;
		/** Grow the bars from zero, one step after another. */
		animate?: boolean;
		delay?: number;
	} = $props();

	let segmentId = $state('');
	const segment = $derived(data.segments.find((s) => s.id === segmentId) ?? data.segments[0]);
	const table = $derived(funnelTable(segment, periods));
	// Each segment on its own scale: the shape of its funnel is what matters.
	const max = $derived(Math.max(1, ...segment.steps.flatMap((s) => [s.before, s.after])));
	const rate = (num: number, den: number) => (den ? display(num / den, 'pct1') : '—');
</script>

<ChartFrame {label} {table}>
	{#snippet controls()}
		{#if data.segments.length > 1}
			<Segmented
				label="Funnel for"
				options={data.segments.map((s) => ({ id: s.id, label: s.label }))}
				bind:value={() => segment.id, (v) => (segmentId = v)}
			/>
		{/if}
	{/snippet}
	{#snippet legend()}<Legend {periods} />{/snippet}
	<div class="funnel" class:animate aria-hidden="true" style:--d0="{delay}ms">
		<div class="grid">
			{#each segment.steps as s, i (s.id)}
				{#if i > 0}
					{@const prev = segment.steps[i - 1]}
					<p class="conv">
						<span class="down">↓</span>
						<span><b>{rate(s.after, prev.after)}</b> of the step before</span>
						<span class="was">· {periods.before} {rate(s.before, prev.before)}</span>
					</p>
				{/if}
				<p class="name">{s.label}</p>
				<div class="bars" style:--i={i}>
					<span class="b b--before" style:--f={s.before / max}></span>
					<span class="b b--after" style:--f={s.after / max}></span>
				</div>
				<p class="vals">
					<span class="now">{display(s.after, 'int')}</span>
					<span class="was">{periods.before} {display(s.before, 'int')}</span>
				</p>
			{/each}
		</div>
	</div>
</ChartFrame>

<style>
	.funnel {
		container-type: inline-size;
	}
	.grid {
		display: grid;
		grid-template-columns: minmax(7em, 12em) minmax(0, 1fr) auto;
		align-items: center;
		column-gap: var(--sp-3);
	}
	.name {
		font-size: var(--fs-14);
		line-height: 1.3;
		color: var(--text);
	}
	.bars {
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding: 6px 0;
	}
	.b {
		display: block;
		width: max(2px, calc(var(--f) * 100%));
		border-radius: 3px;
		transition: width var(--dur-reveal) var(--ease);
	}
	.b--before {
		height: 4px;
		background: var(--series-before);
	}
	.b--after {
		height: 14px;
		background: var(--series-after);
	}
	.vals {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		line-height: 1.3;
	}
	.now {
		font-size: var(--fs-14);
		font-weight: 600;
	}
	.was {
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.conv {
		grid-column: 2 / -1;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--sp-2);
		padding: 2px 0 4px;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.conv b {
		font-weight: 600;
		color: var(--text);
	}
	.down {
		color: var(--text-faint);
	}

	/* Narrow: names over their bars (wrapping to two lines), values under the bar. */
	@container (max-width: 519px) {
		.grid {
			grid-template-columns: minmax(0, 1fr);
		}
		.name {
			margin-top: var(--sp-3);
		}
		.name:first-child {
			margin-top: 0;
		}
		.bars {
			padding: 4px 0 2px;
		}
		.vals {
			flex-direction: row;
			align-items: baseline;
			gap: var(--sp-2);
		}
		.conv {
			grid-column: 1;
			margin-top: var(--sp-1);
			padding: 4px 0 2px var(--sp-2);
			border-left: 2px solid var(--border);
		}
	}

	/* The reveal: bars grow from zero, 40 ms apart (DESIGN.md §6). */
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
