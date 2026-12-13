<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import EmptyCut from '#lib/components/EmptyCut.svelte';
	import PageMeta from '#lib/components/PageMeta.svelte';

	const notFound = $derived(page.status === 404);
</script>

<PageMeta
	title="{notFound ? 'Not found' : 'Error'} · Case Atlas"
	description="This page isn't part of Case Atlas, a free site for practising analytics cases."
	noindex
	canonical={false}
/>

<section class="wrap wrap--read err">
	<div class="zero">
		<EmptyCut title={notFound ? 'Pages where path = this address' : 'This page, as rendered'} />
	</div>
	<span class="kicker">{page.status}</span>
	<h1 class="page-title">{notFound ? "This cut isn't in the case file" : 'Something went wrong'}</h1>
	<p class="lede">
		{notFound
			? "That link doesn't match any page here. It may have moved, or the address has a typo."
			: (page.error?.message ?? 'An unexpected error happened.')}
	</p>
	<div class="actions">
		<a class="btn btn--primary" href={`${resolve('/cases')}/`}>Browse cases</a>
		<a class="btn" href={resolve('/')}>Home</a>
	</div>
</section>

<style>
	.err {
		padding-top: var(--sp-7);
		padding-bottom: 96px;
	}
	.zero {
		margin-bottom: var(--sp-6);
	}
	h1 {
		margin: 10px 0 14px;
	}
	.lede {
		color: var(--text-muted);
		max-width: var(--measure);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		margin-top: 28px;
	}
</style>
