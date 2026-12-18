<script lang="ts">
	// The cut-view gallery (PLAN chunk 5a): every cut of every case in every SliceCard mode, for
	// design review. Each case also has its own page (/gallery/<slug>/), which the layout tests
	// (e2e/views.spec.ts) load. Not linked from the site and kept out of search results.
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import PageMeta from '#lib/components/PageMeta.svelte';
	import GalleryCase from '#lib/components/views/GalleryCase.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Set once the cards are hydrated, so tests don't click a prerendered button before it works.
	let ready = $state(false);
	onMount(() => (ready = true));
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
	<nav class="one" aria-label="One case per page">
		{#each data.cases as c (c.slug)}<a href={`${resolve('/gallery/[slug]', { slug: c.slug })}/`}>{c.id}</a>{/each}
	</nav>

	{#each data.cases as c (c.slug)}
		<GalleryCase {c} />
	{/each}
</div>

<style>
	.gallery {
		padding-top: var(--sp-5);
		padding-bottom: var(--sp-7);
	}
	.lede {
		max-width: var(--measure);
		margin: var(--sp-2) 0 var(--sp-3);
		color: var(--text-muted);
	}
	.one {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-1) var(--sp-3);
		margin-bottom: var(--sp-6);
		font-family: var(--font-mono);
		font-size: var(--fs-13);
	}
	.one a {
		display: inline-flex;
		align-items: center;
		min-height: 32px;
	}
	.gallery :global(.case + .case) {
		margin-top: var(--sp-7);
	}
	@media (max-width: 1023px) {
		.one a {
			min-height: var(--tap);
			min-width: var(--tap);
			justify-content: center;
		}
	}
</style>
