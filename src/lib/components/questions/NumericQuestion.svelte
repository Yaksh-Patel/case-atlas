<script lang="ts">
	// A numeric question (DESIGN.md §4 → NumericQuestion): one field with the unit fixed beside it
	// and a ± button (phone keypads often lack a minus). The draft is the typed text; it is parsed
	// only at Lock in, and anything that isn't a number is refused there ("Enter a number"), never
	// scored as wrong. Locked: your answer, then a number line with the half and full tolerance
	// bands, the key and your marker.
	import { usdTyped } from '#lib/drills/format.ts';
	import type { LockedAnswer } from '#lib/progress/types.ts';
	import { band, fmtNumber, keyWithUnit, lineDomain, toggleSign, verdictKind, withUnit, type NumericSpec } from '#lib/questions/logic.ts';
	import type { Tolerance } from '#lib/case-kit/scoring.ts';

	let {
		q,
		draft = '',
		locked,
		error = null,
		money = false,
		ondraft,
		onsubmit
	}: {
		q: NumericSpec;
		draft?: string;
		locked?: LockedAnswer;
		error?: string | null;
		/** Money the drills' way: "$" in front of the field and the figures. Off for cases. */
		money?: boolean;
		ondraft: (text: string) => void;
		/** Enter in the field: Lock in. */
		onsubmit: () => void;
	} = $props();

	const uid = $props.id();
	const show = (v: number) => (money ? usdTyped(v) : withUnit(fmtNumber(v), q.unit));
	const keyShown = $derived(money && q.keyText ? q.keyText : keyWithUnit(q));
	const neg = $derived(/^\s*[-−]/.test(draft));

	function toggle() {
		ondraft(toggleSign(draft));
		document.getElementById(`${uid}-in`)?.focus();
	}

	// ── The number line (locked) ──
	let w = $state(320);
	const H = 92;
	const PAD = 14;
	const value = $derived(typeof locked?.value === 'number' ? locked.value : null);
	const key = $derived(q.key as number);
	const tol = $derived(q.tolerance as Tolerance);
	const dom = $derived(value === null ? [0, 1] : lineDomain(key, tol, value));
	const x = (v: number) => PAD + ((v - dom[0]) / (dom[1] - dom[0] || 1)) * (w - 2 * PAD);
	const full = $derived(band(key, tol.full, tol.kind));
	const half = $derived(band(key, tol.half, tol.kind));
	const kind = $derived(locked ? verdictKind(locked.credit) : 'fail');
	const Y = 46;
	/** Text anchored so a label near either end stays inside the line. */
	const anchor = (px: number) => (px < 56 ? 'start' : px > w - 56 ? 'end' : 'middle');
</script>

{#if !locked}
	<div class="numeric">
		<label class="lbl" for="{uid}-in">Your answer</label>
		<div class="row">
			<button
				type="button"
				class="sign"
				aria-pressed={neg}
				aria-label="Negative number"
				title="Switch the sign"
				onclick={toggle}
			>
				<span aria-hidden="true">±</span>
			</button>
			<div class="field" class:bad={!!error}>
				{#if money}<span class="unit unit--before" aria-hidden="true">$</span>{/if}
				<input
					id="{uid}-in"
					type="text"
					inputmode="decimal"
					autocomplete="off"
					spellcheck="false"
					value={draft}
					aria-invalid={error ? 'true' : undefined}
					aria-describedby="{uid}-help{error ? ` ${uid}-err` : ''}"
					oninput={(e) => ondraft(e.currentTarget.value)}
					onkeydown={(e) => {
						if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
							e.preventDefault();
							onsubmit();
						}
					}}
					data-numeric-input
				/>
				{#if !money}<span class="unit" aria-hidden="true">{q.unit}</span>{/if}
			</div>
		</div>
		<p class="help" id="{uid}-help">In {money ? 'dollars' : q.unit === '%' ? 'percent' : q.unit}. ± switches the sign.</p>
		{#if error}<p class="err" id="{uid}-err" data-numeric-error>{error}</p>{/if}
	</div>
{:else if value !== null}
	<div class="locked">
		<p class="yours">Your answer <strong>{show(value)}</strong></p>
		<div class="line" bind:clientWidth={w}>
			<svg viewBox="0 0 {w} {H}" width={w} height={H} role="img" aria-label="Number line: the key {keyShown}, your answer {show(value)}.">
				<rect class="half" x={x(half[0])} y={Y - 12} width={Math.max(2, x(half[1]) - x(half[0]))} height="24" rx="3" />
				<rect class="full" x={x(full[0])} y={Y - 12} width={Math.max(2, x(full[1]) - x(full[0]))} height="24" rx="3" />
				<line class="axis" x1={PAD} x2={w - PAD} y1={Y} y2={Y} pathLength="1" />
				<g class="key">
					<line x1={x(key)} x2={x(key)} y1={Y - 16} y2={Y + 16} />
					<text x={x(key)} y={Y - 22} text-anchor={anchor(x(key))}>Key {q.keyText ?? fmtNumber(key)}</text>
				</g>
				<g class="you you--{kind}">
					<g class="drop" style:transform-origin="{x(value)}px {Y}px">
						<path d="M{x(value)} {Y + 3} l-6 10 h12 z" />
					</g>
					<text x={x(value)} y={Y + 34} text-anchor={anchor(x(value))}>You {money ? show(value) : fmtNumber(value)}</text>
				</g>
			</svg>
		</div>
		<p class="legend">
			<span class="sw sw--full" aria-hidden="true"></span>Full credit
			<span class="sw sw--half" aria-hidden="true"></span>Half credit
		</p>
	</div>
{/if}

<style>
	.numeric {
		display: grid;
		/* The input's intrinsic width must not size the column (it would overflow a phone). */
		grid-template-columns: minmax(0, 1fr);
		gap: var(--sp-2);
	}
	.lbl {
		font-size: var(--fs-14);
		font-weight: 600;
	}
	.row {
		display: flex;
		gap: var(--sp-2);
		align-items: stretch;
	}
	.sign {
		flex: none;
		width: 44px;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		font-size: 1.25rem;
		font-weight: 500;
		cursor: pointer;
	}
	.sign[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--accent-soft);
		color: var(--accent);
	}
	.field {
		display: flex;
		align-items: center;
		width: 240px;
		max-width: 100%;
		min-width: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		transition: border-color var(--dur-feedback) var(--ease);
	}
	.field:focus-within {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.field.bad {
		border-color: var(--fail);
	}
	input {
		flex: 1;
		min-width: 0;
		height: 44px;
		padding: 0 var(--sp-3);
		border: 0;
		background: transparent;
		color: var(--text);
		font-family: var(--font-mono);
		/* 16 px: iOS zooms into anything smaller. */
		font-size: 16px;
		font-variant-numeric: tabular-nums;
	}
	input:focus,
	input:focus-visible {
		outline: none;
	}
	.unit {
		padding: 0 var(--sp-3);
		font-family: var(--font-mono);
		font-size: var(--fs-14);
		color: var(--text-muted);
	}
	.unit--before {
		padding-right: 0;
	}
	.unit--before + input {
		padding-left: 6px;
	}
	.help {
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.err {
		font-size: var(--fs-14);
		font-weight: 500;
		color: var(--fail);
	}

	.locked {
		display: grid;
		gap: var(--sp-2);
	}
	.yours {
		font-size: var(--fs-14);
		color: var(--text-muted);
	}
	.yours strong {
		font-family: var(--font-mono);
		color: var(--text);
		font-weight: 600;
	}
	.line {
		width: 100%;
		min-width: 0;
	}
	svg {
		overflow: visible;
	}
	.axis {
		stroke: var(--series-before);
		stroke-width: 2;
		stroke-dasharray: 1;
	}
	.half {
		fill: var(--band);
		opacity: 0.55;
	}
	.full {
		fill: var(--band);
		stroke: var(--accent-line);
	}
	.key line {
		stroke: var(--text);
		stroke-width: 2;
	}
	text {
		font-family: var(--font-mono);
		font-size: 12px;
		fill: var(--text);
	}
	.you path {
		stroke: var(--surface);
		stroke-width: 1.5;
	}
	.you--pass path {
		fill: var(--pass);
	}
	.you--partial path {
		fill: var(--warn);
	}
	.you--fail path {
		fill: var(--fail);
	}
	.legend {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-1) var(--sp-2);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.sw {
		display: inline-block;
		width: 14px;
		height: 10px;
		border-radius: 2px;
		background: var(--band);
	}
	.sw--full {
		border: 1px solid var(--accent-line);
	}
	.sw--half {
		margin-left: var(--sp-2);
		opacity: 0.55;
	}

	@media (max-width: 1023px) {
		.sign {
			width: 56px;
		}
		input {
			height: 56px;
		}
	}
	@media (max-width: 599px) {
		.field {
			width: auto;
			flex: 1;
		}
	}

	/* DESIGN.md §6, Lock in (numeric): the line draws, the bands fade in, your marker drops. */
	@media (prefers-reduced-motion: no-preference) {
		.axis {
			animation: draw 420ms var(--ease) both;
		}
		.half,
		.full {
			animation: fade 300ms 240ms var(--ease) both;
		}
		.key {
			animation: fade 240ms 300ms var(--ease) both;
		}
		.drop {
			animation: drop 420ms 420ms var(--ease-spring) both;
		}
		.you text {
			animation: fade 200ms 600ms var(--ease) both;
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
	@keyframes drop {
		from {
			transform: translateY(-26px);
			opacity: 0;
		}
	}
</style>
