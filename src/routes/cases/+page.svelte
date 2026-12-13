<script lang="ts">
	// Case list (PRODUCT.md → Case list). Chunk 3 placeholder: plain cards; filters, status and the
	// full CaseCard arrive in chunk 4.
	import { resolve } from '$app/paths';
	import PageMeta from '#lib/components/PageMeta.svelte';
	import { cases, industryName } from '#lib/cases/data.ts';
</script>

<PageMeta title="Cases · Case Atlas" description="Every case on Case Atlas: metric diagnosis, experiments, policy tuning and more, across industries." />

<div class="wrap list">
	<div class="title-row">
		<h1 class="page-title">Cases</h1>
		<p class="summary">{cases.length} {cases.length === 1 ? 'case' : 'cases'}</p>
	</div>
	<ul class="grid">
		{#each cases as c (c.slug)}
			<li>
				<a class="card" href={`${resolve('/cases/[slug]', { slug: c.slug })}/`}>
					<span class="id">{c.type} · {c.id}</span>
					<span class="title">{c.title}</span>
					<span class="meta">{c.company} · {industryName(c.industry)}</span>
					<span class="foot"><span class="pill pill--{c.difficulty}">{c.difficulty}</span> {c.minutes} min</span>
				</a>
			</li>
		{/each}
	</ul>
</div>

<style>
	.list {
		padding-top: var(--sp-6);
		padding-bottom: var(--sp-7);
	}
	.title-row {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--sp-2) var(--sp-4);
		margin-bottom: var(--sp-5);
	}
	.summary {
		color: var(--text-muted);
	}
	.grid {
		list-style: none;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 20px;
	}
	@media (max-width: 1279px) {
		.grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 16px;
		}
	}
	@media (max-width: 599px) {
		.list {
			padding-top: var(--sp-5);
		}
		.grid {
			grid-template-columns: 1fr;
			gap: 12px;
		}
	}
	.card {
		display: grid;
		gap: var(--sp-2);
		height: 100%;
		min-height: 96px;
		padding: var(--sp-4);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--card-depth);
		color: var(--text);
		transition:
			transform var(--dur-feedback) var(--ease),
			box-shadow var(--dur-feedback) var(--ease);
	}
	.card:hover {
		color: var(--text);
		transform: translateY(var(--lift));
		box-shadow: var(--lift-shadow);
	}
	.id,
	.meta,
	.foot {
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.foot {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}
	.title {
		font-family: var(--font-display);
		font-size: var(--fs-20);
		font-weight: 500;
		line-height: 1.3;
	}
</style>
