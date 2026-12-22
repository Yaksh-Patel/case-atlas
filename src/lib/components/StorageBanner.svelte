<script lang="ts">
	// PRODUCT.md → First visit and empty states: storage unavailable or full.
	let { what = 'Cases' }: { /** What still works on this page. */ what?: string } = $props();
</script>

<div class="banner" role="status" data-banner="storage">
	<p>Progress can't be saved in this browser. {what} still work, but nothing is kept after you close the tab.</p>
</div>

<style>
	.banner {
		margin-bottom: var(--sp-4);
		padding: var(--sp-2) var(--sp-4);
		border: 1px solid color-mix(in srgb, var(--warn) 35%, transparent);
		border-radius: var(--radius);
		background: var(--warn-soft);
		font-size: var(--fs-14);
	}
	p {
		margin: 0;
	}
</style>
