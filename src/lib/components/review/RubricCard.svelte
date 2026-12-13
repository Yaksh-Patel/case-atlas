<script lang="ts">
	// The self-grade (DESIGN.md §4 → RubricCard; never auto-graded, CLAUDE.md): 4–6 statements,
	// each marked against your summary with a three-way segmented control, Hit · Partly · Missed,
	// showing what each is worth. A sticky line keeps "3 of 5 marked" and the synthesis points in
	// view. The case completes when every item is marked. Read-only on a reopened Review.
	//
	// Each segment is a native radio covering its label with opacity 0 (as ChoiceQuestion), so
	// arrow keys move within an item and there's no tiny input for the touch check to trip on.
	import type { Mark } from '#lib/attempt/store.ts';
	import { fmtPoints } from '#lib/questions/logic.ts';

	let {
		items,
		share,
		marks,
		readOnly = false,
		summaryEmpty = false,
		onmark
	}: {
		items: { id: string; text: string; weight: number }[];
		/** The synthesis part's share of the score (30, or 35 without cuts). */
		share: number;
		marks: Record<string, Mark>;
		readOnly?: boolean;
		summaryEmpty?: boolean;
		onmark: (id: string, value: Mark) => void;
	} = $props();

	const uid = $props.id();
	const weights = $derived(items.reduce((s, r) => s + r.weight, 0) || 1);
	const worth = (r: { weight: number }) => (share * r.weight) / weights;
	const marked = $derived(items.filter((r) => marks[r.id] !== undefined).length);
	const sofar = $derived(items.reduce((s, r) => s + (marks[r.id] ?? 0) * worth(r), 0));
	const SEGMENTS: { label: string; value: Mark }[] = [
		{ label: 'Hit', value: 1 },
		{ label: 'Partly', value: 0.5 },
		{ label: 'Missed', value: 0 }
	];
</script>

<section class="rubric" aria-labelledby="{uid}-h" data-rubric>
	<div class="bar" data-rubric-progress>
		<h3 id="{uid}-h">Self-grade</h3>
		<p class="state" aria-live="polite">
			<span data-rubric-count>{marked} of {items.length} marked</span>
			<span class="pts">· {fmtPoints(sofar)} / {share} points</span>
		</p>
		<span class="meter" aria-hidden="true"><span style:width="{(100 * marked) / Math.max(1, items.length)}%"></span></span>
	</div>
	<p class="lede">
		{#if readOnly}
			How you marked your summary.
		{:else if summaryEmpty}
			Grade what you said, out loud or in your head, against each statement.
		{:else}
			Mark your summary against each statement. Be strict: these points are yours to give.
		{/if}
	</p>
	<ol class="items">
		{#each items as r (r.id)}
			{@const m = marks[r.id]}
			<li>
				<fieldset class="item" data-rubric-item={r.id}>
					<legend class="text">{r.text}</legend>
					<div class="seg">
						{#each SEGMENTS as s (s.value)}
							<label class="opt opt--{s.label.toLowerCase()}" class:on={m === s.value} class:ro={readOnly}>
								<input
									type="radio"
									name="{uid}-{r.id}"
									value={s.value}
									checked={m === s.value}
									disabled={readOnly}
									onchange={() => onmark(r.id, s.value)}
								/>
								<span class="w">{s.label}</span>
								<span class="p">{fmtPoints(worth(r) * s.value)}</span>
							</label>
						{/each}
					</div>
				</fieldset>
			</li>
		{/each}
	</ol>
</section>

<style>
	.rubric {
		display: grid;
		gap: var(--sp-3);
	}
	/* Sticky under the workspace bar on phones; at the top of the Desk's scroll elsewhere. */
	.bar {
		position: sticky;
		top: var(--rubric-top, 0px);
		z-index: 5;
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 2px var(--sp-3);
		padding: var(--sp-2) 0 var(--sp-2);
		background: var(--rubric-bg, var(--surface));
		border-bottom: 1px solid var(--border-soft);
	}
	h3 {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 500;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.state {
		margin-left: auto;
		font-size: var(--fs-13);
		font-weight: 500;
	}
	.pts {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.meter {
		flex-basis: 100%;
		height: 3px;
		border-radius: 2px;
		background: var(--bg-alt);
		overflow: hidden;
	}
	.meter span {
		display: block;
		height: 100%;
		background: var(--accent);
		transition: width 240ms var(--ease);
	}
	.lede {
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.items {
		list-style: none;
		display: grid;
		gap: var(--sp-3);
	}
	.item {
		display: grid;
		gap: var(--sp-2);
		margin: 0;
		padding: var(--sp-3);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		min-width: 0;
	}
	.text {
		float: left;
		width: 100%;
		margin-bottom: var(--sp-2);
		padding: 0;
		font-size: var(--fs-14);
		line-height: 1.45;
		font-weight: 500;
	}
	.seg {
		clear: both;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		overflow: hidden;
	}
	.opt {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		min-height: 36px;
		padding: 0 var(--sp-2);
		font-size: var(--fs-13);
		font-weight: 500;
		color: var(--text-muted);
		cursor: pointer;
		transition:
			background var(--dur-feedback) var(--ease),
			color var(--dur-feedback) var(--ease);
	}
	.opt + .opt {
		border-left: 1px solid var(--border);
	}
	.opt:hover:not(.ro) {
		color: var(--text);
		background: var(--bg-alt);
	}
	.opt.ro {
		cursor: default;
	}
	.opt.on {
		color: var(--text);
		font-weight: 600;
	}
	.opt--hit.on {
		background: var(--pass-soft);
		box-shadow: inset 0 -3px 0 var(--pass);
	}
	.opt--partly.on {
		background: var(--warn-soft);
		box-shadow: inset 0 -3px 0 var(--warn);
	}
	.opt--missed.on {
		background: var(--bg-alt);
		box-shadow: inset 0 -3px 0 var(--series-before);
	}
	.opt:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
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
	.p {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 400;
		color: var(--text-muted);
	}
	@media (max-width: 1023px) {
		.opt {
			min-height: 48px;
		}
	}
	@media (prefers-reduced-motion: no-preference) {
		.opt.on {
			animation: press 200ms var(--ease-spring);
		}
	}
	@keyframes press {
		from {
			transform: scale(0.96);
		}
	}
</style>
