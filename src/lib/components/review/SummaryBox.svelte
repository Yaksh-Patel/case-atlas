<script lang="ts">
	// Your summary (DESIGN.md §4 → SummaryBox; PRODUCT.md → 4. Review): the synthesis prompt and a
	// text box, optional and never graded; it stays on this device. A counter appears from 1,800
	// characters of the 2,000. **Show the score** is the workspace's (Desk footer / action bar).
	// Once the score is shown the summary is read-only, folded under its prompt.
	import { SUMMARY_MAX } from '#lib/attempt/store.ts';

	let {
		prompt,
		value = '',
		revealed,
		onchange
	}: { prompt: string; value?: string; revealed: boolean; onchange: (text: string) => void } = $props();

	const uid = $props.id();
	const count = $derived(value.length);
	const fmt = (n: number) => n.toLocaleString('en-US');
</script>

<section class="summary" aria-labelledby="{uid}-h" data-summary>
	<h3 id="{uid}-h" class="kicker-h">Your summary</h3>
	{#if !revealed}
		<label class="prompt" for="{uid}-text">{prompt}</label>
		<textarea
			id="{uid}-text"
			rows="6"
			maxlength={SUMMARY_MAX}
			{value}
			aria-describedby="{uid}-hint{count >= 1800 ? ` ${uid}-count` : ''}"
			oninput={(e) => onchange(e.currentTarget.value)}
			data-summary-text
		></textarea>
		<div class="under">
			<p class="hint" id="{uid}-hint">Type it, or say it out loud, then continue. It stays on this device and isn't graded.</p>
			{#if count >= 1800}
				<p class="count" class:full={count >= SUMMARY_MAX} id="{uid}-count" aria-live="polite">{fmt(count)} / {fmt(SUMMARY_MAX)}</p>
			{/if}
		</div>
	{:else}
		<details class="said">
			<summary>{prompt}</summary>
			{#if value.trim()}
				<p class="text">{value}</p>
			{:else}
				<p class="text empty">You left this empty. Grade what you said out loud.</p>
			{/if}
		</details>
	{/if}
</section>

<style>
	.summary {
		display: grid;
		gap: var(--sp-2);
	}
	.kicker-h {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 500;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.prompt {
		font-family: var(--font-display);
		font-size: var(--fs-20);
		font-weight: 500;
		line-height: 1.38;
		letter-spacing: -0.01em;
	}
	textarea {
		width: 100%;
		min-height: 9rem;
		padding: var(--sp-3);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--text);
		font: inherit;
		/* 16 px: iOS zooms into anything smaller. */
		font-size: 16px;
		line-height: 1.5;
		resize: vertical;
	}
	textarea:focus-visible {
		outline-offset: 1px;
	}
	.under {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: var(--sp-3);
	}
	.hint {
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.count {
		flex: none;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.count.full {
		color: var(--warn);
		font-weight: 600;
	}
	.said {
		border: 1px solid var(--border-soft);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
	}
	.said summary {
		min-height: 44px;
		padding: var(--sp-2) var(--sp-3);
		font-size: var(--fs-14);
		font-weight: 500;
		line-height: 1.45;
		cursor: pointer;
	}
	.text {
		padding: 0 var(--sp-3) var(--sp-3);
		font-size: var(--fs-14);
		line-height: 1.55;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.empty {
		color: var(--text-muted);
	}
</style>
