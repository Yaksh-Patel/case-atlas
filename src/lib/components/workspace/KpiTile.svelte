<script lang="ts">
	// One headline number (DESIGN.md §4 → KpiStrip / KpiTile): label, value, "was …", and a delta
	// chip whose colour follows the metric's goodWhen. Colour is never alone: the chip carries an
	// arrow and the signed value, and screen readers get "up"/"down" plus "better"/"worse".
	import type { CaseJson } from '#lib/cases/data.ts';

	let { kpi }: { kpi: CaseJson['kpis'][number] } = $props();

	const change = $derived(Number(kpi.change?.value ?? 0));
	const dir = $derived(change > 0 ? 'up' : change < 0 ? 'down' : 'flat');
	const tone = $derived(dir === 'flat' ? 'neutral' : dir === kpi.goodWhen ? 'good' : 'bad');
</script>

<li class="kpi">
	<span class="label">{kpi.label}</span>
	<span class="value">{kpi.after?.text}</span>
	<span class="foot">
		<span class="was">was {kpi.before?.text}</span>
		<span class="delta {tone}">
			<svg viewBox="0 0 10 10" aria-hidden="true" class={dir}>
				{#if dir === 'flat'}<path d="M1.5 5h7" />{:else}<path d="M5 8.5V1.5M1.8 4.7 5 1.5l3.2 3.2" />{/if}
			</svg>
			{kpi.change?.text}
			<span class="visually-hidden" data-clip-ok>{dir === 'flat' ? '' : `, ${tone === 'good' ? 'better' : 'worse'}`}</span>
		</span>
	</span>
</li>

<style>
	.kpi {
		container-type: inline-size;
		display: grid;
		align-content: start;
		gap: 2px;
		min-width: 0;
		padding: var(--sp-3);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--card-depth);
	}
	.label {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		line-height: 1.35;
		color: var(--text-muted);
	}
	/* 34 px where the tile has room, down to 22 px in a 320 px Case file (tiles ~135 px). */
	.value {
		font-family: var(--font-display);
		font-size: clamp(1.375rem, 18cqi, var(--fs-34));
		font-weight: 600;
		line-height: 1.15;
		letter-spacing: -0.02em;
		font-variant-numeric: tabular-nums;
	}
	@media (max-width: 599px) {
		.value {
			font-size: clamp(1.375rem, 18cqi, var(--fs-26));
		}
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
		margin-top: 2px;
	}
	.was {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
	.delta {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 1px 7px 1px 5px;
		border-radius: 999px;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 500;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.delta.good {
		color: var(--pass);
		background: var(--pass-soft);
	}
	.delta.bad {
		color: var(--fail);
		background: var(--fail-soft);
	}
	.delta.neutral {
		color: var(--text-muted);
		background: var(--bg-alt);
	}
	/* A line of the narrow Case file's card (KpiStrip): label and value, then "was" and the change. */
	@media (min-width: 1024px) {
		@container kpis (max-width: 399px) {
			.kpi {
				grid-template-columns: minmax(0, 1fr) auto;
				align-items: center;
				gap: 1px var(--sp-3);
				padding: 7px var(--sp-3);
				border: 0;
				border-radius: 0;
				background: none;
				box-shadow: none;
			}
			.kpi:not(:first-child) {
				border-top: 1px solid var(--border-soft);
			}
			.label {
				line-height: 1.3;
			}
			.value {
				justify-self: end;
				font-size: var(--fs-20);
			}
			.foot {
				display: contents;
			}
			.delta {
				justify-self: end;
			}
		}
	}
	svg {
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
