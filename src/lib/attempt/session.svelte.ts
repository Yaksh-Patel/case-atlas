// The workspace's live attempt: reactive state over store.ts. Choices that can't be taken back
// (start, an opened cut, commit) are written at once; drafts (chunk 6) are debounced and flushed
// when the page is hidden. If storage fails, the case keeps working in memory and `unsaved`
// turns on the banner (PRODUCT.md → First visit and empty states).
import { KEYS, type Attempt } from '#lib/progress/types.ts';
import {
	anyProgress,
	canWrite,
	clearCase,
	commitAttempt,
	loadAttempt,
	markActive,
	newAttempt,
	openCut,
	saveAttempt,
	tokensLeft,
	type KV
} from './store.ts';

export interface CaseRef {
	slug: string;
	version: number;
	budget: number;
	cutIds: string[];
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

	/** Reads the saved attempt. Call once, in the browser. */
	load(kv: KV | null = browserStorage()) {
		this.#kv = kv;
		this.unsaved = !canWrite(kv);
		try {
			if (kv) {
				this.firstEver = !anyProgress(kv);
				const got = loadAttempt(kv, this.#case.slug, this.#case, this.#now());
				if (got.status === 'ok') this.attempt = got.attempt;
				else if (got.status === 'outdated') this.notice = NOTICE_UPDATED;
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
		this.#save(true);
		return true;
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
		this.#try((kv) => kv.removeItem(KEYS.attempt(this.#case.slug)));
	}

	/** Reset this case: attempt, history and scores. */
	reset() {
		clearTimeout(this.#timer);
		this.#timer = undefined;
		this.attempt = null;
		this.#try((kv) => clearCase(kv, this.#case.slug, this.#now()));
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
