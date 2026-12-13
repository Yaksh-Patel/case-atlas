<script lang="ts">
	// Score by part (PRODUCT.md → Progress): the average share of each part's points over
	// completed cases, so a weak part shows. The synthesis bar is hatched (--self): it is your own
	// grading, and the hatch says so without relying on colour. Empty tracks with no data. Bars
	// grow from zero when the page has read storage (DESIGN.md §6, 40 ms apart).
	import type { PartShares } from '#lib/progress/stats.ts';

	let { parts }: { parts: PartShares | null } = $props();

	const ROWS = [
		{ key: 'investigation', label: 'Investigation', note: '' },
		{ key: 'answers', label: 'Checked answers', note: '' },
		{ key: 'synthesis', label: 'Synthesis', note: 'self-graded' }
	] as const;
	const pct = (v: number | null | undefined) => (v == null ? null : Math.round(v * 100));
</script>

<ul class="parts" data-part-bars>
	{#each ROWS as r, i (r.key)}
		{@const v = pct(parts?.[r.key])}
		<li data-part={r.key}>
			<span class="label">{r.label}{#if r.note}&nbsp;<span class="note">{r.note}</span>{/if}</span>
			<span class="track" aria-hidden="true"
				><span class="fill" class:self={r.key === 'synthesis'} style:width="{v ?? 0}%" style:--d="{i * 40}ms"></span></span
			>
			<span class="value">{v == null ? '–' : `${v}%`}</span>
		</li>
	{/each}
</ul>

<style>
	.parts {
		display: grid;
		gap: var(--sp-4);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: var(--sp-1) var(--sp-3);
		align-items: center;
	}
	.label {
		font-size: var(--fs-14);
		font-weight: 500;
	}
	.note {
		font-weight: 400;
		color: var(--text-muted);
	}
	.note::before {
		content: '· ';
	}
	.track {
		grid-column: 1;
		grid-row: 2;
		height: 10px;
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
	.fill.self {
		background: var(--self);
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--pass) 70%, transparent);
	}
	.value {
		grid-column: 2;
		grid-row: 1 / 3;
		min-width: 3.2rem;
		text-align: right;
		font-family: var(--font-display);
		font-size: var(--fs-20);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
</style>
