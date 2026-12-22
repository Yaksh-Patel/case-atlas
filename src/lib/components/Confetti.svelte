<script lang="ts">
	// Copied from SQL Atlas (DESIGN.md §4 reuses it): there, a problem's first Accepted; here, a
	// case's first completion scoring 85+ (DESIGN.md §6, Score reveal). 36 pieces thrown up from
	// the score ring, then falling across the score card's column, all within 1.2 s
	// (clipped to it). Decorative and aria-hidden; never blocks a click (pointer-events: none);
	// nothing at all under reduced motion. The parent removes it when it's done.
	import { onMount } from 'svelte';
	import { reducedMotion } from '#lib/motion.ts';

	let { anchor = '[data-score-ring]' }: { /** Selector of the element the burst comes from. */ anchor?: string } =
		$props();

	const COLOURS = ['var(--accent)', 'var(--easy)', 'var(--medium)', 'var(--hard)', 'var(--accent-2)'];
	const SHAPES = ['rect', 'rect', 'dot', 'strip'] as const;

	// Fixed pseudo-random values, so the burst is the same every time (and in screenshots). Each
	// piece is thrown up from the ring (up to ~280 px), then falls to a spot spread across the
	// container's width, past its bottom edge.
	let seed = 7;
	const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
	const PIECES = Array.from({ length: 36 }, (_, i) => ({
		/** Where it lands across the width, 0…1. */
		land: rand(),
		/** Sideways scatter at the top of the throw. */
		drift: (rand() - 0.5) * 140,
		/** The axis it flutters round (paper turning over as it falls). */
		axis: `${(0.3 + rand() * 0.7).toFixed(2)} ${(rand() * 0.8).toFixed(2)} 0.6`,
		rise: 110 + rand() * 170,
		r: (rand() - 0.5) * 1000,
		delay: Math.round(rand() * 60),
		dur: Math.round(880 + rand() * 140),
		fall: rand(),
		colour: COLOURS[i % COLOURS.length],
		shape: SHAPES[i % SHAPES.length]
	}));

	let host: HTMLDivElement;
	let box = $state<{ x: number; y: number; w: number; h: number } | null>(null);
	const off = reducedMotion();

	onMount(() => {
		const parent = host.parentElement;
		const ring = parent?.querySelector(anchor);
		if (!parent || !ring) return;
		const p = parent.getBoundingClientRect();
		const r = ring.getBoundingClientRect();
		box = { x: r.left + r.width / 2 - p.left, y: r.top + r.height / 2 - p.top, w: p.width, h: p.height };
	});

	/** Offsets from the ring: the top of the throw (x1, y1) and the landing spot (x2, y2). */
	function path(c: (typeof PIECES)[number], b: { x: number; y: number; w: number; h: number }) {
		const x2 = (0.04 + c.land * 0.92) * b.w - b.x;
		return {
			x1: x2 * 0.35 + c.drift,
			y1: -Math.min(c.rise, b.y - 12),
			x2,
			y2: b.h - b.y + 20 + c.fall * 60
		};
	}
</script>

<div class="confetti" aria-hidden="true" bind:this={host} data-confetti>
	{#if box && !off}
		{#each PIECES as c, i (i)}
			{@const q = path(c, box)}
			<span
				class="c c--{c.shape}"
				style:left="{box.x}px"
				style:top="{box.y}px"
				style:background={c.colour}
				style:--x1="{q.x1}px"
				style:--y1="{q.y1}px"
				style:--x2="{q.x2}px"
				style:--y2="{q.y2}px"
				style:--r="{c.r}deg"
				style:--axis={c.axis}
				style:--delay="{c.delay + 120}ms"
				style:--dur="{c.dur}ms"
			></span>
		{/each}
	{/if}
</div>

<style>
	.confetti {
		position: absolute;
		inset: 0;
		z-index: 4;
		overflow: hidden;
		pointer-events: none;
	}
	.c {
		position: absolute;
		width: 8px;
		height: 11px;
		margin: -5.5px 0 0 -4px;
		border-radius: 1.5px;
		opacity: 0;
		/* The throw and fall (each keyframe has its own easing: out on the way up, in on the way
		   down, like gravity), and a flutter round the piece's own axis on top. */
		animation:
			fly var(--dur) var(--delay) linear both,
			flutter calc(var(--dur) / 2) var(--delay) linear 2;
	}
	@keyframes flutter {
		from {
			rotate: var(--axis) 0deg;
		}
		to {
			rotate: var(--axis) 360deg;
		}
	}
	.c--dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
	}
	.c--strip {
		width: 4px;
		height: 13px;
	}
	/* The path is the `translate` property and the spin is `transform`; the flutter is `rotate`.
	   Individual transform properties apply translate → rotate → scale → transform, so the
	   flutter turns the piece round its own centre, not its whole path. */
	@keyframes fly {
		0% {
			opacity: 1;
			translate: 0 0;
			transform: rotate(0) scale(0.4);
			animation-timing-function: cubic-bezier(0.2, 0.7, 0.35, 1);
		}
		26% {
			opacity: 1;
			translate: var(--x1) var(--y1);
			transform: rotate(calc(var(--r) * 0.25)) scale(1);
			animation-timing-function: cubic-bezier(0.45, 0, 0.8, 0.6);
		}
		80% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			translate: var(--x2) var(--y2);
			transform: rotate(var(--r)) scale(0.9);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.confetti {
			display: none;
		}
	}
</style>
