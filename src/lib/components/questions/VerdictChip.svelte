<script lang="ts">
	// The verdict's first line (DESIGN.md §4 → VerdictBlock): icon + word and the points earned.
	// Its own component because the simulator shows it between the net and the curve, away from
	// the rest of the verdict. Springs in once (motion only).
	import { fmtPoints, VERDICT_WORD, type VerdictKind } from '#lib/questions/logic.ts';

	let { kind, earned = null, max = null }: { kind: VerdictKind; earned?: number | null; max?: number | null } = $props();
</script>

<p class="head head--{kind}">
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

<style>
	.head {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-2) var(--sp-3);
	}
	.head--pass {
		--v: var(--pass);
		--v-soft: var(--pass-soft);
	}
	.head--partial {
		--v: var(--warn);
		--v-soft: var(--warn-soft);
	}
	.head--fail {
		--v: var(--fail);
		--v-soft: var(--fail-soft);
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
	@media (prefers-reduced-motion: no-preference) {
		.chip {
			animation: spring 320ms var(--ease-spring) both;
		}
	}
	@keyframes spring {
		from {
			transform: scale(0.85);
			opacity: 0;
		}
	}
</style>
