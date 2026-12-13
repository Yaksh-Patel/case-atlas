<script lang="ts">
	// Progress (PRODUCT.md → Progress). Chunk 3 placeholder; the store and the page are chunk 8.
	import { resolve } from '$app/paths';
	import EmptyCut from '#lib/components/EmptyCut.svelte';
	import PageMeta from '#lib/components/PageMeta.svelte';
</script>

<PageMeta title="Progress · Case Atlas" description="Your Case Atlas progress, saved in this browser." noindex />

<div class="wrap progress">
	<h1 class="page-title">Your progress</h1>
	<div class="empty">
		<EmptyCut title="Completed attempts" />
		<div>
			<p>No attempts yet. Finish a case and your scores show up here.</p>
			<a class="btn btn--primary" href={`${resolve('/cases')}/`}>Browse cases</a>
		</div>
	</div>
	<p class="note">
		Progress is saved in this browser only. Clearing site data, private windows, or (on Safari) not
		visiting for 7 days can erase it.
	</p>
</div>

<style>
	.progress {
		padding-top: var(--sp-6);
		padding-bottom: var(--sp-7);
	}
	h1 {
		margin-bottom: var(--sp-5);
	}
	.empty {
		display: grid;
		grid-template-columns: minmax(0, 420px) minmax(0, 1fr);
		align-items: center;
		gap: var(--sp-5);
	}
	.empty p {
		margin-bottom: var(--sp-4);
	}
	.note {
		margin-top: var(--sp-6);
		max-width: var(--measure);
		font-size: var(--fs-14);
		color: var(--text-muted);
	}
	@media (max-width: 767px) {
		.empty {
			grid-template-columns: 1fr;
		}
	}
</style>
