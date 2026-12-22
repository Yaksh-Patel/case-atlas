<script lang="ts">
	// The score (DESIGN.md §4 → ScoreCard; the one hero surface of the Review): a 96 px ring with
	// the total, the tier word, the three parts as bars with their points, the self-graded part
	// hatched (--self) so it never reads as the site's verdict. While rubric items are unmarked it
	// says how much the self-grade can still add; on a retry, the first and best scores.
	//
	// Motion (DESIGN.md §6, Score reveal): on a fresh reveal the ring draws (900 ms) while the
	// number counts up with it, the bars fill in turn (120 ms apart) and the tier word springs in.
	// Each rubric mark then nudges the ring and the number (240 ms). Confetti once, on a first
	// completion scoring 85+. The count is aria-hidden; screen readers get the number as text.
	import { onMount, untrack } from 'svelte';
	import { reducedMotion } from '#lib/motion.ts';
	import { fmtPoints } from '#lib/questions/logic.ts';
	import { tier, type Parts } from '#lib/scoring/score.ts';
	import Confetti from '#lib/components/Confetti.svelte';

	let {
		parts,
		complete,
		animate = false,
		celebrate = false,
		history = null
	}: {
		parts: Parts;
		/** Every rubric item is marked. */
		complete: boolean;
		/** Play the reveal (the score was just shown); a reopened Review shows the final state. */
		animate?: boolean;
		celebrate?: boolean;
		/** "First attempt 62 · Best 81" on a retry. */
		history?: { first: number; best: number } | null;
	} = $props();

	const R = 40;
	const C = 2 * Math.PI * R;
	const total = $derived(parts.total);
	const word = $derived(tier(total));
	const colour = $derived(word === 'Sharp' ? 'var(--pass)' : word === 'Solid' ? 'var(--accent)' : 'var(--warn)');
	const rows = $derived([
		...(parts.investigation === null ? [] : [{ key: 'investigation', label: 'Investigation', value: parts.investigation, max: parts.shares.investigation }]),
		{ key: 'answers', label: 'Checked answers', value: parts.answers, max: parts.shares.answers },
		{ key: 'synthesis', label: 'Synthesis, self-graded', value: parts.synthesis, max: parts.shares.synthesis }
	]);

	// The ring starts empty and the number at 0 when the reveal plays, then follows `total`; once
	// the reveal has settled, changes (rubric marks) move in 240 ms.
	// svelte-ignore state_referenced_locally
	let drawn = $state(!animate);
	// svelte-ignore state_referenced_locally
	let settled = $state(!animate);
	// svelte-ignore state_referenced_locally
	let shown = $state(animate ? 0 : parts.total);
	let first = true;
	let frame = 0;

	onMount(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		if (animate && !reducedMotion()) {
			requestAnimationFrame(() => requestAnimationFrame(() => (drawn = true)));
			timer = setTimeout(() => (settled = true), 1000);
		} else {
			drawn = true;
			settled = true;
		}
		return () => {
			clearTimeout(timer);
			cancelAnimationFrame(frame);
		};
	});

	$effect(() => {
		const to = total;
		cancelAnimationFrame(frame);
		const duration = first ? 900 : 240;
		const instant = reducedMotion() || (first && !animate);
		first = false;
		if (instant) {
			shown = to;
			return;
		}
		const from = untrack(() => shown);
		const start = performance.now() + (duration === 900 ? 60 : 0);
		const step = (now: number) => {
			const p = Math.min(1, Math.max(0, (now - start) / duration));
			shown = Math.round(from + (to - from) * (1 - (1 - p) ** 3));
			if (p < 1) frame = requestAnimationFrame(step);
		};
		frame = requestAnimationFrame(step);
	});
	const offset = $derived(C * (1 - (drawn ? Math.min(100, Math.max(0, total)) / 100 : 0)));
</script>

<section class="score" class:revealing={!settled} style:--ring-dur={settled ? '240ms' : '900ms'} aria-labelledby="score-h" data-score-card>
	<h3 id="score-h" class="kicker-h" tabindex="-1">Your score</h3>
	<div class="top">
		<div class="ring" data-score-ring style:--c={colour}>
			<svg viewBox="0 0 100 100" aria-hidden="true">
				<circle class="track" cx="50" cy="50" r={R} />
				<circle class="arc" cx="50" cy="50" r={R} stroke-dasharray={C} stroke-dashoffset={offset} />
			</svg>
			<span class="num" aria-hidden="true">{shown}</span>
		</div>
		<div class="words">
			<p class="total"><span class="visually-hidden" data-clip-ok>{total} out of 100. </span><span aria-hidden="true">out of 100</span></p>
			<p class="tier" style:--c={colour} data-tier>{word}</p>
			{#if !complete && parts.synthesisOpen > 0}
				<p class="open" data-score-open>up to {fmtPoints(parts.synthesisOpen)} more from your self-grade</p>
			{/if}
			{#if history}
				<p class="hist" data-score-history>First attempt {history.first} · Best {history.best}</p>
			{/if}
		</div>
	</div>
	<ul class="parts">
		{#each rows as r, i (r.key)}
			<li class="part part--{r.key}" style:--d="{i * 120}ms">
				<span class="plabel">{r.label}</span>
				<span class="pval"><strong>{fmtPoints(r.value)}</strong> / {r.max}</span>
				<span class="track-bar" aria-hidden="true">
					<span class="fill" style:width="{drawn ? (100 * r.value) / r.max : 0}%"></span>
					{#if r.key === 'synthesis' && !complete && parts.synthesisOpen > 0}
						<span class="maybe" style:left="{(100 * r.value) / r.max}%" style:width="{(100 * parts.synthesisOpen) / r.max}%"></span>
					{/if}
				</span>
			</li>
		{/each}
	</ul>
	{#if celebrate}<Confetti />{/if}
</section>

<style>
	.score {
		position: relative;
		display: grid;
		gap: var(--sp-4);
		padding: var(--sp-4) var(--sp-5) var(--sp-5);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background:
			radial-gradient(120% 90% at 0% 0%, var(--hero-glow), transparent 60%),
			var(--surface);
		box-shadow: var(--card-depth);
		overflow: hidden;
	}
	.kicker-h {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 500;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.kicker-h:focus {
		outline: none;
	}
	.kicker-h:focus-visible {
		outline: 2px solid var(--accent);
	}
	.top {
		display: flex;
		align-items: center;
		gap: var(--sp-5);
	}
	.ring {
		position: relative;
		flex: none;
		width: 96px;
		height: 96px;
	}
	svg {
		width: 100%;
		height: 100%;
		transform: rotate(-90deg);
	}
	circle {
		fill: none;
		stroke-width: 8;
	}
	.track {
		stroke: var(--bg-alt);
	}
	.arc {
		stroke: var(--c);
		stroke-linecap: round;
		transition: stroke-dashoffset var(--ring-dur) var(--ease);
	}
	.num {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		font-family: var(--font-display);
		font-size: 1.875rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		letter-spacing: -0.02em;
	}
	.words {
		display: grid;
		gap: 2px;
		min-width: 0;
	}
	.total {
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.tier {
		font-family: var(--font-display);
		font-size: var(--fs-26);
		font-weight: 600;
		line-height: 1.15;
		color: var(--c);
	}
	.open,
	.hist {
		margin-top: var(--sp-1);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.hist {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
	}
	.parts {
		list-style: none;
		display: grid;
		gap: var(--sp-3);
	}
	.part {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 4px var(--sp-3);
	}
	.plabel {
		font-size: var(--fs-13);
		font-weight: 500;
	}
	.pval {
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.pval strong {
		color: var(--text);
		font-weight: 600;
	}
	.track-bar {
		grid-column: 1 / -1;
		position: relative;
		height: 10px;
		border-radius: 5px;
		background: var(--bg-alt);
		overflow: hidden;
	}
	.fill {
		position: absolute;
		inset: 0 auto 0 0;
		border-radius: 5px;
		background: var(--accent);
		transition: width 240ms var(--ease);
	}
	.part--synthesis .fill {
		background: var(--self);
	}
	/* What the self-grade can still add: a dashed outline, not a fill. */
	.maybe {
		position: absolute;
		top: 0;
		bottom: 0;
		border: 1px dashed var(--series-before);
		border-radius: 0 5px 5px 0;
	}
	.revealing .fill {
		transition: width var(--dur-reveal) var(--ease) var(--d);
	}

	@media (prefers-reduced-motion: no-preference) {
		.revealing .tier {
			animation: spring 320ms 760ms var(--ease-spring) both;
		}
	}
	@keyframes spring {
		from {
			transform: scale(0.9);
			opacity: 0;
		}
	}
	@media (max-width: 599px) {
		.score {
			padding: var(--sp-4);
		}
		.top {
			gap: var(--sp-4);
		}
	}
</style>
