import type { Fmt } from './format.ts';
import type { Strength } from './information.ts';
import type { Tolerance } from './scoring.ts';

// ───────────────────────── Cut data (what the view components draw) ─────────────────────────

export interface Column {
	id: string;
	label: string;
	format: Fmt;
	/** Header group ("Sessions", "Conversion"); phones switch between groups. */
	group?: string;
	/** A rate column: value = num / den of these columns in the same row (checked). */
	rate?: { num: string; den: string };
	/** A share column: values across rows sum to 100% as displayed (largest remainder). */
	share?: boolean;
}
export interface Row {
	id: string;
	label: string;
	values: Record<string, number | null>;
}
export interface TableData {
	view: 'table';
	columns: Column[];
	rows: Row[];
	total?: Row;
}
export interface FunnelStep {
	id: string;
	label: string;
	before: number;
	after: number;
}
export interface FunnelData {
	view: 'funnel';
	/** One funnel per segment (the first is the all-segments total); a switcher picks one. */
	segments: { id: string; label: string; steps: FunnelStep[] }[];
}
export interface BarsData {
	view: 'bars';
	measure: string;
	format: Fmt;
	categories: { id: string; label: string; before: number; after: number; nBefore?: number; nAfter?: number }[];
}
export interface TilesData {
	view: 'tiles';
	tiles: { id: string; label: string; format: Fmt; before: number; after: number }[];
}
export interface TrendData {
	view: 'trend';
	format: Fmt;
	series: { id: string; label: string; points: { x: string; period: 'before' | 'after'; value: number }[] }[];
}
export type CutData = TableData | FunnelData | BarsData | TilesData | TrendData;

// ───────────────────────── What a case's model.ts produces ─────────────────────────

export interface Fact {
	value: number | string;
	format: Fmt;
}

export interface ModelCheck {
	name: string;
	ok: boolean;
	detail?: string;
}

/** Read access to cut figures *as displayed* (rounded), for "a solver could work this out" checks. */
export interface Displayed {
	cell(cut: string, row: string, column: string): number;
	bar(cut: string, category: string, period: 'before' | 'after'): number;
	step(cut: string, segment: string, step: string, period: 'before' | 'after'): number;
}

export interface NumericMethod {
	/** The intended working, from displayed figures. Must land inside the full tolerance. */
	fromDisplay: (d: Displayed) => number;
	/** Named wrong methods; each must land outside the half tolerance unless the case marks it acceptable. */
	wrong?: Record<string, (d: Displayed) => number>;
}

export interface ModelBuild {
	cuts: Record<string, CutData>;
	facts: Record<string, Fact>;
	signals: Record<string, boolean>;
	methods: Record<string, NumericMethod>;
	checks: ModelCheck[];
	/** The full cell table (Phase 2: the queryable table). Not shipped in v1 JSON. */
	cells?: Record<string, number | string>[];
	/** Lines the --check report prints after the standard sections. */
	report?: string[];
}

export interface CaseModel {
	build(seed: number): ModelBuild;
}

// ───────────────────────── case.yaml ─────────────────────────

export type CaseType = 'RCA' | 'EXP' | 'POL' | 'PRC' | 'MET' | 'SIZ';
export type Difficulty = 'easy' | 'medium' | 'hard';

export interface CaseSpec {
	id: string;
	slug: string;
	version: number;
	title: string;
	type: CaseType;
	industry: string;
	difficulty: Difficulty;
	minutes: number;
	skills: string[];
	seed: number;
	currency: string;
	company: { name: string; blurb: string };
	budget: number;
	/** What the two compared periods are called in this case. */
	periods?: { before: string; after: string };
	kpis: { id: string; label: string; before: string; after: string; change: string; goodWhen: 'up' | 'down' }[];
	definitions: { term: string; text: string }[];
	hypotheses: { id: string; text: string; truth: boolean; weight: 1 | 2 | 3 }[];
	cuts: CutSpec[];
	questions: QuestionSpec[];
	synthesis: { prompt: string; rubric: { id: string; text: string; weight: number }[] };
	allowNumerals?: string[];
}

export interface CutSpec {
	id: string;
	title: string;
	breaksDown: string;
	view: CutData['view'];
	caption: string;
	/** hypothesis id → [strength, ...signal names]. */
	evidence: Record<string, [Strength, ...string[]]>;
	takeaway: string;
}

interface QuestionBase {
	id: string;
	prompt: string;
	points?: number;
	exhibits?: string[];
	why: string;
}
export interface NumericQuestion extends QuestionBase {
	type: 'numeric';
	key: string; // fact name
	unit: string;
	tolerance: Tolerance;
	wrongMethods?: Record<string, { label: string; acceptable?: boolean }>;
}
export interface ChoiceQuestion extends QuestionBase {
	type: 'choice';
	options: { id: string; text: string; correct?: boolean; mistake?: string; explain?: string }[];
}
export interface RankingQuestion extends QuestionBase {
	type: 'ranking';
	quantity: string;
	direction: 'desc' | 'asc';
	items: { id: string; text: string; value: string }[]; // value = fact name
	tieGroup?: string[];
}
export type QuestionSpec = NumericQuestion | ChoiceQuestion | RankingQuestion;

export interface LoadedCase {
	dir: string;
	spec: CaseSpec;
	brief: string;
	answer: string;
	model: CaseModel;
}
