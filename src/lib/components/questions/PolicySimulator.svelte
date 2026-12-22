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
	// Under 1024 px the controls stick to the bottom of the screen above the action bar, so the tiles
	// stay in view while the thumb moves.
	import { Tween } from 'svelte/motion';
	import CountUp from '#lib/components/CountUp.svelte';
	import ChartFrame from '#lib/components/views/ChartFrame.svelte';
	import type { ViewTable } from '#lib/components/views/tables.ts';
	import { display } from '#lib/case-kit/format.ts';
	import { ms } from '#lib/motion.ts';
	import type { LockedAnswer, PolicySetting } from '#lib/progress/types.ts';
	import { labelEvery, yTicks } from '#lib/components/views/scale.ts';
	import {
		bestSetting,
		comboOf,
		fmtCountChange,
		fmtMoney,
		fmtMoneyChange,
		isSetting,
		outcomeAt,
		readoutParts,
		settingText,
		sliderText,
		type PolicyData,
		type PolicyQ
	} from '#lib/questions/logic.ts';

	let {
		q,
		setting,
		locked,
		ondraft
	}: {
		q: PolicyQ & { policy: PolicyData };
		/** The draft (today's rule until the first change). */
		setting: PolicySetting;
		locked?: LockedAnswer;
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

	// ── The stacked bar: one scale for every setting, so it resizes with the thumb ──
	const scale = $derived(
		Math.max(
			1,
			...p.outcomes.flat().map((x) =>
				Math.max(
					x.money.reduce((a, v, i) => a + (p.components[i].kind === 'gain' ? Math.abs(v) : 0), 0),
					x.money.reduce((a, v, i) => a + (p.components[i].kind === 'cost' ? Math.abs(v) : 0), 0)
				)
			)
		)
	);
	const rows = $derived(
		(['gain', 'cost'] as const).map((kind) => ({
			kind,
			label: p.rows[kind],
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
	let w = $state(0);
	const W = $derived(Math.max(240, Math.round(w || 360)));
	const H = $derived(W < 480 ? 200 : 220);
	const L = 52;
	const R = 14;
	const T = 22;
	const B = 28;
	const myCombo = $derived(comboOf(p, mine));
	const best = $derived(p.best);
	const curve = (combo: number) => p.outcomes[combo].map((x) => x.net);
	const lines = $derived([{ combo: myCombo, mine: true }, ...(best.combo !== myCombo ? [{ combo: best.combo, mine: false }] : [])]);
	const allNets = $derived(lines.flatMap((l) => curve(l.combo)).concat(p.current.net));
	const yt = $derived(yTicks(Math.min(...allNets), Math.max(...allNets)));
	const xs = (stop: number) => L + pos(stop) * (W - L - R);
	const ys = (v: number) => T + (1 - (v - yt[0]) / (yt[2] - yt[0] || 1)) * (H - T - B);
	const path = (combo: number) => curve(combo).map((v, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)} ${ys(v).toFixed(1)}`).join(' ');
	const band = $derived(p.bands[best.combo] ?? []);
	const half = $derived((W - L - R) / Math.max(1, n - 1) / 2);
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
				{ id: 'mine', label: 'Your toggles', format: p.moneyFormat },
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

<div class="sim" class:locked={!!locked} data-policy-sim>
	{#if !locked}
		<div class="controls" data-policy-controls>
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
			<p class="readout" data-policy-readout>
				{#each readout as part, i (i)}{#if part.strong}<strong>{part.text}</strong>{:else}{part.text}{/if}{/each}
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
							<span class="sw-track" aria-hidden="true"><span class="sw-knob"></span></span>
							<span class="sw-text">
								<span class="sw-label">{t.label}</span>
								{#if t.help}<span class="sw-help" id="{uid}-{t.id}-help">{t.help}</span>{/if}
							</span>
						</label>
					{/each}
				</div>
			{/if}
		</div>
	{:else}
		<div class="reveal" data-policy-reveal>
			<p class="yours">Your rule <strong>{settingText(p, mine)}</strong></p>
			<p class="netline">
				<span class="nl">Net {p.per}</span>
				<strong class="nv" data-policy-net><CountUp value={o.net} format={money} delay={600} /></strong>
				<span class="vs">best {money(best.net)} · today {money(p.current.net)}</span>
			</p>
			<ChartFrame label={curveCaption} table={curveTable}>
				{#snippet legend()}
					<span class="legend">
						<span class="key key--mine" aria-hidden="true"></span>Your toggles
						{#if togglesDiffer}<span class="key key--best" aria-hidden="true"></span>Best toggles{/if}
						<span class="key key--band" aria-hidden="true"></span>Full credit{#if togglesDiffer}&nbsp;(best toggles){/if}
					</span>
				{/snippet}
				<div class="curve" bind:clientWidth={w} data-policy-curve>
					<svg viewBox="0 0 {W} {H}" width={W} height={H} role="img" aria-label={curveLabel}>
						<rect
							class="band"
							x={Math.max(L, xs(band[0] ?? best.stop) - half)}
							y={T}
							width={Math.max(4, Math.min(W - R, xs(band.at(-1) ?? best.stop) + half) - Math.max(L, xs(band[0] ?? best.stop) - half))}
							height={H - T - B}
							rx="3"
						/>
						<text class="band-l" x={xs(best.stop)} y={T - 8} text-anchor="middle">Full credit</text>
						{#each yt as v (v)}
							<line class="grid" class:zero={v === 0} x1={L} x2={W - R} y1={ys(v)} y2={ys(v)} />
							<text class="ylab" x={L - 6} y={ys(v) + 4} text-anchor="end">{display(v, p.moneyFormat)}</text>
						{/each}
						{#if yt[0] < 0 && yt[2] > 0}<line class="grid zero" x1={L} x2={W - R} y1={ys(0)} y2={ys(0)} />{/if}
						{#each p.slider.stops as s, i (i)}
							{#if showLabel(i)}
								<text class="xlab" x={xs(i)} y={H - 8} text-anchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>{s.text}</text>
							{/if}
						{/each}
						{#each lines as l (l.combo)}
							<path class="line" class:mine={l.mine} d={path(l.combo)} pathLength="1" />
						{/each}
						<g class="pt today">
							<circle cx={xs(p.current.stop)} cy={ys(p.current.net)} r="5" />
							<text x={xs(p.current.stop)} y={ys(p.current.net) + 20} text-anchor="middle">Today</text>
						</g>
						<g class="pt you">
							<g class="drop" style:transform-origin="{xs(mine.slider)}px {ys(o.net)}px">
								<circle cx={xs(mine.slider)} cy={ys(o.net)} r="6.5" />
							</g>
							<text x={xs(mine.slider)} y={ys(o.net) - 12} text-anchor={xs(mine.slider) > W - 40 ? 'end' : 'middle'}>You</text>
						</g>
					</svg>
				</div>
			</ChartFrame>
		</div>
	{/if}

	<div class="tiles" data-policy-tiles>
		{#each p.components as c, i (c.id)}
			{@const dm = o.money[i] - today.money[i]}
			<div class="tile" data-tile={c.id}>
				<p class="tl"><span class="dot" style:background={swatch(i)} aria-hidden="true"></span>{c.label}</p>
				<p class="tm" data-tile-money>{money(locked ? o.money[i] : shownMoney(i))}</p>
				<p class="tu">{int(locked ? o.units[i] : shownUnits(i))} {c.unit}</p>
				<p class="tc" class:up={dm > 0.5} class:down={dm < -0.5} data-tile-change>
					{#if Math.abs(dm) > 0.5}<span class="arr" aria-hidden="true">{dm > 0 ? '▲' : '▼'}</span>{/if}{fmtMoneyChange(dm, p.moneyFormat)}
					<span class="tcu">({fmtCountChange(o.units[i] - today.units[i])})</span> <span class="tvs">vs today</span>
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
					</span>
				</div>
			{/each}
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
		display: grid;
		gap: var(--sp-2);
	}
	.shead {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: var(--sp-1) var(--sp-3);
	}
	.slbl {
		font-size: var(--fs-14);
		font-weight: 600;
	}
	.sval {
		font-size: var(--fs-14);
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
		margin-top: 22px;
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
		bottom: calc(100% - 6px);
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
		height: 18px;
		margin: 0 52px;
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
		font-size: var(--fs-13);
		color: var(--text-muted);
		line-height: 1.45;
	}
	.readout strong {
		font-family: var(--font-mono);
		font-weight: 600;
		color: var(--text);
	}
	.toggles {
		display: grid;
		gap: var(--sp-1);
	}
	.switch {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		min-height: 44px;
		padding: 4px 0;
		cursor: pointer;
	}
	/* The input covers the whole row (its hit box); the track is drawn. */
	.switch input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.sw-track {
		flex: none;
		position: relative;
		width: 40px;
		height: 24px;
		border-radius: 12px;
		background: var(--bg-alt);
		box-shadow: inset 0 0 0 1.5px var(--series-before);
		transition: background var(--dur-feedback) var(--ease);
	}
	.sw-knob {
		position: absolute;
		top: 3px;
		left: 3px;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background: var(--series-before);
		transition:
			transform var(--dur-feedback) var(--ease),
			background var(--dur-feedback) var(--ease);
	}
	.switch input:checked + .sw-track {
		background: var(--accent);
		box-shadow: none;
	}
	.switch input:checked + .sw-track .sw-knob {
		transform: translateX(16px);
		background: var(--on-accent);
	}
	.switch input:focus-visible + .sw-track {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.sw-text {
		display: grid;
		gap: 1px;
		min-width: 0;
	}
	.sw-label {
		font-size: var(--fs-14);
		font-weight: 500;
		line-height: 1.35;
	}
	.sw-help {
		font-size: var(--fs-12);
		color: var(--text-muted);
		line-height: 1.4;
	}

	/* ── Tiles ── */
	.tiles {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--sp-2);
	}
	@container (min-width: 600px) {
		.tiles {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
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

	/* ── The stacked bar ── */
	.stack {
		display: grid;
		gap: 6px;
	}
	.brow {
		display: grid;
		grid-template-columns: 44px minmax(0, 1fr);
		align-items: center;
		gap: var(--sp-2);
	}
	.blabel {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.btrack {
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
	.you circle {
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

	/* ── Under 1024: the controls stick to the bottom (above the action bar) while the thumb drags,
	   so the tiles stay in view. Not on short screens (landscape phones), where they'd cover it all. */
	@media (max-width: 1023px) and (min-height: 600px) {
		.sim:not(.locked) .controls {
			order: 3;
			position: sticky;
			bottom: calc(var(--dock-h) + var(--action-h, 0px) + env(safe-area-inset-bottom));
			z-index: 20;
			margin: 0 calc(-1 * var(--gutter));
			padding: var(--sp-2) var(--gutter) var(--sp-1);
			background: var(--surface);
			border-top: 1px solid var(--border);
			box-shadow: 0 -8px 18px -12px rgb(0 0 0 / 0.35);
		}
		.sim:not(.locked) .stack {
			order: 2;
		}
		.readout {
			font-size: var(--fs-12);
		}
		.switch {
			min-height: 44px;
			padding: 0;
		}
		.sw-help {
			display: none;
		}
	}

	/* DESIGN.md §6, Simulator: the curve draws left to right (700 ms), the band fades in, your
	   marker drops, the net counts up. Reduced motion: the final state. */
	@media (prefers-reduced-motion: no-preference) {
		.line {
			animation: draw 700ms var(--ease) both;
		}
		.line:not(.mine) {
			animation: fade 400ms 300ms var(--ease) both;
		}
		.band,
		.band-l {
			animation: fade 320ms 600ms var(--ease) both;
		}
		.today {
			animation: fade 240ms 400ms var(--ease) both;
		}
		.drop {
			animation: drop 420ms 700ms var(--ease-spring) both;
		}
		.you text {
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
