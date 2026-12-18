import { describe, expect, it } from 'vitest';
import { localDay } from '#lib/progress/complete.ts';
import { KEYS } from '#lib/progress/types.ts';
import { AttemptSession, NOTICE_UPDATED } from './session.svelte.ts';
import {
	canWrite,
	clearCase,
	commitAttempt,
	firstOpen,
	loadAttempt,
	lockAnswer,
	markActive,
	markRubric,
	newAttempt,
	openCut,
	parseHash,
	resolveView,
	revealScore,
	saveAttempt,
	setDraft,
	setSummary,
	SUMMARY_MAX,
	tokensLeft,
	withOrders,
	type KV
} from './store.ts';
import { readHistory } from '#lib/progress/complete.ts';
import { shuffleIds } from '#lib/questions/logic.ts';

/** An in-memory Storage; `fail` makes reads and/or writes throw like a blocked or full one. */
function memory(fail: { read?: boolean; write?: boolean } = {}) {
	const m = new Map<string, string>();
	const kv: KV & { m: Map<string, string> } = {
		m,
		getItem(k) {
			if (fail.read) throw new DOMException('blocked', 'SecurityError');
			return m.get(k) ?? null;
		},
		setItem(k, v) {
			if (fail.write) throw new DOMException('full', 'QuotaExceededError');
			m.set(k, v);
		},
		removeItem(k) {
			if (fail.write) throw new DOMException('full', 'QuotaExceededError');
			m.delete(k);
		}
	};
	return kv;
}

const SLUG = 'checkout-conversion-drop';
const CASE = { slug: SLUG, version: 2, budget: 3, cutIds: ['a', 'b', 'c', 'd'] };
const NOW = '2026-12-13T10:00:00.000Z';

describe('attempt transitions', () => {
	it('opens cuts in order up to the budget, once each', () => {
		let a = newAttempt(2, NOW);
		expect(a.step).toBe('investigate');
		for (const id of ['b', 'a', 'd']) a = openCut(a, id, 3, NOW)!;
		expect(a.cuts).toEqual(['b', 'a', 'd']);
		expect(tokensLeft(a, 3)).toBe(0);
		expect(openCut(a, 'c', 3, NOW)).toBeNull();
		expect(openCut(newAttempt(2, NOW), 'a', 0, NOW)).toBeNull();
		const one = openCut(newAttempt(2, NOW), 'a', 3, NOW)!;
		expect(openCut(one, 'a', 3, NOW)).toBeNull();
	});

	it('commits only after a cut, and then nothing more opens', () => {
		const a = newAttempt(2, NOW);
		expect(commitAttempt(a, NOW)).toBeNull();
		const c = commitAttempt(openCut(a, 'a', 3, NOW)!, NOW)!;
		expect(c.step).toBe('answer');
		expect(c.committedAt).toBe(NOW);
		expect(openCut(c, 'b', 3, NOW)).toBeNull();
		expect(commitAttempt(c, NOW)).toBeNull();
	});

	it('falls back to the current step for one not reached', () => {
		expect(resolveView('investigate', null)).toBe('brief');
		expect(resolveView('nonsense', null)).toBe('brief');
		const a = newAttempt(2, NOW);
		expect(resolveView('answer', a)).toBe('investigate');
		expect(resolveView('brief', a)).toBe('brief');
		expect(resolveView(null, a)).toBe('investigate');
		const c = commitAttempt(openCut(a, 'a', 3, NOW)!, NOW)!;
		expect(resolveView('investigate', c)).toBe('investigate');
		expect(resolveView('review', c)).toBe('answer');
	});

	it('reads step and cut hashes', () => {
		expect(parseHash('#answer')).toEqual({ step: 'answer' });
		expect(parseHash('#cut-platform')).toEqual({ cut: 'platform' });
		expect(parseHash('#cut-')).toBeNull();
		expect(parseHash('')).toBeNull();
	});
});

describe('attempt storage', () => {
	it('round-trips and resumes the same step and cuts', () => {
		const kv = memory();
		const a = commitAttempt(openCut(openCut(newAttempt(2, NOW), 'c', 3, NOW)!, 'a', 3, NOW)!, NOW)!;
		saveAttempt(kv, SLUG, a);
		const got = loadAttempt(kv, SLUG, CASE, NOW);
		expect(got).toEqual({ status: 'ok', attempt: a });
	});

	it('discards an attempt on another version of the case', () => {
		const kv = memory();
		saveAttempt(kv, SLUG, newAttempt(1, NOW));
		expect(loadAttempt(kv, SLUG, CASE, NOW)).toEqual({ status: 'outdated' });
		expect(kv.m.has(KEYS.attempt(SLUG))).toBe(false);
	});

	it('moves unreadable data to a backup key instead of dropping it', () => {
		const kv = memory();
		kv.setItem(KEYS.attempt(SLUG), '{"version":1,"step":');
		const got = loadAttempt(kv, SLUG, CASE, NOW);
		expect(got.status).toBe('corrupt');
		const key = got.status === 'corrupt' ? got.backupKey! : '';
		expect(key.startsWith('case-atlas:v1:progress:backup:')).toBe(true);
		expect(JSON.parse(kv.m.get(key)!)).toEqual({ version: 1, from: KEYS.attempt(SLUG), raw: '{"version":1,"step":' });
		expect(kv.m.has(KEYS.attempt(SLUG))).toBe(false);
		// A well-formed value of the wrong shape is unreadable too.
		kv.setItem(KEYS.attempt(SLUG), JSON.stringify({ version: 1, caseVersion: 2, startedAt: NOW, step: 'later', cuts: [] }));
		expect(loadAttempt(kv, SLUG, CASE, NOW).status).toBe('corrupt');
	});

	it('trims cuts the case no longer has, or beyond the budget', () => {
		const kv = memory();
		saveAttempt(kv, SLUG, { ...newAttempt(2, NOW), cuts: ['a', 'gone', 'a', 'b', 'c', 'd'] });
		const got = loadAttempt(kv, SLUG, CASE, NOW);
		expect(got.status === 'ok' && got.attempt.cuts).toEqual(['a', 'b', 'c']);
	});

	it('fills record fields a newer chunk adds', () => {
		const kv = memory();
		const { drafts: _d, rubric: _r, ...old } = newAttempt(2, NOW);
		kv.setItem(KEYS.attempt(SLUG), JSON.stringify(old));
		const got = loadAttempt(kv, SLUG, CASE, NOW);
		expect(got.status === 'ok' && [got.attempt.drafts, got.attempt.rubric]).toEqual([{}, {}]);
	});

	it('marks the case in progress without touching a completed one', () => {
		const kv = memory();
		markActive(kv, SLUG, 2, NOW);
		expect(JSON.parse(kv.m.get(KEYS.progress)!)).toEqual({
			version: 1,
			cases: { [SLUG]: { status: 'in-progress', caseVersion: 2, completions: 0, startedAt: NOW, lastActiveAt: NOW } }
		});
		const done = { status: 'completed', caseVersion: 2, completions: 1, startedAt: NOW, lastActiveAt: NOW };
		kv.setItem(KEYS.progress, JSON.stringify({ version: 1, cases: { [SLUG]: done } }));
		markActive(kv, SLUG, 2, '2026-12-14T00:00:00.000Z');
		expect(JSON.parse(kv.m.get(KEYS.progress)!).cases[SLUG]).toEqual({ ...done, lastActiveAt: '2026-12-14T00:00:00.000Z' });
	});

	it('counts a start in the day’s activity once per new attempt', () => {
		const kv = memory();
		const started = () => {
			const log = JSON.parse(kv.m.get(KEYS.activity) ?? '{}');
			return Object.values(log).reduce((s: number, d) => s + (d as { started: number }).started, 0);
		};
		const T = (m: number) => new Date(Date.parse(NOW) + m * 60_000).toISOString();
		// Start: the attempt is saved, then markActive runs (the session's order).
		saveAttempt(kv, SLUG, newAttempt(2, T(0)));
		markActive(kv, SLUG, 2, T(0));
		expect(started()).toBe(1);
		// Opening cuts and committing touch the same attempt: no new start.
		markActive(kv, SLUG, 2, T(1));
		markActive(kv, SLUG, 2, T(2));
		expect(started()).toBe(1);
		// Restart, then a new attempt: counted.
		kv.removeItem(KEYS.attempt(SLUG));
		saveAttempt(kv, SLUG, newAttempt(2, T(5)));
		markActive(kv, SLUG, 2, T(5));
		expect(started()).toBe(2);
		// Completed counts already in the log are kept.
		kv.setItem(KEYS.activity, JSON.stringify({ [localDay(T(5))]: { completed: 3, started: 2 } }));
		saveAttempt(kv, SLUG, newAttempt(2, T(9)));
		markActive(kv, SLUG, 2, T(9));
		expect(JSON.parse(kv.m.get(KEYS.activity)!)[localDay(T(9))]).toEqual({ completed: 3, started: 3 });
		// An unreadable log is left alone for the progress store to back up.
		kv.setItem(KEYS.activity, '[1,2]');
		saveAttempt(kv, SLUG, newAttempt(2, T(20)));
		markActive(kv, SLUG, 2, T(20));
		expect(kv.m.get(KEYS.activity)).toBe('[1,2]');
	});

	it('backs up an unreadable progress file before replacing it', () => {
		const kv = memory();
		kv.setItem(KEYS.progress, 'not json');
		markActive(kv, SLUG, 2, NOW);
		const backups = [...kv.m.keys()].filter((k) => k.includes(':backup:'));
		expect(backups).toHaveLength(1);
		expect(JSON.parse(kv.m.get(backups[0])!).raw).toBe('not json');
	});

	it('reset clears the attempt, history, notes and progress entry', () => {
		const kv = memory();
		saveAttempt(kv, SLUG, newAttempt(2, NOW));
		kv.setItem(KEYS.history(SLUG), '[]');
		kv.setItem(KEYS.notes(SLUG), '{"version":1,"text":"x","updatedAt":"t"}');
		kv.setItem(KEYS.notes('other'), '{"version":1,"text":"y","updatedAt":"t"}');
		markActive(kv, SLUG, 2, NOW);
		markActive(kv, 'other', 1, NOW);
		clearCase(kv, SLUG, NOW);
		expect(kv.m.has(KEYS.attempt(SLUG))).toBe(false);
		expect(kv.m.has(KEYS.history(SLUG))).toBe(false);
		expect(kv.m.has(KEYS.notes(SLUG))).toBe(false);
		expect(kv.m.has(KEYS.notes('other'))).toBe(true);
		expect(Object.keys(JSON.parse(kv.m.get(KEYS.progress)!).cases)).toEqual(['other']);
	});

	it('detects storage that refuses writes', () => {
		expect(canWrite(memory())).toBe(true);
		expect(canWrite(memory({ write: true }))).toBe(false);
		expect(canWrite(null)).toBe(false);
	});
});

describe('AttemptSession', () => {
	it('starts, opens, commits and resumes from storage', () => {
		const kv = memory();
		const s = new AttemptSession(CASE, () => NOW);
		s.load(kv);
		expect(s.firstEver).toBe(true);
		expect(s.open('a')).toBe(false);
		expect(s.start()).toBe(true);
		expect(s.start()).toBe(false);
		expect(s.open('b') && s.open('a')).toBe(true);
		expect(s.left).toBe(1);
		expect(s.commit()).toBe(true);

		const again = new AttemptSession(CASE, () => NOW);
		again.load(kv);
		expect(again.attempt?.cuts).toEqual(['b', 'a']);
		expect(again.attempt?.step).toBe('answer');
		expect(again.unsaved).toBe(false);
		expect(again.firstEver).toBe(false);
	});

	it('tells the user when the case changed under their attempt', () => {
		const kv = memory();
		saveAttempt(kv, SLUG, newAttempt(1, NOW));
		const s = new AttemptSession(CASE, () => NOW);
		s.load(kv);
		expect(s.attempt).toBeNull();
		expect(s.notice).toBe(NOTICE_UPDATED);
	});

	it('keeps working in memory when storage fails', () => {
		for (const fail of [{ write: true }, { read: true, write: true }]) {
			const s = new AttemptSession(CASE, () => NOW);
			s.load(memory(fail));
			expect(s.unsaved).toBe(true);
			expect(s.start() && s.open('a') && s.commit()).toBe(true);
			expect(s.attempt?.step).toBe('answer');
		}
		const none = new AttemptSession(CASE, () => NOW);
		none.load(null);
		expect(none.unsaved).toBe(true);
		expect(none.start()).toBe(true);
	});

	it('debounces drafts and flushes them on demand', () => {
		const kv = memory();
		const s = new AttemptSession(CASE, () => NOW);
		s.load(kv);
		s.start();
		s.patch((a) => ({ ...a, drafts: { q1: '12' } }));
		expect(JSON.parse(kv.m.get(KEYS.attempt(SLUG))!).drafts).toEqual({});
		s.flush();
		expect(JSON.parse(kv.m.get(KEYS.attempt(SLUG))!).drafts).toEqual({ q1: '12' });
	});

	it('restart and reset remove the saved attempt', () => {
		const kv = memory();
		const s = new AttemptSession(CASE, () => NOW);
		s.load(kv);
		s.start();
		s.restart();
		expect(s.attempt).toBeNull();
		expect(kv.m.has(KEYS.attempt(SLUG))).toBe(false);
		s.start();
		s.reset();
		expect(kv.m.has(KEYS.attempt(SLUG))).toBe(false);
		expect(JSON.parse(kv.m.get(KEYS.progress)!).cases).toEqual({});
	});
});

// ───────────────────────── Answer and Review (chunk 6) ─────────────────────────

const QIDS = ['q1', 'q2', 'q3'];
const answering = () => commitAttempt(openCut(newAttempt(2, NOW), 'a', 3, NOW)!, NOW)!;

describe('answer transitions', () => {
	it('draws option orders once per attempt and keeps valid stored ones', () => {
		const specs = [
			{ id: 'q2', ids: ['a', 'b', 'c', 'd'] },
			{ id: 'q3', ids: ['x', 'y', 'z'], avoid: ['x', 'y', 'z'] }
		];
		const a = withOrders(answering(), specs, shuffleIds);
		expect([...a.optionOrder.q2].sort()).toEqual(['a', 'b', 'c', 'd']);
		expect(a.optionOrder.q3).not.toEqual(['x', 'y', 'z']);
		expect(withOrders(a, specs, shuffleIds)).toBe(a);
		// The same start time draws the same orders; a stale one (the options changed) is redrawn.
		expect(withOrders(answering(), specs, shuffleIds).optionOrder).toEqual(a.optionOrder);
		const stale = withOrders({ ...a, optionOrder: { ...a.optionOrder, q2: ['a', 'b'] } }, specs, shuffleIds);
		expect(stale.optionOrder.q2).toEqual(a.optionOrder.q2);
		expect(stale.optionOrder.q3).toBe(a.optionOrder.q3);
	});

	it('locks questions one at a time, in order, never twice; drafts go with the lock', () => {
		let a = setDraft(answering(), 'q1', '−4');
		expect(a.drafts).toEqual({ q1: '−4' });
		expect(lockAnswer(a, 'q2', QIDS, 'b', 0, NOW)).toBeNull();
		a = lockAnswer(a, 'q1', QIDS, -47, 1, NOW)!;
		expect(a.answers.q1).toEqual({ value: -47, credit: 1, at: NOW });
		expect(a.drafts).toEqual({});
		expect(firstOpen(a, QIDS)).toBe('q2');
		expect(lockAnswer(a, 'q1', QIDS, -40, 0.5, NOW)).toBeNull();
		expect(setDraft(a, 'q1', '9')).toBe(a);
		expect(lockAnswer(a, 'q2', QIDS, 'b', 2, NOW)).toBeNull();
		expect(lockAnswer(newAttempt(2, NOW), 'q1', QIDS, 1, 1, NOW)).toBeNull();
	});

	it('locking the last question moves the attempt to Review', () => {
		let a = answering();
		for (const id of QIDS) a = lockAnswer(a, id, QIDS, 1, 1, NOW)!;
		expect(a.step).toBe('review');
		expect(firstOpen(a, QIDS)).toBeNull();
		expect(resolveView('review', a)).toBe('review');
	});

	it('the summary is kept until the score shows; marks need the score shown', () => {
		let a = answering();
		for (const id of QIDS) a = lockAnswer(a, id, QIDS, 1, 1, NOW)!;
		expect(setSummary(answering(), 'x')).toBeNull();
		a = setSummary(a, 'y'.repeat(SUMMARY_MAX + 50))!;
		expect(a.summary).toHaveLength(SUMMARY_MAX);
		expect(markRubric(a, 'r1', 1, NOW)).toBeNull();
		a = revealScore(a, NOW)!;
		expect(a.revealedAt).toBe(NOW);
		expect(revealScore(a, NOW)).toBeNull();
		expect(setSummary(a, 'later')).toBeNull();
		a = markRubric(a, 'r1', 0.5, NOW)!;
		a = markRubric(a, 'r1', 1, NOW)!;
		expect(a.rubric).toEqual({ r1: 1 });
		expect(markRubric(a, 'r1', 0.7 as never, NOW)).toBeNull();
	});
});

describe('AttemptSession: answer, review, completion', () => {
	const scoring = {
		cuts: [
			{ id: 'a', evidence: { h1: 2 } },
			{ id: 'b', evidence: { h1: 1 } }
		],
		hypotheses: [{ id: 'h1', weight: 1 }],
		bestInformation: 1,
		questions: [
			{ id: 'q1', points: 10 },
			{ id: 'q2', points: 10 }
		],
		synthesis: { rubric: [{ id: 'r1', weight: 1 }, { id: 'r2', weight: 1 }] }
	} as never;
	const REF = { slug: SLUG, version: 2, budget: 2, cutIds: ['a', 'b'], questionIds: ['q1', 'q2'], orders: [{ id: 'q2', ids: ['a', 'b', 'c', 'd'] }], scoring };

	function toReview(kv: KV | null, clock = () => NOW) {
		const s = new AttemptSession(REF, clock);
		s.load(kv);
		s.start();
		s.open('a');
		s.commit();
		expect(s.lock('q1', 5, 1)).toBe(true);
		expect(s.lock('q2', s.attempt!.optionOrder.q2[0], 1)).toBe(true);
		return s;
	}

	it('draws orders at commit, locks, reveals and completes on the last mark', () => {
		const kv = memory();
		const s = toReview(kv);
		expect(s.attempt?.step).toBe('review');
		s.summary('Mix, then the Android regression.');
		expect(s.mark('r1', 1)).toBeNull();
		expect(s.reveal()).toBe(true);
		expect(s.mark('r1', 1)).toBe('marked');
		expect(s.completed).toBeNull();
		expect(s.mark('r2', 1)).toBe('completed');
		expect(s.attempt).toBeNull();
		expect(s.completed?.score.total).toBe(100);
		expect(s.completed?.summary).toBe('Mix, then the Android regression.');
		expect(s.readOnly).toBe(false);
		expect(s.celebrate).toBe(true);
		expect(kv.m.has(KEYS.attempt(SLUG))).toBe(false);
		expect(s.progress).toMatchObject({ status: 'completed', completions: 1, best: { total: 100 } });

		// A mark changed on the Review just completed revises the stored record.
		expect(s.mark('r2', 0)).toBe('marked');
		expect(s.completed?.score.total).toBe(85);
		expect(readHistory(kv, SLUG)[0].score.total).toBe(85);
		expect(s.progress?.best?.total).toBe(85);
	});

	it('opening a completed case shows its latest Review read-only; Retry starts afresh', () => {
		const kv = memory();
		const s = toReview(kv);
		s.reveal();
		s.mark('r1', 0.5);
		s.mark('r2', 0);
		const order = s.completed!.optionOrder.q2;

		const later = new AttemptSession(REF, () => '2026-12-14T10:00:00.000Z');
		later.load(kv);
		expect(later.attempt).toBeNull();
		expect(later.readOnly).toBe(true);
		expect(later.record?.step).toBe('review');
		expect(later.mark('r2', 1)).toBeNull();
		expect(later.retry()).toBe(true);
		expect(later.completed).toBeNull();
		expect(later.attempt?.step).toBe('investigate');
		later.open('b');
		later.commit();
		expect([...later.attempt!.optionOrder.q2].sort()).toEqual([...order].sort());

		// Throwing the retry away leaves the case completed, showing its latest Review again.
		later.restart();
		expect(later.readOnly).toBe(true);
		expect(later.completed?.score).toBeTruthy();
		later.reset();
		expect(later.record).toBeNull();
	});

	it('a retry that finishes 85+ throws no confetti (only a first completion does)', () => {
		const kv = memory();
		const one = toReview(kv);
		one.reveal();
		one.mark('r1', 0);
		one.mark('r2', 0);
		expect(one.celebrate).toBe(false);
		const two = new AttemptSession(REF, () => '2026-12-14T10:00:00.000Z');
		two.load(kv);
		two.retry();
		two.open('a');
		two.commit();
		two.lock('q1', 1, 1);
		two.lock('q2', 'a', 1);
		two.reveal();
		two.mark('r1', 1);
		two.mark('r2', 1);
		expect(two.completed?.score.total).toBe(100);
		expect(two.celebrate).toBe(false);
		expect(two.progress).toMatchObject({ completions: 2, first: { total: 70 }, best: { total: 100 } });
	});

	it('resumes mid-answer with locked answers, drafts and orders intact', () => {
		const kv = memory();
		const s = new AttemptSession(REF, () => NOW);
		s.load(kv);
		s.start();
		s.open('a');
		s.commit();
		s.lock('q1', 5, 1);
		s.draft('q2', 'c');
		s.flush();
		const again = new AttemptSession(REF, () => NOW);
		again.load(kv);
		expect(again.attempt).toMatchObject({ step: 'answer', answers: { q1: { value: 5, credit: 1 } }, drafts: { q2: 'c' } });
		expect(again.attempt?.optionOrder).toEqual(s.attempt?.optionOrder);
	});

	it('completes in memory when storage is unavailable', () => {
		const s = toReview(null);
		s.reveal();
		s.mark('r1', 1);
		expect(s.mark('r2', 1)).toBe('completed');
		expect(s.completed?.score.total).toBe(100);
		expect(s.unsaved).toBe(true);
	});
});
