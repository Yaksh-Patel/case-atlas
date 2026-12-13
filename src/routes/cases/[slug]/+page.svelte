<script lang="ts">
	// Case workspace (PRODUCT.md → The case flow). Chunk 3: the rendered brief only, prerendered so
	// it reads without JavaScript. The workspace (bar, panes, dock, cuts) is chunk 5.
	import { resolve } from '$app/paths';
	import PageMeta from '#lib/components/PageMeta.svelte';
	import { industryName, typeInfo } from '#lib/cases/data.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const c = $derived(data.c);
</script>

<PageMeta title="{c.title} · Case Atlas" description="{c.company}: {c.companyBlurb}" type="article" />

<article class="wrap wrap--read case">
	<a class="back" href={`${resolve('/cases')}/`}>‹ Cases</a>
	<p class="kicker">{c.id} · {c.type} · {typeInfo(c.type)?.name}</p>
	<h1 class="page-title">{c.title}</h1>
	<p class="meta">
		{c.company} · {industryName(c.industry)} · <span class="pill pill--{c.difficulty}">{c.difficulty}</span>
		· {c.minutes} min
	</p>

	<ul class="kpis" aria-label="Headline numbers">
		{#each c.kpis as k (k.id)}
			<li>
				<span class="label">{k.label}</span>
				<span class="value">{k.after?.text}</span>
				<span class="was">was {k.before?.text} · {k.change?.text}</span>
			</li>
		{/each}
	</ul>

	<!-- Built from the case's own markdown at build time (tools/build-cases.ts), not user input. -->
	<div class="prose brief">{@html c.briefHtml}</div>

	{#if c.definitions.length}
		<section class="defs" aria-labelledby="defs-h">
			<h2 id="defs-h">Definitions</h2>
			<dl>
				{#each c.definitions as d (d.term)}
					<dt>{d.term}</dt>
					<dd>{d.text}</dd>
				{/each}
			</dl>
		</section>
	{/if}

	<noscript><p class="note">The investigation and questions need JavaScript.</p></noscript>
</article>

<style>
	.case {
		padding-top: var(--sp-5);
		padding-bottom: var(--sp-7);
	}
	.back {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		margin-bottom: var(--sp-2);
		font-size: var(--fs-14);
	}
	.kicker {
		display: block;
		margin-bottom: var(--sp-2);
	}
	.meta {
		margin: var(--sp-3) 0 var(--sp-5);
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.kpis {
		list-style: none;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--sp-3);
		margin-bottom: var(--sp-5);
	}
	.kpis li {
		display: grid;
		gap: 2px;
		padding: var(--sp-3) var(--sp-4);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--card-depth);
	}
	.label,
	.was {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.value {
		font-family: var(--font-display);
		font-size: var(--fs-26);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.brief {
		font-size: var(--fs-16);
		max-width: var(--measure);
	}
	.defs {
		margin-top: var(--sp-6);
	}
	.defs h2 {
		font-size: var(--fs-20);
		margin-bottom: var(--sp-3);
	}
	dt {
		font-weight: 600;
		margin-top: var(--sp-3);
	}
	dd {
		color: var(--text-muted);
	}
	.note {
		margin-top: var(--sp-5);
		color: var(--text-muted);
	}
</style>
