<script lang="ts">
	// One case on the cut-view gallery: every cut in every SliceCard mode. Used by /gallery/ (all
	// cases, for design review) and /gallery/<slug>/ (one case, which the e2e specs load: the full
	// page grows with every case and is too slow for click-by-click tests on CI's WebKit).
	import SliceCard from '#lib/components/views/SliceCard.svelte';
	import type { CaseJson } from '#lib/cases/data.ts';

	let { c }: { c: CaseJson } = $props();

	type Cut = CaseJson['cuts'][number];
	/** One cut of each role, for the Review examples. */
	const byRole = (cuts: Cut[]) =>
		(['decisive', 'partial', 'rule-out'] as const).flatMap((r) => cuts.find((x) => x.role === r) ?? []);
	/** The first cut of a view, if the case has one (falling back to another cut would repeat its ids). */
	const firstOf = (cuts: Cut[], view: Cut['view']) => cuts.filter((x) => x.view === view).slice(0, 1);
</script>

<section class="case" aria-labelledby="g-{c.slug}">
	<h2 id="g-{c.slug}">{c.id} · {c.title}</h2>

	<h3>Opened</h3>
	<div class="cards" data-mode="open">
		{#each c.cuts as cut, i (cut.id)}
			<SliceCard {cut} order={i + 1} animate periods={c.periods} level={4} idPrefix="c{c.id}-" />
		{/each}
	</div>

	<h3>Review</h3>
	<div class="cards" data-mode="review">
		{#each byRole(c.cuts) as cut, i (cut.id)}
			<SliceCard {cut} order={i + 1} mode="review" notOpened={i === 2} periods={c.periods} level={4} idPrefix="c{c.id}-review-" />
		{/each}
	</div>

	<h3>Exhibit, not opened</h3>
	<div class="cards" data-mode="exhibit">
		{#each firstOf(c.cuts, 'funnel') as cut (cut.id)}
			<SliceCard {cut} mode="exhibit" notOpened periods={c.periods} level={4} idPrefix="c{c.id}-exhibit-" />
		{:else}
			{#each byRole(c.cuts).slice(0, 1) as cut (cut.id)}
				<SliceCard {cut} mode="exhibit" notOpened periods={c.periods} level={4} idPrefix="c{c.id}-exhibit-" />
			{/each}
		{/each}
	</div>

	<h3>Accordion</h3>
	<div class="cards" data-mode="collapsible">
		{#each firstOf(c.cuts, 'table') as cut (cut.id)}
			<SliceCard {cut} order={1} collapsible expanded={false} periods={c.periods} level={4} idPrefix="c{c.id}-acc-" />
		{/each}
		{#each firstOf(c.cuts, 'bars') as cut (cut.id)}
			<SliceCard {cut} order={2} collapsible periods={c.periods} level={4} idPrefix="c{c.id}-acc-" />
		{/each}
	</div>

	<h3>In a 480 px pane</h3>
	<div class="cards pane" data-mode="pane">
		{#each firstOf(c.cuts, 'table') as cut (cut.id)}
			<SliceCard {cut} order={1} periods={c.periods} level={4} idPrefix="c{c.id}-pane-" />
		{/each}
		{#each firstOf(c.cuts, 'trend') as cut (cut.id)}
			<SliceCard {cut} order={2} periods={c.periods} level={4} idPrefix="c{c.id}-pane-" />
		{/each}
	</div>
</section>

<style>
	h2 {
		font-size: var(--fs-26);
		margin-bottom: var(--sp-4);
	}
	h3 {
		margin: var(--sp-6) 0 var(--sp-3);
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.cards {
		display: grid;
		gap: var(--sp-4);
		max-width: 780px;
	}
	.pane {
		max-width: 480px;
	}
	@media (max-width: 599px) {
		h2 {
			font-size: var(--fs-20);
		}
	}
</style>
