// A case's score out of 100 (PRODUCT.md → Scoring). Parts stay unrounded; the total is rounded
// half-up once. Pure: the workspace (chunk 6) and the progress pages (chunk 8) both use it.
import type { CaseJson } from '#lib/cases/data.ts';
import { investigationScore, type EvidenceMatrix } from '#lib/case-kit/information.ts';
import type { Attempt, Score } from '#lib/progress/types.ts';

export const SHARES = {
	withCuts: { investigation: 20, answers: 50, synthesis: 30 },
	noCuts: { investigation: 0, answers: 65, synthesis: 35 }
} as const;

export type Tier = 'Sharp' | 'Solid' | 'Another pass';
export function tier(total: number): Tier {
	return total >= 85 ? 'Sharp' : total >= 65 ? 'Solid' : 'Another pass';
}

/** The case fields scoring reads (a CaseJson satisfies it). */
export type Scorable = Pick<CaseJson, 'cuts' | 'hypotheses' | 'bestInformation' | 'questions' | 'synthesis'>;

export function evidenceMatrix(c: Pick<CaseJson, 'cuts' | 'hypotheses'>): EvidenceMatrix {
	return {
		hypotheses: c.hypotheses.map((h) => ({ id: h.id, weight: h.weight })),
		cuts: c.cuts.map((cut) => ({ id: cut.id, evidence: cut.evidence as EvidenceMatrix['cuts'][number]['evidence'] }))
	};
}

export interface Parts {
	/** null for a case with no cuts. */
	investigation: number | null;
	answers: number;
	synthesis: number;
	/** The most the synthesis part can still add (unmarked rubric items), for "up to 30 more". */
	synthesisOpen: number;
	total: number;
	shares: { investigation: number; answers: number; synthesis: number };
}

const roundHalfUp = (x: number) => Math.floor(x + 0.5 + 1e-9);

export function scoreParts(c: Scorable, a: Pick<Attempt, 'cuts' | 'answers' | 'rubric'>): Parts {
	const hasCuts = c.cuts.length > 0;
	const shares = hasCuts ? SHARES.withCuts : SHARES.noCuts;

	const investigation = hasCuts ? investigationScore(evidenceMatrix(c), c.bestInformation, a.cuts) : null;

	const totalPoints = c.questions.reduce((s, q) => s + q.points, 0);
	const earned = c.questions.reduce((s, q) => s + (a.answers[q.id]?.credit ?? 0) * q.points, 0);
	const answers = totalPoints ? (shares.answers * earned) / totalPoints : 0;

	const items = c.synthesis.rubric;
	const weights = items.reduce((s, r) => s + r.weight, 0);
	const marked = items.reduce((s, r) => s + (a.rubric[r.id] ?? 0) * r.weight, 0);
	const unmarked = items.reduce((s, r) => s + (a.rubric[r.id] === undefined ? r.weight : 0), 0);
	const synthesis = weights ? (shares.synthesis * marked) / weights : 0;
	const synthesisOpen = weights ? (shares.synthesis * unmarked) / weights : 0;

	const total = roundHalfUp((investigation ?? 0) + answers + synthesis);
	return { investigation, answers, synthesis, synthesisOpen, total, shares };
}

export function toScore(p: Parts, at: string): Score {
	return { total: p.total, investigation: p.investigation, answers: p.answers, synthesis: p.synthesis, at };
}

/** Every rubric item is marked: the attempt is complete. */
export function rubricComplete(c: Pick<CaseJson, 'synthesis'>, a: Pick<Attempt, 'rubric'>): boolean {
	return c.synthesis.rubric.every((r) => a.rubric[r.id] !== undefined);
}
