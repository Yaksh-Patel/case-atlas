<!--
	The Atlas series: the three sibling sites in reading order, with this one marked.
	The same block (order, names, steps, one-liners) sits in the footer of SQL Atlas and on the home
	page of ML Atlas; change all three together. No counts here: they would go stale in the siblings.
-->
<script lang="ts">
	const HOME = 'https://yaksh-patel.github.io';
	const CURRENT = 'case';

	const SITES = [
		{ id: 'ml', step: '01 · Learn', name: 'ML Atlas', desc: 'Machine learning from linear algebra to LLMs', url: `${HOME}/ml-guide/` },
		{ id: 'sql', step: '02 · Practise', name: 'SQL Atlas', desc: 'SQL problems graded in your browser', url: `${HOME}/sql-atlas/` },
		{ id: 'case', step: '03 · Apply', name: 'Case Atlas', desc: 'Analytics cases: metrics, tests, policies, sizing', url: `${HOME}/case-atlas/` }
	];
</script>

<nav class="atlas-series" aria-labelledby="atlas-series-h">
	<div class="head">
		<h2 id="atlas-series-h">The Atlas series</h2>
		<a href="{HOME}/resources/">All free resources</a>
	</div>
	<ol>
		{#each SITES as s (s.id)}
			<li>
				{#if s.id === CURRENT}
					<div class="card current" aria-current="page">
						<span class="step">{s.step}</span>
						<span class="name">{s.name}</span>
						<span class="desc">You are here</span>
					</div>
				{:else}
					<a class="card" href={s.url}>
						<span class="step">{s.step}</span>
						<span class="name">{s.name}</span>
						<span class="desc">{s.desc}</span>
					</a>
				{/if}
			</li>
		{/each}
	</ol>
</nav>

<style>
	.atlas-series {
		max-width: var(--wide);
		margin: 0 auto;
		padding: 0 var(--gutter) 20px;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 4px 16px;
		margin-bottom: 10px;
	}
	h2 {
		margin: 0;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 500;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.head a {
		display: inline-flex;
		align-items: center;
		min-height: 32px;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		letter-spacing: 0.04em;
		color: var(--text-muted);
	}
	.head a:hover {
		color: var(--accent);
	}
	ol {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 10px;
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 2px;
		height: 100%;
		padding: 12px 14px;
		border: 1px solid var(--border-soft);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		text-decoration: none;
		transition:
			border-color var(--dur-feedback) var(--ease),
			transform var(--dur-feedback) var(--ease);
	}
	a.card:hover {
		border-color: var(--accent-line);
		transform: translateY(var(--lift));
	}
	a.card:hover .name {
		color: var(--accent);
	}
	.current {
		border-color: var(--accent-line);
		background: var(--accent-soft);
	}
	.step {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		letter-spacing: 0.06em;
		color: var(--text-muted);
	}
	.name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 1.02rem;
	}
	.desc {
		font-size: 0.85rem;
		color: var(--text-muted);
	}
	.current .desc {
		color: var(--accent);
		font-weight: 500;
	}
	@media (prefers-reduced-motion: reduce) {
		a.card:hover {
			transform: none;
		}
	}
	@media (max-width: 1023px) {
		.head a {
			min-height: var(--tap);
		}
	}
	@media (max-width: 599px) {
		ol {
			grid-template-columns: minmax(0, 1fr);
			gap: 8px;
		}
		.card {
			padding: 10px 14px;
		}
	}
</style>
