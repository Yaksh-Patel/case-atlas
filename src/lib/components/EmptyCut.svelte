<script lang="ts">
	// The site's empty-state voice (DESIGN.md §7): an empty slice card, dashed, with ghost rows.
	// Decorative: the heading and sentence beside it carry the meaning.
	let { title, rows = 3 }: { title: string; rows?: number } = $props();
</script>

<div class="empty-cut" aria-hidden="true" data-empty-cut>
	<div class="head">
		<span class="dot"></span>
		<span class="title">{title}</span>
	</div>
	{#each { length: rows } as _, i (i)}
		<div class="row" style="--w: {72 - i * 14}%; --d: {i * 40}ms">
			<span class="cell"></span><span class="cell short"></span>
		</div>
	{/each}
	<p class="count">0 rows</p>
</div>

<style>
	.empty-cut {
		padding: var(--sp-4);
		border: 1.5px dashed var(--border);
		border-radius: var(--radius);
		background: var(--surface-2);
		max-width: 420px;
	}
	.head {
		display: flex;
		/* A long title (the case list's filters) wraps; the dot stays on its first line. */
		align-items: baseline;
		gap: var(--sp-2);
		margin-bottom: var(--sp-3);
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.dot {
		flex: none;
		align-self: flex-start;
		margin-top: 0.55em;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		border: 1.5px solid var(--series-before);
	}
	.title {
		overflow-wrap: anywhere;
	}
	.row {
		display: flex;
		justify-content: space-between;
		gap: var(--sp-3);
		padding: 7px 0;
		border-top: 1px solid var(--border-soft);
		animation: rise var(--dur-entry) var(--ease) var(--d) backwards;
	}
	.cell {
		height: 8px;
		width: var(--w);
		border-radius: 4px;
		background: var(--bg-alt);
	}
	.cell.short {
		width: 18%;
	}
	.count {
		margin-top: var(--sp-2);
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
	}
</style>
