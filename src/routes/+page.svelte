<script lang="ts">
	// Home (PRODUCT.md → Home, DESIGN.md §3). The prerendered page is the first-visit view
	// ("Start with" the easiest case left, a dashed ring, every count at 0); this browser's progress fills in
	// after mount, and again when another tab changes it.
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import PageMeta from '#lib/components/PageMeta.svelte';
	import ProgressSummary from '#lib/components/ProgressSummary.svelte';
	import StorageBanner from '#lib/components/StorageBanner.svelte';
	import TypeIcon from '#lib/components/TypeIcon.svelte';
	import TypeTile from '#lib/components/TypeTile.svelte';
	import { cases, caseTypes, industries, industryName, typeInfo } from '#lib/cases/data.ts';
	import { readLocal, type LocalProgress } from '#lib/progress/local.ts';
	import { byIndustry, byType, nextUp, overview, plural } from '#lib/progress/stats.ts';
	import { STEP_LABEL } from '#lib/progress/status.ts';
	import { emptySnapshot } from '#lib/progress/store.ts';

	let local = $state.raw<LocalProgress | null>(null);
	const snap = $derived(local?.snap ?? emptySnapshot());
	const o = $derived(local ? overview(cases, snap) : null);
	const next = $derived(nextUp(cases, snap));
	const types = $derived(byType(cases, snap, caseTypes));
	const inds = $derived(byIndustry(cases, snap, industries));

	const list = `${resolve('/cases')}/`;
	const caseHref = (slug: string) => `${resolve('/cases/[slug]', { slug })}/`;
	const difficulty = (d: string) => d[0].toUpperCase() + d.slice(1);

	onMount(() => {
		local = readLocal();
		// Another tab finished, imported or reset something.
		const onStorage = (e: StorageEvent) => {
			if (e.key === null || e.key.startsWith('case-atlas:v1:')) local = readLocal();
		};
		addEventListener('storage', onStorage);
		return () => removeEventListener('storage', onStorage);
	});
</script>

<PageMeta
	title="Case Atlas: practise analytics cases"
	description="Free analytics case practice: diagnose a metric drop under a data budget, read an experiment, tune a policy. Numbers that add up, no sign-up."
/>

<div class="wrap home" data-ready={local ? 'true' : undefined}>
	<div class="title-row">
		<div class="intro">
			<h1 class="page-title">Practise analytics cases</h1>
			<p class="sub">Pick which data to open, commit to an answer, then see how the numbers work out.</p>
		</div>
		<!-- Secondary: the hero's Start / Continue is the page's one primary action. -->
		<a class="btn" href={list}>Browse cases</a>
	</div>

	{#if local && !local.writable}<StorageBanner />{/if}

	<div class="top">
		<section class="hero block" style:--i={0} aria-labelledby="hero-kicker" data-next={next.kind}>
			{#if next.kind === 'continue'}
				{@const c = next.case}
				<h2 class="kicker" id="hero-kicker">Pick up where you left off</h2>
				<p class="id"><TypeIcon type={c.type} size={18} /> #{c.id} · {c.type} · {typeInfo(c.type)?.name}</p>
				<p class="title" id="hero-title">{c.title}</p>
				<p class="meta" data-hero-step>
					<span>Step: {STEP_LABEL[next.step]}</span>{#if next.step !== 'brief'}<span>·</span><span
							>cuts used <span class="mono">{next.cutsUsed} / {c.budget}</span></span
						>{/if}
				</p>
				<a class="btn btn--primary go" href={caseHref(c.slug)} aria-describedby="hero-title">Continue</a>
			{:else if next.kind === 'start'}
				{@const c = next.case}
				<h2 class="kicker" id="hero-kicker">{next.first ? 'Start with' : 'Up next'}</h2>
				<p class="id"><TypeIcon type={c.type} size={18} /> #{c.id} · {c.type} · {typeInfo(c.type)?.name}</p>
				<p class="title" id="hero-title">{c.title}</p>
				<p class="meta">
					{c.company} · {industryName(c.industry)} · {difficulty(c.difficulty)} · {c.minutes} min
				</p>
				<a class="btn btn--primary go" href={caseHref(c.slug)} aria-describedby="hero-title">Start case</a>
			{:else if next.kind === 'done'}
				<h2 class="kicker" id="hero-kicker">All done</h2>
				<p class="title" id="hero-title">
					You've completed every case. Average score <span class="mono">{Math.round(next.averageBest)}</span>.
				</p>
				<p class="meta plain">Lowest: #{next.lowest.id} {next.lowest.title}, best <span class="mono">{next.lowestScore}</span></p>
				<a class="btn btn--primary go" href={caseHref(next.lowest.slug)}>Retry your lowest score</a>
			{:else}
				<h2 class="kicker" id="hero-kicker">Cases are on the way</h2>
				<p class="title">Nothing to practise yet.</p>
			{/if}
		</section>

		<section class="card block yours" style:--i={1} aria-labelledby="yours-h" data-your-progress>
			<h2 id="yours-h"><a class="stretch" href={`${resolve('/progress')}/`}>Your progress</a></h2>
			<ProgressSummary {o} total={cases.length} compact />
		</section>
	</div>

	<section class="block" style:--i={2} aria-labelledby="types-h">
		<h2 id="types-h">By case type</h2>
		<ul class="types">
			{#each types as t, i (t.key)}
				<li>
					<TypeTile
						code={t.key}
						name={t.label}
						skill={t.skill}
						done={local ? t.done : null}
						total={t.total}
						href={`${list}?type=${t.key.toLowerCase()}`}
						index={i}
					/>
				</li>
			{/each}
		</ul>
	</section>

	<section class="block" style:--i={3} aria-labelledby="ind-h">
		<h2 id="ind-h">By industry</h2>
		<ul class="chips">
			{#each inds as g (g.key)}
				<li>
					<a class="chip" href={`${list}?industry=${g.key}`} data-industry={g.key}
						>{g.label} <span class="n"><span class="visually-hidden">completed </span>{local ? g.done : 0} / {g.total}</span></a
					>
				</li>
			{/each}
		</ul>
	</section>
</div>

<style>
	.home {
		padding-top: var(--sp-6);
		padding-bottom: var(--sp-7);
	}
	.title-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-3) var(--sp-4);
		margin-bottom: var(--sp-5);
	}
	/* What a case is, in one line: beside the h1 when there's room, under it otherwise. */
	.intro {
		display: flex;
		flex: 1 1 0;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--sp-1) var(--sp-4);
		min-width: min(100%, 300px);
	}
	.sub {
		font-size: var(--fs-16);
		color: var(--text-muted);
	}
	/* Just small enough to share the h1's line with the button inside --wide. */
	@media (min-width: 1280px) {
		.sub {
			font-size: 0.95rem;
		}
	}
	@media (max-width: 599px) {
		.title-row {
			row-gap: var(--sp-2);
			margin-bottom: var(--sp-4);
		}
	}
	@media (max-width: 1023px) {
		.sub {
			font-size: var(--fs-14);
		}
	}
	h2 {
		margin: 0 0 var(--sp-3);
		font-size: var(--fs-20);
	}
	/* Page blocks rise in, 60 ms apart (DESIGN.md §6). CSS, so it runs on the prerendered page. */
	.block {
		animation: rise var(--dur-entry) var(--ease) calc(var(--i) * 60ms) backwards;
	}
	.home > .block {
		margin-top: var(--sp-6);
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
	}

	/* 1024 and up: Continue 7 columns + Progress 5 (DESIGN.md §3). */
	.top {
		display: grid;
		grid-template-columns: repeat(12, minmax(0, 1fr));
		gap: 20px;
	}
	.hero {
		grid-column: span 7;
	}
	.yours {
		grid-column: span 5;
	}
	@media (max-width: 1023px) {
		.top {
			gap: var(--sp-4);
		}
		.hero,
		.yours {
			grid-column: 1 / -1;
		}
	}

	.hero,
	.card {
		position: relative;
		padding: var(--sp-5);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: var(--surface);
		box-shadow: var(--card-depth);
	}
	.card {
		border-radius: var(--radius);
		transition:
			transform var(--dur-feedback) var(--ease),
			box-shadow var(--dur-feedback) var(--ease),
			border-color var(--dur-feedback) var(--ease);
	}
	/* The one hero surface on the page. */
	.hero {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		box-shadow:
			var(--card-depth),
			0 0 0 6px var(--hero-glow);
	}
	.hero p {
		margin: 0;
	}
	.hero .kicker {
		margin: 0;
		font-size: var(--fs-13);
	}
	.id,
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 var(--sp-2);
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.meta.plain {
		display: block;
	}
	.mono {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}
	.hero .title {
		font-family: var(--font-display);
		font-size: var(--fs-26);
		font-weight: 500;
		line-height: 1.25;
		max-width: 28ch;
	}
	.go {
		align-self: flex-start;
		margin-top: auto;
	}
	.hero .meta {
		margin-bottom: var(--sp-4);
	}

	/* The whole card is the link to /progress/, named by its heading. */
	.stretch {
		display: inline-flex;
		align-items: center;
		color: var(--text);
	}
	/* Its ::after covers the card, but the link's own box is what touch checks measure. */
	@media (max-width: 1023px) {
		.stretch {
			min-height: var(--tap);
		}
		.yours h2 {
			margin-top: -6px;
		}
	}
	.stretch::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
	}
	.yours:hover {
		border-color: var(--accent-line);
		transform: translateY(var(--lift));
		box-shadow: var(--lift-shadow);
	}
	.yours:hover .stretch {
		color: var(--accent);
	}
	.yours:has(.stretch:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 3px;
	}
	.stretch:focus-visible {
		outline: none;
	}

	.types,
	.chips {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.types {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 20px;
	}
	@media (max-width: 1023px) {
		.types {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: var(--sp-4);
		}
	}
	@media (max-width: 599px) {
		.types {
			grid-template-columns: 1fr;
			gap: var(--sp-2);
		}
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-2);
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		min-height: 36px;
		padding: 0 var(--sp-3);
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
		font-size: var(--fs-14);
		transition:
			border-color var(--dur-feedback) var(--ease),
			color var(--dur-feedback) var(--ease);
	}
	.chip:hover {
		border-color: var(--accent);
		color: var(--accent);
	}
	.chip .n {
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	@media (max-width: 1023px) {
		.chip {
			min-height: var(--tap);
		}
	}
	@media (max-width: 599px) {
		.home {
			padding-top: var(--sp-5);
		}
		.hero,
		.card {
			padding: var(--sp-4);
		}
		.hero .title {
			font-size: var(--fs-20);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.block {
			animation: none;
		}
	}
</style>
