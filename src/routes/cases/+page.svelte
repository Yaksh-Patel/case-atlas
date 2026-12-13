<script lang="ts">
	// Case list (PRODUCT.md → Case list; DESIGN.md §3 and §4). The prerendered HTML is the first
	// visit view: every case, unfiltered, no status marks. Once hydrated the page reads the filters
	// from the URL (or, on a bare /cases/, the last query from prefs) and this browser's progress.
	//
	// The filters live in this component's state, and the URL follows it (shallow, replace: a
	// filter change never adds a history entry). While the filters sheet is open the URL waits:
	// the sheet owns a history entry, and Back has to land on the list as it was underneath.
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { flip } from 'svelte/animate';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import CaseCard from '#lib/components/CaseCard.svelte';
	import EmptyCut from '#lib/components/EmptyCut.svelte';
	import FilterBar from '#lib/components/FilterBar.svelte';
	import PageMeta from '#lib/components/PageMeta.svelte';
	import { cases, caseTypes, industries } from '#lib/cases/data.ts';
	import { EMPTY_FILTERS, applyFilters, emptyCutTitle, isFiltered, parseQuery, pickRandom, toQuery, type FilterState, type ListTaxonomy, type Records } from '#lib/filters.ts';
	import { ms } from '#lib/motion.ts';
	import { readPrefs, writePrefs } from '#lib/prefs.ts';
	import { readRecords } from '#lib/progress/status.ts';

	const tax: ListTaxonomy = { types: caseTypes, industries };

	let filters = $state.raw<FilterState>(EMPTY_FILTERS);
	let records = $state.raw<Records>({});
	let ready = $state(false);
	// Cards stagger in on first paint only; after the first change they fade and FLIP instead.
	let changed = $state(false);
	let sheetOpen = $state(false);

	const visible = $derived(applyFilters(cases, filters, records, tax));
	const filtered = $derived(isFiltered(filters));
	const noun = (n: number) => (n === 1 ? 'case' : 'cases');
	const completed = $derived(Object.values(records).filter((r) => r.status.kind === 'completed').length);
	const typeCount = new Set(cases.map((c) => c.type)).size;
	const industryCount = new Set(cases.map((c) => c.industry)).size;
	const summary = $derived(
		[
			`${cases.length} ${noun(cases.length)}`,
			`${typeCount} ${typeCount === 1 ? 'type' : 'types'}`,
			`${industryCount} ${industryCount === 1 ? 'industry' : 'industries'}`,
			...(completed ? [`${completed} completed`] : [])
		].join(' · ')
	);

	function readProgress() {
		records = readRecords(cases);
	}

	/** Filters from the URL, or the remembered query when the URL has none. */
	function load(url: URL) {
		let query = url.search.slice(1);
		if (!query) query = readPrefs().listQuery ?? '';
		filters = parseQuery(new URLSearchParams(query), tax);
		const canonical = toQuery(filters);
		if (url.search) writePrefs({ listQuery: canonical });
		ready = true;
		writeUrl();
	}

	/** The URL catches up with the state (shallow, so nothing reloads; replace, so no entry). */
	function writeUrl() {
		if (sheetOpen) return;
		const query = toQuery(filters);
		if (location.search.slice(1) === query) return;
		goto(`${location.pathname}${query ? `?${query}` : ''}`, { shallow: true, replace: true, state: { ...page.state } });
	}

	function apply(next: FilterState) {
		changed = true;
		filters = next;
		writePrefs({ listQuery: toQuery(next) });
		writeUrl();
	}

	function clearAll() {
		apply({ ...EMPTY_FILTERS, sort: filters.sort });
		// The button that was pressed goes away; keep the keyboard on the page.
		document.querySelector<HTMLInputElement>('.searchbox input')?.focus();
	}

	function random() {
		const pick = pickRandom(visible, records);
		if (pick) goto(`${resolve('/cases/[slug]', { slug: pick.slug })}/`);
	}

	onMount(() => {
		readProgress();
		// Another tab finished or reset a case.
		const onStorage = (e: StorageEvent) => {
			if (e.key === null || e.key.startsWith('case-atlas:v1:')) readProgress();
		};
		addEventListener('storage', onStorage);
		return () => removeEventListener('storage', onStorage);
	});

	// Runs on arrival (enter, link, or Back from a case) and on a fresh visit to /cases/ while
	// here (the header link). Shallow updates are our own writes, and a popstate while already
	// here is the filters sheet's entry: neither changes the filters.
	afterNavigate((nav) => {
		if (nav.to?.route.id !== '/cases') return;
		if (ready && (nav.shallow || nav.type === 'popstate')) return;
		load(nav.to.url);
	});
</script>

<PageMeta title="Cases · Case Atlas" description="Every case on Case Atlas: metric diagnosis, experiments, policy tuning and more, across industries." />

<div class="wrap list" data-ready={ready || undefined}>
	<div class="title-row">
		<h1 class="page-title">Cases</h1>
		<p class="summary">{summary}</p>
	</div>

	<FilterBar {filters} {cases} {records} shown={visible.length} onchange={apply} onrandom={random} bind:sheetOpen onsheetclosed={writeUrl} />

	<!-- Only the count is live: the chips would be read out on every change. -->
	<p class="shown" aria-live="polite" data-shown>
		{#if filtered}<b>{visible.length}</b> of {cases.length} {noun(cases.length)}{:else}{visible.length} {noun(visible.length)}{/if}
	</p>

	{#if visible.length}
		<ul class="grid" aria-label="Cases">
			{#each visible as c, i (c.slug)}
				<li animate:flip={{ duration: ms(240) }} in:fade={{ duration: changed ? ms(180) : 0 }}>
					<CaseCard {c} record={records[c.slug]} index={i} stagger={!changed} />
				</li>
			{/each}
		</ul>
	{:else}
		<div class="empty" in:fade={{ duration: ms(200) }}>
			<div class="zero"><EmptyCut title={emptyCutTitle(filters, tax)} /></div>
			<div class="say">
				<h2>No cases match</h2>
				<p>Nothing fits every filter at once. Remove one, or start again.</p>
				<button type="button" class="btn btn--primary" onclick={clearAll}>Clear filters</button>
			</div>
		</div>
	{/if}
</div>

<style>
	.list {
		padding-top: var(--sp-6);
		padding-bottom: var(--sp-7);
	}
	.title-row {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--sp-1) var(--sp-4);
		margin-bottom: var(--sp-4);
	}
	.summary {
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.shown {
		margin: var(--sp-4) 0 var(--sp-3);
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 500;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.shown b {
		font-weight: 600;
		color: var(--accent);
	}
	.grid {
		list-style: none;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 20px;
	}
	@media (max-width: 1279px) {
		.grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 16px;
		}
	}
	@media (max-width: 599px) {
		.list {
			padding-top: var(--sp-5);
		}
		.title-row {
			flex-direction: column;
			gap: var(--sp-1);
		}
		.grid {
			grid-template-columns: 1fr;
			gap: 12px;
		}
	}

	.empty {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-5) var(--sp-6);
		padding: var(--sp-5) 0;
	}
	.zero {
		flex: 1 1 280px;
		max-width: 420px;
	}
	.say {
		flex: 1 1 260px;
	}
	.say h2 {
		font-size: var(--fs-26);
		margin-bottom: var(--sp-2);
	}
	.say p {
		color: var(--text-muted);
		margin-bottom: var(--sp-4);
	}
</style>
