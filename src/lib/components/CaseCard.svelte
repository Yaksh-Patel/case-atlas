<script lang="ts">
	// One case in the list (DESIGN.md §4, Browsing): type icon + code, id, title, company and
	// industry, difficulty, minutes, and a status footer. The whole card is the link. `record` is
	// absent until the page has read this browser's progress, so the prerendered card (and a first
	// visit) shows no status at all.
	import { resolve } from '$app/paths';
	import { industryName, type CaseSummary } from '#lib/cases/data.ts';
	import { STEP_LABEL, tier, type CaseRecord } from '#lib/progress/status.ts';
	import TypeIcon from './TypeIcon.svelte';

	let { c, record, index = 0, stagger = false }: { c: CaseSummary; record?: CaseRecord; index?: number; stagger?: boolean } = $props();

	const status = $derived(record?.status);
	const difficulty = $derived(c.difficulty[0].toUpperCase() + c.difficulty.slice(1));
	// The ring's arc: circumference of r = 11.
	const C = 2 * Math.PI * 11;
</script>

<a
	class="card"
	class:going={status?.kind === 'in-progress'}
	class:stagger={stagger && index < 9}
	style:--i={index}
	href={`${resolve('/cases/[slug]', { slug: c.slug })}/`}
	data-case={c.slug}
>
	<span class="top">
		<span class="type"><TypeIcon type={c.type} size={18} /><span class="code">{c.type}</span></span>
		<span class="id">#{c.id}</span>
	</span>
	<span class="title">{c.title}</span>
	<span class="meta">{c.company} · {industryName(c.industry)}</span>
	<span class="foot">
		<span class="pill pill--{c.difficulty}">{difficulty}</span>
		<span class="min">{c.minutes} min</span>
		{#if status?.kind === 'in-progress'}
			<span class="status going-text" data-status="in-progress">
				In progress · {STEP_LABEL[status.step]}{#if status.step === 'investigate'}&nbsp;{status.cutsUsed}/{status.budget}{/if}
			</span>
		{:else if status?.kind === 'completed'}
			{@const total = Math.round(status.best.total)}
			<span class="status done" data-status="completed">
				<svg class="ring" viewBox="0 0 28 28" role="img" aria-label="Completed, best score {total} of 100">
					<circle class="track" cx="14" cy="14" r="11" />
					<circle class="arc" cx="14" cy="14" r="11" stroke-dasharray="{(C * total) / 100} {C}" />
				</svg>
				<span class="score" aria-hidden="true">{total}</span>
				<span class="tier">{tier(total)}</span>
			</span>
		{/if}
	</span>
</a>

<style>
	.card {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		height: 100%;
		min-height: 96px;
		padding: var(--sp-4);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--card-depth);
		color: var(--text);
		transition:
			transform var(--dur-feedback) var(--ease),
			box-shadow var(--dur-feedback) var(--ease),
			border-color var(--dur-feedback) var(--ease);
	}
	.card:hover {
		color: var(--text);
		border-color: var(--accent-line);
		transform: translateY(var(--lift));
		box-shadow: var(--lift-shadow);
	}
	.card:active {
		transform: translateY(0) scale(0.995);
	}
	/* In progress: an accent edge on the left. */
	.card.going::before {
		content: '';
		position: absolute;
		left: -1px;
		top: 10px;
		bottom: 10px;
		width: 3px;
		border-radius: 0 3px 3px 0;
		background: var(--accent);
	}

	/* Entry: the first nine rise in, 40 ms apart (DESIGN.md §6). CSS, so it also runs on the
	   prerendered page before hydration; reduced motion shows the final state at once. */
	.card.stagger {
		animation: rise var(--dur-entry) var(--ease) calc(var(--i) * 40ms) backwards;
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.card.stagger {
			animation: none;
		}
	}

	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-2);
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.type {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--accent);
	}
	.code {
		font-weight: 500;
		letter-spacing: 0.04em;
	}
	.title {
		font-family: var(--font-display);
		font-size: var(--fs-20);
		font-weight: 500;
		line-height: 1.3;
		letter-spacing: -0.01em;
		/* Long words wrap rather than overflow (DESIGN.md §5: never cut mid-word with an ellipsis). */
		overflow-wrap: break-word;
	}
	.meta {
		font-size: var(--fs-14);
		color: var(--text-muted);
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-2) var(--sp-3);
		margin-top: auto;
		padding-top: var(--sp-1);
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.status {
		margin-left: auto;
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.going-text {
		color: var(--accent);
	}
	.ring {
		width: 28px;
		height: 28px;
		transform: rotate(-90deg);
	}
	.ring circle {
		fill: none;
		stroke-width: 3;
	}
	.track {
		stroke: var(--bg-alt);
	}
	.arc {
		stroke: var(--pass);
		stroke-linecap: round;
	}
	.score {
		font-weight: 600;
		color: var(--text);
	}
	.tier {
		color: var(--text-muted);
	}

	@media (max-width: 599px) {
		.title {
			font-size: 1.125rem;
		}
	}
</style>
