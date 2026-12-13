<script lang="ts">
	// What every chart shares (DESIGN.md §4): a visually hidden table of the same numbers for
	// screen readers, and a visible "View as table" toggle that swaps the chart for that table.
	// The table is built from the data the chart draws (tables.ts), so the two always agree.
	import type { Snippet } from 'svelte';
	import DataTable from './DataTable.svelte';
	import type { ViewTable } from './tables.ts';

	let {
		label,
		table,
		controls,
		legend,
		children
	}: {
		/** The cut title: the table's caption. */
		label: string;
		table: ViewTable;
		/** Controls that apply to chart and table alike (the funnel's segment switcher). */
		controls?: Snippet;
		/** The chart's key: beside the controls, shown with the chart only. */
		legend?: Snippet;
		children: Snippet;
	} = $props();

	let asTable = $state(false);
</script>

<div class="cf">
	<div class="tools">
		{#if controls}<div class="controls">{@render controls()}</div>{/if}
		{#if legend && !asTable}<div class="legend" aria-hidden="true">{@render legend()}</div>{/if}
		<button type="button" class="vt" aria-pressed={asTable} onclick={() => (asTable = !asTable)}>
			<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
				<rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
				<path d="M3.5 9.5h17M3.5 14.5h17M9.5 4.5v15" />
			</svg>
			View as table
		</button>
	</div>
	{#if asTable}
		<DataTable data={table.data} formats={table.formats} {label} />
	{:else}
		{@render children()}
		<!-- The chart's text equivalent. data-clip-ok: clipped on purpose (the layout check skips it). -->
		<div class="visually-hidden" data-clip-ok>
			<DataTable plain data={table.data} formats={table.formats} {label} />
		</div>
	{/if}
</div>

<style>
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--sp-2) var(--sp-3);
		margin-bottom: var(--sp-3);
	}
	.controls {
		flex: 0 1 auto;
		min-width: 0;
	}
	.legend {
		display: flex;
		align-items: center;
		min-height: 32px;
	}
	.vt {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		margin-left: auto;
		min-height: 32px;
		padding: 0 var(--sp-3);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--text-muted);
		font-size: var(--fs-13);
		font-weight: 500;
		cursor: pointer;
		white-space: nowrap;
		transition:
			border-color var(--dur-feedback) var(--ease),
			color var(--dur-feedback) var(--ease),
			background var(--dur-feedback) var(--ease);
	}
	.vt:hover {
		border-color: var(--accent);
		color: var(--text);
	}
	.vt[aria-pressed='true'] {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--text);
		font-weight: 600;
	}
	.vt svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
	}
	@media (max-width: 1023px) {
		.legend {
			min-height: var(--tap);
		}
		.vt {
			min-height: var(--tap);
			font-size: var(--fs-14);
		}
	}
</style>
