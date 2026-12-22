<script lang="ts">
	// A cut's table (DESIGN.md §4, §5.1): column groups by metric, sticky header and first column,
	// numbers right-aligned in tabular mono, deltas with a sign and an arrow, an optional total row.
	// A table that doesn't fit first gets denser (roomy, compact, tight, tightest). If that isn't enough it
	// scrolls sideways with edge fades; in a container under 480 px a switcher shows one metric group
	// at a time instead (plus "All"), and a group too wide even then is split in two, so a picked
	// group never scrolls. Width comes from the container, not the viewport: the same card sits in
	// panes of different widths.
	import { display, type Fmt } from '#lib/case-kit/format.ts';
	import type { Column, Row, TableData } from '#lib/case-kit/types.ts';
	import { ARROW, direction, isDelta } from './fmt.ts';
	import { densityFor, splitGroups, tableViews } from './scale.ts';
	import Segmented from './Segmented.svelte';
	import type { CellFormats } from './tables.ts';

	let {
		data,
		label,
		formats,
		plain = false,
		animate = false,
		delay = 120
	}: {
		data: TableData;
		/** The table's caption and the scroller's name (usually the cut title). */
		label: string;
		/** Per-cell format overrides, for rows in different units. */
		formats?: CellFormats;
		/** A bare table, no scroller or switcher: the visually hidden copy beside a chart. */
		plain?: boolean;
		/** Stagger the rows in (the "opening a cut" reveal). */
		animate?: boolean;
		/** When the first row starts, in ms (the card unfolds first). */
		delay?: number;
	} = $props();

	const NARROW = 480;
	const PHONE = 400;
	const DENSITIES = [0, 1, 2, 3];
	const ALL = 'all';

	let root: HTMLDivElement | undefined = $state();
	let scroller: HTMLDivElement | undefined = $state();
	let table: HTMLTableElement | undefined = $state();

	/** The container's width and the scroller's inner width. */
	let width = $state(0);
	let room = $state(0);
	/** Per density, the least width each column can take ([0] is the row labels). */
	let mins = $state.raw<number[][] | null>(null);
	/** Before JavaScript measures, assume the table scrolls (so it is focusable, never stuck). */
	let scrolls = $state(true);
	let fadeL = $state(false);
	let fadeR = $state(false);
	let fadeB = $state(false);
	let sideways = $state(true);
	/** Width of the sticky first column, so the left fade starts after it. */
	let stick = $state(0);

	/** One option per metric group; a group that can't fit at any density becomes two. */
	const views = $derived(mins ? tableViews(data.columns, mins, room) : []);
	/** The whole table's density. A phone stops at tight (13 px figures) when it has groups to pick. */
	const fullAt = $derived(mins ? densityFor(width < PHONE && views.length > 1 ? mins.slice(0, 3) : mins, null, room) : 0);
	let picked: string | undefined = $state();
	const switcher = $derived(!plain && views.length > 1 && width > 0 && width < NARROW && fullAt === null);
	const view = $derived(switcher && picked !== ALL ? (views.find((v) => v.id === picked) ?? views[0]) : null);
	const shown = $derived(view?.columns ?? data.columns);
	/** Beside a switcher every view is at least compact, so picking one doesn't change the type. */
	const density = $derived(view ? Math.max(1, view.density ?? 3) : (fullAt ?? (width < NARROW ? 1 : 2)));
	/** The longest row label on one line, in px: how wide the wrapped label column should stay. */
	const labelPx = $derived(mins?.[0][0] ?? 0);
	const groups = $derived(splitGroups(shown));
	const grouped = $derived(shown.some((c) => c.group));
	/** First column of each named group after the first: they get a divider. */
	const starts = $derived(new Set(groups.slice(1).flatMap((g) => (g.label ? [g.columns[0].id] : []))));

	const fmtOf = (row: Row, col: Column): Fmt => formats?.[row.id]?.[col.id] ?? col.format;
	/** Short labels ("Last week") never wrap; a squeezed table would otherwise break every one. */
	const short = (c: Column) => c.label.length <= 12;

	function edges() {
		if (!scroller) return;
		const { scrollLeft, scrollWidth, clientWidth, scrollHeight, clientHeight } = scroller;
		fadeL = scrollLeft > 1;
		fadeR = scrollLeft + clientWidth < scrollWidth - 1;
		fadeB = scroller.scrollTop + clientHeight < scrollHeight - 1;
		sideways = scrollWidth > clientWidth + 1;
		scrolls = sideways || scrollHeight > clientHeight + 1;
	}

	/** Reads every column's least width at each density off the full table (before the next paint). */
	function measureColumns(t: HTMLTableElement): number[][] {
		const was = t.dataset.density;
		const cells = [...(t.tBodies[0]?.rows[0]?.cells ?? [])];
		t.style.width = '1px';
		const out = DENSITIES.map((d) => {
			t.dataset.density = String(d);
			const widths = cells.map((c) => c.getBoundingClientRect().width);
			// Roomy labels don't wrap: their width sets how far the denser ones may narrow.
			if (d === 0) t.style.setProperty('--label', `${widths[0]}px`);
			return widths;
		});
		t.style.width = '';
		t.dataset.density = was;
		return out;
	}

	// New data or late fonts change the widths: go back to the full table and measure again.
	$effect(() => {
		void data;
		void formats;
		mins = null;
		if (plain) return;
		const again = () => (mins = null);
		document.fonts.addEventListener('loadingdone', again);
		return () => document.fonts.removeEventListener('loadingdone', again);
	});

	$effect(() => {
		if (plain || !table || mins || table.dataset.all !== 'true') return;
		mins = measureColumns(table);
	});

	$effect(() => {
		if (plain || !root || !scroller || !table) return;
		const r = root;
		const s = scroller;
		const t = table;
		const measure = () => {
			width = r.clientWidth;
			room = s.clientWidth;
			stick = (t.querySelector('tbody th') as HTMLElement | null)?.offsetWidth ?? 0;
			edges();
		};
		const ro = new ResizeObserver(measure);
		ro.observe(r);
		ro.observe(t);
		measure();
		return () => ro.disconnect();
	});
</script>

{#snippet cell(row: Row, col: Column)}
	{@const fmt = fmtOf(row, col)}
	{@const v = row.values[col.id]}
	{#if v === null || v === undefined}
		<span aria-hidden="true">—</span><span class="visually-hidden" data-clip-ok>no data</span>
	{:else if isDelta(fmt)}
		{@const dir = direction(v, fmt)}
		<span class="delta">{#if ARROW[dir]}<span class="arr" aria-hidden="true">{ARROW[dir]}</span>{/if}{display(v, fmt)}</span>
	{:else}
		{display(v, fmt)}
	{/if}
{/snippet}

{#snippet tableEl()}
	<table bind:this={table} data-all={shown.length === data.columns.length} data-density={density} style:--label="{labelPx}px">
		<caption class="visually-hidden" data-clip-ok>{label}</caption>
		<thead>
			{#if grouped}
				<tr>
					<td class="corner" rowspan="2"></td>
					{#each groups as g, gi (gi)}
						{#if g.label}
							<th scope="colgroup" colspan={g.columns.length} class="grp" class:gs={gi > 0}>{g.label}</th>
						{:else}
							{#each g.columns as c (c.id)}
								<th scope="col" rowspan="2" class:num={c.format !== 'text'} class:short={short(c)}>{c.label}</th>
							{/each}
						{/if}
					{/each}
				</tr>
				<tr>
					{#each groups.filter((g) => g.label) as g, gi (gi)}
						{#each g.columns as c (c.id)}
							<th scope="col" class:num={c.format !== 'text'} class:gs={starts.has(c.id)} class:short={short(c)}>{c.label}</th>
						{/each}
					{/each}
				</tr>
			{:else}
				<tr>
					<td class="corner"></td>
					{#each shown as c (c.id)}
						<th scope="col" class:num={c.format !== 'text'} class:short={short(c)}>{c.label}</th>
					{/each}
				</tr>
			{/if}
		</thead>
		<tbody>
			{#each data.rows as row, i (row.id)}
				<tr class:rin={animate && !plain} style:--i={i}>
					<th scope="row">{row.label}</th>
					{#each shown as c (c.id)}
						<td class:num={fmtOf(row, c) !== 'text'} class:gs={starts.has(c.id)}>{@render cell(row, c)}</td>
					{/each}
				</tr>
			{/each}
		</tbody>
		{#if data.total}
			{@const total = data.total}
			<tfoot>
				<tr class:rin={animate && !plain} style:--i={data.rows.length}>
					<th scope="row">{total.label}</th>
					{#each shown as c (c.id)}
						<td class:num={fmtOf(total, c) !== 'text'} class:gs={starts.has(c.id)}>{@render cell(total, c)}</td>
					{/each}
				</tr>
			</tfoot>
		{/if}
	</table>
{/snippet}

{#if plain}
	{@render tableEl()}
{:else}
	<div class="dt" bind:this={root} style:--d0="{delay}ms">
		{#if switcher}
			<div class="switch">
				<Segmented
					label="Columns to show"
					options={[...views, { id: ALL, label: 'All' }]}
					bind:value={() => view?.id ?? ALL, (v) => (picked = v)}
				/>
			</div>
		{/if}
		<div class="frame" class:fade-l={fadeL} class:fade-r={fadeR} class:fade-b={fadeB} style:--stick="{stick}px">
			<!-- Focusable only when it scrolls, so keyboard users can scroll a wide table. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div
				class="scroll"
				bind:this={scroller}
				onscroll={edges}
				tabindex={scrolls ? 0 : undefined}
				role={scrolls ? 'region' : undefined}
				aria-label={scrolls ? `${label} (scrolls${sideways ? ' sideways' : ''})` : undefined}
			>
				{@render tableEl()}
			</div>
			<span class="below" aria-hidden="true"></span>
		</div>
	</div>
{/if}

<style>
	.dt {
		container-type: inline-size;
	}
	.switch {
		margin-bottom: var(--sp-3);
	}
	.frame {
		position: relative;
	}
	/* Edge fades over the scroller, on whichever side has more; the left one starts after the
	   sticky first column so it never covers the row labels. */
	.frame::before,
	.frame::after {
		content: '';
		position: absolute;
		top: 0;
		bottom: 0;
		width: 28px;
		z-index: 3;
		pointer-events: none;
		opacity: 0;
		transition: opacity var(--dur-feedback) var(--ease);
	}
	.frame::before {
		left: var(--stick, 0px);
		background: linear-gradient(to right, var(--surface), transparent);
	}
	.frame::after {
		right: 0;
		background: linear-gradient(to left, var(--surface), transparent);
	}
	.frame.fade-l::before,
	.frame.fade-r::after {
		opacity: 1;
	}
	/* The same cue at the foot, when a long table has more rows below. */
	.below {
		position: absolute;
		inset: auto 0 0;
		z-index: 3;
		height: 36px;
		background: linear-gradient(to top, var(--surface), transparent);
		pointer-events: none;
		opacity: 0;
		transition: opacity var(--dur-feedback) var(--ease);
	}
	.frame.fade-b .below {
		opacity: 1;
	}
	/* Positioned, so the visually hidden bits in cells (absolute) stay inside the scroller instead
	   of widening the page. */
	.scroll {
		position: relative;
		overflow: auto;
		max-height: min(70dvh, 560px);
		overscroll-behavior-x: contain;
	}
	.scroll:focus-visible {
		outline-offset: -2px;
	}

	/* The densities are measured in one go. Under reduced motion base.css gives every element a
	   0.01 ms transition, which would leave each reading on the density before it. */
	table,
	table :global(*) {
		transition-property: none;
	}
	table {
		width: 100%;
		border-collapse: separate;
		border-spacing: 0;
		font-size: var(--fs-14);
		line-height: 1.35;
	}
	th,
	td {
		padding: 7px var(--sp-3);
		text-align: left;
		vertical-align: middle;
		background: var(--surface);
	}
	.num {
		text-align: right;
		white-space: nowrap;
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}
	thead {
		position: sticky;
		top: 0;
		z-index: 2;
	}
	thead th,
	thead th.num {
		font-family: var(--font-body);
		font-size: var(--fs-13);
		font-weight: 500;
		color: var(--text-muted);
		vertical-align: bottom;
		border-bottom: 1px solid var(--border);
	}
	/* Long column labels wrap ("Challenged, / last week") before the table has to scroll;
	   short ones ("Last week") stay on one line. */
	thead th.num {
		white-space: normal;
	}
	thead th.short {
		white-space: nowrap;
	}
	/* A group label sits centred over its columns with a rule under it, like a bracket. */
	thead th.grp {
		padding: 6px var(--sp-3) 4px;
		border-bottom: 0;
		color: var(--text);
		font-weight: 600;
		text-align: center;
		background-image: linear-gradient(var(--border), var(--border));
		background-size: calc(100% - 2 * var(--sp-3)) 1px;
		background-position: center bottom;
		background-repeat: no-repeat;
	}
	thead .corner {
		border-bottom: 1px solid var(--border);
	}
	/* A hairline between metric groups. */
	.gs {
		border-left: 1px solid var(--border-soft);
	}

	/* Row labels stay put while the numbers scroll; they wrap rather than take the whole width. */
	tbody th,
	tfoot th,
	thead .corner {
		position: sticky;
		left: 0;
		z-index: 1;
	}
	tbody th,
	tfoot th {
		font-weight: 500;
		white-space: nowrap;
		color: var(--text);
	}
	tbody tr + tr > * {
		border-top: 1px solid var(--border-soft);
	}
	tbody tr:hover > * {
		background: var(--surface-2);
	}
	tfoot > tr > * {
		border-top: 1px solid var(--border);
		font-weight: 600;
	}
	.delta {
		display: inline-flex;
		align-items: baseline;
		gap: 4px;
	}
	.arr {
		font-size: 0.7em;
		color: var(--text-muted);
	}

	/* Narrow containers: rows are touch height (DESIGN.md §4, DataTable). */
	@container (max-width: 599px) {
		tbody > tr > *,
		tfoot > tr > * {
			height: var(--tap);
		}
	}

	/* Compact: smaller figures and padding, row labels wrap. The row-label column's width is set in
	   `em`, so the widths measured for one container hold in any other. */
	table:not([data-density='0']) {
		& th,
		& td {
			padding-inline: 6px;
		}
		& td.num {
			font-size: var(--fs-13);
		}
		& thead th.grp {
			line-height: 1.25;
			background-size: calc(100% - 12px) 1px;
		}
		& tbody th,
		& tfoot th {
			white-space: normal;
			min-width: clamp(6em, var(--label, 0px) / 2.4, 9em);
			max-width: 9em;
		}
	}
	/* Tight, then tightest (12 px figures): the last steps before switching or scrolling. */
	table:is([data-density='2'], [data-density='3']) {
		& th,
		& td {
			padding-inline: 4px;
		}
		& thead th {
			font-size: var(--fs-12);
		}
		& thead th.short {
			white-space: normal;
		}
		& td.num {
			letter-spacing: -0.02em;
		}
		& tbody th,
		& tfoot th {
			min-width: clamp(6em, var(--label, 0px) / 3, 8em);
			font-size: var(--fs-13);
		}
	}
	table[data-density='3'] {
		& th,
		& td {
			padding-inline: 3px;
		}
		& td.num,
		& tbody th,
		& tfoot th {
			font-size: var(--fs-12);
		}
	}

	/* The reveal: rows rise in one after another once the card has unfolded (DESIGN.md §6). Only
	   when motion is welcome, so reduced motion shows the final rows with no delay at all. */
	@media (prefers-reduced-motion: no-preference) {
		.rin {
			animation: rise var(--dur-entry) var(--ease) backwards;
			animation-delay: calc(var(--d0, 120ms) + var(--i) * 24ms);
		}
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
	}
</style>
