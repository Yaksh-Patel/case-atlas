// Question credit (PRODUCT.md → Scoring).

export interface Tolerance {
	kind: 'abs' | 'rel' | 'factor';
	full: number;
	half: number;
}

/** Credit 1 / 0.5 / 0. A right magnitude with the wrong sign is 0. */
export function numericCredit(answer: number, key: number, tol: Tolerance): number {
	if (key !== 0 && answer !== 0 && Math.sign(answer) !== Math.sign(key)) return 0;
	const within = (t: number) => {
		switch (tol.kind) {
			case 'abs':
				return Math.abs(answer - key) <= t + 1e-9;
			case 'rel':
				return Math.abs(answer - key) <= t * Math.abs(key) + 1e-9;
			case 'factor':
				return answer > 0 && key > 0 && Math.max(answer / key, key / answer) <= t + 1e-9;
		}
	};
	if (within(tol.full)) return 1;
	if (within(tol.half)) return 0.5;
	return 0;
}

/**
 * Ranking credit = max(0, 1 − 2 × discordant / comparable pairs). Items in the same tie group
 * are not compared with each other.
 */
export function rankingCredit(answer: string[], key: string[], tieGroup: string[] = []): number {
	const pos = new Map(answer.map((id, i) => [id, i]));
	let comparable = 0;
	let discordant = 0;
	for (let i = 0; i < key.length; i++) {
		for (let j = i + 1; j < key.length; j++) {
			if (tieGroup.includes(key[i]) && tieGroup.includes(key[j])) continue;
			comparable++;
			if ((pos.get(key[i]) ?? 0) > (pos.get(key[j]) ?? 0)) discordant++;
		}
	}
	return comparable === 0 ? 1 : Math.max(0, 1 - (2 * discordant) / comparable);
}

/** Numeric input parsing: digits, one point, leading minus (ASCII or U+2212), commas, spaces. */
export function parseNumeric(input: string): number | null {
	const s = input.replace(/[\s,]/g, '').replace(/^−/, '-');
	if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
	return Number(s);
}
