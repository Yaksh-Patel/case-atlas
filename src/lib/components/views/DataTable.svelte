<script lang="ts">
	// A cut's table (DESIGN.md §4, §5.1): column groups by metric, sticky header and first column,
	// numbers right-aligned in tabular mono, deltas with a sign and an arrow, an optional total row.
	// In a container under 600 px a table that doesn't fit gets a switcher that shows one metric
	// group at a time (plus "All", the full table scrolling sideways with edge fades). Width comes
	// from the container, not the viewport: the same card sits in panes of different widths.
	import { display, type Fmt } from '#lib/case-kit/format.ts';
	import type { Column, Row, TableData } from '#lib/case-kit/types.ts';
	import { ARROW, direction, isDelta } from './fmt.ts';
	import { columnsFor, groupNames, splitGroups } from './scale.ts';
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

	const NARROW = 600;
	const ALL = 'all';

	let root: HTMLDivElement | undefined = $state();
	let scroller: HTMLDivElement | undefined = $state();
	let table: HTMLTableElement | undefined = $state();

	/** The container's width, the scroller's inner width and the full table's width. */
	let width = $state(0);
	let room = $state(0);
	let natural = $state(0);
	/** Before JavaScript measures, assume the table scrolls (so it is focusable, never stuck). */
	let scrolls = $state(true);
	let fadeL = $state(false);
	let fadeR = $state(false);
	/** Width of the sticky first column, so the left fade starts after it. */
	let stick = $state(0);

	const names = $derived(groupNames(data.columns));
	let picked: string | undefined = $state();
	const choice = $derived(picked ?? names[0] ?? ALL);
	const switcher = $derived(!plain && names.length > 1 && width > 0 && width < NARROW && natural > room + 1);
	const shown = $derived(switcher && choice !== ALL ? columnsFor(data.columns, choice) : data.columns);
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
		scrolls = scrollWidth > clientWidth + 1 || scrollHeight > clientHeight + 1;
	}

	$effect(() => {
		if (plain || !root || !scroller || !table) return;
		const r = root;
		const s = scroller;
		const t = table;
		const measure = () => {
			width = r.clientWidth;
			room = s.clientWidth;
			// Only the full table tells us whether everything fits; a single group is narrower.
			if (t.dataset.all === 'true') natural = t.offsetWidth;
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
	<table bind:this={table} data-all={shown.length === data.columns.length}>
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
					options={[...names.map((n) => ({ id: n, label: n })), { id: ALL, label: 'All' }]}
					bind:value={() => choice, (v) => (picked = v)}
				/>
			</div>
		{/if}
		<div class="frame" class:fade-l={fadeL} class:fade-r={fadeR} style:--stick="{stick}px">
			<!-- Focusable only when it scrolls, so keyboard users can scroll a wide table. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div
				class="scroll"
				bind:this={scroller}
				onscroll={edges}
				tabindex={scrolls ? 0 : undefined}
				role={scrolls ? 'region' : undefined}
				aria-label={scrolls ? `${label} (scrolls sideways)` : undefined}
			>
				{@render tableEl()}
			</div>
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

	/* Phones: rows are touch height (DESIGN.md §4, DataTable). */
	@container (max-width: 599px) {
		tbody > tr > *,
		tfoot > tr > * {
			height: var(--tap);
		}
		th,
		td {
			padding-inline: 6px;
		}
		td.num {
			font-size: var(--fs-13);
		}
		tbody th,
		tfoot th {
			white-space: normal;
			min-width: 6em;
			max-width: max(8em, 34cqi);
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
