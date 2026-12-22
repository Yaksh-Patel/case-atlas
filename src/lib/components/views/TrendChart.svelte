<script lang="ts">
	// A trend (DESIGN.md §4): hand-written SVG, at most two series, three y ticks, a fixed readout
	// line under the chart instead of a floating tooltip. The plot is one slider: hover or arrow
	// keys on desktop, touch-drag or tap on phones (the page still scrolls vertically:
	// touch-action pan-y). The before and after periods differ by more than colour: the after
	// period is shaded, a dashed divider splits them and each is labelled.
	//
	// Two series share an axis only when both read honestly on it; a series squeezed into a sliver
	// of the shared range (a search index near 100 beside a count of 1–5) gets its own panel
	// instead of a second axis, each panel labelled directly.
	import { display } from '#lib/case-kit/format.ts';
	import type { TrendData } from '#lib/case-kit/types.ts';
	import ChartFrame from './ChartFrame.svelte';
	import { labelEvery, nearestIndex, shareAxis, spread, wrapWords, yTicks } from './scale.ts';
	import { PERIODS, trendTable, type Periods } from './tables.ts';

	let {
		data,
		label,
		periods = PERIODS,
		animate = false,
		delay = 120
	}: {
		data: TrendData;
		label: string;
		periods?: Periods;
		/** Draw the lines in (the reveal). */
		animate?: boolean;
		delay?: number;
	} = $props();

	type Series = TrendData['series'][number];

	/** Approximate advance of a 12 px mono glyph, for laying out SVG text without measuring it. */
	const CH = 7.3;
	/** The same for a period name (upper case, letter-spaced). */
	const PCH = 7.8;

	let w = $state(0);
	const W = $derived(Math.round(w || 640));
	const narrow = $derived(W < 600);

	const table = $derived(trendTable(data, periods));
	const series = $derived(data.series.slice(0, 2));
	const n = $derived(series[0]?.points.length ?? 0);
	const shared = $derived(series.length === 2 && shareAxis(...(series.map((s) => s.points.map((p) => p.value)) as [number[], number[]])));
	const groups: Series[][] = $derived(shared || series.length < 2 ? [series] : series.map((s) => [s]));
	/** Index of the first after-period point (-1: one period only). */
	const split = $derived(series[0]?.points.findIndex((p) => p.period === 'after') ?? -1);

	let picked: number | undefined = $state();
	const sel = $derived(Math.min(n - 1, Math.max(0, picked ?? n - 1)));

	const xLabels = $derived(series[0]?.points.map((p) => p.x) ?? []);
	const xLabelPx = $derived(Math.max(3, ...xLabels.map((x) => x.length)) * CH + 10);

	interface Panel {
		series: { s: Series; index: number }[];
		ticks: [number, number, number];
		top: number;
		height: number;
		bottom: number;
		heading: boolean;
		endLabels: boolean;
	}

	// Ticks stand apart from the panels: the left margin needs them, and the panels' heights need the
	// left margin (through `stacked`), so reading them from the panels would go round in a circle.
	const groupTicks = $derived(
		groups.map((g) => {
			const values = g.flatMap((s) => s.points.map((p) => p.value));
			return yTicks(Math.min(...values), Math.max(...values));
		})
	);

	const panels: Panel[] = $derived(
		groups.map((g, gi) => {
			const last = gi === groups.length - 1;
			const multi = groups.length > 1;
			return {
				series: g.map((s) => ({ s, index: series.indexOf(s) })),
				ticks: groupTicks[gi],
				top: gi === 0 && split > 0 ? (stacked ? 40 : 24) : 10,
				height: (multi ? (narrow ? 132 : 150) : narrow ? 180 : 220) + (gi === 0 && stacked ? 16 : 0),
				bottom: last ? 26 : 8,
				// One series per panel: its name heads the panel. Two on one axis: end labels.
				heading: g.length === 1,
				endLabels: g.length > 1
			};
		})
	);

	const fmtTick = (v: number) => display(v, data.format);
	const left = $derived(Math.max(...groupTicks.flatMap((ts) => ts.map((t) => fmtTick(t).length))) * CH + 12);
	/** End labels wrap to the room on the right; at most 18 characters a line. */
	const endChars = $derived(narrow ? 11 : 18);
	const right = $derived(
		groups.some((g) => g.length > 1)
			? Math.min(endChars, Math.max(...series.flatMap((s) => wrapWords(s.label, endChars).map((l) => l.length)))) * CH + 16
			: 14
	);
	const plotW = $derived(Math.max(40, W - left - right));
	const x = (i: number) => left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
	const every = $derived(labelEvery(n, plotW, xLabelPx));
	const splitX = $derived(split > 0 ? (x(split - 1) + x(split)) / 2 : 0);
	/** Period names too long for their side of the divider go on two rows, never over each other. */
	const beforeFits = $derived(periods.before.length * PCH + 8 <= splitX - left);
	const afterFits = $derived(periods.after.length * PCH + 8 <= W - splitX);
	const stacked = $derived(split > 0 && !(beforeFits && afterFits));
	/** Trend axes may skip zero (DESIGN.md §4); when one does, the chart says so, and which. */
	const nonZeroNote = $derived.by(() => {
		const off = panels.map((p) => p.ticks[0] > 0);
		if (!off.some(Boolean)) return '';
		if (panels.length === 1 || off.every(Boolean)) return "The y axis doesn't start at zero.";
		return `The ${off[0] ? 'upper' : 'lower'} chart's y axis doesn't start at zero.`;
	});

	function yOf(p: Panel) {
		const plotH = p.height - p.top - p.bottom;
		const [t0, , t2] = p.ticks;
		return (v: number) => p.top + plotH - ((v - t0) / (t2 - t0 || 1)) * plotH;
	}
	const path = (s: Series, y: (v: number) => number) =>
		s.points.map((pt, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(pt.value).toFixed(1)}`).join('');

	const periodName = (i: number) => (series[0]?.points[i]?.period === 'after' ? periods.after : periods.before);
	const readoutText = $derived(
		`${xLabels[sel] ?? ''}, ${periodName(sel)}: ` +
			series.map((s) => `${s.label} ${display(s.points[sel]?.value, data.format)}`).join('; ')
	);

	// ---- Scrubbing ----
	let plot: HTMLDivElement | undefined = $state();
	let dragging = false;

	function pick(clientX: number) {
		if (!plot) return;
		const r = plot.getBoundingClientRect();
		// The SVGs scale to the plot's width; convert from screen px to viewBox units.
		const scale = r.width ? W / r.width : 1;
		picked = nearestIndex((clientX - r.left) * scale, n, left, plotW);
	}
	function onpointerdown(e: PointerEvent) {
		dragging = true;
		pick(e.clientX);
		try {
			plot?.setPointerCapture(e.pointerId);
		} catch {
			/* synthetic events have no capturable pointer */
		}
	}
	function onpointermove(e: PointerEvent) {
		if (dragging || e.pointerType === 'mouse') pick(e.clientX);
	}
	function onpointerup() {
		dragging = false;
	}
	function onkeydown(e: KeyboardEvent) {
		const page = Math.max(1, Math.round(n / 4));
		const to: Record<string, number> = {
			ArrowLeft: sel - 1,
			ArrowDown: sel - 1,
			ArrowRight: sel + 1,
			ArrowUp: sel + 1,
			PageDown: sel - page,
			PageUp: sel + page,
			Home: 0,
			End: n - 1
		};
		if (!(e.key in to)) return;
		e.preventDefault();
		picked = Math.min(n - 1, Math.max(0, to[e.key]));
	}
</script>

{#snippet marker(index: number, cx: number, cy: number, r: number)}
	{#if index === 0}
		<circle class="mk mk--0" {cx} {cy} {r} />
	{:else}
		<rect class="mk mk--1" x={cx - r} y={cy - r} width={r * 2} height={r * 2} />
	{/if}
{/snippet}

{#snippet key(index: number)}
	<svg class="key" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">{@render marker(index, 6, 6, 4)}</svg>
{/snippet}

<ChartFrame {label} {table}>
	<div class="trend" class:animate bind:clientWidth={w} style:--d0="{delay}ms">
		<div
			class="plot"
			bind:this={plot}
			role="slider"
			tabindex="0"
			aria-label="{label}: pick a point"
			aria-valuemin={1}
			aria-valuemax={n}
			aria-valuenow={sel + 1}
			aria-valuetext={readoutText}
			{onkeydown}
			{onpointerdown}
			{onpointermove}
			{onpointerup}
			onpointercancel={onpointerup}
		>
			{#each panels as p, pi (pi)}
				{@const y = yOf(p)}
				{@const bottomY = p.height - p.bottom}
				{#if p.heading}
					<p class="ph" aria-hidden="true">
						{@render key(p.series[0].index)}{p.series[0].s.label}
					</p>
				{/if}
				<svg class="chart" width={W} height={p.height} viewBox="0 0 {W} {p.height}" aria-hidden="true" focusable="false">
					{#if split > 0}
						<rect class="after-band" x={splitX} y={p.top - (pi === 0 ? 0 : 4)} width={left + plotW - splitX} height={bottomY - p.top + (pi === 0 ? 0 : 4)} />
						<line class="divider" x1={splitX} x2={splitX} y1={pi === 0 ? (stacked ? 34 : 4) : 0} y2={bottomY} />
						{#if pi === 0}
							<text class="period" x={left} y="14">{periods.before}</text>
							<text class="period" x={afterFits ? splitX + 6 : W - 2} y={stacked ? 30 : 14} text-anchor={afterFits ? 'start' : 'end'}>{periods.after}</text>
						{/if}
					{/if}
					{#each p.ticks as t, ti (ti)}
						<line class="grid" class:base={t === 0} x1={left} x2={left + plotW} y1={y(t)} y2={y(t)} />
						<text class="tick" x={left - 8} y={y(t)} dy="0.35em" text-anchor="end">{fmtTick(t)}</text>
					{/each}
					<line class="cursor" x1={x(sel)} x2={x(sel)} y1={p.top} y2={bottomY} />
					{#each p.series as { s, index } (s.id)}
						<path class="line line--{index}" d={path(s, y)} pathLength="1" />
						<g class="dots">
							{#each s.points as pt, i (i)}
								{@render marker(index, x(i), y(pt.value), i === sel ? 4.5 : 2.5)}
							{/each}
						</g>
					{/each}
					{#if p.endLabels}
						{@const ends = spread(
							p.series.map(({ s }) => y(s.points[n - 1]?.value ?? 0)),
							Math.max(...p.series.map(({ s }) => wrapWords(s.label, endChars).length)) * 14 + 2
						)}
						{#each p.series as { s, index }, k (s.id)}
							<text class="end end--{index}" x={left + plotW + 10} y={ends[k]} dy="0.35em">
								{#each wrapWords(s.label, endChars) as line, li (li)}
									<tspan x={left + plotW + 10} dy={li ? 14 : 0}>{line}</tspan>
								{/each}
							</text>
						{/each}
					{/if}
					{#if pi === panels.length - 1}
						{#each xLabels as xl, i (i)}
							<!-- Every nth label, plus the selected one (its close neighbours step aside). -->
							{#if i === sel || (i % every === 0 && Math.abs(i - sel) >= every)}
								<text class="xl" class:on={i === sel} x={x(i)} y={p.height - 8} text-anchor="middle">{xl}</text>
							{/if}
						{/each}
					{/if}
				</svg>
			{/each}
		</div>
		<p class="readout">
			<span class="rx">{xLabels[sel]} · {periodName(sel)}</span>
			{#each series as s, i (s.id)}
				<span class="ri">{@render key(i)}{s.label}&nbsp;<b>{display(s.points[sel]?.value, data.format)}</b></span>
			{/each}
		</p>
		{#if nonZeroNote}<p class="note">{nonZeroNote}</p>{/if}
	</div>
</ChartFrame>

<style>
	.plot {
		touch-action: pan-y;
		cursor: crosshair;
		border-radius: var(--radius-sm);
		user-select: none;
		-webkit-user-select: none;
	}
	.plot:focus-visible {
		outline-offset: 2px;
	}
	.chart {
		display: block;
		width: 100%;
		height: auto;
		overflow: visible;
	}
	.ph {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: var(--sp-1) 0 2px;
		font-size: var(--fs-13);
		font-weight: 500;
		line-height: 1.3;
		color: var(--text);
	}
	.key {
		flex: none;
		display: inline-block;
		vertical-align: -1px;
	}
	/* A tint of the text colour, so the after period reads as shaded in both themes. */
	.after-band {
		fill: var(--text);
		opacity: 0.05;
	}
	.divider {
		stroke: var(--text-faint);
		stroke-width: 1;
		stroke-dasharray: 3 3;
	}
	.period,
	.tick,
	.xl,
	.end {
		font-family: var(--font-mono);
		font-size: 12px;
		fill: var(--text-muted);
	}
	.period {
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		font-size: 11.5px;
		fill: var(--text-muted);
	}
	.xl.on {
		fill: var(--text);
		font-weight: 600;
	}
	.end {
		fill: var(--text);
	}
	.grid {
		stroke: var(--border);
		stroke-width: 1;
	}
	.grid.base {
		stroke: var(--text-faint);
	}
	.cursor {
		stroke: var(--text-muted);
		stroke-width: 1;
	}
	.line {
		fill: none;
		stroke-width: 2;
		stroke-linejoin: round;
		stroke-linecap: round;
	}
	.line--0 {
		stroke: var(--series-after);
	}
	.line--1 {
		stroke: var(--series-alt);
	}
	.mk {
		stroke: var(--surface);
		stroke-width: 1.5;
	}
	.mk--0 {
		fill: var(--series-after);
	}
	.mk--1 {
		fill: var(--series-alt);
	}
	.readout {
		display: flex;
		flex-wrap: wrap;
		gap: 2px var(--sp-4);
		margin-top: var(--sp-2);
		padding: var(--sp-2) var(--sp-3);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		border: 1px solid var(--border-soft);
		font-size: var(--fs-13);
		line-height: 1.4;
		font-variant-numeric: tabular-nums;
	}
	.rx {
		font-family: var(--font-mono);
		font-weight: 600;
	}
	.ri {
		color: var(--text-muted);
	}
	.ri .key {
		margin-right: 6px;
	}
	.ri b {
		font-family: var(--font-mono);
		font-weight: 600;
		color: var(--text);
	}
	.note {
		margin-top: var(--sp-1);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}

	/* The reveal: lines draw left to right, then the points appear. */
	@media (prefers-reduced-motion: no-preference) {
		.animate .line {
			stroke-dasharray: 1;
			animation: draw var(--dur-reveal) var(--ease) backwards;
			animation-delay: var(--d0, 120ms);
		}
		.animate .dots {
			animation: fade var(--dur-entry) var(--ease) backwards;
			animation-delay: calc(var(--d0, 120ms) + var(--dur-reveal) * 0.6);
		}
	}
	@keyframes draw {
		from {
			stroke-dashoffset: 1;
		}
	}
	@keyframes fade {
		from {
			opacity: 0;
		}
	}
</style>
