<script lang="ts">
	import { resolve } from '$app/paths';
	import { REPO_URL } from '#lib/site.ts';
	import AtlasSeries from './AtlasSeries.svelte';
</script>

<footer class="site-footer">
	<AtlasSeries />
	<div class="inner">
		<span>Case Atlas · code MIT · cases CC BY 4.0 · companies are fictional</span>
		<ul>
			<li><a href={`${resolve('/about')}/`}>About</a></li>
			<li><a href="{REPO_URL}/issues" target="_blank" rel="noopener">Feedback</a></li>
			<li><a href={REPO_URL} target="_blank" rel="noopener">GitHub</a></li>
			<li><a href="https://yaksh-patel.github.io/" target="_blank" rel="noopener">Yaksh Patel</a></li>
		</ul>
	</div>
</footer>

<style>
	.site-footer {
		border-top: 1px solid var(--border-soft);
		padding: 22px 0 calc(22px + env(safe-area-inset-bottom));
	}
	.inner {
		max-width: var(--wide);
		margin: 0 auto;
		padding: 0 var(--gutter);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 12px;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		letter-spacing: 0.04em;
		color: var(--text-muted);
	}
	ul {
		display: flex;
		flex-wrap: wrap;
		list-style: none;
		margin: 0 -10px;
	}
	a {
		display: inline-flex;
		align-items: center;
		min-height: 32px;
		padding: 0 10px;
		color: var(--text-muted);
	}
	a:hover {
		color: var(--accent);
	}
	@media (max-width: 1023px) {
		a {
			min-height: var(--tap);
			min-width: var(--tap);
		}
	}
</style>
