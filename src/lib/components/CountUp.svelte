<script lang="ts">
	// A figure that counts up from 0 when it arrives (DESIGN.md §6: counts 600 ms, eased out).
	// Screen readers get the final value only; the counting copy is hidden from them. Under
	// reduced motion ms() makes the tween instant, so the final value shows at once.
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import { ms } from '#lib/motion.ts';

	let { value, format = (v: number) => String(Math.round(v)), delay = 0 }: { value: number; format?: (v: number) => string; delay?: number } =
		$props();

	const shown = new Tween(0, { duration: ms(600), easing: cubicOut });
	$effect(() => {
		shown.set(value, { delay: ms(delay) });
	});
</script>

<span class="count" aria-hidden="true">{format(shown.current)}</span><span class="visually-hidden">{format(value)}</span>

<style>
	.count {
		font-variant-numeric: tabular-nums;
	}
</style>
