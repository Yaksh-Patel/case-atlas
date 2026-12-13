<script lang="ts">
	// Home's tile for one case type (DESIGN.md §4, Browsing): icon, name, one-line skill,
	// done / total and a mini ring; the whole tile links to the list filtered to the type. A 64 px
	// row on phones. `done` is null before the page has read this browser's progress.
	import TypeIcon from './TypeIcon.svelte';

	let { code, name, skill, done, total, href, index = 0 }: {
		code: string;
		name: string;
		skill: string;
		done: number | null;
		total: number;
		href: string;
		index?: number;
	} = $props();

	const C = 2 * Math.PI * 9;
	const frac = $derived(total ? (done ?? 0) / total : 0);
</script>

<a class="tile" {href} style:--i={index} data-type-tile={code}>
	<span class="icon"><TypeIcon type={code} size={22} /></span>
	<span class="text">
		<span class="name"><span class="code">{code}</span> {name}</span>
		<span class="skill">{skill}</span>
	</span>
	<span class="count">
		<svg class="mini" viewBox="0 0 24 24" aria-hidden="true">
			<circle class="track" cx="12" cy="12" r="9" />
			{#if frac > 0}<circle class="arc" cx="12" cy="12" r="9" stroke-dasharray="{C * frac} {C}" />{/if}
		</svg>
		<span class="n" data-count><span class="visually-hidden">Completed </span>{done ?? 0} / {total}</span>
	</span>
</a>

<style>
	.tile {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		grid-template-rows: 1fr auto;
		gap: var(--sp-3);
		height: 100%;
		padding: var(--sp-4);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--card-depth);
		color: var(--text);
		animation: rise var(--dur-entry) var(--ease) calc(var(--i) * 40ms) backwards;
		transition:
			transform var(--dur-feedback) var(--ease),
			box-shadow var(--dur-feedback) var(--ease),
			border-color var(--dur-feedback) var(--ease);
	}
	.tile:hover {
		color: var(--text);
		border-color: var(--accent-line);
		transform: translateY(var(--lift));
		box-shadow: var(--lift-shadow);
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
	}
	.icon {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border-radius: var(--radius-sm);
		background: var(--accent-soft);
		color: var(--accent);
	}
	.text {
		display: grid;
		align-content: start;
		gap: 2px;
	}
	.name {
		font-family: var(--font-display);
		font-size: var(--fs-16);
		font-weight: 500;
		line-height: 1.3;
	}
	.code {
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.skill {
		font-size: var(--fs-14);
		line-height: 1.4;
		color: var(--text-muted);
	}
	.count {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		padding-top: var(--sp-3);
		border-top: 1px solid var(--border-soft);
	}
	.mini {
		width: 20px;
		height: 20px;
		transform: rotate(-90deg);
	}
	circle {
		fill: none;
		stroke-width: 3;
	}
	.track {
		stroke: var(--bg-alt);
	}
	.arc {
		stroke: var(--accent);
		stroke-linecap: round;
		transition: stroke-dasharray var(--dur-reveal) var(--ease);
	}
	.n {
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
	/* Phones: a 64 px row, the skill under the name, the count at the end. */
	@media (max-width: 599px) {
		.tile {
			grid-template-columns: auto minmax(0, 1fr) auto;
			grid-template-rows: auto;
			align-items: center;
			min-height: 64px;
			padding: var(--sp-2) var(--sp-3);
		}
		.icon {
			width: 36px;
			height: 36px;
		}
		.skill {
			font-size: var(--fs-13);
		}
		.count {
			grid-column: auto;
			padding-top: 0;
			border-top: 0;
		}
	}
</style>
