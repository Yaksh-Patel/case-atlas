<script lang="ts">
	// The one set of chart-type icons is views/ViewIcon; this is its 16 px size for CutCard.
	import type { CutData } from '#lib/case-kit/types.ts';
	import ViewIcon from '#lib/components/views/ViewIcon.svelte';

	let { view, size = 16 }: { view: string; size?: number } = $props();
</script>

<ViewIcon view={view as CutData['view']} {size} />
