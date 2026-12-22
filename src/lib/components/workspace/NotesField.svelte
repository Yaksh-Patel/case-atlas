<script lang="ts">
	// The notes textarea and its one-line hint, shared by the Notes card (≥ 1024) and the Notes
	// sheet (< 1024, or from the Case file's rail). Both edit the same NotesSession, so they never
	// disagree. `grow` (the card): two lines while empty, then as tall as the text, up to six.
	import { NOTES_MAX } from '#lib/notes.ts';
	import type { NotesSession } from '#lib/notes.svelte.ts';

	let { notes, id, rows = 6, grow = false }: { notes: NotesSession; id: string; rows?: number; grow?: boolean } = $props();

	const near = $derived(notes.text.length > NOTES_MAX - 400);
</script>

<textarea
	{id}
	class="field"
	class:grow
	rows={grow && !notes.text ? 2 : rows}
	maxlength={NOTES_MAX}
	aria-label="Notes for this case"
	aria-describedby="{id}-hint"
	placeholder="Hypotheses, numbers to check, what to open next…"
	value={notes.text}
	oninput={(e) => notes.set(e.currentTarget.value)}
	onblur={() => notes.flush()}
	data-notes-field
></textarea>
<p class="hint" id="{id}-hint">
	{notes.unsaved ? "Can't be saved in this browser; kept while this tab is open." : 'Saved in this browser. Not graded.'}
	{#if near}<span class="count">{notes.text.length.toLocaleString('en-US')} / {NOTES_MAX.toLocaleString('en-US')}</span>{/if}
</p>

<style>
	.field {
		display: block;
		width: 100%;
		min-height: 88px;
		max-height: 45dvh;
		resize: vertical;
		padding: var(--sp-2) var(--sp-3);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: var(--fs-14);
		line-height: 1.5;
	}
	/* `rows` sizes it where field-sizing isn't supported. A dragged height (inline) lifts the cap. */
	.grow {
		field-sizing: content;
		min-height: 60px;
	}
	.grow:not([style*='height']) {
		max-height: 146px;
	}
	.field::placeholder {
		color: var(--text-faint);
	}
	.field:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
		border-color: var(--accent);
	}
	.hint {
		display: flex;
		justify-content: space-between;
		gap: var(--sp-2);
		margin: var(--sp-1) 0 0;
		font-size: var(--fs-12);
		color: var(--text-faint);
	}
	.count {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}
	@media (max-width: 1023px) {
		.field {
			max-height: none;
			min-height: 40dvh;
			/* 16 px stops iOS zooming into the field. */
			font-size: var(--fs-16);
			resize: none;
		}
	}
</style>
