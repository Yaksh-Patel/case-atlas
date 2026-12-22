<script lang="ts">
	// The phone and tablet dock (DESIGN.md §3 stack, §4 → BottomDock): Brief · Data · Answer in the
	// thumb zone, 56 px plus the bottom safe area. Steps not reached are aria-disabled. Answer
	// reads Review once the case is in Review. The page hides it while the keyboard is open.
	// Landscape phones: icons only, on the left; the workspace puts the step's action on the right.
	import { STEPS, type Step } from '#lib/progress/types.ts';

	interface Props {
		view: Step;
		current: Step;
		/** Data's badge, "2/4" (cuts opened / budget), once investigating. */
		badge?: string | null;
		badgeLabel?: string;
		ongo: (s: Step) => void;
	}
	let { view, current, badge = null, badgeLabel = '', ongo }: Props = $props();

	const at = $derived(STEPS.indexOf(current));
	const last = $derived<Step>(current === 'review' ? 'review' : 'answer');
	const items = $derived([
		{ step: 'brief' as Step, label: 'Brief' },
		{ step: 'investigate' as Step, label: 'Data' },
		{ step: last, label: last === 'review' ? 'Review' : 'Answer' }
	]);
	const isOn = (s: Step) => (s === 'answer' || s === 'review' ? view === 'answer' || view === 'review' : view === s);
</script>

<nav class="dock" aria-label="Case sections" data-dock>
	{#each items as it (it.label)}
		{@const on = isOn(it.step)}
		<!-- The tab on screen is reachable by definition, even in the frame where `current` hasn't caught up. -->
		{@const reached = on || STEPS.indexOf(it.step) <= at}
		<button
			type="button"
			aria-current={on ? 'true' : undefined}
			aria-disabled={reached ? undefined : 'true'}
			onclick={() => reached && ongo(it.step)}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				{#if it.step === 'brief'}
					<path d="M6 3h9l4 4v14H6z M14 3v5h5 M9 12h7 M9 16h7" />
				{:else if it.step === 'investigate'}
					<path d="M4 20V10 M10 20V4 M16 20v-7 M21 20H3" />
				{:else}
					<path d="M4 12.5 9 17.5 20 6.5" />
				{/if}
			</svg>
			<span class="label">
				<span class="name" data-clip-ok>{it.label}</span>
				{#if it.step === 'investigate' && badge}
					<span class="badge" aria-hidden="true">{badge}</span><span class="visually-hidden" data-clip-ok>, {badgeLabel}</span>
				{/if}
			</span>
		</button>
	{/each}
</nav>

<style>
	.dock {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 40;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		height: calc(var(--dock-h) + env(safe-area-inset-bottom));
		padding: 0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
		background: var(--surface);
		border-top: 1px solid var(--border);
	}
	button {
		display: grid;
		justify-items: center;
		align-content: center;
		gap: 2px;
		height: var(--dock-h);
		border: 0;
		background: transparent;
		color: var(--text-muted);
		font-size: var(--fs-12);
		font-weight: 500;
		cursor: pointer;
		position: relative;
	}
	button[aria-disabled='true'] {
		opacity: 0.55;
		cursor: default;
	}
	/* Styled from aria-current itself, so the look can never disagree with what is announced. */
	button[aria-current='true'] {
		color: var(--accent);
	}
	/* The current tab's marker: a short bar on the dock's top edge. */
	button[aria-current='true']::before {
		content: '';
		position: absolute;
		top: -1px;
		left: 50%;
		width: 32px;
		height: 3px;
		margin-left: -16px;
		border-radius: 0 0 3px 3px;
		background: var(--accent);
	}
	svg {
		width: 22px;
		height: 22px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.label {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		line-height: 1.2;
	}
	.badge {
		padding: 0 5px;
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent);
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-variant-numeric: tabular-nums;
	}
	@media (max-height: 499px) {
		.dock {
			grid-template-columns: repeat(3, 64px);
		}
		.name {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
		.badge {
			position: absolute;
			top: 5px;
			left: calc(50% + 2px);
			background: var(--surface);
			box-shadow: inset 0 0 0 1px var(--accent-line);
		}
	}
</style>
