<script lang="ts" module>
	/** Set by vite.config.ts (BASE_PATH). */
	declare const __BASE_PATH__: string;
</script>

<script lang="ts">
	// Every page's <head> tags: title, description, canonical link, Open Graph and Twitter card.
	// Images are written by tools/build-seo.ts: one per case, plus og/site.png.
	import { page } from '$app/state';
	import { absoluteUrl, OG_IMAGE, ogImageUrl, SITE_NAME } from '#lib/site.ts';

	interface Props {
		title: string;
		description: string;
		/** A case's slug, for its own preview image; omit for the site image. */
		image?: string;
		imageAlt?: string;
		type?: 'website' | 'article';
		/** Keep the page out of search results (personal or error pages). */
		noindex?: boolean;
		/** Error pages have no canonical address. */
		canonical?: boolean;
	}

	let {
		title,
		description,
		image,
		imageAlt = `${SITE_NAME}: practise business and analytics cases, free in your browser`,
		type = 'website',
		noindex = false,
		canonical = true
	}: Props = $props();

	const url = $derived(absoluteUrl(page.url.pathname));
	const img = $derived(ogImageUrl(__BASE_PATH__, image));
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
	<meta property="og:image" content={img} />
	<meta property="og:image:type" content="image/png" />
	<meta property="og:image:width" content={String(OG_IMAGE.width)} />
	<meta property="og:image:height" content={String(OG_IMAGE.height)} />
	<meta property="og:image:alt" content={imageAlt} />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={title} />
	<meta name="twitter:description" content={description} />
	<meta name="twitter:image" content={img} />
	<meta name="twitter:image:alt" content={imageAlt} />
</svelte:head>
