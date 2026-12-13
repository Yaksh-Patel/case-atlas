<script lang="ts">
	// One question at a time (DESIGN.md §4 → Questions): "Question 2 of 4", progress pips, the
	// prompt, its exhibits, the widget, then the verdict once locked. Lock in / Next question are
	// the workspace's (Desk footer, or the primary action bar on phones), so one button stays put
	// from Lock in to Next and keeps focus.
	//
	// Exhibits are the cuts the question needs, shown whether or not you opened them ("Not
	// opened by you"); on phones they collapse to a title row. Pips for locked questions are
	// buttons, so earlier answers can be looked at again.
	import type { Snippet } from 'svelte';
	import type { CaseJson } from '#lib/cases/data.ts';
	import type { Periods } from '#lib/components/views/tables.ts';
	import SliceCard from '#lib/components/views/SliceCard.svelte';
	import type { VerdictKind } from '#lib/questions/logic.ts';

	type Cut = CaseJson['cuts'][number];
	export type Pip = { state: 'locked' | 'open' | 'ahead'; kind?: VerdictKind };

	let {
		qid,
		index,
		total,
		prompt,
		pips,
		exhibits,
		periods,
		compact = false,
		evidenceCount = null,
		onevidence,
		onpip,
		children,
		verdict
	}: {
		qid: string;
		index: number;
		total: number;
		prompt: string;
		pips: Pip[];
		exhibits: { cut: Cut; opened: boolean }[];
		periods: Periods;
		/** Phones: exhibits collapse to a title row. */
		compact?: boolean;
		/** Phones: the Evidence (n) button that opens the sheet; null hides it. */
		evidenceCount?: number | null;
		onevidence?: (opener: HTMLElement) => void;
		onpip: (i: number) => void;
		children: Snippet;
		verdict?: Snippet;
	} = $props();

	let open = $state<Record<string, boolean>>({});
	const WORD: Record<VerdictKind, string> = { pass: 'correct', partial: 'close', fail: 'not quite' };
</script>

<article class="qs" aria-labelledby="q-h" data-question={qid}>
	<div class="qhead">
		<h3 id="q-h" tabindex="-1">Question {index + 1} of {total}</h3>
		<div class="tools">
			<ol class="pips" aria-label="Questions">
				{#each pips as p, i (i)}
					<li>
						<button
							type="button"
							class="pip pip--{p.state} {p.kind ? `pip--${p.kind}` : ''}"
							class:here={i === index}
							aria-current={i === index ? 'step' : undefined}
							aria-disabled={p.state === 'ahead' ? 'true' : undefined}
							aria-label="Question {i + 1}{p.state === 'locked' && p.kind ? `, ${WORD[p.kind]}` : p.state === 'ahead' ? ', not reached' : ''}"
							onclick={() => p.state !== 'ahead' && onpip(i)}
						>
							<span class="bar" aria-hidden="true"></span>
						</button>
					</li>
				{/each}
			</ol>
			{#if evidenceCount !== null}
				<button type="button" class="btn ev" onclick={(e) => onevidence?.(e.currentTarget)} data-evidence-button>
					Evidence ({evidenceCount})
					<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 10l4-4 4 4" /></svg>
				</button>
			{/if}
		</div>
	</div>

	<p class="prompt">{prompt}</p>

	{#if exhibits.length}
		<div class="exhibits">
			{#each exhibits as ex (ex.cut.id)}
				<SliceCard
					cut={ex.cut}
					mode="exhibit"
					level={4}
					{periods}
					notOpened={!ex.opened}
					collapsible={compact}
					idPrefix="ex-{qid}-"
					bind:expanded={() => !compact || !!open[ex.cut.id], (v) => (open[ex.cut.id] = v)}
				/>
			{/each}
		</div>
	{/if}

	<div class="widget">
		{@render children()}
	</div>

	{#if verdict}{@render verdict()}{/if}
</article>

<style>
	.qs {
		display: grid;
		gap: var(--sp-4);
	}
	.qhead {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: var(--sp-2) var(--sp-3);
	}
	h3 {
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		font-weight: 500;
		letter-spacing: 0.04em;
		color: var(--text-muted);
	}
	h3:focus {
		outline: none;
	}
	h3:focus-visible {
		outline: 2px solid var(--accent);
	}
	.tools {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		margin-left: auto;
	}
	.pips {
		list-style: none;
		display: flex;
	}
	.pip {
		display: grid;
		place-items: center;
		width: 26px;
		height: 32px;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.pip[aria-disabled='true'] {
		cursor: default;
	}
	.bar {
		width: 20px;
		height: 6px;
		border-radius: 3px;
		border: 1.5px solid var(--series-before);
		transition:
			background var(--dur-feedback) var(--ease),
			border-color var(--dur-feedback) var(--ease);
	}
	.pip--locked .bar {
		background: var(--accent);
		border-color: var(--accent);
	}
	.pip.here .bar {
		border-color: var(--accent);
		box-shadow: 0 0 0 2px var(--accent-soft);
	}
	.pip--open.here .bar {
		background: var(--accent-soft);
	}
	.pip:focus-visible {
		outline-offset: -2px;
	}
	.ev svg {
		width: 14px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.prompt {
		font-family: var(--font-display);
		font-size: var(--fs-20);
		font-weight: 500;
		line-height: 1.38;
		letter-spacing: -0.01em;
	}
	.exhibits {
		display: grid;
		gap: var(--sp-2);
	}
	.widget {
		min-width: 0;
	}
	@media (max-width: 1023px) {
		.pip {
			width: 44px;
			height: 44px;
		}
	}
	@media (max-width: 599px) {
		.prompt {
			font-size: 1.125rem;
		}
		.tools {
			width: 100%;
			justify-content: space-between;
			margin-left: 0;
		}
		.pips {
			margin-left: -10px;
		}
	}
</style>
