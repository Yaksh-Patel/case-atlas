// Every case builds clean on its seed and the three extra seeds, and the validator really
// catches the faults it claims to (each mutation below must produce a named failure).
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildCase, extraSeeds } from '../src/lib/case-kit/build.ts';
import { caseDirs, loadCase, loadTaxonomy } from '../src/lib/case-kit/load.ts';
import { validate } from '../src/lib/case-kit/validate.ts';
import type { ChoiceQuestion, LoadedCase, ModelBuild, NumericQuestion } from '../src/lib/case-kit/types.ts';

const root = resolve('cases');
const tax = loadTaxonomy(root);

describe.each(caseDirs(root))('%s', (dir) => {
	let lc: LoadedCase;
	beforeAll(async () => {
		lc = await loadCase(dir);
	});
	it('passes every check on its seed and three others', () => {
		for (const s of [lc.spec.seed, ...extraSeeds(lc.spec.seed)]) expect(buildCase(lc, tax, s).validation.failures).toEqual([]);
	});
	it('rebuilds identically', () => {
		expect(JSON.stringify(buildCase(lc, tax, lc.spec.seed).json)).toBe(JSON.stringify(buildCase(lc, tax, lc.spec.seed).json));
	});
});

describe('the validator catches faults (case 0001 mutated)', () => {
	let lc: LoadedCase;
	let build: ModelBuild;
	beforeAll(async () => {
		lc = await loadCase(resolve('cases/0001-checkout-conversion-drop'));
		build = lc.model.build(lc.spec.seed);
	});
	const mutate = (fn: (c: LoadedCase, b: ModelBuild) => void) => {
		const c = structuredClone({ ...lc, model: undefined }) as unknown as LoadedCase;
		const b: ModelBuild = { ...structuredClone({ ...build, methods: undefined }), methods: build.methods } as ModelBuild;
		fn(c, b);
		return validate(c, b, tax).failures.join('\n');
	};

	it('a typed number in prose', () => {
		expect(mutate((c) => (c.brief += '\nConversion fell 54 bps.'))).toMatch(/numeral in brief\.md/);
	});
	it('an unknown placeholder', () => {
		expect(mutate((c) => (c.answer += ' {{no.such.fact}}'))).toMatch(/unresolved placeholder/);
	});
	it('an evidence claim whose signal is false', () => {
		expect(mutate((_, b) => (b.signals.supplyFlat = false))).toMatch(/signal supplyFlat .* is false/);
	});
	it('evidence with no signal', () => {
		expect(mutate((c) => (c.spec.cuts[4].evidence['android-pay'] = [1]))).toMatch(/names no signal/);
	});
	it('a single cut that resolves too much', () => {
		expect(mutate((c) => (c.spec.cuts[0].evidence['android-pay'] = [2, 'androidRateDown']))).toMatch(/alone reaches/);
	});
	it('a wrong method that earns credit', () => {
		expect(
			mutate((c) => {
				const q = c.spec.questions[0] as NumericQuestion;
				q.tolerance = { kind: 'abs', full: 3, half: 40 };
			})
		).toMatch(/wrong method rate-effect .* earns credit/);
	});
	it('a key the displayed figures cannot reach', () => {
		expect(mutate((_, b) => (b.facts['decomp.mixBps'] = { value: -60, format: 'bps' }))).toMatch(/outside the full tolerance/);
	});
	it('a give-away option length', () => {
		expect(
			mutate((c) => {
				const q = c.spec.questions[1] as ChoiceQuestion;
				q.options[0].text += ', which the gateway logs show clearly on the new build for big baskets';
			})
		).toMatch(/option lengths/);
	});
	it('ranking items too close to tell apart', () => {
		expect(mutate((_, b) => (b.facts['action.route'] = { value: (b.facts['action.hotfix'].value as number) * 0.95, format: 'int' }))).toMatch(/differ by less than 10%/);
	});
	it('rubric weights that do not sum to 10', () => {
		expect(mutate((c) => (c.spec.synthesis.rubric[0].weight = 4))).toMatch(/rubric weights sum/);
	});
	it('a broken table rate', () => {
		expect(
			mutate((_, b) => {
				const t = b.cuts.platform;
				if (t.view === 'table') t.rows[0].values.cvrA = 0.5;
			})
		).toMatch(/cvrA ≠ ordersA ÷ sessionsA/);
	});
	it('a failed model identity check', () => {
		expect(mutate((_, b) => b.checks.push({ name: 'demo', ok: false }))).toMatch(/model check failed: demo/);
	});
	it('a funnel step larger than the one before', () => {
		expect(
			mutate((_, b) => {
				const f = b.cuts.funnel;
				if (f.view === 'funnel') f.segments[0].steps[3].after = f.segments[0].steps[2].after + 1;
			})
		).toMatch(/exceeds the previous/);
	});
});
