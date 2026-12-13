import { describe, expect, it } from 'vitest';
import { localDay } from '#lib/progress/complete.ts';
import { KEYS } from '#lib/progress/types.ts';
import { AttemptSession, NOTICE_UPDATED } from './session.svelte.ts';
import {
	canWrite,
	clearCase,
	commitAttempt,
	loadAttempt,
	markActive,
	newAttempt,
	openCut,
	parseHash,
	resolveView,
	saveAttempt,
	tokensLeft,
	type KV
} from './store.ts';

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

	it('reset clears the attempt, history and progress entry', () => {
		const kv = memory();
		saveAttempt(kv, SLUG, newAttempt(2, NOW));
		kv.setItem(KEYS.history(SLUG), '[]');
		markActive(kv, SLUG, 2, NOW);
		markActive(kv, 'other', 1, NOW);
		clearCase(kv, SLUG, NOW);
		expect(kv.m.has(KEYS.attempt(SLUG))).toBe(false);
		expect(kv.m.has(KEYS.history(SLUG))).toBe(false);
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
