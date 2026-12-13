<script lang="ts">
	// The cut-view gallery (PLAN chunk 5a): every cut of every case in every SliceCard mode, for
	// the layout tests (e2e/views.spec.ts) now and design review later. Not linked from the site
	// and kept out of search results.
	import { onMount } from 'svelte';
	import PageMeta from '#lib/components/PageMeta.svelte';
	import SliceCard from '#lib/components/views/SliceCard.svelte';
	import type { CaseJson } from '#lib/cases/data.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Set once the cards are hydrated, so tests don't click a prerendered button before it works.
	let ready = $state(false);
	onMount(() => (ready = true));

	type Cut = CaseJson['cuts'][number];
	/** One cut of each role, for the Review examples. */
	const byRole = (cuts: Cut[]) =>
		(['decisive', 'partial', 'rule-out'] as const).flatMap((r) => cuts.find((c) => c.role === r) ?? []);
	const firstOf = (cuts: Cut[], view: Cut['view']) => cuts.find((c) => c.view === view) ?? cuts[0];
</script>

<PageMeta
	title="Cut view gallery · Case Atlas"
	description="Every data cut of every case, in each card mode: for layout tests and design review."
	noindex
/>

<div class="wrap gallery" data-ready={ready || undefined}>
	<h1 class="page-title">Cut view gallery</h1>
	<p class="lede">
		Every cut of every case, as the workspace shows it once opened, then the Review, exhibit and
		accordion variants. Not linked from the site.
	</p>

	{#each data.cases as c (c.slug)}
		<section class="case" aria-labelledby="g-{c.slug}">
			<h2 id="g-{c.slug}">{c.id} · {c.title}</h2>

			<h3>Opened</h3>
			<div class="cards" data-mode="open">
				{#each c.cuts as cut, i (cut.id)}
					<SliceCard {cut} order={i + 1} animate periods={c.periods} level={4} />
				{/each}
			</div>

			<h3>Review</h3>
			<div class="cards" data-mode="review">
				{#each byRole(c.cuts) as cut, i (cut.id)}
					<SliceCard {cut} order={i + 1} mode="review" notOpened={i === 2} periods={c.periods} level={4} idPrefix="review-" />
				{/each}
			</div>

			<h3>Exhibit, not opened</h3>
			<div class="cards" data-mode="exhibit">
				<SliceCard cut={firstOf(c.cuts, 'funnel')} mode="exhibit" notOpened periods={c.periods} level={4} idPrefix="exhibit-" />
			</div>

			<h3>Accordion</h3>
			<div class="cards" data-mode="collapsible">
				<SliceCard cut={firstOf(c.cuts, 'table')} order={1} collapsible expanded={false} periods={c.periods} level={4} idPrefix="acc-" />
				<SliceCard cut={firstOf(c.cuts, 'bars')} order={2} collapsible periods={c.periods} level={4} idPrefix="acc-" />
			</div>

			<h3>In a 480 px pane</h3>
			<div class="cards pane" data-mode="pane">
				<SliceCard cut={firstOf(c.cuts, 'table')} order={1} periods={c.periods} level={4} idPrefix="pane-" />
				<SliceCard cut={firstOf(c.cuts, 'trend')} order={2} periods={c.periods} level={4} idPrefix="pane-" />
			</div>
		</section>
	{/each}
</div>

<style>
	.gallery {
		padding-top: var(--sp-5);
		padding-bottom: var(--sp-7);
	}
	.lede {
		max-width: var(--measure);
		margin: var(--sp-2) 0 var(--sp-6);
		color: var(--text-muted);
	}
	.case + .case {
		margin-top: var(--sp-7);
	}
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
