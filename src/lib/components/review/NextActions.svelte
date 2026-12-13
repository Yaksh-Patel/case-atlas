<script lang="ts">
	// What next, once the case is completed (DESIGN.md §4 → NextActions): Retry case, Next case
	// (the next by number; chunk 4's remembered list query may refine it later), All cases.
	// `primary` picks which is the solid button: Next case when there is one, else Retry.
	import { resolve } from '$app/paths';

	let {
		next = null,
		onretry,
		layout = 'row'
	}: {
		next?: { slug: string; id: string; title: string } | null;
		onretry: () => void;
		/** row: the Desk footer; stack: the end of the phone column (the bar holds the primary). */
		layout?: 'row' | 'stack';
	} = $props();

	const all = `${resolve('/cases')}/`;
	const nextHref = $derived(next ? `${resolve('/cases')}/${next.slug}/` : null);
</script>

<nav class="next next--{layout}" aria-label="What next" data-next-actions>
	<button type="button" class="btn" class:btn--primary={!next} onclick={onretry}>Retry case</button>
	{#if next && nextHref}
		<a class="btn btn--primary" href={nextHref} data-next-case>Next case<span aria-hidden="true">→</span></a>
	{/if}
	<a class="btn link" href={all}>All cases</a>
</nav>

<style>
	.next {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-2);
	}
	.next .btn {
		flex: 1 1 auto;
		justify-content: center;
		text-decoration: none;
	}
	.link {
		border-color: transparent;
		background: none;
		color: var(--accent);
	}
	.next--stack {
		flex-direction: column;
	}
	@media (max-width: 1023px) {
		.next .btn {
			height: 48px;
		}
	}
</style>
