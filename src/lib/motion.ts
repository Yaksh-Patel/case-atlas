// Svelte transitions run in JS, so base.css's reduced-motion rule doesn't reach them. Pass every
// transition duration through ms().

const query =
	typeof window !== 'undefined' && typeof window.matchMedia === 'function'
		? window.matchMedia('(prefers-reduced-motion: reduce)')
		: undefined;

export function reducedMotion(): boolean {
	return query?.matches ?? false;
}

/** The duration, or 0 under prefers-reduced-motion. */
export function ms(duration: number): number {
	return reducedMotion() ? 0 : duration;
}
