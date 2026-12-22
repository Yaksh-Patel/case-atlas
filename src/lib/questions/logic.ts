// The Answer step's pure parts (PRODUCT.md → 3. Answer, Scoring → Checked answers): the three
// question shapes as the case JSON carries them, credit through case-kit's scoring, the verdict
// words, the number line's bands, and the once-per-attempt shuffle of options and ranking rows.
// Pure so it is unit-tested in node; the widgets and the attempt session call it.
import type { CaseJson } from '#lib/cases/data.ts';
import { display, type Fmt } from '#lib/case-kit/format.ts';
import { comboIndex } from '#lib/case-kit/policy.ts';
import { numericCredit, parseNumeric, POLICY_FULL, POLICY_ZERO, policyCredit, policyRegret, rankingCredit, type Tolerance } from '#lib/case-kit/scoring.ts';
import type { PolicySetting } from '#lib/progress/types.ts';

export type Question = CaseJson['questions'][number];
// The JSON's `type` field is typed as the whole union (build.ts spreads a shared base), so the
// shapes are told apart by the fields only they carry.
export type NumericQ = Extract<Question, { unit: unknown }>;
/** What the numeric widget needs: a case question, or a drill (drills/generate.ts). */
export type NumericSpec = Pick<NumericQ, 'unit' | 'key' | 'keyText' | 'tolerance'>;
export type ChoiceQ = Extract<Question, { options: unknown }>;
export type RankingQ = Extract<Question, { items: unknown }>;

export type PolicyQ = Extract<Question, { policy: unknown }>;
export type PolicyData = NonNullable<PolicyQ['policy']>;

export const isNumeric = (q: Question): q is NumericQ => q.type === 'numeric' && 'unit' in q;
export const isChoice = (q: Question): q is ChoiceQ => q.type === 'choice' && 'options' in q;
export const isRanking = (q: Question): q is RankingQ => q.type === 'ranking' && 'items' in q;
export const isPolicy = (q: Question): q is PolicyQ & { policy: PolicyData } => q.type === 'policy' && 'policy' in q && !!q.policy;

/**
 * The value a widget hands in at Lock in: a number, an option id, an order of item ids, or a
 * policy setting (a slider stop and the toggles).
 */
export type AnswerValue = number | string | string[] | PolicySetting;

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
	if (isPolicy(q)) {
		if (!isSetting(value, q.policy)) return null;
		return policyCredit(outcomeAt(q.policy, value).net, q.policy.best.net, q.policy.current.net);
	}
	return null;
}

// ───────────────────────── Policy (the simulator) ─────────────────────────

type Outcome = PolicyData['outcomes'][number][number];

/** Whether a value is a setting of this simulator (a stop on the slider; known toggles). */
export function isSetting(v: unknown, p: Pick<PolicyData, 'slider' | 'toggles'>): v is PolicySetting {
	if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
	const s = v as Partial<PolicySetting>;
	if (!Number.isInteger(s.slider) || s.slider! < 0 || s.slider! >= p.slider.stops.length) return false;
	if (!s.toggles || typeof s.toggles !== 'object') return false;
	return Object.entries(s.toggles).every(([k, x]) => typeof x === 'boolean' && p.toggles.some((t) => t.id === k));
}

/** The policy running today: where the simulator starts. */
export function currentSetting(p: Pick<PolicyData, 'toggles' | 'current'>): PolicySetting {
	return { slider: p.current.stop, toggles: Object.fromEntries(p.toggles.map((t, i) => [t.id, (p.current.combo & (1 << i)) !== 0])) };
}

/** A stored draft if it is a setting of this simulator, else today's policy. */
export function settingFrom(draft: unknown, p: PolicyData): PolicySetting {
	return isSetting(draft, p) ? { slider: draft.slider, toggles: { ...currentSetting(p).toggles, ...draft.toggles } } : currentSetting(p);
}

export function comboOf(p: Pick<PolicyData, 'toggles'>, s: PolicySetting): number {
	return comboIndex(
		p.toggles.map((t) => t.id),
		s.toggles
	);
}

export function outcomeAt(p: PolicyData, s: PolicySetting): Outcome {
	return p.outcomes[comboOf(p, s)][s.slider];
}

/** "Hold claims scoring 52 or more" (the slider's `valueText` with the stop's value). */
export function sliderText(p: Pick<PolicyData, 'slider'>, stop: number): string {
	return p.slider.valueText.replace('{value}', p.slider.stops[stop]?.text ?? '');
}

/** The line under the slider: the case's sentence with this setting's figures; **bold** parts are marked. */
export function readoutParts(p: PolicyData, s: PolicySetting): { text: string; strong: boolean }[] {
	const says = outcomeAt(p, s).says as Record<string, string>;
	const text = p.readout.replace(/\{(\w+)\}/g, (_, k: string) => says[k] ?? '');
	return text.split('**').map((t, i) => ({ text: t, strong: i % 2 === 1 })).filter((x) => x.text);
}

/** The whole setting in words: the slider, then each toggle that is on (or "no changes"). */
export function settingText(p: Pick<PolicyData, 'slider' | 'toggles'>, s: PolicySetting): string {
	const on = p.toggles.filter((t) => s.toggles[t.id]).map((t) => t.label.charAt(0).toLowerCase() + t.label.slice(1));
	return `${sliderText(p, s.slider)}; ${on.length ? on.join('; ') : 'no other changes'}`;
}

/** The optimum as a setting. */
export const bestSetting = (p: PolicyData): PolicySetting => ({ slider: p.best.stop, toggles: { ...p.best.toggles } });

/** Money as the case shows it ("$412K", "−$22.3K"). */
export const fmtMoney = (v: number, fmt: Fmt) => display(v, fmt);

/** A signed money change ("+$5.1K", "−$31K"; a change that rounds to nothing is "$0"). */
export function fmtMoneyChange(v: number, fmt: Fmt): string {
	const text = display(Math.abs(v), fmt);
	if (/^\$0(\.0+)?$/.test(text)) return '$0';
	return (v < 0 ? '−' : '+') + text;
}

/** A signed count change ("+1,718", "−40", "0"). */
export function fmtCountChange(v: number): string {
	const r = Math.round(v);
	if (r === 0) return '0';
	return (r < 0 ? '−' : '+') + Math.abs(r).toLocaleString('en-US');
}

/**
 * How close a setting came, in one line under the verdict: the share of the gain on offer (best
 * against today's rule) that it captured. The share is 1 − regret, the figure the credit comes
 * from, and is rounded down, so the line never contradicts the points (94.6 % reads 94 %, not the
 * 95 % that would have earned full credit).
 */
export function gainText(p: Pick<PolicyData, 'best' | 'current' | 'per' | 'moneyFormat'>, net: number): string {
	const best = p.best.net;
	const today = p.current.net;
	const credit = policyCredit(net, best, today);
	const share = 1 - policyRegret(net, best, today);
	const pct = (x: number) => `${Math.floor(x * 100 + 1e-6)}%`;
	const full = pct(1 - POLICY_FULL);
	const starts = pct(1 - POLICY_ZERO);
	if (credit >= 1) return share >= 1 - 1e-9 ? 'You found the best rule: all of the available gain.' : `You captured ${pct(share)} of the available gain.`;
	if (net < today) {
		const loss = fmtMoneyChange(today - net, p.moneyFormat);
		return `Your rule ${loss === '$0' ? 'does slightly worse than' : `loses ${loss.slice(1)} ${p.per} against`} today's rule. Credit starts above ${starts} of the available gain.`;
	}
	if (net === today) return `Your rule nets the same as today's, so it captured none of the available gain. Credit starts above ${starts}.`;
	const got = share < 0.01 ? 'less than 1%' : pct(share);
	if (credit > 0) return `You captured ${got === starts ? `just over ${starts}` : got} of the available gain. Full credit needs ${full}.`;
	return `You captured ${got} of the available gain. Credit starts above ${starts}, and full credit needs ${full}.`;
}

export type VerdictKind = 'pass' | 'partial' | 'fail';
export const VERDICT_WORD: Record<VerdictKind, string> = { pass: 'Correct', partial: 'Close', fail: 'Not quite' };
export const verdictKind = (credit: number): VerdictKind => (credit >= 1 ? 'pass' : credit > 0 ? 'partial' : 'fail');

/**
 * A numeric answer with the wrong sign (the key isn't zero). `nearMiss` when the size alone would
 * have earned credit: the feedback then says "right size, wrong sign" (CONTENT.md §4, Numeric).
 */
export function wrongSign(q: Pick<NumericSpec, 'key' | 'tolerance'>, value: number): { nearMiss: boolean } | null {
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

/** A figure with its unit: "−47 bps", "426 claims"; a percent sign sits on the number ("33.2%"). */
export function withUnit(text: string, unit: string): string {
	if (text.trim().endsWith(unit)) return text;
	return unit === '%' ? `${text}%` : `${text} ${unit}`;
}

/** The key as text, with the unit unless the key's own text already carries it ("−47 bps"). */
export function keyWithUnit(q: Pick<NumericSpec, 'unit' | 'key' | 'keyText'>): string {
	return withUnit(q.keyText ?? String(q.key), q.unit);
}

/** A typed number as the site writes numbers: thousands commas, a real minus sign. */
export function fmtNumber(x: number): string {
	const abs = Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: 6 });
	return x < 0 ? `−${abs}` : abs;
}
