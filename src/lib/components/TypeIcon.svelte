<script lang="ts">
	// Case-type icons (DESIGN.md §1): 24 px, 1.5 px line, currentColor. Types have an icon and a
	// mono code, never a colour of their own. Decorative: callers print the code or name beside it.
	import type { CaseType } from '#lib/case-kit/types.ts';

	let { type, size = 24 }: { type: CaseType | string; size?: number } = $props();
</script>

<svg class="type-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
	{#if type === 'RCA'}
		<!-- a split bar -->
		<rect x="4" y="5" width="16" height="5" rx="1" />
		<rect x="4" y="14" width="9" height="5" rx="1" />
		<path d="M13 14v5M16 14h4v5h-4" stroke-dasharray="2 1.5" />
	{:else if type === 'EXP'}
		<!-- two diverging lines -->
		<path d="M3 18 9 12l12-6M9 12l12 5" />
		<circle cx="9" cy="12" r="1.6" />
	{:else if type === 'POL'}
		<!-- a slider -->
		<path d="M3 12h18" />
		<circle cx="14" cy="12" r="3" />
		<path d="M6 9v6M19 9v6" />
	{:else if type === 'PRC'}
		<!-- a tag -->
		<path d="M3.5 12.5V4.5h8l9 9-8 8z" stroke-linejoin="round" />
		<circle cx="8" cy="9" r="1.6" />
	{:else if type === 'MET'}
		<!-- a tree -->
		<rect x="9" y="3" width="6" height="4" rx="1" />
		<rect x="3" y="17" width="6" height="4" rx="1" />
		<rect x="15" y="17" width="6" height="4" rx="1" />
		<path d="M12 7v5M6 17v-5h12v5" />
	{:else}
		<!-- SIZ: nested squares -->
		<rect x="3" y="3" width="18" height="18" rx="1.5" />
		<rect x="7" y="9" width="10" height="10" rx="1" />
		<rect x="10" y="13" width="5" height="5" rx="0.8" />
	{/if}
</svg>

<style>
	.type-icon {
		flex: none;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
	}
</style>
