<script lang="ts">
	// The data-cut budget (DESIGN.md §4 → BudgetMeter): one 14 px pip per token, filled while
	// unspent, a ring once spent; "2 tokens left". The pips are decoration for the sentence.
	// `popped` is the pip just spent: it pops to a ring (the second half of the §6 set piece).
	let {
		budget,
		left,
		committed = false,
		popped = -1
	}: { budget: number; left: number; committed?: boolean; popped?: number } = $props();

	const text = $derived(
		committed ? 'Committed' : left === 0 ? 'No tokens left' : `${left} token${left === 1 ? '' : 's'} left`
	);
</script>

<div class="meter" class:committed data-budget-meter>
	<span class="pips" aria-hidden="true">
		{#each { length: budget } as _, i (i)}
			<span class="pip" class:on={i < left} class:pop={i === popped} data-pip={i}></span>
		{/each}
	</span>
	<span class="text">{text}{#if committed}<span class="visually-hidden" data-clip-ok>, {budget - left} of {budget} tokens spent</span>{/if}</span>
</div>

<style>
	.meter {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
		white-space: nowrap;
	}
	.pips {
		display: inline-flex;
		gap: 5px;
	}
	.pip {
		width: 14px;
		height: 14px;
		border-radius: 50%;
		border: 2px solid var(--series-before);
		transition:
			background var(--dur-feedback) var(--ease),
			border-color var(--dur-feedback) var(--ease),
			opacity var(--dur-entry) var(--ease);
	}
	.pip.on {
		background: var(--token);
		border-color: var(--token);
	}
	.pip.pop {
		animation: pop 360ms var(--ease-spring);
	}
	.committed .pip {
		opacity: 0.45;
	}
	@keyframes pop {
		0% {
			transform: scale(1.5);
			border-color: var(--token);
		}
		100% {
			transform: scale(1);
		}
	}
</style>
