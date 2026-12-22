// Stored shapes (PRODUCT.md → What is saved). Every key starts `case-atlas:v1:`; the github.io
// origin is shared with the other sites. Chunk 3 wrote the shapes; the stores that read and write
// them arrive with the chunks that need them (attempt: 5–6, progress/history/activity: 8).
import { STORAGE_PREFIX } from '#lib/prefs.ts';

export const KEYS = {
	progress: `${STORAGE_PREFIX}progress`,
	attempt: (slug: string) => `${STORAGE_PREFIX}attempt:${slug}`,
	history: (slug: string) => `${STORAGE_PREFIX}history:${slug}`,
	notes: (slug: string) => `${STORAGE_PREFIX}notes:${slug}`,
	activity: `${STORAGE_PREFIX}activity`,
	drills: `${STORAGE_PREFIX}drills`,
	backup: (time: string) => `${STORAGE_PREFIX}progress:backup:${time}`
} as const;

export type Step = 'brief' | 'investigate' | 'answer' | 'review';
export const STEPS: Step[] = ['brief', 'investigate', 'answer', 'review'];

export interface Score {
	total: number;
	investigation: number | null;
	answers: number;
	synthesis: number;
	at: string;
}

export interface CaseProgress {
	status: 'in-progress' | 'completed';
	/** Version of the case the scores belong to. */
	caseVersion: number;
	first?: Score;
	best?: Score;
	latest?: Score;
	completions: number;
	startedAt: string;
	lastActiveAt: string;
}

export interface ProgressFile {
	version: 1;
	cases: Record<string, CaseProgress>;
}

export type PolicySetting = { slider: number; toggles: Record<string, boolean> };

export interface LockedAnswer {
	value: number | string | string[] | PolicySetting;
	credit: number;
	at: string;
}

export interface Attempt {
	version: 1;
	caseVersion: number;
	startedAt: string;
	updatedAt: string;
	step: Step;
	/** Opened cut ids, in order. */
	cuts: string[];
	committedAt?: string;
	/** By question id. */
	answers: Record<string, LockedAnswer>;
	/** Unlocked input, by question id. */
	drafts: Record<string, unknown>;
	/** Shuffled choice / ranking order, fixed per attempt. */
	optionOrder: Record<string, string[]>;
	/** Synthesis text, max 2,000 chars. */
	summary?: string;
	/** Score shown. */
	revealedAt?: string;
	/** By rubric item id. */
	rubric: Record<string, 0 | 0.5 | 1>;
}

export type CompletedAttempt = Attempt & { completedAt: string; score: Score };

/** A case's status as the list and home show it. */
export type CaseStatus =
	| { kind: 'not-started' }
	| { kind: 'in-progress'; step: Step; cutsUsed: number; budget: number }
	| { kind: 'completed'; best: Score };
