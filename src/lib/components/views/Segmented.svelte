<script lang="ts">
	// A small segmented control: the table's metric-group switcher and the funnel's segment
	// switcher. Toggle buttons (aria-pressed) in a labelled group rather than tabs: picking one
	// changes what the view below shows, it doesn't move to another panel.
	let {
		options,
		value = $bindable(),
		label
	}: {
		options: { id: string; label: string }[];
		value: string;
		/** The group's accessible name ("Columns to show"). */
		label: string;
	} = $props();
</script>

<div class="seg" role="group" aria-label={label}>
	{#each options as o (o.id)}
		<button type="button" aria-pressed={value === o.id} onclick={() => (value = o.id)}>{o.label}</button>
	{/each}
</div>

<style>
	.seg {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-1);
	}
	button {
		min-height: 32px;
		padding: 0 var(--sp-3);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--text-muted);
		font-size: var(--fs-13);
		font-weight: 500;
		line-height: 1.2;
		cursor: pointer;
		transition:
			background var(--dur-feedback) var(--ease),
			border-color var(--dur-feedback) var(--ease),
			color var(--dur-feedback) var(--ease);
	}
	button:hover {
		border-color: var(--accent);
		color: var(--text);
	}
	/* Pressed: filled and bold, so the state isn't colour alone. */
	button[aria-pressed='true'] {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--text);
		font-weight: 600;
	}
	/* Narrow container: buttons share each row, so a wrapped control reads as a grid, not a
	   ragged line with one button left over. */
	@container (max-width: 599px) {
		button {
			flex: 1 1 auto;
		}
	}
	@media (max-width: 1023px) {
		button {
			min-height: var(--tap);
			min-width: var(--tap);
			font-size: var(--fs-14);
		}
	}
</style>
