import { describe, expect, it } from 'vitest';
import { policyCredit } from '#lib/case-kit/scoring.ts';
import { gainText, verdictKind, type PolicyData } from './logic.ts';

const p = { best: { net: 1_000_000 }, current: { net: 0 }, per: 'a month', moneyFormat: 'usdc' } as unknown as PolicyData;
const at = (net: number) => gainText(p, net);

describe('gainText', () => {
	it('is short and positive at full credit', () => {
		expect(at(1_000_000)).toBe('You found the best rule: all of the available gain.');
		expect(at(950_000)).toBe('You captured 95% of the available gain.');
		// Not the best, so never 100%.
		expect(at(999_900)).toBe('You captured 99% of the available gain.');
	});
	it('rounds down, so it never contradicts the verdict', () => {
		expect(at(946_000)).toBe('You captured 94% of the available gain. Full credit needs 95%.');
		expect(at(949_999)).toContain('94%');
		expect(at(504_000)).toBe('You captured just over 50% of the available gain. Full credit needs 95%.');
		expect(at(500_000)).toBe('You captured 50% of the available gain. Credit starts above 50%, and full credit needs 95%.');
		expect(at(499_000)).toContain('captured 49%');
		expect(at(3_000)).toContain('less than 1%');
	});
	it("says when nothing was gained, or money lost, against today's rule", () => {
		expect(at(0)).toBe("Your rule nets the same as today's, so it captured none of the available gain. Credit starts above 50%.");
		expect(at(-92_400)).toMatch(/^Your rule loses \$92\.4K a month against today's rule\. Credit starts above 50%/);
		expect(at(-0.01)).toContain("slightly worse than today's rule");
		for (const net of [-0.01, -92_400, -9e6]) expect(at(net)).not.toMatch(/[-−]\d+%/);
	});
	it('agrees with the credit at every share', () => {
		for (let net = 1000; net <= 1_000_000; net += 1000) {
			const kind = verdictKind(policyCredit(net, 1_000_000, 0));
			const text = at(net);
			const shown = Number(text.match(/captured (?:just over )?(\d+)%/)?.[1] ?? (text.startsWith('You found') ? 100 : 0));
			expect(shown >= 95, text).toBe(kind === 'pass');
			expect(text.includes('Credit starts'), text).toBe(kind === 'fail');
		}
	});
});
