<script lang="ts">
	// The verdict under a locked question (DESIGN.md §4 → VerdictBlock): icon + word (Correct /
	// Close / Not quite), the points earned in score points (so they add up to the score card's
	// Checked answers bar), the key, and one or two lines of why. Icon and word, never colour
	// alone (VerdictChip).
	import type { VerdictKind } from '#lib/questions/logic.ts';
	import VerdictChip from './VerdictChip.svelte';

	let {
		kind,
		head = true,
		earned = null,
		max = null,
		keyText = null,
		keyLabel = 'Answer',
		keyProse = false,
		note = null,
		why
	}: {
		kind: VerdictKind;
		/** False where the widget shows the chip and points itself (the simulator). */
		head?: boolean;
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
	{#if head}<VerdictChip {kind} {earned} {max} />{/if}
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
	}
	.verdict--partial {
		--v: var(--warn);
	}
	.verdict--fail {
		--v: var(--fail);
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
		.verdict {
			animation: rise 240ms var(--ease) both;
		}
	}
	@keyframes rise {
		from {
			transform: translateY(6px);
			opacity: 0;
		}
	}
</style>
