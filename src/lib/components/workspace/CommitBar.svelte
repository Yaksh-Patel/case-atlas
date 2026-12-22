<script lang="ts">
	// Commit to answers (DESIGN.md §4 → CommitBar). Shown once a cut is open. With tokens left it
	// asks first ("Unspent tokens earn nothing"); the same button becomes "Commit anyway", so focus
	// stays put, and "Keep investigating" backs out. Once the budget is spent it is the primary.
	let {
		left,
		oncommit,
		onconfirming
	}: {
		left: number;
		oncommit: () => void;
		/** Told when the warning shows or goes (landscape phones give it a strip of its own). */
		onconfirming?: (on: boolean) => void;
	} = $props();

	const uid = $props.id();
	let confirming = $state(false);
	let button: HTMLButtonElement | undefined = $state();

	$effect(() => {
		onconfirming?.(confirming);
		return () => onconfirming?.(false);
	});

	function press() {
		if (left > 0 && !confirming) {
			confirming = true;
			return;
		}
		confirming = false;
		oncommit();
	}
	function back() {
		confirming = false;
		button?.focus();
	}
</script>

<div class="commit" class:confirming data-commit-bar>
	{#if confirming}
		<p class="warn" id="{uid}-warn">
			You have {left} token{left === 1 ? '' : 's'} left. Unspent tokens earn nothing. Commit anyway?
		</p>
	{/if}
	<div class="row">
		{#if confirming}
			<button type="button" class="btn keep" onclick={back}>Keep investigating</button>
		{/if}
		<button
			bind:this={button}
			type="button"
			class="btn go"
			class:btn--primary={left === 0 || confirming}
			aria-describedby={confirming ? `${uid}-warn` : undefined}
			onclick={press}
		>
			{confirming ? 'Commit anyway' : 'Commit to answers'}<span aria-hidden="true">→</span>
		</button>
	</div>
</div>

<style>
	.commit {
		display: grid;
		gap: var(--sp-2);
	}
	.warn {
		font-size: var(--fs-14);
		line-height: 1.45;
		color: var(--text);
	}
	.row {
		display: flex;
		gap: var(--sp-2);
	}
	.btn {
		flex: 1;
		justify-content: center;
	}
	.go {
		flex: 1.4;
	}
	@media (max-width: 1023px) {
		.btn {
			height: 48px;
		}
	}
	/* Landscape phones: the warning and its buttons share one line. */
	@media (max-width: 1023px) and (max-height: 499px) {
		.confirming {
			grid-template-columns: minmax(0, 1fr) auto;
			align-items: center;
			gap: var(--sp-4);
		}
		.confirming .warn {
			font-size: var(--fs-13);
			line-height: 1.35;
		}
		.confirming .btn {
			white-space: nowrap;
		}
	}
</style>
