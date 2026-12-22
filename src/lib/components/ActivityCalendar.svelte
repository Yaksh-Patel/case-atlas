<script lang="ts">
	// The progress page's activity calendar (ported from SQL Atlas): 53 Monday-first weeks shaded
	// by cases completed (started-only days the lightest step), with the current and longest
	// streak. The weeks shown always fill the width exactly (18 on phones, up to all 53 while a cell
	// stays at least 10 px), so no column is ever cut; the rest scroll sideways. The
	// scroller is the one focusable, labelled element, and the arrow keys move day by day
	// (announced politely), scrolling the day into view.
	import type { ActivityLog } from '#lib/progress/store.ts';
	import { activitySummary, calendar, dayTip, streaks, type CalendarDay } from '#lib/progress/stats.ts';

	let { log, today }: { log: ActivityLog; today: string } = $props();

	const cal = $derived(calendar(log, today));
	const s = $derived(streaks(log, today));
	const summary = $derived(activitySummary(cal, s));
	/** Column-major, as drawn: index = week × 7 + weekday. Null after today. */
	const cells = $derived(cal.weeks.flatMap((w) => w.days));
	const todayIndex = $derived(cells.findIndex((c) => c?.day === today));
	const WEEKDAY_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', ''];

	let scroller: HTMLElement | undefined = $state();
	let wrap: HTMLElement | undefined = $state();
	let hover = $state(-1);
	let cursor = $state(-1);
	let focused = $state(false);
	const shown = $derived(hover >= 0 ? hover : focused ? cursor : -1);
	const shownCell = $derived<CalendarDay | null>(shown >= 0 ? (cells[shown] ?? null) : null);

	// Today is at the right-hand end: start scrolled there, and stay there as the width settles
	// (fonts, rotation) until the visitor scrolls or moves through the days themselves.
	let pinned = true;
	/** The weekday column (2.25rem), the smallest week (a 10 px cell and its gap), a month label. */
	const WD = 36;
	const MIN_WEEK = 13;
	const LABEL = 24;
	let width = $state(0);
	let left = $state(0);
	const weeksShown = $derived(width === 0 ? 53 : width < 480 ? 18 : Math.min(53, Math.floor((width - WD) / MIN_WEEK)));
	const week = $derived((width - WD) / weeksShown);
	/** A month label shows only when all of it does: not tucked under the weekdays, not cut at the end. */
	const whole = (i: number) => width === 0 || i > 50 || (i * week >= left - 1 && i * week + LABEL <= left + width - WD + 1);
	$effect(() => {
		const el = scroller;
		if (!el) return;
		const toEnd = () => {
			width = el.clientWidth;
			if (pinned) el.scrollLeft = el.scrollWidth;
			left = el.scrollLeft;
		};
		toEnd();
		const ro = new ResizeObserver(toEnd);
		ro.observe(el);
		if (el.firstElementChild) ro.observe(el.firstElementChild);
		const release = () => (pinned = false);
		el.addEventListener('pointerdown', release);
		el.addEventListener('wheel', release, { passive: true });
		el.addEventListener('touchstart', release, { passive: true });
		el.addEventListener('keydown', release);
		return () => {
			ro.disconnect();
			el.removeEventListener('pointerdown', release);
			el.removeEventListener('wheel', release);
			el.removeEventListener('touchstart', release);
			el.removeEventListener('keydown', release);
		};
	});

	let tip: { left: number; top: number; edge: 'mid' | 'start' | 'end' } | null = $state(null);
	$effect(() => {
		if (!shownCell || !scroller || !wrap) {
			tip = null;
			return;
		}
		const el = scroller.querySelector<HTMLElement>(`[data-i="${shown}"]`);
		if (!el) return;
		if (hover < 0) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		const box = wrap.getBoundingClientRect();
		const r = el.getBoundingClientRect();
		const x = Math.min(Math.max(r.left + r.width / 2 - box.left, 0), box.width);
		const edge = x < box.width * 0.2 ? 'start' : x > box.width * 0.8 ? 'end' : 'mid';
		tip = { left: x, top: r.top - box.top, edge };
	});

	function onPointer(e: PointerEvent) {
		if (e.pointerType !== 'mouse') return;
		const i = (e.target as HTMLElement).dataset?.i;
		hover = i === undefined ? -1 : Number(i);
	}

	function onKey(e: KeyboardEvent) {
		const step: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
		let next = cursor;
		if (e.key in step) next = cursor + step[e.key];
		else if (e.key === 'Home') next = 0;
		else if (e.key === 'End') next = todayIndex;
		else return;
		e.preventDefault();
		hover = -1;
		if (next >= 0 && next < cells.length && cells[next]) cursor = next;
	}
</script>

<section class="cal" aria-labelledby="cal-h" data-calendar>
	<div class="head">
		<h2 id="cal-h">Activity</h2>
		<dl class="streaks">
			<div data-streak="current">
				<dt>Current streak</dt>
				<dd><b>{s.current}</b> {s.current === 1 ? 'day' : 'days'}</dd>
			</div>
			<div data-streak="longest">
				<dt>Longest</dt>
				<dd><b>{s.longest}</b> {s.longest === 1 ? 'day' : 'days'}</dd>
			</div>
		</dl>
	</div>

	<div class="frame" bind:this={wrap}>
		<!-- One labelled block to screen readers (its cells are hidden). "application" so a screen
		     reader in browse mode hands the arrow keys to it; each day is announced politely. It is
		     also the sideways scroller on phones, so the scroller is focusable and named. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
		<div
			class="scroller"
			role="application"
			aria-roledescription="activity calendar"
			aria-label={summary}
			aria-describedby="cal-keys"
			tabindex="0"
			bind:this={scroller}
			onpointerover={onPointer}
			onpointerleave={() => (hover = -1)}
			onfocus={() => {
				focused = true;
				if (cursor < 0) cursor = todayIndex;
			}}
			onblur={() => (focused = false)}
			onkeydown={onKey}
			onscroll={(e) => (left = e.currentTarget.scrollLeft)}
			data-cal-scroller
		>
			<div class="grid" aria-hidden="true" style:--weeks={width ? weeksShown : undefined}>
				<span class="wd corner"></span>
				{#each WEEKDAY_LABELS as d, i (i)}<span class="wd" style:grid-row={i + 2}>{d}</span>{/each}
				{#each cal.weeks as w, i (i)}
					{#if w.month}
						<!-- Spans up to three weeks; near the end it hangs left instead, so it never
						     widens the scroller. -->
						<span class="month" class:end={i > 50} class:off={!whole(i)} style:grid-column="{i + 2} / span {Math.min(3, 53 - i)}">{w.month}</span>
					{/if}
				{/each}
				{#each cells as c, i (i)}
					{#if c}
						<span
							class="cell l{c.level}"
							class:cur={focused && i === cursor && hover < 0}
							style:grid-column={Math.floor(i / 7) + 2}
							style:grid-row={(i % 7) + 2}
							data-i={i}
							data-day={c.day}
							data-level={c.level}
						></span>
					{/if}
				{/each}
			</div>
		</div>
		{#if tip && shownCell}
			<div class="tip tip--{tip.edge}" style:left="{tip.left}px" style:top="{tip.top}px" aria-hidden="true" data-tip>
				{dayTip(shownCell, today)}
			</div>
		{/if}
	</div>

	<div class="foot">
		<span data-active-days
			>{cal.activeDays
				? `Active on ${cal.activeDays} ${cal.activeDays === 1 ? 'day' : 'days'} in the last year`
				: 'Nothing started or completed in the last year yet'}</span
		>
		<span class="scale" aria-hidden="true">Less {#each [0, 1, 2, 3, 4] as l (l)}<span class="cell l{l}"></span>{/each} More</span>
	</div>
	<p id="cal-keys" class="visually-hidden">Arrow keys move between days.</p>
	<p class="visually-hidden" aria-live="polite" data-cal-live>
		{focused && hover < 0 && shownCell ? dayTip(shownCell, today) : ''}
	</p>
</section>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-2) var(--sp-4);
		margin-bottom: var(--sp-3);
	}
	h2 {
		margin: 0;
		font-size: var(--fs-20);
	}
	.streaks {
		display: flex;
		gap: var(--sp-5);
		margin: 0;
	}
	.streaks div {
		display: grid;
		justify-items: end;
	}
	dt {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	dd {
		margin: 0;
		color: var(--text-muted);
		font-size: var(--fs-14);
	}
	dd b {
		color: var(--text);
		font-family: var(--font-display);
		font-size: var(--fs-20);
		font-variant-numeric: tabular-nums;
	}

	.frame {
		position: relative;
	}
	.scroller {
		overflow-x: auto;
		overscroll-behavior-x: contain;
		border-radius: 3px;
		scrollbar-width: thin;
	}
	.scroller:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 3px;
	}
	/* One grid: a sticky weekday column, a month row, then 53 week columns, sized so that --weeks of
	   them fill the scroller. */
	.grid {
		--wd: 2.25rem;
		--weeks: 53;
		display: grid;
		grid-template-columns: var(--wd) repeat(53, minmax(0, 1fr));
		grid-template-rows: 1.1rem;
		gap: 3px;
		width: calc(var(--wd) + (100% - var(--wd)) * 53 / var(--weeks));
		padding-bottom: 6px;
	}
	/* Phones show 18 (DESIGN.md §3), set here too so the first paint is right before measuring. */
	@media (max-width: 599px) {
		.grid {
			--weeks: 18;
		}
	}
	.wd {
		grid-column: 1;
		position: sticky;
		left: 0;
		z-index: 1;
		display: flex;
		align-items: center;
		background: var(--surface);
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		line-height: 0;
		color: var(--text-muted);
	}
	.corner {
		grid-row: 1;
	}
	.month.off {
		opacity: 0;
	}
	.month.end {
		justify-self: end;
	}
	.month {
		grid-row: 1;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		line-height: 1;
		white-space: nowrap;
		color: var(--text-muted);
		transition: opacity var(--dur-feedback) var(--ease);
	}
	.cell {
		display: block;
		aspect-ratio: 1;
		border-radius: 2px;
		background: var(--heat-0);
	}
	.l1 {
		background: var(--heat-1);
	}
	.l2 {
		background: var(--heat-2);
	}
	.l3 {
		background: var(--heat-3);
	}
	.l4 {
		background: var(--heat-4);
	}
	.grid .cell:hover,
	.cell.cur {
		outline: 1.5px solid var(--text);
		outline-offset: 0;
	}

	.tip {
		position: absolute;
		z-index: 2;
		transform: translate(-50%, calc(-100% - 8px));
		padding: 5px 9px;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 8px 24px var(--shadow);
		font-size: var(--fs-13);
		white-space: nowrap;
		pointer-events: none;
	}
	.tip--start {
		transform: translate(-12px, calc(-100% - 8px));
	}
	.tip--end {
		transform: translate(calc(-100% + 12px), calc(-100% - 8px));
	}

	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-2) var(--sp-4);
		margin-top: var(--sp-2);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.scale {
		display: inline-flex;
		align-items: center;
		gap: 3px;
	}
	.scale .cell {
		width: 10px;
		margin: 0 1px;
	}
</style>
