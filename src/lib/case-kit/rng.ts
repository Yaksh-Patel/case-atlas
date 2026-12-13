// Seeded noise with common random numbers: the draw for a key depends only on (seed, key),
// never on which effects are switched on, so "world with vs without an effect" differ only by
// the effect. Draws are truncated at ±2.5 sd so flatness checks can be deterministic.

/** cyrb53: a fast, well-mixed 53-bit string hash. */
export function hash53(str: string, seed = 0): number {
	let h1 = 0xdeadbeef ^ seed;
	let h2 = 0x41c6ce57 ^ seed;
	for (let i = 0; i < str.length; i++) {
		const ch = str.charCodeAt(i);
		h1 = Math.imul(h1 ^ ch, 2654435761);
		h2 = Math.imul(h2 ^ ch, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** mulberry32 PRNG: returns a function producing uniforms in [0, 1). */
export function mulberry32(a: number): () => number {
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export const Z_CAP = 2.5;

/** A standard-normal draw for (seed, key), truncated to ±Z_CAP. */
export function z(seed: number, key: string): number {
	const rand = mulberry32(hash53(key, seed) % 4294967296);
	const u1 = Math.max(rand(), 1e-12);
	const u2 = rand();
	const v = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
	return Math.max(-Z_CAP, Math.min(Z_CAP, v));
}

/** A uniform draw in [lo, hi) for (seed, key). */
export function uniform(seed: number, key: string, lo: number, hi: number): number {
	const rand = mulberry32(hash53(key, seed ^ 0x9e3779b9) % 4294967296);
	return lo + (hi - lo) * rand();
}

/** Binomial-like count: n trials at rate p, with seeded sampling noise. */
export function draw(seed: number, key: string, n: number, p: number): number {
	if (n <= 0) return 0;
	const sd = Math.sqrt((p * (1 - p)) / n);
	const realised = Math.min(1, Math.max(0, p + z(seed, key) * sd));
	return Math.round(n * realised);
}
