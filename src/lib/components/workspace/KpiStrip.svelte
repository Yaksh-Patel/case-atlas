<script lang="ts">
	// The brief's headline numbers (DESIGN.md §4), never a hidden carousel: a 2 × 2 grid of tiles
	// under 1024; above it one row of tiles where the Case file is wide, and in its 320 px column one
	// card with a line per number, which leaves the brief room (KpiTile lays itself out to match).
	import type { CaseJson } from '#lib/cases/data.ts';
	import KpiTile from './KpiTile.svelte';

	let { kpis }: { kpis: CaseJson['kpis'] } = $props();
</script>

<div class="strip">
	<ul class="kpis" aria-label="Headline numbers">
		{#each kpis as k (k.id)}
			<KpiTile kpi={k} />
		{/each}
	</ul>
</div>

<style>
	.strip {
		container: kpis / inline-size;
	}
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
	@media (min-width: 1024px) {
		.kpis {
			grid-template-columns: repeat(auto-fit, minmax(125px, 1fr));
		}
		@container kpis (max-width: 399px) {
			.kpis {
				grid-template-columns: minmax(0, 1fr);
				gap: 0;
				border: 1px solid var(--border);
				border-radius: var(--radius);
				background: var(--surface);
				box-shadow: var(--card-depth);
			}
		}
	}
</style>
