<script lang="ts">
	// The period key above a bar chart. The two periods differ in thickness as well as colour
	// (before thin and muted, after thick and accent), so the key shows the shapes, not just hues.
	import { PERIODS, type Periods } from './tables.ts';

	let { periods = PERIODS }: { periods?: Periods } = $props();
</script>

<p class="legend">
	<span class="key"><i class="sw sw--before"></i>{periods.before}</span>
	<span class="key"><i class="sw sw--after"></i>{periods.after}</span>
</p>

<style>
	.legend {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-1) var(--sp-4);
		min-height: 32px;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.key {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.sw {
		display: inline-block;
		width: 16px;
		border-radius: 2px;
	}
	.sw--before {
		height: 4px;
		background: var(--series-before);
	}
	.sw--after {
		height: 10px;
		background: var(--series-after);
	}
</style>
