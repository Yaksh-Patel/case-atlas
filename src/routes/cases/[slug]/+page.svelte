<script lang="ts">
	// Case workspace (PRODUCT.md → The case flow). Prerendered with the brief readable without
	// JavaScript; the rest is in Workspace.svelte. Keyed by slug so moving from one case to
	// another starts a fresh workspace (its attempt, view and history handling).
	import PageMeta from '#lib/components/PageMeta.svelte';
	import Workspace from '#lib/components/workspace/Workspace.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const c = $derived(data.c);
</script>

<PageMeta title="{c.title} · Case Atlas" description="{c.company}: {c.companyBlurb}" type="article" image={c.slug} imageAlt="Case {c.id}: {c.title}" />

{#key c.slug}
	<Workspace {c} />
{/key}
