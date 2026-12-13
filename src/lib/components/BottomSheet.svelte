<script lang="ts">
	// The shared sheet (DESIGN.md §4, Shell pieces). Under 1024 it slides up from the bottom
	// (max 88 dvh) with a drag handle; at ≥ 1024 the same content is a centred dialog. Either way
	// it closes by ×, scrim tap, Esc, the browser's Back (it pushes a shallow history entry when it
	// opens, essential on Android) and, as a sheet, a swipe down. Focus stays inside while open and
	// goes back to whatever opened it. A native modal <dialog> makes the page behind inert.
	//
	// The history entry: opening pushes `page.state.sheet = id`; Back pops it, which closes the
	// sheet; closing any other way goes back over the entry, so the history never fills up with
	// sheets. `onclosed` runs once that has settled: a page that defers URL writes while the sheet
	// is open (the case list) writes them there, onto the entry underneath.
	import type { Snippet } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade } from 'svelte/transition';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { ms } from '#lib/motion.ts';

	let {
		open = $bindable(false),
		id,
		title,
		children,
		footer,
		trigger,
		onclosed
	}: {
		open?: boolean;
		/** Names the history entry (`page.state.sheet`); unique per page. */
		id: string;
		title: string;
		children: Snippet;
		/** Sticky actions under the scrolling body. */
		footer?: Snippet;
		/** Where focus goes back to on close. Defaults to whatever had focus when it opened, but
		 * Safari doesn't focus a tapped button, so pass the opener when there is one. */
		trigger?: HTMLElement | null;
		onclosed?: () => void;
	} = $props();

	const uid = $props.id();
	// none → pushing (goto in flight) → pushed → leaving (history.back in flight) → none.
	let entry: 'none' | 'pushing' | 'pushed' | 'leaving' = 'none';
	let returnTo: HTMLElement | null = null;
	let panel: HTMLElement | undefined = $state();
	let dragY = $state(0);
	let dragging = $state(false);

	const wide = () => typeof matchMedia === 'function' && matchMedia('(min-width: 1024px)').matches;
	const onEntry = () => page.state.sheet === id;

	// Opened or closed by the owner (or by our own buttons, which only set `open`).
	$effect(() => {
		if (open && entry === 'none') {
			returnTo = opener();
			entry = 'pushing';
			goto(location.href, { shallow: true, state: { ...page.state, sheet: id } }).then(
				() => {
					entry = 'pushed';
					// Closed while the push was in flight: leave the entry again.
					if (!open) leave();
				},
				() => (entry = 'none')
			);
		} else if (!open && entry === 'pushed') {
			leave();
		}
	});

	function leave() {
		if (onEntry()) {
			entry = 'leaving';
			history.back();
		} else {
			entry = 'none';
			onclosed?.();
		}
	}

	// History moved under us: Back popped the entry (close), or Forward returned to it (reopen).
	$effect(() => {
		const here = onEntry();
		if (!here && (entry === 'pushed' || entry === 'leaving')) {
			entry = 'none';
			open = false;
			onclosed?.();
			// A popstate navigation can reset focus after the dialog has gone: hand it back again
			// once things settle, unless something else has taken it meanwhile.
			const to = returnTo;
			requestAnimationFrame(() => {
				const now = document.activeElement;
				if (to?.isConnected && (!now || now === document.body)) to.focus();
			});
		} else if (here && entry === 'none' && !open) {
			returnTo = opener();
			entry = 'pushed';
			open = true;
		}
	});

	const close = () => (open = false);
	const opener = () => trigger ?? (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null);

	/** showModal on mount; on removal (after the out transition) unlock and hand focus back. */
	function modal(dialog: HTMLDialogElement) {
		dialog.showModal();
		dialog.querySelector<HTMLElement>('[data-close]')?.focus();
		const root = document.documentElement;
		const overflow = root.style.overflow;
		root.style.overflow = 'hidden';
		return () => {
			root.style.overflow = overflow;
			dragY = 0;
			if (returnTo?.isConnected) returnTo.focus();
		};
	}

	// Strict trap: Tab moves through the panel's controls and wraps. Done by hand rather than left
	// to the browser: a modal dialog alone lets Tab reach the browser UI, and Safari skips buttons
	// in its default Tab order, which would leave focus nowhere.
	function onkeydown(e: KeyboardEvent) {
		if (e.key !== 'Tab' || !panel) return;
		const items = [...panel.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
			(el) => !el.hasAttribute('disabled') && el.getClientRects().length > 0
		);
		if (items.length === 0) return;
		e.preventDefault();
		const at = items.indexOf(document.activeElement as HTMLElement);
		const next = at === -1 ? (e.shiftKey ? items.length - 1 : 0) : (at + (e.shiftKey ? -1 : 1) + items.length) % items.length;
		items[next].focus();
	}

	// ---- Swipe down to close (the handle and the header; the body scrolls) ----
	let start: { y: number; t: number; id: number } | null = null;
	function down(e: PointerEvent) {
		if (wide() || (e.pointerType === 'mouse' && e.button !== 0)) return;
		if ((e.target as HTMLElement).closest('button')) return;
		start = { y: e.clientY, t: e.timeStamp, id: e.pointerId };
		dragging = true;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}
	function move(e: PointerEvent) {
		if (start?.id === e.pointerId) dragY = Math.max(0, e.clientY - start.y);
	}
	function up(e: PointerEvent) {
		if (start?.id !== e.pointerId) return;
		const speed = dragY / Math.max(1, e.timeStamp - start.t);
		const far = dragY > Math.min(140, (panel?.offsetHeight ?? 400) * 0.3);
		start = null;
		dragging = false;
		if (far || (speed > 0.6 && dragY > 24)) close();
		else dragY = 0;
	}

	/** Slides the sheet up from (or down to, starting where a drag left it) below the screen; the
	 * dialog at ≥ 1024 fades and settles instead. */
	function sheet(node: HTMLElement, { from }: { from: () => number }) {
		const dy = from();
		if (wide()) {
			return { duration: ms(200), easing: cubicOut, css: (t: number) => `opacity: ${t}; transform: translate(-50%, calc(-50% + ${(1 - t) * 12}px))` };
		}
		return { duration: ms(280), easing: cubicOut, css: (t: number) => `transform: translateY(calc(${(1 - t) * 100}% + ${t * dy}px))` };
	}
</script>

{#if open}
	<dialog
		class="bs"
		aria-labelledby="{uid}-title"
		{@attach modal}
		oncancel={(e) => {
			// Esc: close through `open`, so the history entry is handled like every other close.
			e.preventDefault();
			close();
		}}
		{onkeydown}
	>
		<button class="scrim" type="button" tabindex="-1" aria-label="Close {title.toLowerCase()}" onclick={close} transition:fade={{ duration: ms(200) }}
		></button>
		<div
			class="panel"
			bind:this={panel}
			style:transform={dragY ? `translateY(${dragY}px)` : undefined}
			class:dragging
			transition:sheet={{ from: () => dragY }}
		>
			<div class="grab" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} role="presentation">
				<span class="handle" aria-hidden="true"></span>
				<div class="head">
					<h2 id="{uid}-title">{title}</h2>
					<button type="button" class="x" data-close aria-label="Close" onclick={close}>
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
					</button>
				</div>
			</div>
			<div class="body">
				{@render children()}
			</div>
			{#if footer}
				<div class="foot">{@render footer()}</div>
			{/if}
		</div>
	</dialog>
{/if}

<style>
	/* The dialog is a transparent full-screen layer; the scrim and panel inside it draw. */
	.bs {
		position: fixed;
		inset: 0;
		width: 100%;
		height: 100%;
		max-width: none;
		max-height: none;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--text);
		overflow: hidden;
		overscroll-behavior: contain;
	}
	.bs::backdrop {
		background: transparent;
	}
	.scrim {
		position: absolute;
		inset: 0;
		border: 0;
		background: rgba(0, 0, 0, 0.36);
		cursor: default;
	}
	.panel {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		display: flex;
		flex-direction: column;
		max-height: 88dvh;
		background: var(--surface);
		border: 1px solid var(--border);
		border-bottom: 0;
		border-radius: var(--radius-lg) var(--radius-lg) 0 0;
		box-shadow: 0 -18px 40px -24px var(--shadow);
		transition: transform var(--dur-feedback) var(--ease);
	}
	.panel.dragging {
		transition: none;
	}
	.grab {
		flex: none;
		touch-action: none;
		padding: 0 max(var(--gutter), env(safe-area-inset-right)) 0 max(var(--gutter), env(safe-area-inset-left));
	}
	.handle {
		display: block;
		width: 40px;
		height: 4px;
		margin: 8px auto 2px;
		border-radius: 2px;
		background: var(--border);
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-3);
		padding-bottom: var(--sp-2);
		border-bottom: 1px solid var(--border-soft);
	}
	h2 {
		font-size: var(--fs-20);
	}
	.x {
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		margin-right: -10px;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--text-muted);
		cursor: pointer;
	}
	.x:hover {
		color: var(--text);
		background: var(--bg-alt);
	}
	.x svg {
		width: 20px;
		height: 20px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
	}
	.body {
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: var(--sp-4) max(var(--gutter), env(safe-area-inset-right)) var(--sp-4) max(var(--gutter), env(safe-area-inset-left));
	}
	.foot {
		flex: none;
		padding: var(--sp-3) max(var(--gutter), env(safe-area-inset-right)) max(var(--sp-3), env(safe-area-inset-bottom))
			max(var(--gutter), env(safe-area-inset-left));
		border-top: 1px solid var(--border-soft);
		background: var(--surface);
	}

	/* ≥ 1024: a centred dialog. */
	@media (min-width: 1024px) {
		.panel {
			left: 50%;
			top: 50%;
			bottom: auto;
			right: auto;
			width: min(560px, calc(100% - 48px));
			max-height: min(80dvh, 720px);
			transform: translate(-50%, -50%);
			border-bottom: 1px solid var(--border);
			border-radius: var(--radius-lg);
			box-shadow: 0 24px 60px -24px var(--shadow);
		}
		.handle {
			visibility: hidden;
			height: 0;
			margin: 0;
		}
		.grab {
			touch-action: auto;
			padding: var(--sp-3) var(--sp-5) 0;
		}
		.body,
		.foot {
			padding-left: var(--sp-5);
			padding-right: var(--sp-5);
		}
	}
</style>
