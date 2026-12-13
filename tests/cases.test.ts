// Every case builds clean on its seed and the three extra seeds, and the validator really
// catches the faults it claims to (each mutation below must produce a named failure).
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildCase, extraSeeds } from '../src/lib/case-kit/build.ts';
import { caseDirs, loadCase, loadTaxonomy } from '../src/lib/case-kit/load.ts';
import { validate } from '../src/lib/case-kit/validate.ts';
import type { ChoiceQuestion, LoadedCase, ModelBuild, NumericQuestion, PolicyExport, PolicyQuestion } from '../src/lib/case-kit/types.ts';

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
		expect(mutate((_, b) => (b.facts['decomp.mixBps'] = { value: (b.facts['decomp.mixBps'].value as number) - 20, format: 'bps' }))).toMatch(/outside the full tolerance/);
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

describe('the validator catches policy faults (case 0002 mutated)', () => {
	let lc: LoadedCase;
	let build: ModelBuild;
	beforeAll(async () => {
		lc = await loadCase(resolve('cases/0002-refund-claim-hold-rule'));
		build = lc.model.build(lc.spec.seed);
	});
	const mutate = (fn: (c: LoadedCase, p: PolicyExport, b: ModelBuild) => void) => {
		const c = structuredClone({ ...lc, model: undefined }) as unknown as LoadedCase;
		const b: ModelBuild = { ...structuredClone({ ...build, methods: undefined }), methods: build.methods } as ModelBuild;
		fn(c, b.policy!.q3, b);
		return validate(c, b, tax).failures.join('\n');
	};
	/** Sets an outcome's net, moving its first money component with it so the sum still holds. */
	const setNet = (p: PolicyExport, combo: number, stop: number, net: number) => {
		const o = p.outcomes[combo][stop];
		o.components.stopped.money += net - o.net;
		o.net = net;
	};
	const best = (p: PolicyExport) => {
		const all = p.outcomes.flatMap((row, combo) => row.map((o, stop) => ({ combo, stop, net: o.net })));
		return all.reduce((a, x) => (x.net > a.net ? x : a));
	};

	it('passes unmutated', () => {
		expect(mutate(() => {})).toBe('');
	});
	it('counts that do not add up to the population', () => {
		expect(mutate((_, p) => (p.outcomes[0][5].counts.tn += 1))).toMatch(/TP \+ FP \+ TN \+ FN = \d+, not the population/);
	});
	it('a flagged count that rises with the threshold', () => {
		expect(mutate((_, p) => (p.outcomes[2][10].counts = { ...p.outcomes[2][0].counts }))).toMatch(/flagged count rises with the threshold/);
	});
	it('a precision not computed from the counts', () => {
		expect(mutate((_, p) => (p.outcomes[1][3].precision += 0.01))).toMatch(/precision .* ≠ TP ÷ \(TP \+ FP\)/);
	});
	it('a recall not computed from the counts', () => {
		expect(mutate((_, p) => (p.outcomes[1][3].recall -= 0.01))).toMatch(/recall .* ≠ TP ÷ \(TP \+ FN\)/);
	});
	it('a net that is not the sum of the money components', () => {
		expect(mutate((_, p) => (p.outcomes[1][3].net += 1000))).toMatch(/≠ the sum of the money components/);
	});
	it('an optimum at the end of the slider', () => {
		expect(mutate((_, p) => setNet(p, 1, 0, best(p).net + 1e6))).toMatch(/optimum sits at the end of the slider/);
	});
	it('a full-credit band wider than a fifth of the slider', () => {
		expect(
			mutate((_, p) => {
				const b = best(p);
				for (let s = 0; s < p.stops.length; s++) if (s !== 0 && s !== p.stops.length - 1) setNet(p, b.combo, s, b.net - (s === b.stop ? 0 : 1));
			})
		).toMatch(/full-credit band covers \d+ of 31 stops/);
	});
	it('a current policy inside the full-credit band', () => {
		expect(mutate((_, p) => (p.current.stop = best(p).stop))).toMatch(/current policy .* is inside the full-credit band/);
	});
	it('a toggle that changes nothing', () => {
		expect(
			mutate((_, p) => {
				p.outcomes[1] = structuredClone(p.outcomes[0]);
				p.outcomes[3] = structuredClone(p.outcomes[2]);
			})
		).toMatch(/toggle fasttrack moves the best net by 0\.0%/);
	});
	it('a policy question with no why question after it', () => {
		expect(
			mutate((c) => {
				const [q1, q2, q3, q4] = c.spec.questions;
				c.spec.questions = [q1, q2, q4, q3];
			})
		).toMatch(/q3: a policy question must be followed by a numeric or choice question/);
	});
	it('a POL case with no policy question', () => {
		expect(mutate((c) => (c.spec.questions = c.spec.questions.filter((q) => q.type !== 'policy')))).toMatch(/a POL case needs a policy question/);
	});
	it('toggles in case.yaml that the model does not export', () => {
		expect(mutate((c) => (c.spec.questions.find((q) => q.type === 'policy') as PolicyQuestion).toggles!.pop())).toMatch(/toggles fasttrack, gate in the model, fasttrack in case\.yaml/);
	});
	it('a slider with more than 31 stops', () => {
		expect(
			mutate((_, p) => {
				p.stops = Array.from({ length: 32 }, (_, i) => i);
			})
		).toMatch(/the slider has 32 stops/);
	});
});
