<script lang="ts">
	// The policy simulator (DESIGN.md §4 PolicySimulator and "Slider details", §6 Simulator;
	// PRODUCT.md → Scoring). One slider and up to two switches set a rule; outcome tiles show each
	// money component in units and in money, with the change against today's rule, and a stacked
	// bar puts the gains beside the costs. The net is never shown before Lock in (Decided question
	// 1): weighing the components is the exercise. Lock in reveals the net curve across the slider
	// with the full-credit band, today's rule and your pick, and the net counting up.
	//
	// The slider is a native <input type="range"> for the keyboard and screen readers (arrows one
	// stop, PageUp / PageDown five, Home / End), with the value and unit as aria-valuetext. Pointer
	// drags are handled on its 48 px row instead of by the native control, so mouse and touch behave
	// the same everywhere (`touch-action: pan-y`: a vertical swipe still scrolls the page). The − / +
	// buttons step one stop. Values settle into one polite announcement 400 ms after the last change.
	//
	// The draft is the setting (stop index and toggles); it is saved by the workspace like any other.
	// Tiles first, controls after, at every width: the controls stick to the bottom (of the Desk, or
	// of the screen above the action bar), and taking hold of them scrolls the tiles into the space
	// above, so the outcomes are in view while the thumb moves.
	//
	// After Lock in, the workspace scrolls [data-policy-reveal] into view and then adds the class
	// `revealed` to it: the curve waits for that class to draw. Only a fresh Lock in waits; an
	// answer looked at again, and reduced motion, show the finished curve at once.
	import { Tween } from 'svelte/motion';
	import CountUp from '#lib/components/CountUp.svelte';
	import VerdictChip from './VerdictChip.svelte';
	import ChartFrame from '#lib/components/views/ChartFrame.svelte';
	import type { ViewTable } from '#lib/components/views/tables.ts';
	import { display } from '#lib/case-kit/format.ts';
	import { ms, reducedMotion } from '#lib/motion.ts';
	import type { LockedAnswer, PolicySetting } from '#lib/progress/types.ts';
	import { labelEvery } from '#lib/components/views/scale.ts';
	import { around, pathAbove, placeLabels, samples, ticksIn, yWindow, type Box, type Pt } from './curve.ts';
	import {
		bestSetting,
		comboOf,
		fmtCountChange,
		fmtMoney,
		fmtMoneyChange,
		gainText,
		isSetting,
		outcomeAt,
		readoutParts,
		settingText,
		sliderText,
		verdictKind,
		type PolicyData,
		type PolicyQ
	} from '#lib/questions/logic.ts';

	let {
		q,
		setting,
		locked,
		max,
		ondraft
	}: {
		q: PolicyQ & { policy: PolicyData };
		/** The draft (today's rule until the first change). */
		setting: PolicySetting;
		locked?: LockedAnswer;
		/** The question's score points. Given, the verdict's chip and points show under the net. */
		max?: number;
		ondraft: (s: PolicySetting) => void;
	} = $props();

	const uid = $props.id();
	const p = $derived(q.policy);
	const n = $derived(p.slider.stops.length);
	const mine = $derived(locked && isSetting(locked.value, p) ? locked.value : setting);
	const o = $derived(outcomeAt(p, mine));
	const today = $derived(p.outcomes[p.current.combo][p.current.stop]);
	const pos = (stop: number) => (n > 1 ? stop / (n - 1) : 0);
	const money = (v: number) => fmtMoney(v, p.moneyFormat);
	const readout = $derived(readoutParts(p, mine));
	const int = (v: number) => Math.round(v).toLocaleString('en-US');

	// ── Changing the setting ──
	function set(next: PolicySetting) {
		if (locked) return;
		next = { ...next, slider: Math.min(n - 1, Math.max(0, next.slider)) };
		if (next.slider === setting.slider && p.toggles.every((t) => !!next.toggles[t.id] === !!setting.toggles[t.id])) return;
		ondraft(next);
		settleLater(next);
	}
	const step = (by: number) => set({ ...setting, slider: setting.slider + by });

	function onKey(e: KeyboardEvent) {
		// PageUp / PageDown move five stops (the native step for them varies by browser).
		if (e.key === 'PageUp' || e.key === 'PageDown') {
			e.preventDefault();
			step(e.key === 'PageUp' ? 5 : -5);
		}
	}

	// ── Pointer drags on the slider row ──
	let row: HTMLDivElement | undefined = $state();
	let input: HTMLInputElement | undefined = $state();
	let dragging = $state<number | null>(null);
	const THUMB = 28;
	function stopAt(clientX: number): number {
		const r = row!.getBoundingClientRect();
		const t = (clientX - r.left - THUMB / 2) / Math.max(1, r.width - THUMB);
		return Math.round(Math.min(1, Math.max(0, t)) * (n - 1));
	}
	function down(e: PointerEvent) {
		if (locked || (e.pointerType === 'mouse' && e.button !== 0)) return;
		dragging = e.pointerId;
		try {
			row?.setPointerCapture(e.pointerId);
		} catch {
			// A synthetic pointer can't be captured; moves still reach the row while over it.
		}
		input?.focus({ preventScroll: true });
		set({ ...setting, slider: stopAt(e.clientX) });
	}
	function move(e: PointerEvent) {
		if (dragging !== e.pointerId) return;
		set({ ...setting, slider: stopAt(e.clientX) });
	}
	function up(e: PointerEvent) {
		if (dragging !== e.pointerId) return;
		dragging = null;
		try {
			row?.releasePointerCapture(e.pointerId);
		} catch {
			// Already released.
		}
	}
	// Listeners rather than attributes: the row is a pointer surface for the range inside it,
	// which stays the control that focus, keys and assistive technology use.
	$effect(() => {
		const el = row;
		if (!el) return;
		const on: [string, (e: PointerEvent) => void][] = [
			['pointerdown', down],
			['pointermove', move],
			['pointerup', up],
			['pointercancel', up]
		];
		for (const [type, fn] of on) el.addEventListener(type, fn as EventListener);
		return () => {
			for (const [type, fn] of on) el.removeEventListener(type, fn as EventListener);
		};
	});

	// ── Taking hold of the controls brings the outcomes into the space above them ──
	let tilesEl: HTMLDivElement | undefined = $state();
	let panel: HTMLDivElement | undefined = $state();
	function showOutcomes() {
		if (!tilesEl || !panel || getComputedStyle(panel).position !== 'sticky') return;
		let box: Element | null = panel.parentElement;
		while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
		const page = !box || box === document.documentElement || box === document.body;
		const scroller = page ? document.scrollingElement! : box!;
		// The page scrolls under the workspace's top bar.
		const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-h')) || 0;
		const top = (page ? bar : scroller.getBoundingClientRect().top) + 8;
		const t = tilesEl.getBoundingClientRect();
		const below = t.bottom + 8 - panel.getBoundingClientRect().top;
		// Down until the last tile clears the panel, but never past the first; or up to the first.
		const by = below > 0 ? Math.min(below, t.top - top) : Math.min(0, t.top - top);
		if (Math.abs(by) > 1) scroller.scrollBy({ top: by, behavior: reducedMotion() ? 'instant' : 'smooth' });
	}

	// ── What the switches do: a card above the panel, on tap ──
	let help = $state(false);
	let helpBox: HTMLDivElement | undefined = $state();
	let helpBtn: HTMLButtonElement | undefined = $state();
	function onWindowDown(e: PointerEvent) {
		if (help && e.target instanceof Node && !helpBox?.contains(e.target) && !helpBtn?.contains(e.target)) help = false;
	}
	function onPanelKey(e: KeyboardEvent) {
		if (e.key !== 'Escape' || !help) return;
		e.stopPropagation();
		help = false;
		helpBtn?.focus();
	}
	$effect(() => {
		const el = panel;
		if (!el) return;
		el.addEventListener('focusin', showOutcomes);
		el.addEventListener('pointerdown', showOutcomes);
		el.addEventListener('input', showOutcomes);
		el.addEventListener('keydown', onPanelKey);
		return () => {
			el.removeEventListener('focusin', showOutcomes);
			el.removeEventListener('pointerdown', showOutcomes);
			el.removeEventListener('input', showOutcomes);
			el.removeEventListener('keydown', onPanelKey);
		};
	});

	// ── One polite announcement once the values settle (not one per stop) ──
	let live = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;
	function settleLater(s: PolicySetting) {
		clearTimeout(timer);
		timer = setTimeout(() => (live = spoken(s)), 400);
	}
	$effect(() => () => clearTimeout(timer));
	function spoken(s: PolicySetting): string {
		const x = outcomeAt(p, s);
		const tiles = p.components.map((c, i) => `${c.label}: ${int(x.units[i])} ${c.unit}, ${money(x.money[i])}`).join('; ');
		return `${settingText(p, s)}. ${tiles}.`;
	}

	// ── Tiles tween to new values (120 ms); the final value is always the outcome's ──
	const tween = makeTween();
	function makeTween() {
		const first = outcomeAt(q.policy, locked && isSetting(locked.value, q.policy) ? locked.value : setting);
		return new Tween([...first.money, ...first.units], { duration: ms(120) });
	}
	$effect(() => {
		tween.set([...o.money, ...o.units]);
	});
	const shownMoney = (i: number) => tween.current[i] ?? o.money[i];
	const shownUnits = (i: number) => tween.current[p.components.length + i] ?? o.units[i];

	// ── Colours: gains in the pass hue, costs in shades of the fail hue (each tile has its swatch) ──
	function swatch(i: number): string {
		const c = p.components[i];
		const k = p.components.filter((x, j) => j < i && x.kind === c.kind).length;
		const base = c.kind === 'gain' ? 'var(--pass)' : 'var(--fail)';
		const mix = [100, 62, 36, 22][k] ?? 22;
		return mix === 100 ? base : `color-mix(in srgb, ${base} ${mix}%, var(--surface))`;
	}

	// ── The stacked bar: gains over costs, on the larger of today's rule and this setting, so today's
	// bars are always a readable size. A tick marks today's total. A side that is nothing at every
	// setting has no row.
	const sum = (m: number[], kind: string) => m.reduce((a, v, i) => a + (p.components[i].kind === kind ? Math.abs(v) : 0), 0);
	const kinds = $derived((['gain', 'cost'] as const).filter((k) => p.outcomes.some((c) => c.some((x) => sum(x.money, k) > 0))));
	const scale = $derived(Math.max(1, ...kinds.flatMap((k) => [sum(o.money, k), sum(today.money, k)])));
	const rows = $derived(
		kinds.map((kind) => ({
			kind,
			label: p.rows[kind],
			today: (100 * sum(today.money, kind)) / scale,
			segs: p.components.flatMap((c, i) => (c.kind === kind ? [{ i, width: (100 * Math.abs(o.money[i])) / scale }] : []))
		}))
	);

	// ── Ticks under the slider: the two ends and today's rule ──
	const ticks = $derived.by(() => {
		const cur = p.current.stop;
		const near = (a: number, b: number) => Math.abs(pos(a) - pos(b)) < 0.12;
		const out = [{ stop: cur, text: `Today ${p.slider.stops[cur].text}`, today: true }];
		for (const s of [0, n - 1]) if (!near(s, cur)) out.push({ stop: s, text: p.slider.stops[s].text, today: false });
		return out;
	});

	// ── After Lock in: the net curve ──
	// Locked while this widget was on screen: the reveal plays. The class that starts it comes from
	// the workspace after its scroll; if none arrives the curve must not stay hidden.
	// svelte-ignore state_referenced_locally
	const fresh = !locked;
	let reveal: HTMLDivElement | undefined = $state();
	$effect(() => {
		const el = reveal;
		if (!el || !fresh) return;
		const t = setTimeout(() => el.classList.add('revealed'), 1500);
		return () => clearTimeout(t);
	});

	let w = $state(0);
	const W = $derived(Math.max(240, Math.round(w || 360)));
	const H = $derived(W < 480 ? 200 : 220);
	const CH = 7.3; // one character of the 12 px mono labels
	const R = 14;
	const T = 10;
	const B = 28;
	const myCombo = $derived(comboOf(p, mine));
	const best = $derived(p.best);
	const curve = (combo: number) => p.outcomes[combo].map((x) => x.net);
	const lines = $derived([{ combo: myCombo, mine: true }, ...(best.combo !== myCombo ? [{ combo: best.combo, mine: false }] : [])]);
	const win = $derived(yWindow(lines.flatMap((l) => curve(l.combo)), best.net, p.current.net));
	const yt = $derived(ticksIn(win.lo, win.hi));
	const L = $derived(Math.max(36, ...yt.map((v) => display(v, p.moneyFormat).length * CH + 16)));
	const xs = (stop: number) => L + pos(stop) * (W - L - R);
	const ys = (v: number) => T + (1 - (v - win.lo) / (win.hi - win.lo)) * (H - T - B);
	const points = (combo: number): Pt[] => curve(combo).map((v, i) => ({ x: xs(i), y: ys(v) }));
	const path = (combo: number) => pathAbove(points(combo), H - B);
	/** Your net is under the plot: the marker sits on its floor, pointing down, with the figure. */
	const under = $derived(o.net < win.lo);
	const you = $derived<Pt>({ x: xs(mine.slider), y: under ? H - B - 8 : ys(o.net) });
	const now = $derived<Pt>({ x: xs(p.current.stop), y: ys(p.current.net) });
	const youText = $derived(under ? `You, ${money(o.net)}` : 'You');
	const LH = 15;
	const labels = $derived.by(() => {
		const area: Box = { x: L + 2, y: T - 8, w: W - L - 4, h: H - B - T + 6 };
		const dot = (c: Pt): Box => ({ x: c.x - 8, y: c.y - 8, w: 16, h: 16 });
		const clear = lines
			.flatMap((l) => samples(points(l.combo)))
			.filter((c) => c.y < H - B);
		const yw = youText.length * CH;
		const tw = 5 * CH;
		const fw = 11 * CH;
		const mid = (bandX + bandW / 2) - fw / 2;
		const foot = H - B - LH - 3;
		const [y, t, f] = placeLabels(
			[
				{ w: yw, h: LH, spots: around(you, yw, LH) },
				{ w: tw, h: LH, spots: around(now, tw, LH) },
				// At the foot of the band, or up it until clear.
				{ w: fw, h: LH, spots: [0, 1, 2, 3, 4, 5].map((k) => ({ x: mid, y: foot - k * LH })) }
			],
			[dot(you), dot(now)],
			clear,
			area
		);
		return { you: y, today: t, full: f };
	});
	const band = $derived(p.bands[best.combo] ?? []);
	const half = $derived((W - L - R) / Math.max(1, n - 1) / 2);
	const bandX = $derived(Math.max(L, xs(band[0] ?? best.stop) - half));
	const bandW = $derived(Math.max(4, Math.min(W - R, xs(band.at(-1) ?? best.stop) + half) - bandX));
	// Labels are as wide as their text ("18.0%" takes more room than "50"). The two end labels run
	// inwards from the plot's edges, so one that would touch either of them is skipped.
	const xLabelPx = $derived(Math.max(...p.slider.stops.map((s) => s.text.length)) * 7.2);
	const every = $derived(labelEvery(n, W - L - R, xLabelPx + 10));
	const showLabel = (i: number) =>
		i === 0 || i === n - 1 || (i % every === 0 && xs(i) - xs(0) >= xLabelPx * 1.5 + 6 && xs(n - 1) - xs(i) >= xLabelPx * 1.5 + 6);
	const togglesDiffer = $derived(best.combo !== myCombo);
	// The curve's numbers as a table (DESIGN.md §4: the hidden one and "View as table" share it).
	const curveTable = $derived<ViewTable>({
		data: {
			view: 'table',
			columns: [
				{ id: 'mine', label: p.toggles.length ? 'Your toggles' : 'Net', format: p.moneyFormat },
				...(togglesDiffer ? [{ id: 'best', label: 'Best toggles', format: p.moneyFormat }] : [])
			],
			rows: p.slider.stops.map((s, i) => ({
				id: String(i),
				label: s.text,
				values: { mine: p.outcomes[myCombo][i].net, ...(togglesDiffer ? { best: p.outcomes[best.combo][i].net } : {}) }
			}))
		}
	});
	const curveCaption = $derived(`Net ${p.per} at each ${p.slider.label.toLowerCase()}`);
	const curveLabel = $derived(
		`Net value ${p.per} across the slider. Best: ${money(best.net)}, ${settingText(p, bestSetting(p))}. Today: ${money(p.current.net)}. Yours: ${money(o.net)}.`
	);
</script>

<svelte:window onpointerdown={onWindowDown} />

<div class="sim" class:locked={!!locked} data-policy-sim>
	{#if locked}
		<div class="reveal" class:waiting={fresh} bind:this={reveal} data-policy-reveal>
			<p class="yours">Your rule <strong>{settingText(p, mine)}</strong></p>
			<p class="netline">
				<span class="nl">Net {p.per}</span>
				<strong class="nv" data-policy-net><CountUp value={o.net} format={money} delay={fresh ? 600 : 0} /></strong>
				<span class="vs">best {money(best.net)} · today {money(p.current.net)}</span>
			</p>
			<div class="how" data-policy-verdict={verdictKind(locked.credit)}>
				{#if max !== undefined}<VerdictChip kind={verdictKind(locked.credit)} earned={locked.credit * max} {max} />{/if}
				<p class="gain" data-gain>{gainText(p, o.net)}</p>
			</div>
			<ChartFrame label={curveCaption} table={curveTable}>
				{#snippet legend()}
					<span class="legend">
						<span class="key key--mine" aria-hidden="true"></span>{p.toggles.length ? 'Your toggles' : 'Net'}
						{#if togglesDiffer}<span class="key key--best" aria-hidden="true"></span>Best toggles{/if}
						<span class="key key--band" aria-hidden="true"></span>Full credit{#if togglesDiffer}&nbsp;(best toggles){/if}
					</span>
				{/snippet}
				<div class="curve" bind:clientWidth={w} data-policy-curve>
					<svg viewBox="0 0 {W} {H}" width={W} height={H} role="img" aria-label={curveLabel}>
						<rect class="band" x={bandX} y={T} width={bandW} height={H - T - B} rx="3" />
						{#each yt as v (v)}
							<line class="grid" class:zero={v === 0} x1={L} x2={W - R} y1={ys(v)} y2={ys(v)} />
							<text class="ylab" x={L - 12} y={ys(v) + 4} text-anchor="end">{display(v, p.moneyFormat)}</text>
						{/each}
						{#each p.slider.stops as s, i (i)}
							{#if showLabel(i)}
								<text class="xlab" x={xs(i)} y={H - 8} text-anchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>{s.text}</text>
							{/if}
						{/each}
						{#each lines as l (l.combo)}
							<path class="line" class:mine={l.mine} d={path(l.combo)} pathLength="1" />
						{/each}
						<text class="band-l" x={labels.full.x} y={labels.full.y + 11}>Full credit</text>
						<g class="pt today">
							<circle cx={now.x} cy={now.y} r="5" />
							<text x={labels.today.x} y={labels.today.y + 11}>Today</text>
						</g>
						<g class="pt you" data-policy-you={under ? 'below' : 'plotted'}>
							<g class="drop" style:transform-origin="{you.x}px {you.y}px">
								{#if under}
									<path d="M{you.x - 7} {you.y - 5}h14l-7 12z" />
								{:else}
									<circle cx={you.x} cy={you.y} r="6.5" />
								{/if}
							</g>
							<text x={labels.you.x} y={labels.you.y + 11}>{youText}</text>
						</g>
					</svg>
				</div>
				{#if win.clipped}
					<p class="cut" data-curve-cut>
						{under ? 'Your rule and part of the curve are' : 'Part of the curve is'} lower than drawn here; the table has every value.
					</p>
				{/if}
			</ChartFrame>
		</div>
	{/if}

	<div class="tiles" bind:this={tilesEl} data-policy-tiles>
		{#if !locked}
			<p class="readout" data-policy-readout>
				{#each readout as part, i (i)}{#if part.strong}<strong>{part.text}</strong>{:else}{part.text}{/if}{/each}
			</p>
		{/if}
		<p class="thead"><span>Money {p.per}</span><span>change vs today</span></p>
		{#each p.components as c, i (c.id)}
			{@const dm = o.money[i] - today.money[i]}
			<div class="tile" data-tile={c.id}>
				<p class="tl"><span class="dot" style:background={swatch(i)} aria-hidden="true"></span>{c.label}</p>
				<p class="tm" data-tile-money>{money(locked ? o.money[i] : shownMoney(i))}</p>
				<p class="tu">{int(locked ? o.units[i] : shownUnits(i))} {c.unit}</p>
				<p class="tc" class:up={dm > 0.5} class:down={dm < -0.5} data-tile-change>
					{#if Math.abs(dm) > 0.5}<span class="arr" aria-hidden="true">{dm > 0 ? '▲' : '▼'}</span>{/if}{fmtMoneyChange(dm, p.moneyFormat)}
					<span class="tcu">({fmtCountChange(o.units[i] - today.units[i])})</span> <span class="tvs" data-clip-ok>vs today</span>
				</p>
			</div>
		{/each}
	</div>

	{#if !locked}
		<div class="stack" aria-hidden="true" data-policy-bar>
			{#each rows as r (r.kind)}
				<div class="brow">
					<span class="blabel">{r.label}</span>
					<span class="btrack">
						{#each r.segs as s (s.i)}<span class="seg" style:width="{s.width}%" style:background={swatch(s.i)}></span>{/each}
						<span class="now" style:left="{r.today}%"></span>
					</span>
				</div>
			{/each}
		</div>

		<div class="controls" bind:this={panel} data-policy-controls>
			<div class="shead">
				<label for="{uid}-range" class="slbl">{p.slider.label}</label>
				<output for="{uid}-range" class="sval" data-policy-value>{sliderText(p, setting.slider)}</output>
			</div>
			<div class="srow">
				<button type="button" class="stepb" aria-label="One stop lower" disabled={setting.slider <= 0} onclick={() => step(-1)} data-step="-1">
					<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h9" /></svg>
				</button>
				<div
					class="track-row"
					class:drag={dragging !== null}
					bind:this={row}
					style:--pos={pos(setting.slider)}
					style:--today={pos(p.current.stop)}
					data-policy-track
				>
					<input
						bind:this={input}
						id="{uid}-range"
						type="range"
						min="0"
						max={n - 1}
						step="1"
						value={setting.slider}
						aria-valuetext={sliderText(p, setting.slider)}
						aria-describedby="{uid}-ticks"
						oninput={(e) => set({ ...setting, slider: Number(e.currentTarget.value) })}
						onkeydown={onKey}
						data-policy-range
					/>
					<span class="rail" aria-hidden="true"><span class="fill"></span><span class="mark"></span></span>
					<span class="thumb" aria-hidden="true"></span>
					<span class="bubble" aria-hidden="true" data-policy-bubble>{p.slider.stops[setting.slider].text}</span>
				</div>
				<button type="button" class="stepb" aria-label="One stop higher" disabled={setting.slider >= n - 1} onclick={() => step(1)} data-step="+1">
					<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h9M8 3.5v9" /></svg>
				</button>
			</div>
			<p class="ticks" id="{uid}-ticks">
				<span class="visually-hidden">{p.slider.unit}, from {p.slider.stops[0].text} to {p.slider.stops[n - 1].text}; today {p.slider.stops[p.current.stop].text}.</span>
				{#each ticks as t (t.stop)}
					<span class="tick" class:today={t.today} style:--at={pos(t.stop)} aria-hidden="true">{t.text}</span>
				{/each}
			</p>
			{#if p.toggles.length}
				<div class="toggles">
					{#each p.toggles as t (t.id)}
						<label class="switch">
							<input
								type="checkbox"
								role="switch"
								checked={!!setting.toggles[t.id]}
								aria-describedby={t.help ? `${uid}-${t.id}-help` : undefined}
								onchange={(e) => set({ ...setting, toggles: { ...setting.toggles, [t.id]: e.currentTarget.checked } })}
								data-toggle={t.id}
							/>
							<span class="sw-dot" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.6 8.4 6.6 11.2 12.4 5" /></svg></span>
							<span class="sw-label">{t.label}</span>
						</label>
					{/each}
					{#if p.toggles.some((t) => t.help)}
						<button
							bind:this={helpBtn}
							type="button"
							class="q"
							aria-label={p.toggles.length > 1 ? 'What these switches do' : 'What this switch does'}
							aria-expanded={help}
							aria-controls="{uid}-help"
							onclick={() => (help = !help)}
							data-toggle-help>?</button
						>
					{/if}
				</div>
				<div class="help" id="{uid}-help" bind:this={helpBox} hidden={!help} data-toggle-help-card>
					{#each p.toggles as t (t.id)}
						{#if t.help}
							<p class="help-l">{t.label}</p>
							<p class="help-t" id="{uid}-{t.id}-help">{t.help}</p>
						{/if}
					{/each}
				</div>
			{/if}
		</div>
	{/if}

	<div class="visually-hidden" aria-live="polite" data-policy-live>{live}</div>
</div>

<style>
	.sim {
		display: flex;
		flex-direction: column;
		gap: var(--sp-4);
		container-type: inline-size;
	}

	/* ── Controls ── */
	.controls {
		position: relative;
		display: grid;
		gap: var(--sp-1);
	}
	.shead {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0 var(--sp-3);
	}
	.slbl {
		font-size: var(--fs-13);
		font-weight: 600;
	}
	.sval {
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.srow {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}
	.stepb {
		flex: none;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		transition:
			border-color var(--dur-feedback) var(--ease),
			background var(--dur-feedback) var(--ease);
	}
	.stepb:hover:not(:disabled) {
		border-color: var(--accent);
	}
	.stepb:disabled {
		opacity: 0.55;
		cursor: default;
	}
	.stepb svg {
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
	}
	.track-row {
		--thumb: 28px;
		position: relative;
		flex: 1;
		min-width: 0;
		height: 48px;
		/* Room for the bubble, which sits on the thumb. */
		margin-top: 12px;
		touch-action: pan-y;
		cursor: pointer;
		-webkit-user-select: none;
		user-select: none;
	}
	/* The native range is the accessible control (focus, keys, value); pointer drags are the row's. */
	input[type='range'] {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		pointer-events: none;
	}
	.rail {
		position: absolute;
		left: calc(var(--thumb) / 2);
		right: calc(var(--thumb) / 2);
		top: 50%;
		height: 6px;
		margin-top: -3px;
		border-radius: 3px;
		background: var(--bg-alt);
		box-shadow: inset 0 0 0 1px var(--border);
	}
	.fill {
		position: absolute;
		left: 0;
		top: 0;
		bottom: 0;
		width: calc(var(--pos) * 100%);
		border-radius: 3px;
		background: var(--accent);
	}
	.mark {
		position: absolute;
		top: -5px;
		bottom: -5px;
		left: calc(var(--today) * 100%);
		width: 2px;
		margin-left: -1px;
		border-radius: 1px;
		background: var(--text-muted);
	}
	.thumb {
		position: absolute;
		top: 50%;
		left: calc(var(--pos) * (100% - var(--thumb)));
		width: var(--thumb);
		height: var(--thumb);
		margin-top: calc(var(--thumb) / -2);
		border-radius: 50%;
		background: var(--surface);
		border: 2px solid var(--accent);
		box-shadow: var(--card-depth);
		transition: transform var(--dur-feedback) var(--ease);
	}
	.track-row.drag .thumb {
		transform: scale(1.08);
	}
	.track-row:has(input:focus-visible) .thumb {
		outline: 2px solid var(--accent);
		outline-offset: 3px;
	}
	.bubble {
		position: absolute;
		bottom: calc(100% - 9px);
		left: calc(var(--pos) * (100% - var(--thumb)) + var(--thumb) / 2);
		transform: translateX(-50%);
		min-width: 32px;
		padding: 2px 7px;
		border-radius: var(--radius-sm);
		background: var(--accent);
		color: var(--on-accent);
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		font-weight: 600;
		text-align: center;
		pointer-events: none;
	}
	.ticks {
		position: relative;
		height: 16px;
		margin: -8px 52px 0;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.tick {
		position: absolute;
		top: 0;
		left: calc(var(--at) * (100% - 28px) + 14px);
		transform: translateX(-50%);
		white-space: nowrap;
	}
	.tick:first-of-type:not(.today),
	.tick.today {
		z-index: 1;
	}
	.tick.today {
		color: var(--text);
		font-weight: 600;
	}
	.readout {
		grid-column: 1 / -1;
		/* Always two lines' room, so the tiles don't jump when the figures get longer mid-drag. */
		min-height: 2.9em;
		font-size: var(--fs-12);
		color: var(--text-muted);
		line-height: 1.45;
	}
	.readout strong {
		font-family: var(--font-mono);
		font-weight: 600;
		color: var(--text);
	}
	/* The switches as chips in one row, with what they do behind the ? */
	.toggles {
		display: flex;
		align-items: stretch;
		gap: var(--sp-2);
	}
	.switch {
		position: relative;
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 6px;
		min-height: 44px;
		padding: 2px 8px;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		cursor: pointer;
		transition:
			border-color var(--dur-feedback) var(--ease),
			background var(--dur-feedback) var(--ease);
	}
	.switch:hover {
		border-color: var(--accent);
	}
	/* The input covers the whole chip (its hit box); the dot is drawn. */
	.switch input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.switch:has(input:checked) {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.switch:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.sw-dot {
		flex: none;
		display: grid;
		place-items: center;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		box-shadow: inset 0 0 0 1.5px var(--series-before);
		transition: background var(--dur-feedback) var(--ease);
	}
	.sw-dot svg {
		width: 14px;
		height: 14px;
		fill: none;
		stroke: var(--on-accent);
		stroke-width: 2.2;
		stroke-linecap: round;
		stroke-linejoin: round;
		transform: scale(0);
		transition: transform 240ms var(--ease-spring);
	}
	.switch input:checked + .sw-dot {
		background: var(--accent);
		box-shadow: none;
	}
	.switch input:checked + .sw-dot svg {
		transform: none;
	}
	.sw-label {
		font-size: var(--fs-12);
		font-weight: 500;
		line-height: 1.25;
	}
	.q {
		flex: none;
		width: 44px;
		min-height: 44px;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--text-muted);
		font-size: var(--fs-16);
		font-weight: 600;
		cursor: pointer;
	}
	.q:hover,
	.q[aria-expanded='true'] {
		border-color: var(--accent);
		color: var(--accent);
	}
	.help {
		position: absolute;
		left: 0;
		right: 0;
		bottom: calc(100% + 8px);
		z-index: 2;
		padding: var(--sp-3) var(--sp-4);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--card-depth), 0 12px 28px -14px var(--shadow);
	}
	.help-l {
		font-size: var(--fs-13);
		font-weight: 600;
		line-height: 1.4;
	}
	.help-t {
		font-size: var(--fs-13);
		line-height: 1.45;
		color: var(--text-muted);
	}
	.help-t + .help-l {
		margin-top: var(--sp-2);
	}

	/* ── Tiles ── */
	.tiles {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--sp-2);
	}
	@container (min-width: 600px) {
		.tiles {
			grid-template-columns: repeat(auto-fit, minmax(126px, 1fr));
		}
	}
	.thead {
		display: none;
	}
	.tile {
		display: grid;
		align-content: start;
		gap: 2px;
		padding: var(--sp-2) var(--sp-3);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		min-width: 0;
	}
	.tl {
		display: flex;
		align-items: baseline;
		gap: 6px;
		font-size: var(--fs-13);
		line-height: 1.3;
		color: var(--text-muted);
	}
	.dot {
		flex: none;
		width: 9px;
		height: 9px;
		border-radius: 2px;
		transform: translateY(1px);
	}
	.tm {
		font-family: var(--font-mono);
		font-size: var(--fs-20);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		letter-spacing: -0.02em;
	}
	.tu {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
	.tc {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-variant-numeric: tabular-nums;
		color: var(--text-muted);
	}
	.tc.up {
		color: var(--pass);
	}
	.tc.down {
		color: var(--fail);
	}
	.arr {
		margin-right: 3px;
		font-size: 0.85em;
	}
	.tcu {
		color: var(--text-muted);
	}
	/* Wraps as one piece, so a narrow tile never strands "today" on a line of its own */
	.tvs {
		white-space: nowrap;
	}

	/* Under 480 (the Desk, a phone): one list, two lines a component, so five fit above the panel. */
	@container (max-width: 479px) {
		.tiles {
			grid-template-columns: minmax(0, 1fr);
			gap: 0;
		}
		.readout {
			margin-bottom: var(--sp-2);
		}
		.thead {
			display: flex;
			justify-content: space-between;
			padding-bottom: 3px;
			border-bottom: 1px solid var(--border);
			font-family: var(--font-mono);
			font-size: var(--fs-12);
			color: var(--text-muted);
		}
		.tile {
			/* Label and money, then units and change: each line shares out its own width. */
			display: flex;
			flex-wrap: wrap;
			align-items: baseline;
			column-gap: var(--sp-2);
			padding: 2px 0;
			border: 0;
			border-bottom: 1px solid var(--border-soft);
			border-radius: 0;
			background: none;
		}
		.tl {
			flex: 1 1 60%;
			color: var(--text);
		}
		.tm {
			font-size: var(--fs-14);
			line-height: 1.3;
		}
		.tu {
			flex: 1 1 38%;
			padding-left: 15px;
			line-height: 1.3;
		}
		.tc {
			line-height: 1.3;
		}
		/* The list's head says it once. */
		.tvs {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
	}

	/* ── The stacked bar ── */
	.stack {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 6px var(--sp-2);
	}
	.brow {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		align-items: center;
	}
	.blabel {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.btrack {
		position: relative;
		display: flex;
		height: 14px;
		border-radius: 3px;
		background: var(--bg-alt);
		overflow: hidden;
	}
	.seg {
		height: 100%;
		transition: width 120ms var(--ease);
	}
	/* Today's total. Kept inside the track at 100 %. */
	.btrack .now {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 2px;
		margin-left: -2px;
		background: var(--text);
		transition: left 120ms var(--ease);
	}
	.seg + .seg {
		border-left: 1px solid var(--surface);
	}

	/* ── After Lock in ── */
	.reveal {
		display: grid;
		gap: var(--sp-3);
	}
	.yours {
		font-size: var(--fs-14);
		color: var(--text-muted);
		line-height: 1.45;
	}
	.yours strong {
		display: block;
		color: var(--text);
		font-weight: 600;
	}
	.netline {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: var(--sp-1) var(--sp-3);
	}
	.nl {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.nv {
		font-family: var(--font-mono);
		font-size: var(--fs-26);
		font-weight: 600;
		letter-spacing: -0.02em;
	}
	.vs {
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.how {
		display: grid;
		gap: var(--sp-1);
	}
	.gain {
		font-size: var(--fs-14);
		line-height: 1.45;
	}
	.cut {
		margin-top: var(--sp-1);
		font-size: var(--fs-12);
		line-height: 1.4;
		color: var(--text-muted);
	}
	.curve {
		width: 100%;
		min-width: 0;
	}
	.curve svg {
		display: block;
		overflow: visible;
	}
	.band {
		fill: var(--band);
		stroke: var(--accent-line);
	}
	.band-l,
	.ylab,
	.xlab {
		font-family: var(--font-mono);
		font-size: 12px;
		fill: var(--text-muted);
	}
	.band-l {
		fill: var(--text);
		paint-order: stroke;
		stroke: var(--surface);
		stroke-width: 3px;
	}
	.grid {
		stroke: var(--border-soft);
		stroke-width: 1;
	}
	.grid.zero {
		stroke: var(--series-before);
	}
	.line {
		fill: none;
		stroke: var(--series-before);
		stroke-width: 2;
		stroke-dasharray: 0.012 0.008;
		stroke-linejoin: round;
	}
	.line.mine {
		stroke: var(--accent);
		stroke-width: 2.5;
		stroke-dasharray: none;
	}
	.pt text {
		font-family: var(--font-mono);
		font-size: 12px;
		font-weight: 600;
		fill: var(--text);
		paint-order: stroke;
		stroke: var(--surface);
		stroke-width: 3px;
	}
	.today circle {
		fill: var(--surface);
		stroke: var(--text);
		stroke-width: 2;
	}
	.you circle,
	.you path {
		fill: var(--accent);
		stroke: var(--surface);
		stroke-width: 2;
	}
	.legend {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-1) var(--sp-2);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.key {
		display: inline-block;
		width: 16px;
		height: 10px;
		border-radius: 2px;
	}
	.key + .key,
	.legend .key:not(:first-child) {
		margin-left: var(--sp-2);
	}
	.key--mine {
		height: 3px;
		background: var(--accent);
	}
	.key--best {
		height: 0;
		border-top: 2px dashed var(--series-before);
	}
	.key--band {
		background: var(--band);
		border: 1px solid var(--accent-line);
	}

	/* ── The controls stick to the bottom while the thumb drags, so the tiles stay in view: of the
	   Desk's scroll from 1024, of the screen (above the action bar) under it. Not on short screens
	   (landscape phones), where they'd cover it all. */
	@media (min-height: 600px) {
		.controls {
			--edge: var(--sp-5);
			position: sticky;
			bottom: calc(-1 * var(--sp-5));
			z-index: 20;
			margin: 0 calc(-1 * var(--edge));
			padding: 6px var(--edge) 6px;
			background: var(--surface);
			border-top: 1px solid var(--border);
			box-shadow: 0 -8px 18px -12px rgb(0 0 0 / 0.35);
		}
		.help {
			left: var(--edge);
			right: var(--edge);
		}
	}
	@media (max-width: 1023px) and (min-height: 600px) {
		.controls {
			--edge: var(--gutter);
			bottom: calc(var(--dock-h) + var(--action-h, 0px) + env(safe-area-inset-bottom));
		}
	}

	/* DESIGN.md §6, Simulator: the curve draws left to right (700 ms), the band fades in, your
	   marker drops, the net counts up. It starts when the workspace has scrolled it into view and
	   says so (`revealed`); until then the curve is held back. Reduced motion: the final state. */
	@media (prefers-reduced-motion: no-preference) {
		.waiting:not(:global(.revealed)) :is(.line, .band, .band-l, .pt, .cut) {
			opacity: 0;
		}
		.waiting:global(.revealed) .line {
			animation: draw 700ms var(--ease) both;
		}
		.waiting:global(.revealed) .line:not(.mine) {
			animation: fade 400ms 300ms var(--ease) both;
		}
		.waiting:global(.revealed) :is(.band, .band-l, .cut) {
			animation: fade 320ms 600ms var(--ease) both;
		}
		.waiting:global(.revealed) .today {
			animation: fade 240ms 400ms var(--ease) both;
		}
		.waiting:global(.revealed) .drop {
			animation: drop 420ms 700ms var(--ease-spring) both;
		}
		.waiting:global(.revealed) .you text {
			animation: fade 200ms 1000ms var(--ease) both;
		}
	}
	@keyframes draw {
		from {
			stroke-dashoffset: 1;
			stroke-dasharray: 1;
		}
		to {
			stroke-dashoffset: 0;
			stroke-dasharray: 1;
		}
	}
	@keyframes fade {
		from {
			opacity: 0;
		}
	}
	@keyframes drop {
		from {
			transform: translateY(-26px);
			opacity: 0;
		}
	}
</style>
