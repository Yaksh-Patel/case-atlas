<script lang="ts">
	// The case list's filters (DESIGN.md §4, FilterBar; PRODUCT.md → Case list).
	// ≥ 1280: one line, inside the card grid's width: search · type chips (code and count) ·
	// Industry · Difficulty · Status · Sort (an icon and the value) · Random (an icon).
	// 1024–1279: the same on two lines. Under 1024: search (full width), then Filters (n), Sort and
	// Random; the facets move into a BottomSheet with a sticky "Show n cases" button.
	// Below the bar, only while something is filtered, the active filters as removable chips (one
	// sideways-scrolling row with edge fades on phones).
	import { tick, untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { caseTypes, industries, type CaseSummary } from '#lib/cases/data.ts';
	import {
		DIFFICULTIES,
		SORTS,
		STATUSES,
		EMPTY_FILTERS,
		facetCounts,
		facetOrder,
		isFiltered,
		pickCount,
		toggle,
		type Facet,
		type FilterState,
		type ListTaxonomy,
		type Records,
		type SortKey
	} from '#lib/filters.ts';
	import { ms } from '#lib/motion.ts';
	import BottomSheet from './BottomSheet.svelte';
	import MultiSelect from './MultiSelect.svelte';
	import TypeIcon from './TypeIcon.svelte';

	let {
		filters,
		cases,
		records,
		shown,
		onchange,
		onrandom,
		sheetOpen = $bindable(false),
		onsheetclosed
	}: {
		filters: FilterState;
		cases: readonly CaseSummary[];
		records: Records;
		/** How many cases the current filters leave (for "Show n cases"). */
		shown: number;
		onchange: (next: FilterState) => void;
		onrandom: () => void;
		sheetOpen?: boolean;
		onsheetclosed?: () => void;
	} = $props();

	const tax: ListTaxonomy = { types: caseTypes, industries };
	const order = facetOrder(tax);
	const update = (patch: Partial<FilterState>) => onchange({ ...filters, ...patch });

	const counts = (facet: Facet) => facetCounts(facet, order[facet], cases, filters, records, tax);
	const typeCounts = $derived(counts('type'));
	const industryCounts = $derived(counts('industry'));
	const diffCounts = $derived(counts('difficulty'));
	const statusCounts = $derived(counts('status'));

	// Only the types and industries that have cases (plus any picked from a link), so the bar
	// doesn't fill with options that can only ever say 0.
	const typeOptions = $derived(caseTypes.filter((t) => cases.some((c) => c.type === t.code) || filters.type.includes(t.code)));
	const industryOptions = $derived(industries.filter((i) => cases.some((c) => c.industry === i.slug) || filters.industry.includes(i.slug)));

	const filtered = $derived(isFiltered(filters));
	const picks = $derived(pickCount(filters));

	// ---- Search: typed text updates the filters after a short pause ----
	let searchText = $state('');
	let sentQ = '';
	let searchBox: HTMLInputElement | undefined = $state();
	let timer: ReturnType<typeof setTimeout> | undefined;
	// Follow outside changes (restore from the URL, Clear) without undoing text typed since.
	$effect(() => {
		const q = filters.q;
		untrack(() => {
			if (q !== sentQ) {
				clearTimeout(timer);
				searchText = q;
				sentQ = q;
			}
		});
	});
	function onSearchInput() {
		clearTimeout(timer);
		timer = setTimeout(() => {
			sentQ = searchText.trim();
			update({ q: sentQ });
		}, 160);
	}
	$effect(() => () => clearTimeout(timer));

	function clearAll() {
		clearTimeout(timer);
		onchange({ ...EMPTY_FILTERS, sort: filters.sort });
	}

	// ---- Active filter chips, in the order the controls appear ----
	const typeName = (code: string) => caseTypes.find((t) => t.code === code)?.name ?? code;
	const active = $derived([
		...filters.type.map((v) => ({ key: `t:${v}`, text: v, label: `${v} (${typeName(v)})`, remove: () => update({ type: filters.type.filter((x) => x !== v) }) })),
		...filters.industry.map((v) => {
			const text = industries.find((i) => i.slug === v)?.name ?? v;
			return { key: `i:${v}`, text, label: text, remove: () => update({ industry: filters.industry.filter((x) => x !== v) }) };
		}),
		...filters.difficulty.map((v) => {
			const text = DIFFICULTIES.find((d) => d.slug === v)?.label ?? v;
			return { key: `d:${v}`, text, label: text, remove: () => update({ difficulty: filters.difficulty.filter((x) => x !== v) }) };
		}),
		...filters.status.map((v) => {
			const text = STATUSES.find((s) => s.slug === v)?.label ?? v;
			return { key: `s:${v}`, text, label: text, remove: () => update({ status: filters.status.filter((x) => x !== v) }) };
		}),
		...(filters.q.trim() ? [{ key: 'q', text: `“${filters.q.trim()}”`, label: `search ${filters.q.trim()}`, remove: () => update({ q: '' }) }] : [])
	]);

	let activeRow: HTMLElement | undefined = $state();
	let filtersButton: HTMLButtonElement | undefined = $state();
	/** Removes one chip and moves focus to its neighbour (or the search box), not to <body>. */
	async function removeChip(remove: () => void, i: number) {
		remove();
		await tick();
		const tags = [...(activeRow?.querySelectorAll<HTMLElement>('.tag') ?? [])].filter((t) => !t.closest('[inert]'));
		(tags[Math.min(i, tags.length - 1)] ?? searchBox)?.focus();
	}

	// Edge fades on the sideways-scrolling chip row: only on a side with more chips to see.
	let scroller: HTMLElement | undefined = $state();
	let fadeL = $state(false);
	let fadeR = $state(false);
	function edges() {
		if (!scroller) return;
		const { scrollLeft, scrollWidth, clientWidth } = scroller;
		fadeL = scrollLeft > 2;
		fadeR = scrollLeft + clientWidth < scrollWidth - 2;
	}
	$effect(() => {
		void active.length;
		if (!scroller) return;
		edges();
		const ro = new ResizeObserver(edges);
		ro.observe(scroller);
		return () => ro.disconnect();
	});

	// The sheet is for touch layouts; if the window grows past 1024 with it open, the inline bar
	// takes over.
	$effect(() => {
		if (!sheetOpen) return;
		const mq = matchMedia('(min-width: 1024px)');
		const off = () => mq.matches && (sheetOpen = false);
		mq.addEventListener('change', off);
		return () => mq.removeEventListener('change', off);
	});

	const noun = (n: number) => (n === 1 ? 'case' : 'cases');
	const sortLabel = $derived(SORTS.find((s) => s.slug === filters.sort)?.label ?? '');
</script>

{#snippet sortSelect()}
	<label class="sort">
		<span class="sort-word">Sort</span>
		<svg class="sort-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v10M2.5 10.5 5 13l2.5-2.5M11 13V3M8.5 5.5 11 3l2.5 2.5" /></svg>
		<select value={filters.sort} onchange={(e) => update({ sort: e.currentTarget.value as SortKey })} aria-label="Sort cases">
			{#each SORTS as s (s.slug)}
				<option value={s.slug}>{s.label}</option>
			{/each}
		</select>
		<svg class="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" /></svg>
	</label>
{/snippet}

<div class="bar" role="search" aria-label="Filter cases">
	<div class="line line1">
		<label class="searchbox">
			<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></svg>
			<input
				aria-label="Search cases"
				bind:this={searchBox}
				bind:value={searchText}
				oninput={onSearchInput}
				onkeydown={(e) => {
					if (e.key === 'Escape' && searchText) {
						e.preventDefault();
						searchText = '';
						onSearchInput();
					}
				}}
				type="search"
				placeholder="Title, company, skill"
				autocomplete="off"
				spellcheck="false"
				enterkeyhint="search"
			/>
		</label>

		<div class="chips wide" role="group" aria-label="Case type">
			{#each typeOptions as t (t.code)}
				{@const on = filters.type.includes(t.code)}
				<button type="button" class="chip" class:on aria-pressed={on} title={t.name} onclick={() => update({ type: toggle(filters.type, t.code, order.type) })}>
					<span class="chip-icon"><TypeIcon type={t.code} size={16} /></span>{t.code}<span class="visually-hidden">{t.name}</span>
					<span class="n">{typeCounts[t.code]}</span>
				</button>
			{/each}
		</div>
	</div>

	<div class="line line2">
		<div class="selects wide">
			<MultiSelect
				label="Industry"
				options={industryOptions.map((i) => ({ slug: i.slug, label: i.name, count: industryCounts[i.slug] }))}
				selected={filters.industry}
				ontoggle={(slug) => update({ industry: toggle(filters.industry, slug, order.industry) })}
				onclear={() => update({ industry: [] })}
			/>
			<MultiSelect
				label="Difficulty"
				options={DIFFICULTIES.map((d) => ({ ...d, count: diffCounts[d.slug] }))}
				selected={filters.difficulty}
				ontoggle={(slug) => update({ difficulty: toggle(filters.difficulty, slug as (typeof order.difficulty)[number], order.difficulty) })}
				onclear={() => update({ difficulty: [] })}
			/>
			<MultiSelect
				label="Status"
				options={STATUSES.map((s) => ({ ...s, count: statusCounts[s.slug] }))}
				selected={filters.status}
				ontoggle={(slug) => update({ status: toggle(filters.status, slug as (typeof order.status)[number], order.status) })}
				onclear={() => update({ status: [] })}
			/>
		</div>

		<button bind:this={filtersButton} type="button" class="btn filters-btn narrow" aria-haspopup="dialog" aria-expanded={sheetOpen} onclick={() => (sheetOpen = true)}>
			<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h12M4.5 8h7M7 12h2" /></svg>
			Filters{#if picks}<span class="badge">{picks}</span>{/if}
		</button>

		{@render sortSelect()}

		<button type="button" class="btn random" onclick={onrandom} disabled={shown === 0} aria-label="Random case" title="Open a random case from this list, unfinished first">
			<svg viewBox="0 0 16 16" aria-hidden="true"
				><path
					d="M2 4h2.5c1.5 0 2.4.7 3.2 2l1.6 3c.7 1.3 1.6 2 3.2 2H14M12 9l2 2-2 2M2 11h2.5c.8 0 1.4-.2 1.9-.6M9.6 4.6c.5-.4 1.1-.6 1.9-.6H14M12 2l2 2-2 2"
				/></svg
			>
			<span class="random-word" aria-hidden="true">Random</span>
		</button>
	</div>
</div>

{#if filtered}
	<div class="active" data-active-filters bind:this={activeRow} transition:fly={{ y: -4, duration: ms(160) }}>
		<div class="tags" class:fade-l={fadeL} class:fade-r={fadeR} bind:this={scroller} onscroll={edges}>
			{#each active as a, i (a.key)}
				<button type="button" class="tag" onclick={() => removeChip(a.remove, i)} aria-label="Remove filter: {a.label}">
					<span class="tag-pill">{a.text}<span class="tag-x" aria-hidden="true">×</span></span>
				</button>
			{/each}
		</div>
		<button type="button" class="clear" onclick={clearAll}>Clear all</button>
	</div>
{/if}

<BottomSheet id="filters" title="Filters" bind:open={sheetOpen} trigger={filtersButton} onclosed={onsheetclosed}>
	{#snippet children()}
		{#snippet group(name: string, items: { slug: string; label: string; count: number; on: boolean; icon?: string }[], ontoggle: (slug: string) => void)}
			<fieldset class="group">
				<legend>{name}</legend>
				<div class="opts">
					{#each items as o (o.slug)}
						<button type="button" class="opt" class:on={o.on} class:dim={o.count === 0 && !o.on} aria-pressed={o.on} onclick={() => ontoggle(o.slug)}>
							{#if o.icon}<TypeIcon type={o.icon} size={18} />{/if}
							<span class="opt-label">{o.label}</span>
							<span class="n">{o.count}</span>
						</button>
					{/each}
				</div>
			</fieldset>
		{/snippet}
		{@render group(
			'Case type',
			typeOptions.map((t) => ({ slug: t.code, label: `${t.code} · ${t.name}`, count: typeCounts[t.code], on: filters.type.includes(t.code), icon: t.code })),
			(slug) => update({ type: toggle(filters.type, slug as (typeof order.type)[number], order.type) })
		)}
		{@render group(
			'Industry',
			industryOptions.map((i) => ({ slug: i.slug, label: i.name, count: industryCounts[i.slug], on: filters.industry.includes(i.slug) })),
			(slug) => update({ industry: toggle(filters.industry, slug, order.industry) })
		)}
		{@render group(
			'Difficulty',
			DIFFICULTIES.map((d) => ({ slug: d.slug, label: d.label, count: diffCounts[d.slug], on: filters.difficulty.includes(d.slug) })),
			(slug) => update({ difficulty: toggle(filters.difficulty, slug as (typeof order.difficulty)[number], order.difficulty) })
		)}
		{@render group(
			'Status',
			STATUSES.map((s) => ({ slug: s.slug, label: s.label, count: statusCounts[s.slug], on: filters.status.includes(s.slug) })),
			(slug) => update({ status: toggle(filters.status, slug as (typeof order.status)[number], order.status) })
		)}
		<p class="sorted">Sorted by {sortLabel.toLowerCase()}; change it beside the Filters button.</p>
	{/snippet}
	{#snippet footer()}
		<div class="sheet-actions">
			<button type="button" class="btn sheet-clear" disabled={picks === 0} onclick={() => update({ type: [], industry: [], difficulty: [], status: [] })}>Clear</button>
			<button type="button" class="btn btn--primary show" onclick={() => (sheetOpen = false)} data-show>
				Show {shown} {noun(shown)}
			</button>
		</div>
	{/snippet}
</BottomSheet>

<style>
	/* ---- The bar ---- */
	.bar {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}
	.line {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		min-width: 0;
	}
	.line1 {
		flex: 1 1 auto;
	}
	.narrow {
		display: none;
	}

	.searchbox {
		position: relative;
		flex: 1 1 200px;
		min-width: 160px;
		display: flex;
		align-items: center;
	}
	.searchbox svg {
		position: absolute;
		left: 12px;
		width: 16px;
		height: 16px;
		fill: none;
		stroke: var(--text-muted);
		stroke-width: 1.6;
		stroke-linecap: round;
		pointer-events: none;
	}
	.searchbox input {
		width: 100%;
		height: 36px;
		padding: 0 12px 0 36px;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--text);
		font: inherit;
		/* 16 px: iOS zooms into any smaller input. */
		font-size: var(--fs-16);
		transition: border-color var(--dur-feedback) var(--ease);
	}
	.searchbox input::placeholder {
		color: var(--text-faint);
	}
	.searchbox input:hover,
	.searchbox input:focus {
		border-color: var(--accent);
	}
	.searchbox input:focus-visible {
		outline-offset: 0;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 36px;
		padding: 0 11px 0 9px;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface);
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		font-weight: 500;
		cursor: pointer;
		transition:
			background var(--dur-feedback) var(--ease),
			border-color var(--dur-feedback) var(--ease),
			color var(--dur-feedback) var(--ease),
			transform var(--dur-feedback) var(--ease);
	}
	.chip-icon {
		display: inline-flex;
	}
	.chip:hover {
		border-color: var(--accent);
	}
	.chip:active,
	.opt:active {
		transform: scale(0.96);
	}
	.chip.on {
		border-color: var(--accent);
		background: var(--accent-soft);
		color: var(--accent);
	}
	.n {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.on .n {
		color: inherit;
	}

	.selects {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}

	.sort {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 36px;
		padding: 0 0 0 12px;
		/* The outline is a shadow, not a border, so the select inside is the full height of the
		   control (44 px under 1024). */
		border-radius: var(--radius-sm);
		box-shadow: inset 0 0 0 1px var(--border);
		background: var(--surface);
		font-size: 0.88rem;
		transition: box-shadow var(--dur-feedback) var(--ease);
	}
	.sort:hover,
	.sort:focus-within {
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.sort-word {
		color: var(--text-muted);
	}
	.sort-icon {
		display: none;
	}
	.sort select {
		field-sizing: content;
		height: 100%;
		min-width: 0;
		appearance: none;
		padding: 0 31px 0 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--text);
		font: inherit;
		font-weight: 500;
		cursor: pointer;
	}
	/* Touch screens (iPads included, at any width) zoom into a select under 16 px. */
	@media (pointer: coarse), (max-width: 1023px) {
		.sort select {
			font-size: var(--fs-16);
		}
	}
	.sort select:focus-visible {
		outline: none;
	}
	.sort:has(select:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.sort select option {
		background: var(--surface);
		color: var(--text);
	}
	.sort-icon,
	.chev {
		width: 12px;
		height: 12px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
		pointer-events: none;
	}
	.chev {
		position: absolute;
		right: 12px;
	}

	.btn svg {
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.random {
		height: 36px;
		padding: 0 13px;
	}
	.random:disabled,
	.sheet-clear:disabled {
		opacity: 0.55;
		cursor: not-allowed;
	}
	.badge {
		min-width: 20px;
		height: 20px;
		padding: 0 6px;
		border-radius: 999px;
		background: var(--accent);
		color: var(--on-accent);
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		line-height: 20px;
		text-align: center;
	}

	/* ---- Active filters ---- */
	.active {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		padding-top: var(--sp-3);
	}
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		min-width: 0;
	}
	.tag {
		display: inline-flex;
		align-items: center;
		min-height: 32px;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.tag-pill {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		height: 28px;
		padding: 0 6px 0 11px;
		border: 1px solid var(--accent-line);
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent);
		font-size: var(--fs-13);
		white-space: nowrap;
	}
	.tag-x {
		display: grid;
		place-items: center;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		font-size: 0.95rem;
		line-height: 1;
	}
	.tag:hover .tag-x {
		background: var(--accent);
		color: var(--on-accent);
	}
	.clear {
		flex: none;
		margin-left: auto;
		min-height: 32px;
		padding: 0 4px;
		border: 0;
		background: none;
		color: var(--accent);
		font-size: var(--fs-14);
		font-weight: 500;
		cursor: pointer;
	}
	.clear:hover {
		color: var(--accent-hover);
	}

	/* ---- The sheet's contents ---- */
	.group {
		border: 0;
		min-width: 0;
	}
	.group + .group {
		margin-top: var(--sp-5);
	}
	legend {
		margin-bottom: var(--sp-2);
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 500;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.opts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-2);
	}
	.opt {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: var(--tap);
		max-width: 100%;
		padding: 6px 14px;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface);
		font-size: var(--fs-14);
		font-weight: 500;
		text-align: left;
		cursor: pointer;
		transition:
			background var(--dur-feedback) var(--ease),
			border-color var(--dur-feedback) var(--ease),
			color var(--dur-feedback) var(--ease),
			transform var(--dur-feedback) var(--ease);
	}
	.opt.on {
		border-color: var(--accent);
		background: var(--accent-soft);
		color: var(--accent);
	}
	.opt.dim {
		color: var(--text-faint);
	}
	.opt-label {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.sorted {
		margin-top: var(--sp-5);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.sheet-actions {
		display: flex;
		gap: var(--sp-3);
	}
	.sheet-actions .btn {
		height: 48px;
		justify-content: center;
		font-size: var(--fs-16);
	}
	.show {
		flex: 1;
	}

	/* ---- 1280 and up: one line. The search box takes what the controls leave. ---- */
	@media (min-width: 1280px) {
		.line1 {
			flex: 1 1 0;
		}
		.line2,
		.chips {
			flex: none;
		}
		.chips {
			flex-wrap: nowrap;
		}
		.chip {
			gap: 5px;
			padding: 0 9px;
		}
		.chip-icon,
		.sort-word,
		.random-word {
			display: none;
		}
		.sort-icon {
			display: block;
			flex: none;
			width: 16px;
			height: 16px;
			stroke: var(--text-muted);
		}
		.random {
			width: 36px;
			padding: 0;
			justify-content: center;
		}
	}

	/* ---- 1024–1279: two lines ---- */
	@media (max-width: 1279px) {
		.bar {
			flex-direction: column;
			align-items: stretch;
		}
		.line2 {
			flex-wrap: wrap;
		}
		.selects {
			margin-right: auto;
		}
	}

	/* ---- Under 1024: search, then Filters (n) · Sort · Random; facets in the sheet ---- */
	@media (max-width: 1023px) {
		.wide {
			display: none;
		}
		.narrow {
			display: inline-flex;
		}
		.searchbox input {
			height: var(--tap);
		}
		.line2 {
			flex-wrap: nowrap;
		}
		.filters-btn {
			flex: none;
			padding: 0 14px;
		}
		.sort {
			flex: 1 1 auto;
			height: var(--tap);
			min-width: 0;
		}
		.sort select {
			flex: 1;
			width: 100%;
			field-sizing: fixed;
		}
		.random {
			flex: none;
			height: var(--tap);
		}
		/* One row that scrolls sideways, fading at an edge with more to see. */
		.tags {
			/* Zero basis and width: a scroller's content would otherwise count towards the page
			   grid's min-content width and widen the whole page. */
			flex: 1 1 0;
			width: 0;
			flex-wrap: nowrap;
			overflow-x: auto;
			scrollbar-width: none;
			overscroll-behavior-x: contain;
		}
		.tags::-webkit-scrollbar {
			display: none;
		}
		.tags.fade-l {
			mask-image: linear-gradient(to right, transparent, #000 24px);
		}
		.tags.fade-r {
			mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent);
		}
		.tags.fade-l.fade-r {
			mask-image: linear-gradient(to right, transparent, #000 24px, #000 calc(100% - 24px), transparent);
		}
		.tag,
		.clear {
			flex: none;
			min-height: var(--tap);
		}
		.tag-pill {
			height: 32px;
		}
	}
	@media (max-width: 599px) {
		.sort-word {
			display: none;
		}
		.sort-icon {
			display: block;
			flex: none;
			width: 16px;
			height: 16px;
			stroke: var(--text-muted);
		}
		.random {
			width: var(--tap);
			padding: 0;
			justify-content: center;
		}
		.random-word {
			display: none;
		}
	}
</style>
