<script lang="ts">
	// A cut's chart type (CutCard, DESIGN.md §4): 16 px line icons in currentColor. Decorative: the
	// card prints the type's name beside it.
	let { view, size = 16 }: { view: string; size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
	{#if view === 'table'}
		<rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
		<path d="M1.5 6h13M1.5 9.5h13M6 6v7.5" />
	{:else if view === 'funnel'}
		<path d="M2 3h12M4 7h8M6 11h4" />
	{:else if view === 'bars'}
		<path d="M2 4h9M2 7h12M2 10h6M2 13h10" />
	{:else if view === 'tiles'}
		<rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1" />
		<rect x="9" y="1.5" width="5.5" height="5.5" rx="1" />
		<rect x="1.5" y="9" width="5.5" height="5.5" rx="1" />
		<rect x="9" y="9" width="5.5" height="5.5" rx="1" />
	{:else}
		<path d="M1.5 12 5.5 7.5 8.5 9.5 14.5 3.5" />
	{/if}
</svg>

<style>
	svg {
		flex: none;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
