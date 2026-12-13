// The Answer step's pure parts (PRODUCT.md → 3. Answer, Scoring → Checked answers): the three
// question shapes as the case JSON carries them, credit through case-kit's scoring, the verdict
// words, the number line's bands, and the once-per-attempt shuffle of options and ranking rows.
// Pure so it is unit-tested in node; the widgets and the attempt session call it.
import type { CaseJson } from '#lib/cases/data.ts';
import { numericCredit, parseNumeric, rankingCredit, type Tolerance } from '#lib/case-kit/scoring.ts';

export type Question = CaseJson['questions'][number];
// The JSON's `type` field is typed as the whole union (build.ts spreads a shared base), so the
// shapes are told apart by the fields only they carry.
export type NumericQ = Extract<Question, { unit: unknown }>;
export type ChoiceQ = Extract<Question, { options: unknown }>;
export type RankingQ = Extract<Question, { items: unknown }>;

export const isNumeric = (q: Question): q is NumericQ => q.type === 'numeric' && 'unit' in q;
export const isChoice = (q: Question): q is ChoiceQ => q.type === 'choice' && 'options' in q;
export const isRanking = (q: Question): q is RankingQ => q.type === 'ranking' && 'items' in q;

/** The value a widget hands in at Lock in: a number, an option id, or an order of item ids. */
export type AnswerValue = number | string | string[];

/** Credit 0…1 for a value, or null when the value isn't an answer to this question. */
export function questionCredit(q: Question, value: AnswerValue): number | null {
	if (isNumeric(q)) {
		if (typeof value !== 'number' || !Number.isFinite(value)) return null;
		return numericCredit(value, q.key as number, q.tolerance as Tolerance);
	}
	if (isChoice(q)) {
		const o = q.options.find((x) => x.id === value);
		return o ? (o.correct ? 1 : 0) : null;
	}
	if (isRanking(q)) {
		if (!Array.isArray(value)) return null;
		const ids = q.items.map((i) => i.id);
		if (value.length !== ids.length || !ids.every((id) => value.includes(id))) return null;
		return rankingCredit(value, q.order, q.tieGroup);
	}
	return null;
}

export type VerdictKind = 'pass' | 'partial' | 'fail';
export const VERDICT_WORD: Record<VerdictKind, string> = { pass: 'Correct', partial: 'Close', fail: 'Not quite' };
export const verdictKind = (credit: number): VerdictKind => (credit >= 1 ? 'pass' : credit > 0 ? 'partial' : 'fail');

/**
 * A numeric answer with the wrong sign (the key isn't zero). `nearMiss` when the size alone would
 * have earned credit: the feedback then says "right size, wrong sign" (CONTENT.md §4, Numeric).
 */
export function wrongSign(q: NumericQ, value: number): { nearMiss: boolean } | null {
	const key = q.key as number;
	if (key === 0 || value === 0 || Math.sign(value) === Math.sign(key)) return null;
	return { nearMiss: numericCredit(-value, key, q.tolerance as Tolerance) > 0 };
}

/** The interval a tolerance accepts around the key, [lo, hi]. */
export function band(key: number, t: number, kind: Tolerance['kind']): [number, number] {
	if (kind === 'abs') return [key - t, key + t];
	if (kind === 'rel') {
		const d = t * Math.abs(key);
		return [key - d, key + d];
	}
	return key > 0 ? [key / t, key * t] : [key * t, key / t];
}

/**
 * The number line's domain: the half band with room either side, stretched to take in the
 * answer, so a wild answer still shows (at the edge) rather than off the line.
 */
export function lineDomain(key: number, tol: Tolerance, answer: number): [number, number] {
	const [hlo, hhi] = band(key, tol.half, tol.kind);
	const pad = Math.max(hhi - hlo, Math.abs(key) * 0.02, 1e-9);
	let lo = Math.min(hlo - pad, answer);
	let hi = Math.max(hhi + pad, answer);
	const extra = (hi - lo) * 0.06;
	if (answer <= hlo - pad) lo -= extra;
	if (answer >= hhi + pad) hi += extra;
	return [lo, hi];
}

/** Parses the numeric widget's draft text; the ± toggle writes a leading minus into it. */
export const parseDraft = (text: string): number | null => parseNumeric(text.trim());

/** Flips the sign of a draft's text (the ± toggle; phone keypads often lack a minus). */
export function toggleSign(text: string): string {
	const t = text.trimStart();
	return /^[-−]/.test(t) ? t.slice(1) : `−${t}`;
}

/**
 * How far each item must move to reach its place in the key: positive = up. Items of the tie
 * group are in place anywhere inside the group's span.
 */
export function movement(answer: string[], key: string[], tieGroup: string[] = []): Record<string, number> {
	const out: Record<string, number> = {};
	const tiePos = key.map((id, i) => (tieGroup.includes(id) ? i : -1)).filter((i) => i >= 0);
	answer.forEach((id, at) => {
		const want = key.indexOf(id);
		if (tieGroup.includes(id) && at >= Math.min(...tiePos) && at <= Math.max(...tiePos)) out[id] = 0;
		else out[id] = at - want;
	});
	return out;
}

// ───────────────────────── The once-per-attempt shuffle ─────────────────────────

/** FNV-1a: a stable 32-bit seed from text (the attempt's start time and the question id). */
function hash(text: string): number {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return h >>> 0;
}

/** mulberry32: small, fast, good enough to order four options. */
function rng(seed: number) {
	let s = seed;
	return () => {
		s = (s + 0x6d2b79f5) | 0;
		let t = Math.imul(s ^ (s >>> 15), 1 | s);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * A stable shuffle of `ids` for one seed. `avoid` is an order it must not return (a ranking
 * never starts in the key's order, or Lock in straight away would score full marks): a shuffle
 * that lands on it is rotated by one.
 */
export function shuffleIds(ids: readonly string[], seed: string, avoid?: readonly string[]): string[] {
	const out = [...ids];
	const next = rng(hash(seed));
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(next() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	const same = (a: readonly string[]) => a.length === out.length && a.every((x, i) => x === out[i]);
	if (avoid && out.length > 1 && same(avoid)) out.push(out.shift()!);
	return out;
}

/** What gets shuffled per question: choice options and ranking rows (numeric has nothing). */
export interface Orderable {
	id: string;
	ids: string[];
	/** The order a shuffle must not land on (ranking: the key). */
	avoid?: string[];
}

export function orderables(questions: readonly Question[]): Orderable[] {
	const out: Orderable[] = [];
	for (const q of questions) {
		if (isChoice(q)) out.push({ id: q.id, ids: q.options.map((o) => o.id) });
		else if (isRanking(q)) out.push({ id: q.id, ids: q.items.map((i) => i.id), avoid: q.order });
	}
	return out;
}

/** Whether a stored order is still a permutation of the question's ids (a case edit may change them). */
export function validOrder(order: unknown, ids: readonly string[]): order is string[] {
	return (
		Array.isArray(order) &&
		order.length === ids.length &&
		new Set(order).size === ids.length &&
		order.every((x) => typeof x === 'string' && ids.includes(x))
	);
}

// ───────────────────────── Display helpers ─────────────────────────

/** Score points: a whole number when whole, else one decimal ("12.5"). */
export function fmtPoints(x: number): string {
	const r = Math.round(x * 10) / 10;
	return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** The key as text, with the unit unless the key's own text already carries it ("−47 bps"). */
export function keyWithUnit(q: NumericQ): string {
	const text = q.keyText ?? String(q.key);
	return text.trim().endsWith(q.unit) ? text : `${text} ${q.unit}`;
}

/** A typed number as the site writes numbers: thousands commas, a real minus sign. */
export function fmtNumber(x: number): string {
	const abs = Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: 6 });
	return x < 0 ? `−${abs}` : abs;
}
