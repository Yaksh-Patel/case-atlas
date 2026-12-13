<script lang="ts">
	// How you investigated (DESIGN.md §4 → HypothesisBoard): each hypothesis (true cause or ruled
	// out, with its weight), what each of your opened cuts said about it (● decisive, ◐ partial,
	// · silent) and how far your cuts resolved it (the strongest single cut: partials don't stack,
	// PRODUCT.md → Scoring). A matrix where the board has ≥ 600 px; under that, one card per
	// hypothesis listing "Your cuts that spoke to this". Both are in the DOM and a container query
	// shows one (display: none keeps the other from screen readers too).
	import type { CaseJson } from '#lib/cases/data.ts';

	type Cut = CaseJson['cuts'][number];
	let { hypotheses, opened }: { hypotheses: CaseJson['hypotheses']; opened: Cut[] } = $props();

	const strength = (cut: Cut, h: string) => ((cut.evidence as Record<string, number>)[h] ?? 0) as 0 | 1 | 2;
	const rows = $derived(
		hypotheses.map((h) => {
			const cells = opened.map((cut) => strength(cut, h.id));
			const best = Math.max(0, ...cells);
			return { h, cells, resolved: best / 2 };
		})
	);
	const GLYPH = ['·', '◐', '●'];
	const WORD = ['silent', 'partial', 'decisive'];
	const RESOLVED = (r: number) => (r >= 1 ? 'Resolved' : r > 0 ? 'Half resolved' : 'Not resolved');
</script>

{#snippet verdict(truth: boolean)}
	<span class="truth" class:true={truth}>{truth ? 'True cause' : 'Ruled out'}</span>
{/snippet}
{#snippet weight(w: number)}
	<span class="weight" title="Weight {w}"><span aria-hidden="true">{'●'.repeat(w)}</span><span class="visually-hidden" data-clip-ok>weight {w}</span></span>
{/snippet}
{#snippet bar(r: number)}
	<span class="res">
		<span class="rbar" aria-hidden="true"><span style:width="{r * 100}%"></span></span>
		<span class="rword">{RESOLVED(r)}</span>
	</span>
{/snippet}

<section class="board" aria-labelledby="board-h" data-hypothesis-board>
	<h3 id="board-h" class="kicker-h">How you investigated</h3>

	<div class="matrix-wrap">
		<table class="matrix">
			<caption class="visually-hidden" data-clip-ok>Hypotheses against your opened cuts</caption>
			<thead>
				<tr>
					<th scope="col">Hypothesis</th>
					{#each opened as cut, i (cut.id)}
						<th scope="col" class="c"><abbr title={cut.title}>{i + 1}</abbr><span class="visually-hidden" data-clip-ok>{cut.title}</span></th>
					{/each}
					<th scope="col" class="r">Your cuts resolved it</th>
				</tr>
			</thead>
			<tbody>
				{#each rows as row, ri (row.h.id)}
					<tr style:--i={ri}>
						<th scope="row">
							<span class="htext">{row.h.text}</span>
							<span class="meta">{@render verdict(row.h.truth)}{@render weight(row.h.weight)}</span>
						</th>
						{#each row.cells as s, ci (ci)}
							<td class="c cell cell--{s}"><span aria-hidden="true">{GLYPH[s]}</span><span class="visually-hidden" data-clip-ok>{WORD[s]}</span></td>
						{/each}
						<td class="r">{@render bar(row.resolved)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<ol class="key">
			{#each opened as cut, i (cut.id)}
				<li><span class="n">{i + 1}</span> {cut.title}</li>
			{/each}
		</ol>
	</div>

	<ul class="cards">
		{#each rows as row, ri (row.h.id)}
			{@const spoke = opened.map((cut, i) => ({ cut, i, s: row.cells[i] })).filter((x) => x.s > 0)}
			<li class="card" style:--i={ri}>
				<p class="htext">{row.h.text}</p>
				<p class="meta">{@render verdict(row.h.truth)}{@render weight(row.h.weight)}</p>
				<p class="spoke-h">Your cuts that spoke to this</p>
				{#if spoke.length}
					<ul class="spoke">
						{#each spoke as x (x.cut.id)}
							<li><span class="g cell--{x.s}" aria-hidden="true">{GLYPH[x.s]}</span> {x.cut.title} <span class="sw">({WORD[x.s]})</span></li>
						{/each}
					</ul>
				{:else}
					<p class="none">None of your cuts.</p>
				{/if}
				{@render bar(row.resolved)}
			</li>
		{/each}
	</ul>
	<p class="legend"><span>● decisive</span><span>◐ partial</span><span>· silent</span></p>
</section>

<style>
	.board {
		container: board / inline-size;
		display: grid;
		gap: var(--sp-3);
	}
	.kicker-h {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 500;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.matrix-wrap {
		display: none;
	}
	@container board (min-width: 600px) {
		.matrix-wrap {
			display: grid;
			gap: var(--sp-2);
		}
		.cards {
			display: none !important;
		}
	}
	.matrix {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--fs-14);
	}
	.matrix th,
	.matrix td {
		padding: var(--sp-2);
		border-bottom: 1px solid var(--border-soft);
		vertical-align: middle;
		text-align: left;
	}
	thead th {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 500;
		color: var(--text-muted);
	}
	thead abbr {
		text-decoration: none;
	}
	tbody th {
		font-weight: 400;
	}
	.c {
		width: 36px;
		text-align: center !important;
	}
	.r {
		width: 150px;
	}
	.htext {
		display: block;
		line-height: 1.4;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-2);
		margin-top: 4px;
	}
	.truth {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 600;
		color: var(--text-muted);
	}
	.truth.true {
		color: var(--pass);
	}
	.weight {
		font-size: 10px;
		letter-spacing: 1px;
		color: var(--text-muted);
	}
	.cell {
		font-size: 1.1rem;
		color: var(--text-muted);
	}
	.cell--2 {
		color: var(--accent);
	}
	.cell--1 {
		color: var(--accent);
	}
	.res {
		display: grid;
		gap: 3px;
	}
	.rbar {
		height: 6px;
		border-radius: 3px;
		background: var(--bg-alt);
		overflow: hidden;
	}
	.rbar span {
		display: block;
		height: 100%;
		background: var(--accent);
	}
	.rword {
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.key {
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-1) var(--sp-4);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.n {
		font-family: var(--font-mono);
		font-weight: 600;
		color: var(--text);
	}
	.cards {
		list-style: none;
		display: grid;
		gap: var(--sp-2);
	}
	.card {
		display: grid;
		gap: var(--sp-1);
		padding: var(--sp-3);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
	}
	.card .htext {
		font-size: var(--fs-14);
		font-weight: 500;
	}
	.card .meta {
		margin: 0 0 var(--sp-1);
	}
	.spoke-h {
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.spoke {
		list-style: none;
		display: grid;
		gap: 2px;
		font-size: var(--fs-13);
		margin-bottom: var(--sp-1);
	}
	.g {
		display: inline-block;
		width: 1.1em;
		color: var(--accent);
	}
	.sw,
	.none {
		color: var(--text-muted);
		font-size: var(--fs-13);
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-1) var(--sp-4);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}

	/* DESIGN.md §6: rows stagger in, the resolved bars grow. */
	@media (prefers-reduced-motion: no-preference) {
		tbody tr,
		.card {
			animation: rise 240ms calc(var(--i) * 60ms) var(--ease) both;
		}
		.rbar span {
			animation: grow var(--dur-reveal) 200ms var(--ease) both;
			transform-origin: left;
		}
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
	}
	@keyframes grow {
		from {
			transform: scaleX(0);
		}
	}
</style>
