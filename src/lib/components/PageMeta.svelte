<script lang="ts">
	// Every page's <head> tags: title, description, canonical link and the Open Graph basics.
	// Preview images come with the launch chunk (PLAN chunk 12).
	import { page } from '$app/state';
	import { absoluteUrl, SITE_NAME } from '#lib/site.ts';

	interface Props {
		title: string;
		description: string;
		type?: 'website' | 'article';
		/** Keep the page out of search results (personal or error pages). */
		noindex?: boolean;
		/** Error pages have no canonical address. */
		canonical?: boolean;
	}

	let { title, description, type = 'website', noindex = false, canonical = true }: Props = $props();

	const url = $derived(absoluteUrl(page.url.pathname));
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	{#if noindex}<meta name="robots" content="noindex" />{/if}
	{#if canonical}
		<link rel="canonical" href={url} />
		<meta property="og:url" content={url} />
	{/if}
	<meta property="og:site_name" content={SITE_NAME} />
	<meta property="og:type" content={type} />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta name="twitter:card" content="summary" />
</svelte:head>
