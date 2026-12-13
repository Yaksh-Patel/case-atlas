<script lang="ts">
	// By case type / by industry (PRODUCT.md → Progress): label (a link to the filtered list) ·
	// bar of completed / total · `3/5` · average best score. Rows are 48 px on phones.
	import type { Group } from '#lib/progress/stats.ts';

	let { title, groups, href, ready }: { title: string; groups: Group[]; href: (key: string) => string; ready: boolean } = $props();
	const id = $derived(`g-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`);
</script>

<section class="groups" aria-labelledby={id} data-groups={title}>
	<h2 {id}>{title}</h2>
	<ul>
		{#each groups as g, i (g.key)}
			<li data-group={g.key}>
				<a href={href(g.key)}>{g.label}</a>
				<span class="track" aria-hidden="true"
					><span class="fill" style:width="{ready && g.total ? (g.done / g.total) * 100 : 0}%" style:--d="{i * 40}ms"></span></span
				>
				<span class="n"><span class="visually-hidden">Completed </span>{ready ? g.done : 0}/{g.total}</span>
				<span class="avg"
					>{#if ready && g.averageBest !== null}<span class="visually-hidden">average best </span>{Math.round(g.averageBest)}{:else}<span
							class="visually-hidden">no score yet</span
						><span aria-hidden="true">–</span>{/if}</span
				>
			</li>
		{/each}
	</ul>
</section>

<style>
	.groups {
		container-type: inline-size;
	}
	h2 {
		margin: 0 0 var(--sp-3);
		font-size: var(--fs-20);
	}
	ul {
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(3rem, 30%) 2.8rem 2.2rem;
		align-items: center;
		gap: var(--sp-3);
		min-height: 40px;
		font-size: var(--fs-14);
	}
	li + li {
		border-top: 1px solid var(--border-soft);
	}
	a {
		display: flex;
		align-items: center;
		min-height: 40px;
		color: var(--text);
		overflow-wrap: anywhere;
	}
	a:hover {
		color: var(--accent);
	}
	.track {
		height: 8px;
		border-radius: 999px;
		background: var(--bg-alt);
		overflow: hidden;
	}
	.fill {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--accent);
		transition: width var(--dur-reveal) var(--ease) var(--d);
	}
	.n,
	.avg {
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		text-align: right;
		font-variant-numeric: tabular-nums;
		color: var(--text-muted);
	}
	.avg {
		font-family: var(--font-display);
		font-size: var(--fs-16);
		font-weight: 600;
		color: var(--text);
	}
	@media (max-width: 1023px) {
		li,
		a {
			min-height: 48px;
		}
	}
	/* A narrow card: the bar moves under the label, full width. */
	@container (max-width: 440px) {
		li {
			grid-template-columns: minmax(0, 1fr) 2.8rem 2.2rem;
			row-gap: 0;
			padding-bottom: var(--sp-3);
		}
		.track {
			grid-column: 1 / -1;
			grid-row: 2;
		}
	}
</style>
