<script lang="ts">
	// The chart-type icon in a slice card's header (DESIGN.md §4): 1.5 px line, currentColor.
	// Decorative; the card's title says what the cut is.
	import type { CutData } from '#lib/case-kit/types.ts';

	let { view, size = 18 }: { view: CutData['view']; size?: number } = $props();
</script>

<svg class="view-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
	{#if view === 'table'}
		<rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
		<path d="M3.5 9.5h17M3.5 14.5h17M9.5 4.5v15" />
	{:else if view === 'funnel'}
		<path d="M4 5.5h16M6 10h12M8 14.5h8M10 19h4" stroke-width="2.5" stroke-linecap="round" />
	{:else if view === 'bars'}
		<path d="M4 6h9M4 9.5h14M4 14.5h7M4 18h12" stroke-width="2" stroke-linecap="round" />
	{:else if view === 'tiles'}
		<rect x="3.5" y="3.5" width="7" height="7" rx="1.2" />
		<rect x="13.5" y="3.5" width="7" height="7" rx="1.2" />
		<rect x="3.5" y="13.5" width="7" height="7" rx="1.2" />
		<rect x="13.5" y="13.5" width="7" height="7" rx="1.2" />
	{:else}
		<path d="M3 17l5-6 4 3 4-7 5 4" stroke-linejoin="round" stroke-linecap="round" />
		<path d="M3 20.5h18" />
	{/if}
</svg>

<style>
	.view-icon {
		flex: none;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
	}
</style>
