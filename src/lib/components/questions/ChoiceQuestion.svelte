<script lang="ts">
	// A multiple-choice question (DESIGN.md §4 → ChoiceQuestion): four option cards with radio
	// semantics, in the attempt's shuffled order. 2 × 2 when every option is ≤ 90 characters and
	// the question has room (≥ 560 px; the 400 px Desk doesn't), else one column. Locked: yours
	// marked ✓ or ✗, the correct one outlined in --pass, and under every wrong option the line
	// naming the mistake it represents (they fade in one after another).
	//
	// The real radio covers its whole card with opacity 0, so a tap anywhere picks it, the focus
	// ring is drawn on the card, and there's no 1 px input to fail the touch-target check.
	import type { LockedAnswer } from '#lib/progress/types.ts';
	import type { ChoiceQ } from '#lib/questions/logic.ts';

	let {
		q,
		order,
		draft = null,
		locked,
		ondraft
	}: {
		q: ChoiceQ;
		order: string[];
		draft?: string | null;
		locked?: LockedAnswer;
		ondraft: (id: string) => void;
	} = $props();

	const uid = $props.id();
	const byId = $derived(new Map(q.options.map((o) => [o.id, o])));
	const options = $derived(order.map((id) => byId.get(id)).filter((o) => !!o));
	const short = $derived(q.options.every((o) => o.text.length <= 90));
	const picked = $derived(locked ? (locked.value as string) : draft);
	const LETTERS = 'ABCDEF';
</script>

<fieldset class="choice" class:short data-choice>
	<legend class="visually-hidden" data-clip-ok>{locked ? 'Your answer and the key' : 'Pick one answer'}</legend>
	<div class="opts">
		{#each options as o, i (o.id)}
			{@const mine = picked === o.id}
			<div class="cell" style:--i={i}>
				<label
					class="opt"
					class:mine
					class:correct={locked && o.correct}
					class:wrong={locked && mine && !o.correct}
					class:done={!!locked}
					data-option={o.id}
				>
					<input
						type="radio"
						name="{uid}-opt"
						value={o.id}
						checked={mine}
						disabled={!!locked}
						onchange={() => ondraft(o.id)}
					/>
					<span class="letter" aria-hidden="true">{LETTERS[i]}</span>
					<span class="text">{o.text}</span>
					{#if locked && (mine || o.correct)}
						<span class="mark" class:ok={o.correct}>
							<svg viewBox="0 0 16 16" aria-hidden="true">
								{#if o.correct}<path d="M3.2 8.4 6.5 11.5 12.8 4.8" />{:else}<path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />{/if}
							</svg>
							<span class="mark-word">{o.correct ? (mine ? 'Your answer, correct' : 'Correct answer') : 'Your answer'}</span>
						</span>
					{/if}
				</label>
				{#if locked && !o.correct && o.explain}
					<p class="mistake" style:--i={i}>{o.explain}</p>
				{/if}
			</div>
		{/each}
	</div>
</fieldset>

<style>
	.choice {
		container: choice / inline-size;
		border: 0;
		margin: 0;
		padding: 0;
		min-width: 0;
	}
	.opts {
		display: grid;
		gap: var(--sp-2);
	}
	@container choice (min-width: 560px) {
		.short .opts {
			grid-template-columns: 1fr 1fr;
		}
	}
	.cell {
		display: grid;
		gap: var(--sp-1);
		align-content: start;
	}
	.opt {
		position: relative;
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: start;
		gap: 2px var(--sp-3);
		min-height: 56px;
		padding: var(--sp-3) var(--sp-3);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		cursor: pointer;
		transition:
			border-color var(--dur-feedback) var(--ease),
			background var(--dur-feedback) var(--ease);
	}
	.opt:hover:not(.done) {
		border-color: var(--accent);
	}
	.opt.mine {
		border-color: var(--accent);
		background: var(--accent-soft);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.opt.done {
		cursor: default;
	}
	.opt.done.mine {
		background: var(--surface);
		box-shadow: none;
	}
	.opt.correct {
		border-color: var(--pass);
		box-shadow: inset 0 0 0 1px var(--pass);
	}
	.opt.wrong {
		border-color: var(--fail);
		box-shadow: inset 0 0 0 1px var(--fail);
	}
	.opt:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		appearance: none;
		opacity: 0;
		cursor: inherit;
	}
	.letter {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border: 1px solid var(--border);
		border-radius: 50%;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 600;
		color: var(--text-muted);
	}
	.mine .letter {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--on-accent);
	}
	.done.mine .letter {
		background: none;
		color: var(--text-muted);
		border-color: var(--border);
	}
	.text {
		font-size: var(--fs-14);
		line-height: 1.45;
		padding-top: 2px;
	}
	.mark {
		grid-column: 2;
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-size: var(--fs-13);
		font-weight: 600;
		color: var(--fail);
	}
	.mark.ok {
		color: var(--pass);
	}
	.mark svg {
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2.2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.mistake {
		padding: 0 var(--sp-3) 0 calc(var(--sp-3) + 24px + var(--sp-3));
		font-size: var(--fs-13);
		line-height: 1.5;
		color: var(--text-muted);
	}

	@media (prefers-reduced-motion: no-preference) {
		.mark {
			animation: spring 320ms var(--ease-spring) both;
		}
		.mistake {
			animation: fade 240ms calc(200ms + var(--i) * 60ms) var(--ease) both;
		}
	}
	@keyframes spring {
		from {
			transform: scale(0.6);
			opacity: 0;
		}
	}
	@keyframes fade {
		from {
			opacity: 0;
			transform: translateY(-3px);
		}
	}
</style>
