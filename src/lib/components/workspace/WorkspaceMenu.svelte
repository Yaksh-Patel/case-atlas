<script lang="ts">
	// The workspace bar's ⋯ menu: Restart attempt and Reset this case, each two-step (the first
	// press turns the button into the confirm, with a line saying what goes), the keyboard
	// shortcuts at ≥ 1024, and the theme toggle under 600 (the bar has no room for it there).
	// A disclosure, not an ARIA menu: Tab moves through it, Esc or a click outside closes it.
	import { ms } from '#lib/motion.ts';
	import { fly } from 'svelte/transition';
	import ThemeToggle from '#lib/components/ThemeToggle.svelte';

	interface Props {
		canRestart: boolean;
		onrestart: () => void;
		onreset: () => void;
	}
	let { canRestart, onrestart, onreset }: Props = $props();

	const uid = $props.id();
	let open = $state(false);
	let arming = $state<'restart' | 'reset' | null>(null);
	let trigger: HTMLButtonElement | undefined = $state();
	let panel: HTMLElement | undefined = $state();

	function toggle() {
		open = !open;
		arming = null;
		if (open)
			queueMicrotask(() => {
				panel?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
				panel?.scrollIntoView({ block: 'nearest' });
			});
	}
	function close(returnFocus = true) {
		if (!open) return;
		open = false;
		arming = null;
		if (returnFocus) trigger?.focus();
	}
	function act(which: 'restart' | 'reset') {
		if (arming !== which) {
			arming = which;
			return;
		}
		close();
		(which === 'restart' ? onrestart : onreset)();
	}
	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape' && open) {
			e.preventDefault();
			close();
		}
	}
	function onPointer(e: PointerEvent) {
		if (!open) return;
		const t = e.target as Node;
		if (!panel?.contains(t) && !trigger?.contains(t)) close(false);
	}
</script>

<svelte:window onkeydown={onKey} onpointerdown={onPointer} />

<div class="menu">
	<button
		bind:this={trigger}
		type="button"
		class="trigger"
		aria-expanded={open}
		aria-controls="{uid}-panel"
		aria-label="Case menu"
		onclick={toggle}
	>
		<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
	</button>
	{#if open}
		<div class="panel" id="{uid}-panel" bind:this={panel} transition:fly={{ y: -6, duration: ms(160) }}>
			{#if canRestart}
				<div class="item">
					<button type="button" class:armed={arming === 'restart'} onclick={() => act('restart')} aria-describedby={arming === 'restart' ? `${uid}-restart` : undefined}>
						{arming === 'restart' ? 'Yes, restart' : 'Restart attempt'}
					</button>
					{#if arming === 'restart'}
						<p id="{uid}-restart">Your opened cuts and answers go. Completed results stay.</p>
					{/if}
				</div>
			{/if}
			<div class="item">
				<button type="button" class:armed={arming === 'reset'} onclick={() => act('reset')} aria-describedby={arming === 'reset' ? `${uid}-reset` : undefined}>
					{arming === 'reset' ? 'Yes, reset this case' : 'Reset this case'}
				</button>
				{#if arming === 'reset'}
					<p id="{uid}-reset">Deletes this case's attempt, history, scores and notes on this device.</p>
				{/if}
			</div>
			{#if arming}
				<div class="item"><button type="button" onclick={() => (arming = null)}>Cancel</button></div>
			{/if}
			<div class="theme">
				<span>Theme</span>
				<ThemeToggle />
			</div>
			<div class="keys">
				<p class="keys-h">Keyboard shortcuts</p>
				<dl>
					<dt><kbd>1</kbd>–<kbd>4</kbd></dt>
					<dd>Go to a step you have reached</dd>
					<dt><kbd>Enter</kbd></dt>
					<dd>On a cut: open, then confirm</dd>
				</dl>
			</div>
		</div>
	{/if}
</div>

<style>
	.menu {
		position: relative;
	}
	.trigger {
		width: 34px;
		height: 34px;
		display: grid;
		place-items: center;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
	}
	.trigger:hover,
	.trigger[aria-expanded='true'] {
		border-color: var(--accent);
		color: var(--accent);
	}
	svg {
		width: 18px;
		height: 18px;
		fill: currentColor;
	}
	.panel {
		position: absolute;
		top: calc(100% + 8px);
		right: 0;
		z-index: 70;
		width: min(300px, calc(100vw - 2 * var(--gutter)));
		padding: var(--sp-2);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--lift-shadow), var(--card-depth);
	}
	.item button {
		width: 100%;
		min-height: 36px;
		padding: 0 var(--sp-3);
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		text-align: left;
		font-size: var(--fs-14);
		cursor: pointer;
	}
	.item button:hover {
		background: var(--bg-alt);
	}
	.item button.armed {
		background: var(--fail-soft);
		color: var(--fail);
		font-weight: 600;
	}
	.item p {
		padding: 2px var(--sp-3) var(--sp-2);
		font-size: var(--fs-13);
		line-height: 1.45;
		color: var(--text-muted);
	}
	.theme {
		display: none;
		align-items: center;
		justify-content: space-between;
		margin-top: var(--sp-1);
		padding: var(--sp-2) var(--sp-3) 0;
		border-top: 1px solid var(--border-soft);
		font-size: var(--fs-14);
	}
	.keys {
		margin-top: var(--sp-1);
		padding: var(--sp-2) var(--sp-3) var(--sp-1);
		border-top: 1px solid var(--border-soft);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.keys-h {
		margin-bottom: var(--sp-1);
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}
	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 4px var(--sp-3);
	}
	dt {
		white-space: nowrap;
	}
	kbd {
		padding: 0 5px;
		border: 1px solid var(--border);
		border-radius: 4px;
		background: var(--surface-2);
		color: var(--text);
		font-size: var(--fs-12);
	}
	@media (max-width: 1023px) {
		.trigger {
			width: var(--tap);
			height: var(--tap);
		}
		.item button {
			min-height: var(--tap);
		}
		.keys {
			display: none;
		}
	}
	@media (max-width: 599px) {
		.theme {
			display: flex;
		}
	}
</style>
