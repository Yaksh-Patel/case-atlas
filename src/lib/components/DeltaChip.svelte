<script lang="ts">
	// The one shape for a change (DESIGN.md §4): an arrow and the signed figure in a small pill.
	// `tone` colours it only where the data says which way is good; colour is never alone, since the
	// arrow and the sign carry the direction and `note` can add "better" / "worse" for screen readers.
	import type { Direction } from './views/fmt.ts';

	let {
		text,
		dir,
		tone = 'neutral',
		note = ''
	}: {
		/** The signed figure as displayed ("+0.2 pp"). */
		text: string;
		dir: Direction;
		tone?: 'good' | 'bad' | 'neutral';
		note?: string;
	} = $props();
</script>

<span class="chip {tone}" data-delta={dir}>
	<svg viewBox="0 0 10 10" aria-hidden="true" class={dir}>
		{#if dir === 'flat'}<path d="M1.5 5h7" />{:else}<path d="M5 8.5V1.5M1.8 4.7 5 1.5l3.2 3.2" />{/if}
	</svg>{text}{#if note}<span class="visually-hidden" data-clip-ok>, {note}</span>{/if}
</span>

<style>
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 1px 7px 1px 5px;
		border-radius: 999px;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 500;
		line-height: 1.5;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.good {
		color: var(--pass);
		background: var(--pass-soft);
	}
	.bad {
		color: var(--fail);
		background: var(--fail-soft);
	}
	.neutral {
		color: var(--text-muted);
		background: var(--bg-alt);
	}
	svg {
		flex: none;
		width: 10px;
		height: 10px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	svg.down {
		transform: rotate(180deg);
	}
</style>
