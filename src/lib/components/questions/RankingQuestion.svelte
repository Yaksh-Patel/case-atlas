<script lang="ts">
	// A ranking question (DESIGN.md §4 → RankingQuestion): an ordered list, each row with its rank,
	// text, a drag handle and Move up / Move down buttons. Three ways to move a row, each enough on
	// its own:
	// - drag by the handle (pointer events; `touch-action: none` on the handle only, so the page
	//   still scrolls from anywhere else). The row tracks the pointer; the others part to show
	//   where it will land.
	// - the buttons (44 px on touch), which always work without dragging.
	// - the keyboard on the handle: Space lifts, arrows move, Space drops, Esc puts it back, each
	//   step announced.
	// Locked: each row shows how far it sits from the key (▲2, ▼1, ✓) and its value; **Show model
	// order** slides the rows into the key's order (FLIP, 320 ms).
	import { tick } from 'svelte';
	import type { LockedAnswer } from '#lib/progress/types.ts';
	import { ms, reducedMotion } from '#lib/motion.ts';
	import { movement, type RankingQ } from '#lib/questions/logic.ts';

	let {
		q,
		order,
		locked,
		ondraft,
		announce
	}: {
		q: RankingQ;
		/** The draft order (the attempt's shuffled start until the first move). */
		order: string[];
		locked?: LockedAnswer;
		ondraft: (order: string[]) => void;
		announce: (text: string) => void;
	} = $props();

	const uid = $props.id();
	const byId = $derived(new Map(q.items.map((i) => [i.id, i])));
	const mine = $derived(locked ? (locked.value as string[]) : order);
	let showModel = $state(false);
	const rows = $derived(locked && showModel ? q.order : mine);
	const moves = $derived(locked ? movement(mine, q.order, q.tieGroup) : {});
	const n = $derived(order.length);
	const label = (id: string) => byId.get(id)?.text ?? id;

	let list: HTMLOListElement | undefined = $state();

	// ── Buttons ──
	async function move(id: string, by: -1 | 1, focus: 'up' | 'down') {
		const from = order.indexOf(id);
		const to = from + by;
		if (from < 0 || to < 0 || to >= n) return;
		const next = [...order];
		next.splice(from, 1);
		next.splice(to, 0, id);
		await flip(() => ondraft(next));
		announce(`${label(id)}: position ${to + 1} of ${n}.`);
		// The row moved in the DOM; keep focus on its button, or the other one at an end.
		const edge = (focus === 'up' && to === 0) || (focus === 'down' && to === n - 1);
		list?.querySelector<HTMLElement>(`[data-row="${id}"] [data-move="${edge ? (focus === 'up' ? 'down' : 'up') : focus}"]`)?.focus();
	}

	// ── Keyboard on the handle ──
	let lifted = $state<string | null>(null);
	let liftFrom: string[] = [];
	async function onHandleKey(e: KeyboardEvent, id: string) {
		// ⌘/Ctrl+Enter is the workspace's Lock in.
		if (locked || e.metaKey || e.ctrlKey || e.altKey) return;
		if (e.key === ' ' || e.key === 'Enter') {
			e.preventDefault();
			if (lifted === id) {
				lifted = null;
				announce(`Dropped ${label(id)} at position ${order.indexOf(id) + 1} of ${n}.`);
			} else {
				lifted = id;
				liftFrom = [...order];
				announce(`Lifted ${label(id)}, position ${order.indexOf(id) + 1} of ${n}. Arrow keys move it, Space drops it, Escape cancels.`);
			}
			return;
		}
		if (lifted !== id) return;
		if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
			e.preventDefault();
			const from = order.indexOf(id);
			const to = from + (e.key === 'ArrowUp' ? -1 : 1);
			if (to < 0 || to >= n) return;
			const next = [...order];
			next.splice(from, 1);
			next.splice(to, 0, id);
			ondraft(next);
			await tick();
			handle(id)?.focus();
			announce(`${label(id)}, position ${to + 1} of ${n}.`);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			lifted = null;
			ondraft(liftFrom);
			await tick();
			handle(id)?.focus();
			announce(`Cancelled. ${label(id)} is back at position ${liftFrom.indexOf(id) + 1} of ${n}.`);
		}
	}
	const handle = (id: string) => list?.querySelector<HTMLElement>(`[data-row="${id}"] [data-handle]`);

	// ── Pointer drag ──
	type Drag = { id: string; pointer: number; startY: number; dy: number; from: number; to: number; tops: number[]; mids: number[]; step: number };
	let drag = $state<Drag | null>(null);

	function down(e: PointerEvent, id: string) {
		if (locked || (e.pointerType === 'mouse' && e.button !== 0) || !list) return;
		e.preventDefault();
		const els = [...list.querySelectorAll<HTMLElement>('[data-row]')];
		const rects = els.map((el) => el.getBoundingClientRect());
		const from = order.indexOf(id);
		const gap = rects.length > 1 ? rects[1].top - rects[0].bottom : 0;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		lifted = null;
		drag = {
			id,
			pointer: e.pointerId,
			startY: e.clientY,
			dy: 0,
			from,
			to: from,
			tops: rects.map((r) => r.top),
			mids: rects.map((r) => r.top + r.height / 2),
			step: rects[from].height + gap
		};
	}
	function moveDrag(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.pointer) return;
		const dy = e.clientY - drag.startY;
		const centre = drag.mids[drag.from] + dy;
		// The lifted row lands after every other row whose middle it has passed.
		let to = 0;
		drag.mids.forEach((m, i) => {
			if (i !== drag!.from && m < centre) to++;
		});
		drag = { ...drag, dy, to };
	}
	function up(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.pointer) return;
		const { id, from, to } = drag;
		drag = null;
		if (to !== from) {
			const next = [...order];
			next.splice(from, 1);
			next.splice(to, 0, id);
			ondraft(next);
			announce(`${label(id)}: position ${to + 1} of ${n}.`);
		}
	}
	/** Where each row sits while a drag is under way: the lifted one with the pointer, the rows
	 * between its old and new place shifted by one slot. */
	function offset(i: number): number {
		if (!drag) return 0;
		if (i === drag.from) return drag.dy;
		if (drag.from < drag.to && i > drag.from && i <= drag.to) return -drag.step;
		if (drag.to < drag.from && i >= drag.to && i < drag.from) return drag.step;
		return 0;
	}

	// ── FLIP: a reorder slides rows from where they were (buttons and Show model order) ──
	async function flip(change: () => void) {
		const before = new Map([...(list?.querySelectorAll<HTMLElement>('[data-row]') ?? [])].map((el) => [el.dataset.row!, el.getBoundingClientRect().top]));
		change();
		await tick();
		const duration = ms(320);
		if (!duration || reducedMotion() || !list) return;
		for (const el of list.querySelectorAll<HTMLElement>('[data-row]')) {
			const was = before.get(el.dataset.row!);
			const dy = was === undefined ? 0 : was - el.getBoundingClientRect().top;
			if (Math.abs(dy) > 0.5) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)' });
		}
	}

	async function toggleModel() {
		await flip(() => (showModel = !showModel));
		announce(showModel ? 'Showing the model order.' : 'Showing your order.');
	}

	const badge = (d: number) => (d === 0 ? '✓' : d > 0 ? `▲${d}` : `▼${-d}`);
	const badgeText = (d: number) => (d === 0 ? 'in place' : d > 0 ? `belongs ${d} higher` : `belongs ${-d} lower`);
</script>

<div class="ranking" class:locked={!!locked} data-ranking>
	{#if !locked}
		<p class="help" id="{uid}-help">
			<span class="fine">Drag a row by its handle, or use the arrows.</span><span class="coarse">Drag by the handle, or use the arrows.</span>
			<!-- Kept for screen readers on touch devices, which may have a keyboard. -->
			<span class="keys" data-clip-ok>With a keyboard: Space on the handle lifts a row, the arrow keys move it, Space drops it.</span>
		</p>
	{:else}
		<p class="help">{q.quantity}{q.direction === 'desc' ? ', most first' : ', least first'}. {showModel ? 'The model order.' : 'Your order, against the key.'}</p>
	{/if}
	<ol class="rows" bind:this={list} aria-label={locked && showModel ? 'Model order' : 'Your order'}>
		{#each rows as id, i (id)}
			{@const item = byId.get(id)}
			{@const d = moves[id] ?? 0}
			<li
				class="row"
				class:lifted={lifted === id || drag?.id === id}
				class:dragging={!!drag}
				data-row={id}
				style:transform={drag ? `translateY(${offset(i)}px)` : undefined}
				style:--i={i}
			>
				{#if !locked}
					<button
						type="button"
						class="handle"
						data-handle
						aria-label="Reorder: {item?.text}"
						aria-describedby="{uid}-help"
						aria-pressed={lifted === id}
						onpointerdown={(e) => down(e, id)}
						onpointermove={moveDrag}
						onpointerup={up}
						onpointercancel={up}
						onkeydown={(e) => onHandleKey(e, id)}
						onblur={() => {
							// Moving a row moves its DOM node, which blurs the handle before it is
							// focused again: only a blur that sticks drops the lift.
							requestAnimationFrame(() => {
								if (lifted === id && document.activeElement !== handle(id)) lifted = null;
							});
						}}
					>
						<svg viewBox="0 0 16 16" aria-hidden="true"
							><circle cx="5.5" cy="3.5" r="1.3" /><circle cx="10.5" cy="3.5" r="1.3" /><circle cx="5.5" cy="8" r="1.3" /><circle
								cx="10.5"
								cy="8"
								r="1.3"
							/><circle cx="5.5" cy="12.5" r="1.3" /><circle cx="10.5" cy="12.5" r="1.3" /></svg
						>
					</button>
				{/if}
				<span class="rank" aria-hidden="true">{i + 1}</span>
				<span class="text"><span class="visually-hidden" data-clip-ok>{i + 1}. </span>{item?.text}</span>
				{#if !locked}
					<span class="moves">
						<button
							type="button"
							class="mv"
							data-move="up"
							aria-label="Move up: {item?.text}"
							disabled={i === 0}
							onclick={() => move(id, -1, 'up')}
						>
							<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 10l4-4 4 4" /></svg>
						</button>
						<button
							type="button"
							class="mv"
							data-move="down"
							aria-label="Move down: {item?.text}"
							disabled={i === n - 1}
							onclick={() => move(id, 1, 'down')}
						>
							<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
						</button>
					</span>
				{:else}
					<span class="after">
						<span class="badge" class:ok={d === 0} data-move-badge={id}
							><span aria-hidden="true">{badge(d)}</span><span class="visually-hidden" data-clip-ok>{badgeText(d)}</span></span
						>
						<span class="value">{item?.valueText}</span>
					</span>
				{/if}
			</li>
		{/each}
	</ol>
	{#if locked}
		<button type="button" class="btn model" onclick={toggleModel} aria-pressed={showModel} data-model-order>
			{showModel ? 'Show your order' : 'Show model order'}
		</button>
	{/if}
</div>

<style>
	.ranking {
		container: ranking / inline-size;
		display: grid;
		gap: var(--sp-3);
	}
	.help {
		font-size: var(--fs-13);
		line-height: 1.5;
		color: var(--text-muted);
	}
	.coarse {
		display: none;
	}
	@media (pointer: coarse) {
		.fine {
			display: none;
		}
		.coarse {
			display: inline;
		}
		.keys {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
	}
	.rows {
		list-style: none;
		display: grid;
		gap: var(--sp-2);
	}
	.row {
		position: relative;
		display: grid;
		grid-template-columns: auto auto minmax(0, 1fr) auto;
		align-items: center;
		gap: var(--sp-2);
		min-height: 48px;
		padding: var(--sp-1) var(--sp-2) var(--sp-1) var(--sp-1);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		transition: box-shadow var(--dur-feedback) var(--ease);
	}
	/* While a drag runs the other rows part smoothly; the lifted one tracks the pointer exactly. */
	.row.dragging:not(.lifted) {
		transition: transform var(--dur-feedback) var(--ease);
	}
	.row.lifted {
		z-index: 2;
		border-color: var(--accent);
		box-shadow: 0 12px 28px -14px var(--shadow), 0 0 0 1px var(--accent);
	}
	.locked .row {
		grid-template-columns: auto minmax(0, 1fr) auto;
		padding-left: var(--sp-3);
	}
	.handle {
		display: grid;
		place-items: center;
		width: 32px;
		height: 40px;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--text-muted);
		cursor: grab;
		/* The handle alone takes the gesture; the rest of the row still scrolls the page. */
		touch-action: none;
	}
	.handle:active,
	.lifted .handle {
		cursor: grabbing;
	}
	.handle:hover {
		color: var(--text);
		background: var(--bg-alt);
	}
	.handle[aria-pressed='true'] {
		color: var(--accent);
		background: var(--accent-soft);
	}
	.handle svg {
		width: 16px;
		height: 16px;
		fill: currentColor;
	}
	.rank {
		width: 1.4em;
		font-family: var(--font-mono);
		font-size: var(--fs-14);
		font-weight: 600;
		text-align: center;
		color: var(--accent);
	}
	.text {
		font-size: var(--fs-14);
		line-height: 1.4;
		padding: var(--sp-1) 0;
	}
	.moves {
		display: flex;
		gap: var(--sp-1);
	}
	.mv {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	.mv:hover:not(:disabled) {
		border-color: var(--accent);
		color: var(--accent);
	}
	.mv:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.mv svg {
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.after {
		display: grid;
		justify-items: end;
		gap: 2px;
	}
	.badge {
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		font-weight: 600;
		color: var(--warn);
	}
	.badge.ok {
		color: var(--pass);
	}
	.value {
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		color: var(--text-muted);
		white-space: nowrap;
	}
	.model {
		justify-self: start;
	}

	/* Touch layouts: 44 px handle and buttons (DESIGN.md §4 shared rules). */
	@media (max-width: 1023px) {
		.handle {
			width: 44px;
			height: 44px;
		}
		.mv {
			width: 44px;
			height: 44px;
		}
	}
	/* Narrow: the buttons stay side by side (a row is about 72 px, so six fit a phone) and the
	   gaps close up, so the text keeps its width. */
	@container ranking (max-width: 479px) {
		.row {
			gap: var(--sp-1);
			padding-right: var(--sp-1);
		}
		.locked .row {
			gap: var(--sp-2);
			padding-right: var(--sp-2);
		}
		.text {
			line-height: 1.35;
			padding: 2px 0;
		}
	}

	@media (prefers-reduced-motion: no-preference) {
		.locked .badge {
			animation: pop 320ms calc(var(--i) * 40ms) var(--ease-spring) both;
		}
	}
	@keyframes pop {
		from {
			transform: scale(0.5);
			opacity: 0;
		}
	}
</style>
