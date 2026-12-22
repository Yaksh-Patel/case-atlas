<script lang="ts">
	// The model answer (DESIGN.md §4 → ModelAnswerCard), hidden until the score is shown: the
	// 30-second answer, the working, and "What a strong answer avoids" set apart when the case's
	// answer has that section. The HTML is built from the case's own markdown at build time
	// (tools/build-cases.ts), not user input; its h2s become h4s under this card's h3.
	import { alignTables } from './tables.ts';

	let { html }: { html: string } = $props();

	const AVOID = /<h2[^>]*>\s*What a strong answer avoids\s*<\/h2>/i;
	const demote = (s: string) => alignTables(s.replace(/<(\/?)h2(\b[^>]*)>/g, '<$1h4$2>'));
	const parts = $derived.by(() => {
		const m = html.match(AVOID);
		if (!m || m.index === undefined) return { main: demote(html), avoid: null };
		return { main: demote(html.slice(0, m.index)), avoid: alignTables(html.slice(m.index + m[0].length)) };
	});
</script>

<section class="model" aria-labelledby="model-h" data-model-answer>
	<h3 id="model-h" class="kicker-h">Model answer</h3>
	<div class="prose">{@html parts.main}</div>
	{#if parts.avoid}
		<aside class="avoid" aria-labelledby="avoid-h">
			<h4 id="avoid-h">What a strong answer avoids</h4>
			<div class="prose">{@html parts.avoid}</div>
		</aside>
	{/if}
</section>

<style>
	.model {
		display: grid;
		gap: var(--sp-3);
		padding: var(--sp-4) var(--sp-5) var(--sp-5);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--card-depth);
		container: model / inline-size;
	}
	.kicker-h {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 500;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.prose {
		font-size: var(--fs-16);
		line-height: 1.6;
		max-width: var(--measure);
		min-width: 0;
	}
	.prose :global(h4) {
		margin: var(--sp-4) 0 var(--sp-2);
		font-size: var(--fs-16);
		font-weight: 600;
	}
	.prose :global(h4:first-child) {
		margin-top: 0;
	}
	/* The working's table can be wider than a phone: it scrolls inside the card. */
	.prose :global(.table-box) {
		overflow-x: auto;
	}
	.prose :global(table) {
		font-size: var(--fs-14);
	}
	.avoid {
		padding: var(--sp-3) var(--sp-4);
		border-left: 3px solid var(--warn);
		border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
		background: var(--warn-soft);
	}
	.avoid h4 {
		font-size: var(--fs-14);
		font-weight: 600;
		margin-bottom: var(--sp-1);
	}
	.avoid .prose {
		font-size: var(--fs-14);
	}
	@media (max-width: 599px) {
		.model {
			padding: var(--sp-4);
		}
	}
</style>
