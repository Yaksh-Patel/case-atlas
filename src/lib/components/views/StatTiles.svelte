<script lang="ts">
	// 2–6 stat tiles (DESIGN.md §4): label, the current value, and a "vs" line with the earlier
	// value and the change (sign and arrow; neutral colour, since a cut doesn't say which way is
	// good). Three per row, two in a narrow container.
	import { display } from '#lib/case-kit/format.ts';
	import type { TilesData } from '#lib/case-kit/types.ts';
	import ChartFrame from './ChartFrame.svelte';
	import { ARROW, change, direction } from './fmt.ts';
	import { PERIODS, tilesTable, type Periods } from './tables.ts';

	let {
		data,
		label,
		periods = PERIODS,
		animate = false,
		delay = 120
	}: {
		data: TilesData;
		label: string;
		periods?: Periods;
		animate?: boolean;
		delay?: number;
	} = $props();

	const table = $derived(tilesTable(data, periods));
</script>

<ChartFrame {label} {table}>
	<div class="wrap-tiles" aria-hidden="true">
		<ul class="tiles" class:animate class:four={data.tiles.length === 4} style:--d0="{delay}ms">
			{#each data.tiles as t, i (t.id)}
				{@const ch = change(t.before, t.after, t.format)}
				{@const dir = direction(ch.value, ch.fmt)}
				<li class="tile" style:--i={i}>
					<span class="label">{t.label}</span>
					<span class="value">{display(t.after, t.format)}</span>
					<span class="vs">
						<span>{periods.before} {display(t.before, t.format)}</span>
						{#if ch.value !== null}
							<span class="delta">{#if ARROW[dir]}<span class="arr">{ARROW[dir]}</span>{/if}{display(ch.value, ch.fmt)}</span>
						{/if}
					</span>
				</li>
			{/each}
		</ul>
	</div>
</ChartFrame>

<style>
	.wrap-tiles {
		container-type: inline-size;
	}
	.tiles {
		list-style: none;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: var(--sp-3);
	}
	/* Four tiles: one row when there's room, else two by two (never three and a straggler). */
	.tiles.four {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
	@container (min-width: 680px) {
		.tiles.four {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}
	@container (max-width: 559px) {
		.tiles {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	.tile {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		padding: var(--sp-3);
		border: 1px solid var(--border-soft);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
	}
	.label {
		font-size: var(--fs-13);
		line-height: 1.3;
		color: var(--text-muted);
	}
	/* Pushed to the bottom so values line up across a row whatever the label's length. */
	.value {
		margin-top: auto;
		font-family: var(--font-display);
		font-size: var(--fs-26);
		font-weight: 600;
		line-height: 1.1;
		font-variant-numeric: tabular-nums;
		letter-spacing: -0.01em;
	}
	/* Earlier value, then the change, on two lines in every tile so the values line up. */
	.vs {
		display: flex;
		flex-direction: column;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
	.delta {
		white-space: nowrap;
		color: var(--text);
	}
	.arr {
		margin-right: 3px;
		font-size: 0.8em;
		color: var(--text-muted);
	}
	@container (max-width: 359px) {
		.value {
			font-size: var(--fs-20);
		}
	}

	@media (prefers-reduced-motion: no-preference) {
		.animate .tile {
			animation: rise var(--dur-entry) var(--ease) backwards;
			animation-delay: calc(var(--d0, 120ms) + var(--i) * 40ms);
		}
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
	}
</style>
