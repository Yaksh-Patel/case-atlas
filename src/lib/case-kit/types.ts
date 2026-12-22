import type { Fmt } from './format.ts';
import type { Strength } from './information.ts';
import type { Tolerance } from './scoring.ts';
import type { Adjusted, GroupMeans, Interaction, PairedArm } from './design.ts';
import type { ArmComparison, ArmStats } from './stats.ts';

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
	/** POL / PRC: the simulator's outcome table, by policy question id. */
	policy?: Record<string, PolicyExport>;
	/** EXP: each experiment the case reads, by id. An EXP case exports at least one of the next three. */
	experiments?: Record<string, ExperimentExport>;
	/** EXP: test plans the case compares (sample size and length), by id. */
	plans?: Record<string, PlanExport>;
	/** EXP without random assignment: difference-in-differences readings, by id. */
	did?: Record<string, DidExport>;
	/** MET: the metric tree, the candidate metrics and the scenarios that break the bad ones. */
	metrics?: MetricExport;
	/** SIZ: the estimate's routes (top-down and bottom-up) and its sanity bounds. */
	sizing?: SizingExport;
}

// ───────────────────────── Experiments (EXP): CONTENT.md §6 ─────────────────────────

/** Names of facts that must equal a computed result (so prose quotes the computed value). */
export type ExperimentFactLinks = Partial<Record<'control' | 'treatment' | 'diff' | 'lift' | 'ciLow' | 'ciHigh' | 'p', string>>;

export interface ExperimentMetric {
	id: string;
	label: string;
	kind: 'proportion' | 'mean';
	/** Counted once per randomised unit, so each arm's n equals the arm's enrolled units. Default true. */
	perUnit?: boolean;
	control: ArmStats;
	treatment: ArmStats;
	/** The model's result, from the shared stats module (`compareArms`); the validator recomputes it. */
	result: ArmComparison;
	/** Segments that partition the units: their counts sum to the arm totals. */
	segments?: { id: string; label: string; control: ArmStats; treatment: ArmStats }[];
	/** A daily (or weekly) series: its counts sum to the arm totals. */
	daily?: { x: string; control: ArmStats; treatment: ArmStats }[];
	facts?: ExperimentFactLinks;
}

export interface ExperimentExport {
	/** What was randomised ("listing", "rider", "city × hour block"). */
	unit: string;
	/** Significance level for the intervals and the `significant` flag. Default 0.05. */
	alpha?: number;
	arms: { control: { units: number; expectedShare: number }; treatment: { units: number; expectedShare: number } };
	/** Units enrolled = control + treatment units. */
	enrolled: number;
	/** The sample-ratio test (`srmTest`), recomputed by the validator. */
	srm: { chi2: number; p: number; fact?: string };
	metrics: ExperimentMetric[];
	/** Repeated looks at the running result, and the false-positive rate that comes with them. */
	looks?: LooksExport[];
	/** "Does the effect differ in this segment?": tests on a metric's `segments`. */
	interactions?: InteractionExport[];
	/** A mean metric re-read after adjusting each unit by its own pre-period value. */
	adjusted?: AdjustedExport[];
}

export interface LooksExport {
	id: string;
	/** Share of the planned sample at each look, ascending, ending at 1 or less. */
	fractions: number[];
	/** The |z| that would stop the test at each look. */
	bounds: number[];
	/** Chance of a false win at any look (`crossingProbability`). */
	falsePositive: number;
	fact?: string;
}

export interface InteractionExport {
	metric: string;
	segment: string;
	/** Segment effect − effect in all the other segments pooled (`interactionTest`). */
	result: Interaction;
	/** How many segments were looked at, and the Bonferroni-corrected p. */
	comparisons: number;
	pCorrected: number;
	facts?: { diff?: string; p?: string; pCorrected?: string };
}

export interface AdjustedExport {
	/** The `mean` metric re-read; its arms must be these arms' y. */
	metric: string;
	control: PairedArm;
	treatment: PairedArm;
	result: Adjusted;
	facts?: { removed?: string; diff?: string; ciLow?: string; ciHigh?: string; p?: string };
}

export interface PlanExport {
	kind: 'proportion' | 'mean';
	/** Control rate or mean. */
	baseline: number;
	/** Per-unit standard deviation (mean metrics only; a rate's comes from the rate). */
	sd?: number;
	/** Smallest effect worth detecting, absolute. */
	mde: number;
	alpha: number;
	power: number;
	treatmentShare: number;
	/** Eligible units entering the test a day. */
	unitsPerDay: number;
	/** `sampleSize(…).total`, and the whole days it takes. */
	total: number;
	days: number;
	facts?: { total?: string; days?: string };
}

export interface DidExport {
	/** Period means; when `series` is given they must be its averages. */
	treated: GroupMeans;
	comparison: GroupMeans;
	effect: number;
	/** Per period, both groups; the first `pre` points come before the change. */
	series: { pre: number; treated: number[]; comparison: number[] };
	/** The claim the case makes about the pre-period; recomputed by `preTrend`. */
	parallel: boolean;
	facts?: { effect?: string };
}

// ───────────────────────── Metric design (MET): CONTENT.md §6 ─────────────────────────

export interface MetricNode {
	id: string;
	label: string;
	format: Fmt;
	/** The node's value in each period or scenario ("before", "after"); a parent must hold in every key. */
	values: Record<string, number>;
	/** How a parent is computed from its children, in order: sum, product, ratio (c0 ÷ c1) or difference (c0 − c1). */
	combine?: 'sum' | 'product' | 'ratio' | 'difference';
	children?: string[];
}

export interface MetricCandidate {
	id: string;
	label: string;
	/** `bad`: improves under some computed scenario while the goal gets worse (needs a scenario). */
	role: 'north-star' | 'input' | 'guardrail' | 'bad';
	goodWhen: 'up' | 'down';
}

export interface MetricScenario {
	id: string;
	label: string;
	/** The candidate metric that moves the "good" way… */
	candidate: string;
	candidateBefore: number;
	candidateAfter: number;
	/** …while this goal (a tree node) moves the bad way. */
	goal: string;
	goalBefore: number;
	goalAfter: number;
}

export interface MetricExport {
	/** The north-star node of the tree. */
	goal: string;
	goalGoodWhen: 'up' | 'down';
	tree: MetricNode[];
	candidates: MetricCandidate[];
	scenarios: MetricScenario[];
}

// ───────────────────────── Sizing (SIZ): CONTENT.md §6 ─────────────────────────

export interface SizingFactor {
	id: string;
	label: string;
	value: number;
	format: Fmt;
	/** A fact that must hold the same value (so the brief or a cut quotes the factor used). */
	fact?: string;
}

export interface SizingRoute {
	id: string;
	label: string;
	kind: 'top-down' | 'bottom-up';
	/** value = Σ over terms of Π over the term's factors (one term = a plain product). */
	terms: SizingFactor[][];
	value: number;
	fact?: string;
}

export interface SizingExport {
	/** The fact holding the estimate a numeric question asks for. */
	answer: string;
	routes: SizingRoute[];
	/** Largest allowed ratio between any two routes. Default 1.5. */
	maxDisagreement?: number;
	/** Sanity bounds quoted in the answer: each must contain the estimate. */
	bounds: { id: string; label: string; lo: number; hi: number }[];
}

// ───────────────────────── Policy (POL / PRC): the simulator's table ─────────────────────────

/** Confusion counts at one setting. Flagged = tp + fp; tp + fp + tn + fn = the population. */
export interface PolicyCounts {
	tp: number;
	fp: number;
	tn: number;
	fn: number;
}

/** Price, volume and money at one PRC setting. Units are whatever is sold (orders, seats, months). */
export interface PolicyTrade {
	/** What the seller earns per unit before cost (price, or a fee per order). */
	price: number;
	unitCost: number;
	volume: number;
	/** Costs that don't move with volume. */
	fixed: number;
	/** Of the volume: units that would have been bought anyway, here or as another product. */
	displaced: number;
	/** Of the volume: units that exist only because of this setting (volume = displaced + extra). */
	extra: number;
	/** Money outside the trade itself: supplier funding, later purchases, sales lost elsewhere. */
	other: number;
}

export interface PolicyOutcome {
	/** POL. A PRC outcome has zeros here: build it with `pricingOutcome` (policy.ts). */
	counts: PolicyCounts;
	/** tp / (tp + fp); 0 when nothing is flagged. */
	precision: number;
	/** tp / (tp + fn); 0 when there is nothing to catch. */
	recall: number;
	/** PRC: the trade behind this setting (required there, absent in POL). */
	trade?: PolicyTrade;
	/** By component id: a count in the component's unit, and money (+ a gain, − a cost). */
	components: Record<string, { units: number; money: number }>;
	/** The objective: the sum of the components' money. */
	net: number;
}

export interface PolicyExport {
	/** Slider stops, ascending. Anything scoring at or above a stop's value is flagged. */
	stops: number[];
	stopFormat: Fmt;
	moneyFormat: Fmt;
	/** Toggle ids. A combination's index is a bitmask: bit i set = toggles[i] on. */
	toggles: string[];
	/** outcomes[combination][stop]: every outcome at every setting, so the browser only looks up. */
	outcomes: PolicyOutcome[][];
	/** Everyone the rule is applied to (POL); 0 in PRC. */
	population: number;
	/** The policy running today: a stop index and each toggle's state. */
	current: { stop: number; toggles: Record<string, boolean> };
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
export interface PolicyQuestion extends QuestionBase {
	type: 'policy';
	/** `valueText` is read out with the value: "Hold claims scoring {value} or more". */
	slider: { label: string; unit: string; valueText: string };
	/**
	 * The line under the slider. Tokens: {flagged} {population} {precision} {recall} (POL), {volume}
	 * {price} {extra} {displaced} (PRC); **bold** marks a figure.
	 */
	readout: string;
	/** Names of the bar's two rows. Default Saved / Spent. */
	rows?: { gain: string; cost: string };
	/** The period the net covers, after "Net". Default "a month". */
	per?: string;
	toggles?: { id: string; label: string; help?: string; scored?: boolean }[];
	/** The outcome tiles, in order (3–5): each shows units and money. */
	components: { id: string; label: string; unit: string }[];
	/**
	 * A scored toggle (all are, unless `scored: false`) must move the best reachable net by at
	 * least this share of (best − current), or move the optimum stop. Default 0.1.
	 */
	toggleEffect?: number;
}
export type QuestionSpec = NumericQuestion | ChoiceQuestion | RankingQuestion | PolicyQuestion;

export interface LoadedCase {
	dir: string;
	spec: CaseSpec;
	brief: string;
	answer: string;
	model: CaseModel;
}
