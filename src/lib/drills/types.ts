// The shape of a quick-maths drill (CONTENT.md §10): one short question with a typed number,
// generated from a seed. Every figure in it is computed; `given` lists the ones the reader sees,
// as shown, so the tests can work the answer out again from the page's own figures.
import type { Tolerance } from '#lib/case-kit/scoring.ts';

export const DRILL_KINDS = ['break-even', 'attach', 'fee', 'average', 'share', 'mix', 'expected'] as const;
export type DrillKind = (typeof DRILL_KINDS)[number];

export interface DrillTable {
	/** What the table shows, for screen readers. */
	caption: string;
	head: string[];
	rows: string[][];
}

export interface DrillStep {
	/** What this line works out. */
	text: string;
	/** The sum, with this question's numbers. */
	calc: string;
}

export interface WrongMethod {
	id: string;
	/** The number this method gives. */
	value: number;
	/** What to say when someone types it. */
	message: string;
}

export interface DrillDraft {
	/** The situation, in a sentence or three. */
	setup: string;
	table?: DrillTable;
	/** The question, with its sign convention and rounding. */
	ask: string;
	/** Printed beside the field: "%", "pp", "buckets"; "$" goes in front of it (see `isMoney`). */
	unit: string;
	answer: number;
	/** The answer as the site writes it: with its "$" for money, otherwise without the unit. */
	answerText: string;
	tolerance: Tolerance;
	steps: DrillStep[];
	/** The lesson, in one or two sentences without figures. */
	rule: string;
	wrong: WrongMethod[];
	/** Every figure the question shows, by name, exactly as displayed. */
	given: Record<string, string>;
}

export interface Drill extends DrillDraft {
	kind: DrillKind;
	scenario: string;
	seed: number;
}
