<script lang="ts">
	// Home (PRODUCT.md → Home). Chunk 3 placeholder: the title row and a "Start with" tile; the
	// progress ring, type tiles and industry chips arrive with the progress store (chunk 8).
	import { resolve } from '$app/paths';
	import PageMeta from '#lib/components/PageMeta.svelte';
	import { cases, industryName, typeInfo } from '#lib/cases/data.ts';

	const first = cases[0];
</script>

<PageMeta
	title="Case Atlas: practise analytics cases"
	description="Free analytics case practice: diagnose a metric drop under a data budget, read an experiment, tune a policy. Numbers that add up, no sign-up."
/>

<div class="wrap home">
	<div class="title-row">
		<h1 class="page-title">Practise analytics cases</h1>
		<a class="btn btn--primary" href={`${resolve('/cases')}/`}>Browse cases</a>
	</div>

	{#if first}
		<a class="hero" href={`${resolve('/cases/[slug]', { slug: first.slug })}/`}>
			<span class="kicker">Start with</span>
			<span class="id">{first.id} · {first.type} · {typeInfo(first.type)?.name}</span>
			<span class="title">{first.title}</span>
			<span class="meta">{first.company} · {industryName(first.industry)} · {first.minutes} min</span>
		</a>
	{/if}
</div>

<style>
	.home {
		padding-top: var(--sp-6);
		padding-bottom: var(--sp-7);
	}
	.title-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-4);
		margin-bottom: var(--sp-5);
	}
	.hero {
		display: grid;
		gap: var(--sp-2);
		max-width: 640px;
		padding: var(--sp-5);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: var(--surface);
		box-shadow:
			var(--card-depth),
			0 0 0 6px var(--hero-glow);
		color: var(--text);
		transition:
			transform var(--dur-feedback) var(--ease),
			box-shadow var(--dur-feedback) var(--ease);
	}
	.hero:hover {
		color: var(--text);
		transform: translateY(var(--lift));
		box-shadow:
			var(--lift-shadow),
			0 0 0 6px var(--hero-glow);
	}
	.id,
	.meta {
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.title {
		font-family: var(--font-display);
		font-size: var(--fs-20);
		font-weight: 500;
		line-height: 1.3;
	}
	@media (max-width: 599px) {
		.home {
			padding-top: var(--sp-5);
		}
		.hero {
			padding: var(--sp-4);
		}
	}
</style>
