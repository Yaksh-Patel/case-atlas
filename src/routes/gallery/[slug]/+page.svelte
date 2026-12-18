<script lang="ts">
	// One case's cut-view gallery (see ../+page.svelte). Not linked from the site; noindex.
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import PageMeta from '#lib/components/PageMeta.svelte';
	import GalleryCase from '#lib/components/views/GalleryCase.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let ready = $state(false);
	onMount(() => (ready = true));
</script>

<PageMeta
	title="Cut view gallery: {data.c.id} · Case Atlas"
	description="Every data cut of one case, in each card mode: for layout tests and design review."
	noindex
/>

<div class="wrap gallery" data-ready={ready || undefined}>
	<h1 class="page-title">Cut view gallery</h1>
	<p class="lede">One case's cuts in every card mode. <a class="all" href={`${resolve('/gallery')}/`}>All cases</a></p>
	<GalleryCase c={data.c} />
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
	.all {
		display: inline-flex;
		align-items: center;
		min-height: 32px;
	}
	@media (max-width: 1023px) {
		.all {
			min-height: var(--tap);
		}
	}
</style>
