<script lang="ts">
	// The brief's headline numbers (DESIGN.md §4): always a 2 × 2 grid, never a hidden carousel.
	import type { CaseJson } from '#lib/cases/data.ts';
	import KpiTile from './KpiTile.svelte';

	let { kpis }: { kpis: CaseJson['kpis'] } = $props();
</script>

<ul class="kpis" aria-label="Headline numbers">
	{#each kpis as k (k.id)}
		<KpiTile kpi={k} />
	{/each}
</ul>

<style>
	.kpis {
		list-style: none;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--sp-3);
	}
	@media (max-width: 399px) {
		.kpis {
			gap: var(--sp-2);
		}
	}
</style>
