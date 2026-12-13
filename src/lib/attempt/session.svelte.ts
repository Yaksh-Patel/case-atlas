// The workspace's live attempt: reactive state over store.ts. Choices that can't be taken back
// (start, an opened cut, commit, a locked answer, the reveal, a rubric mark) are written at once;
// drafts and the summary are debounced and flushed when the page is hidden. If storage fails, the
// case keeps working in memory and `unsaved` turns on the banner (PRODUCT.md → First visit and
// empty states).
//
// After the last rubric mark the attempt is completed (progress/complete.ts): the attempt key
// goes and `completed` holds the stored record, whose rubric stays editable until the page is
// left. Opening a case with no attempt but a history shows its latest completion read-only.
import { KEYS, type Attempt, type CaseProgress, type CompletedAttempt } from '#lib/progress/types.ts';
import { completeAttempt, readCaseProgress, readHistory, reviseCompleted, toCompleted } from '#lib/progress/complete.ts';
import { rubricComplete, scoreParts, toScore, type Scorable } from '#lib/scoring/score.ts';
import { shuffleIds } from '#lib/questions/logic.ts';
import {
	anyProgress,
	canWrite,
	clearCase,
	commitAttempt,
	loadAttempt,
	lockAnswer,
	markActive,
	markRubric,
	newAttempt,
	openCut,
	revealScore,
	saveAttempt,
	setDraft,
	setSummary,
	tokensLeft,
	withOrders,
	type KV,
	type LockedValue,
	type Mark,
	type OrderSpec
} from './store.ts';

export interface CaseRef {
	slug: string;
	version: number;
	budget: number;
	cutIds: string[];
	/** Question ids in case order (Answer, chunk 6). */
	questionIds?: string[];
	/** Choice options and ranking rows to shuffle once per attempt. */
	orders?: OrderSpec[];
	/** What the score is computed from (completion). */
	scoring?: Scorable;
}

/** `localStorage`, or null where touching it throws (storage disabled, sandboxed frames). */
export function browserStorage(): KV | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

export const NOTICE_UPDATED = 'This case was updated; your attempt restarted.';

const DRAFT_DELAY = 400;

export class AttemptSession {
	attempt = $state<Attempt | null>(null);
	/** Storage refused a read or write: progress lives in this tab only. */
	unsaved = $state(false);
	/** A one-off message (the case changed under a saved attempt). */
	notice = $state<string | null>(null);
	/** Nothing had been started on this device before this page opened. */
	firstEver = $state(false);
	loaded = $state(false);
	/** The completed attempt on show: the latest from history, or the one just finished here. */
	completed = $state<CompletedAttempt | null>(null);
	/** `completed` came from history (opened later): its Review is read-only. */
	readOnly = $state(false);
	/** The case's progress entry (first / best / latest), for "First attempt 62 · Best 81". */
	progress = $state<CaseProgress | null>(null);
	/** Set by the completion that earns confetti: the case's first, scoring 85 or more. */
	celebrate = $state(false);

	#kv: KV | null = null;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#case: CaseRef;
	#now: () => string;

	constructor(c: CaseRef, now: () => string = () => new Date().toISOString()) {
		this.#case = c;
		this.#now = now;
	}

	get left() {
		return tokensLeft(this.attempt, this.#case.budget);
	}

	/** What the workspace shows: the attempt in progress, else the completed one. */
	get record(): Attempt | null {
		return this.attempt ?? this.completed;
	}

	/** Reads the saved attempt. Call once, in the browser. */
	load(kv: KV | null = browserStorage()) {
		this.#kv = kv;
		this.unsaved = !canWrite(kv);
		try {
			if (kv) {
				this.firstEver = !anyProgress(kv);
				const got = loadAttempt(kv, this.#case.slug, this.#case, this.#now());
				if (got.status === 'ok') {
					this.attempt = got.attempt;
					// Saved before the orders were drawn (or the case's options changed): draw them now.
					if (got.attempt.step !== 'investigate') this.#fillOrders();
				} else if (got.status === 'outdated') this.notice = NOTICE_UPDATED;
				if (!this.attempt) this.#showLatest(kv);
				this.progress = readCaseProgress(kv, this.#case.slug);
			}
		} catch {
			this.unsaved = true;
		}
		this.loaded = true;
	}

	/** Start investigating. Returns false if an attempt already exists. */
	start(): boolean {
		if (this.attempt) return false;
		this.attempt = newAttempt(this.#case.version, this.#now());
		this.#save(true);
		return true;
	}

	open(cutId: string): boolean {
		if (!this.attempt) return false;
		const next = openCut(this.attempt, cutId, this.#case.budget, this.#now());
		if (!next) return false;
		this.attempt = next;
		this.#save(true);
		return true;
	}

	commit(): boolean {
		if (!this.attempt) return false;
		const next = commitAttempt(this.attempt, this.#now());
		if (!next) return false;
		this.attempt = next;
		this.#fillOrders(false);
		this.#save(true);
		return true;
	}

	/** Unlocked input for a question, saved a moment later. */
	draft(questionId: string, value: unknown) {
		if (!this.attempt || this.attempt.answers[questionId]) return;
		this.patch((a) => setDraft(a, questionId, value));
	}

	/** Lock in: the next open question only; written at once. */
	lock(questionId: string, value: LockedValue, credit: number): boolean {
		if (!this.attempt) return false;
		const next = lockAnswer(this.attempt, questionId, this.#case.questionIds ?? [], value, credit, this.#now());
		if (!next) return false;
		this.attempt = next;
		this.#save(true);
		return true;
	}

	summary(text: string) {
		if (!this.attempt) return;
		const next = setSummary(this.attempt, text);
		if (next) this.patch(() => next);
	}

	/** Show the score. */
	reveal(): boolean {
		if (!this.attempt) return false;
		const next = revealScore(this.attempt, this.#now());
		if (!next) return false;
		this.attempt = next;
		this.#save(true);
		return true;
	}

	/**
	 * One rubric mark. The one that completes the rubric completes the attempt; marks on the
	 * Review just completed revise the stored record. Returns 'completed' for the completing mark.
	 */
	mark(itemId: string, value: Mark): 'marked' | 'completed' | null {
		const c = this.#case.scoring;
		if (!c) return null;
		const now = this.#now();
		if (this.attempt) {
			const next = markRubric(this.attempt, itemId, value, now);
			if (!next) return null;
			if (!rubricComplete(c, next)) {
				this.attempt = next;
				this.#save(true);
				return 'marked';
			}
			this.#complete(next, c, now);
			return 'completed';
		}
		if (this.completed && !this.readOnly) {
			const next = markRubric(this.completed, itemId, value, now);
			if (!next) return null;
			const score = toScore(scoreParts(c, next), this.completed.score.at);
			let revised: CompletedAttempt = { ...next, score };
			this.#try((kv) => {
				revised = reviseCompleted(kv, this.#case.slug, this.completed!, next.rubric, score);
				this.progress = readCaseProgress(kv, this.#case.slug);
			});
			this.completed = revised;
			return 'marked';
		}
		return null;
	}

	#complete(a: Attempt, c: Scorable, now: string) {
		clearTimeout(this.#timer);
		this.#timer = undefined;
		const score = toScore(scoreParts(c, a), now);
		const before = this.progress;
		const firstEver = !before?.first || before.caseVersion !== this.#case.version;
		let done = toCompleted(a, score);
		this.#try((kv) => {
			done = completeAttempt(kv, this.#case.slug, a, score);
			this.progress = readCaseProgress(kv, this.#case.slug);
		});
		this.attempt = null;
		this.completed = done;
		this.readOnly = false;
		this.celebrate = firstEver && score.total >= 85;
	}

	/** Retry case: a new attempt with everything closed again; completed results stay. */
	retry(): boolean {
		if (this.attempt) return false;
		this.completed = null;
		this.readOnly = false;
		this.celebrate = false;
		return this.start();
	}

	/** For drafts and other cheap changes: saved a moment later, or on `flush()`. */
	patch(change: (a: Attempt) => Attempt) {
		if (!this.attempt) return;
		this.attempt = { ...change(this.attempt), updatedAt: this.#now() };
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => this.flush(), DRAFT_DELAY);
	}

	/** Writes any pending debounced change now (call on pagehide / visibilitychange). */
	flush() {
		if (this.#timer === undefined) return;
		clearTimeout(this.#timer);
		this.#timer = undefined;
		this.#save(false);
	}

	/** Restart attempt: throws the attempt away; completed results stay. */
	restart() {
		clearTimeout(this.#timer);
		this.#timer = undefined;
		this.attempt = null;
		this.#try((kv) => {
			kv.removeItem(KEYS.attempt(this.#case.slug));
			// A retry thrown away leaves the case as it was: completed, showing its latest Review.
			this.#showLatest(kv);
		});
	}

	/** Reset this case: attempt, history and scores. */
	reset() {
		clearTimeout(this.#timer);
		this.#timer = undefined;
		this.attempt = null;
		this.completed = null;
		this.readOnly = false;
		this.progress = null;
		this.#try((kv) => clearCase(kv, this.#case.slug, this.#now()));
	}

	/** The latest completion of this case version, read-only (none: Brief as on a first visit). */
	#showLatest(kv: KV) {
		const latest = readHistory(kv, this.#case.slug)[0];
		const ok = latest && latest.caseVersion === this.#case.version && latest.step === 'review' && !!latest.score;
		this.completed = ok ? latest : null;
		this.readOnly = !!ok;
	}

	#fillOrders(save = true) {
		const a = this.attempt;
		if (!a || !this.#case.orders?.length) return;
		const next = withOrders(a, this.#case.orders, shuffleIds);
		if (next === a) return;
		this.attempt = next;
		if (save) this.#save(false);
	}

	#save(touchProgress: boolean) {
		const a = this.attempt;
		if (!a) return;
		this.#try((kv) => {
			saveAttempt(kv, this.#case.slug, a);
			if (touchProgress) markActive(kv, this.#case.slug, this.#case.version, this.#now());
		});
	}

	#try(write: (kv: KV) => void) {
		if (!this.#kv) {
			this.unsaved = true;
			return;
		}
		try {
			write(this.#kv);
		} catch {
			this.unsaved = true;
		}
	}
}
