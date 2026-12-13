<script lang="ts">
	// The four steps (DESIGN.md §4 → Stepper). Done ✓, the step on screen filled, ahead hollow and
	// aria-disabled. Full labels at ≥ 1280, the shown step's label only at 1024, and under 1024 a
	// `2 / 4` chip (the dock does the moving there). An ordered list with aria-current="step".
	import { STEPS, type Step } from '#lib/progress/types.ts';
	import { STEP_LABEL } from './steps.ts';

	let { view, current, ongo }: { view: Step; current: Step; ongo: (s: Step) => void } = $props();

	const at = $derived(STEPS.indexOf(current));
	const shown = $derived(STEPS.indexOf(view));
</script>

<nav class="stepper" aria-label="Case steps">
	<ol>
		{#each STEPS as s, i (s)}
			{@const reached = i <= at}
			<li>
				<button
					type="button"
					class="step"
					class:done={i < at}
					class:here={i === shown}
					class:ahead={!reached}
					aria-current={i === shown ? 'step' : undefined}
					aria-disabled={reached ? undefined : 'true'}
					data-step={s}
					onclick={() => reached && ongo(s)}
				>
					<span class="dot" aria-hidden="true">
						{#if i < at && i !== shown}
							<svg viewBox="0 0 12 12"><path d="M2.5 6.2 5 8.6l4.5-5" /></svg>
						{:else}
							{i + 1}
						{/if}
					</span>
					<span class="label" data-clip-ok>{STEP_LABEL[s]}</span>
					{#if i < at}<span class="visually-hidden" data-clip-ok>, done</span>{/if}
				</button>
			</li>
		{/each}
	</ol>
</nav>
<span class="chip" data-step-chip>
	<span aria-hidden="true">{shown + 1} / {STEPS.length}</span>
	<span class="visually-hidden" data-clip-ok>Step {shown + 1} of {STEPS.length}: {STEP_LABEL[view]}</span>
</span>

<style>
	ol {
		list-style: none;
		display: flex;
		align-items: center;
		gap: 2px;
	}
	li {
		display: flex;
		align-items: center;
	}
	/* A hairline between steps. */
	li + li::before {
		content: '';
		width: 12px;
		height: 1px;
		margin-right: 2px;
		background: var(--border);
	}
	.step {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 32px;
		padding: 0 8px 0 4px;
		border: 0;
		border-radius: 999px;
		background: transparent;
		color: var(--text-muted);
		font-size: var(--fs-13);
		font-weight: 500;
		cursor: pointer;
		white-space: nowrap;
		transition:
			background var(--dur-feedback) var(--ease),
			color var(--dur-feedback) var(--ease);
	}
	.step:hover:not(.ahead) {
		color: var(--text);
		background: var(--bg-alt);
	}
	.step.ahead {
		cursor: default;
		color: var(--text-faint);
	}
	.step.here {
		color: var(--text);
	}
	.dot {
		width: 22px;
		height: 22px;
		display: grid;
		place-items: center;
		border-radius: 50%;
		border: 1.5px solid currentColor;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		line-height: 1;
	}
	.done .dot {
		border-color: var(--accent);
		color: var(--accent);
	}
	.here .dot {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
	}
	svg {
		width: 12px;
		height: 12px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.chip {
		display: none;
		align-items: center;
		height: 28px;
		padding: 0 10px;
		border-radius: 999px;
		border: 1px solid var(--border);
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
		white-space: nowrap;
	}
	/* 1024: numbers, plus the shown step's name. */
	@media (max-width: 1279px) {
		.step:not(.here) .label {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
		.step:not(.here) {
			padding-right: 4px;
		}
	}
	@media (max-width: 1023px) {
		.stepper {
			display: none;
		}
		.chip {
			display: inline-flex;
		}
	}
</style>
