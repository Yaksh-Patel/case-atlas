<script lang="ts">
	// A dropdown of checkboxes with counts (ported from SQL Atlas). The case list uses it at
	// ≥ 1024 only; under 1024 the same facets are chips in the filters sheet.
	import type { Snippet } from 'svelte';
	import { fly } from 'svelte/transition';
	import { ms } from '#lib/motion.ts';

	interface Option {
		slug: string;
		label: string;
		count: number;
		/** A rule above this option: it works differently from the ones before. */
		divider?: boolean;
	}

	let {
		label,
		options,
		selected,
		ontoggle,
		onclear,
		searchable = false,
		header,
		align = 'left'
	}: {
		label: string;
		options: Option[];
		selected: readonly string[];
		ontoggle: (slug: string) => void;
		onclear: () => void;
		searchable?: boolean;
		/** Extra controls above the options. */
		header?: Snippet;
		align?: 'left' | 'right';
	} = $props();

	let open = $state(false);
	let query = $state('');
	let root: HTMLElement | undefined = $state();
	let button: HTMLButtonElement | undefined = $state();
	let search: HTMLInputElement | undefined = $state();
	const id = $props.id();

	const shown = $derived(
		query.trim()
			? options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()))
			: options
	);

	function toggleOpen() {
		open = !open;
		if (!open) query = '';
	}

	function close(refocus = false) {
		if (!open) return;
		open = false;
		query = '';
		if (refocus) button?.focus();
	}

	$effect(() => {
		if (open && searchable) search?.focus();
	});

	function onWindowPointer(e: PointerEvent) {
		if (open && root && !root.contains(e.target as Node)) close();
	}
</script>

<svelte:window onpointerdown={onWindowPointer} />

<div
	class="ms"
	bind:this={root}
	onkeydown={(e) => {
		if (e.key === 'Escape' && open) {
			e.stopPropagation();
			close(true);
		}
	}}
	onfocusout={(e) => {
		// Close when focus moves to something outside (Tab). A null target means focus went
		// nowhere, e.g. a press on an option's text, which must not close the panel before its
		// click lands; presses outside are handled by onWindowPointer.
		const to = e.relatedTarget as Node | null;
		if (open && root && to && !root.contains(to)) close();
	}}
	role="presentation"
>
	<button
		bind:this={button}
		type="button"
		class="trigger"
		class:active={selected.length > 0}
		aria-expanded={open}
		aria-controls="{id}-panel"
		onclick={toggleOpen}
	>
		{label}
		{#if selected.length}<span class="badge">{selected.length}</span>{/if}
		<svg class="chev" class:up={open} viewBox="0 0 12 12" aria-hidden="true"
			><path d="M3 4.5 6 7.5 9 4.5" /></svg
		>
	</button>

	{#if open}
		<div
			class="panel"
			class:right={align === 'right'}
			id="{id}-panel"
			role="group"
			aria-label="{label} filter"
			transition:fly={{ y: -6, duration: ms(140) }}
		>
			{#if searchable}
				<input
					bind:this={search}
					bind:value={query}
					class="search"
					type="search"
					placeholder="Search {label.toLowerCase()}…"
					aria-label="Search {label.toLowerCase()}"
				/>
			{/if}
			{@render header?.()}
			<!-- Firefox puts scrollable boxes in the Tab order; every option here is focusable already,
			     so the list itself would only be a dead stop between the trigger and the first box. -->
			<ul class="options" tabindex="-1">
				{#each shown as o (o.slug)}
					{@const checked = selected.includes(o.slug)}
					<li class:divided={o.divider}>
						<label class:dim={o.count === 0 && !checked}>
							<input type="checkbox" {checked} onchange={() => ontoggle(o.slug)} />
							<span class="text">{o.label}</span>
							<span class="count">{o.count}</span>
						</label>
					</li>
				{:else}
					<li class="none">No match</li>
				{/each}
			</ul>
			{#if selected.length}
				<div class="foot">
					<button
						type="button"
						class="link"
						onclick={() => {
							onclear();
							// This button goes away with the picks; keep focus in the panel.
							(search ?? button)?.focus();
						}}
						>Clear {label.toLowerCase()}</button>
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.ms {
		position: relative;
	}
	.trigger {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		height: 36px;
		padding: 0 11px 0 13px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--border);
		background: var(--surface);
		font-size: 0.88rem;
		font-weight: 500;
		cursor: pointer;
		transition:
			border-color 0.18s var(--ease),
			color 0.18s var(--ease);
	}
	.trigger:hover,
	.trigger[aria-expanded='true'] {
		border-color: var(--accent);
	}
	.trigger.active {
		border-color: var(--accent-line);
		color: var(--accent);
	}
	.badge {
		min-width: 20px;
		height: 20px;
		padding: 0 6px;
		border-radius: 999px;
		background: var(--accent);
		color: var(--on-accent);
		font-family: var(--font-mono);
		font-size: 0.7rem;
		line-height: 20px;
		text-align: center;
	}
	.chev {
		width: 12px;
		height: 12px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
		transition: transform 0.18s var(--ease);
	}
	.chev.up {
		transform: rotate(180deg);
	}

	.divided {
		margin-top: 4px;
		padding-top: 4px;
		border-top: 1px solid var(--border-soft);
	}
	.panel {
		position: absolute;
		top: calc(100% + 6px);
		left: 0;
		z-index: 30;
		width: 290px;
		padding: 8px;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: 0 18px 44px -18px var(--shadow);
	}
	.panel.right {
		left: auto;
		right: 0;
	}
	.search {
		width: 100%;
		height: 36px;
		margin-bottom: 6px;
		padding: 0 10px;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
		/* 16 px: iOS zooms into anything smaller (iPads are ≥ 1024 too). */
		font-size: var(--fs-16);
	}
	.search:focus-visible {
		outline-offset: 0;
	}
	.options {
		list-style: none;
		max-height: 320px;
		overflow-y: auto;
	}
	label {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 32px;
		padding: 4px 8px;
		border-radius: var(--radius-sm);
		font-size: 0.88rem;
		cursor: pointer;
	}
	label:hover {
		background: var(--bg-alt);
	}
	label.dim {
		color: var(--text-faint);
	}
	input[type='checkbox'] {
		width: 15px;
		height: 15px;
		cursor: pointer;
		accent-color: var(--accent);
		flex: none;
	}
	.text {
		flex: 1;
	}
	.count {
		font-family: var(--font-mono);
		font-size: 0.74rem;
		color: var(--text-muted);
	}
	.dim .count {
		color: var(--text-faint);
	}
	.none {
		padding: 8px;
		font-size: 0.86rem;
		color: var(--text-muted);
	}
	.foot {
		margin-top: 6px;
		padding: 6px 8px 2px;
		border-top: 1px solid var(--border-soft);
	}
	.link {
		min-height: 32px;
		border: 0;
		background: none;
		color: var(--accent);
		font-size: 0.82rem;
		cursor: pointer;
	}
	.link:hover {
		color: var(--accent-hover);
	}
</style>
