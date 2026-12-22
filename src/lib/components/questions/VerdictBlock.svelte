<script lang="ts">
	// The verdict under a locked question (DESIGN.md §4 → VerdictBlock): icon + word (Correct /
	// Close / Not quite), the points earned in score points (so they add up to the score card's
	// Checked answers bar), the key, and one or two lines of why. Icon and word, never colour
	// alone. The chip springs in once (motion only).
	import { fmtPoints, VERDICT_WORD, type VerdictKind } from '#lib/questions/logic.ts';

	let {
		kind,
		earned = null,
		max = null,
		keyText = null,
		keyLabel = 'Answer',
		keyProse = false,
		note = null,
		why
	}: {
		kind: VerdictKind;
		/** Points earned and possible; left out where nothing is scored (drills). */
		earned?: number | null;
		max?: number | null;
		/** The key as text (numeric); choice and ranking show it in the widget. */
		keyText?: string | null;
		/** What the key is called ("Best rule" for a policy). */
		keyLabel?: string;
		/** A key in words (a policy setting) rather than a figure: set in the text face. */
		keyProse?: boolean;
		/** An extra line before the why (a wrong sign). */
		note?: string | null;
		why: string;
	} = $props();
</script>

<div class="verdict verdict--{kind}" data-verdict={kind}>
	<p class="head">
		<span class="chip">
			<svg viewBox="0 0 16 16" aria-hidden="true">
				{#if kind === 'pass'}
					<path d="M3.2 8.4 6.5 11.5 12.8 4.8" />
				{:else if kind === 'partial'}
					<circle cx="8" cy="8" r="5.2" /><path d="M8 2.8v10.4A5.2 5.2 0 0 0 8 2.8z" class="fill" />
				{:else}
					<path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
				{/if}
			</svg>
			{VERDICT_WORD[kind]}
		</span>
		{#if earned !== null && max !== null}<span class="pts">{fmtPoints(earned)} of {fmtPoints(max)} points</span>{/if}
	</p>
	{#if keyText}
		<p class="key" class:prose-key={keyProse}><span class="lbl">{keyLabel}</span> <strong data-verdict-key>{keyText}</strong></p>
	{/if}
	{#if note}<p class="note">{note}</p>{/if}
	<p class="why">{why}</p>
</div>

<style>
	.verdict {
		display: grid;
		gap: var(--sp-2);
		padding: var(--sp-3) var(--sp-4);
		border: 1px solid var(--border);
		border-left: 3px solid var(--v);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
	}
	.verdict--pass {
		--v: var(--pass);
		--v-soft: var(--pass-soft);
	}
	.verdict--partial {
		--v: var(--warn);
		--v-soft: var(--warn-soft);
	}
	.verdict--fail {
		--v: var(--fail);
		--v-soft: var(--fail-soft);
	}
	.head {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-2) var(--sp-3);
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 28px;
		padding: 0 12px 0 9px;
		border-radius: 999px;
		background: var(--v-soft);
		color: var(--v);
		font-weight: 600;
		font-size: var(--fs-14);
	}
	svg {
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	svg .fill {
		fill: currentColor;
		stroke: none;
	}
	.pts {
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.key {
		font-size: var(--fs-14);
	}
	.lbl {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.key strong {
		font-family: var(--font-mono);
		font-weight: 600;
	}
	.prose-key strong {
		display: block;
		font-family: inherit;
		line-height: 1.45;
	}
	.note {
		font-size: var(--fs-14);
		font-weight: 500;
	}
	.why {
		font-size: var(--fs-14);
		line-height: 1.55;
		color: var(--text);
	}
	@media (prefers-reduced-motion: no-preference) {
		.chip {
			animation: spring 320ms var(--ease-spring) both;
		}
		.verdict {
			animation: rise 240ms var(--ease) both;
		}
	}
	@keyframes spring {
		from {
			transform: scale(0.85);
			opacity: 0;
		}
	}
	@keyframes rise {
		from {
			transform: translateY(6px);
			opacity: 0;
		}
	}
</style>
