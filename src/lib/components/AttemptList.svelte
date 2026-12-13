<script lang="ts">
	// Recent attempts (PRODUCT.md → Progress): case · score · date, newest first, each linking to
	// that case's review. Rows are 48 px on phones.
	import { resolve } from '$app/paths';
	import { localDay } from '#lib/progress/complete.ts';
	import { dayLabel, type RecentAttempt } from '#lib/progress/stats.ts';
	import { tier } from '#lib/scoring/score.ts';

	let { attempts, today }: { attempts: RecentAttempt[]; today: string } = $props();
</script>

<ol class="attempts" data-attempts>
	{#each attempts as a (a.case.slug + a.completedAt)}
		<li>
			<a href={`${resolve('/cases/[slug]', { slug: a.case.slug })}/#review`}>
				<span class="id">#{a.case.id}</span>
				<span class="title">{a.case.title}</span>
			</a>
			<span class="score"><b>{a.total}</b> <span class="tier">{tier(a.total)}</span></span>
			<time datetime={a.completedAt}>{dayLabel(localDay(a.completedAt), today)}</time>
		</li>
	{/each}
</ol>

<style>
	.attempts {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto 7.5rem;
		align-items: center;
		gap: var(--sp-4);
		min-height: 44px;
		font-size: var(--fs-14);
	}
	li + li {
		border-top: 1px solid var(--border-soft);
	}
	a {
		display: flex;
		align-items: baseline;
		gap: var(--sp-2);
		min-height: 44px;
		padding: var(--sp-2) 0;
		color: var(--text);
	}
	a:hover {
		color: var(--accent);
	}
	.id {
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.title {
		line-height: 1.35;
	}
	.score {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
	}
	.tier {
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.score b {
		font-family: var(--font-display);
		font-size: var(--fs-16);
		font-variant-numeric: tabular-nums;
	}
	time {
		text-align: right;
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	@media (max-width: 599px) {
		li {
			grid-template-columns: minmax(0, 1fr) auto;
			gap: 0 var(--sp-3);
			padding: var(--sp-2) 0;
		}
		a {
			grid-column: 1 / -1;
			padding-bottom: 0;
		}
		time {
			text-align: left;
		}
		.score {
			grid-row: 2;
			grid-column: 2;
		}
		time {
			grid-row: 2;
			grid-column: 1;
		}
	}
</style>
