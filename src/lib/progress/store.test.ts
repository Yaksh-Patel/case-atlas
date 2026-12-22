import { describe, expect, it } from 'vitest';
import { markActive, newAttempt, openCut, saveAttempt, type KV } from '#lib/attempt/store.ts';
import { PREFS_KEY } from '#lib/prefs.ts';
import { completeAttempt, localDay } from './complete.ts';
import {
	importInto,
	ImportError,
	mergeEntry,
	mergePortable,
	parseExport,
	readSnapshot,
	startOver,
	storedSlugs,
	toExport,
	type Portable
} from './store.ts';
import { KEYS, type CaseProgress, type Score } from './types.ts';

/** A Map-backed Storage, listable like localStorage; `fail` makes reads or writes throw. */
function memory(fail: { read?: boolean; write?: (k: string) => boolean } = {}) {
	const m = new Map<string, string>();
	const kv: KV & { m: Map<string, string>; length: number; key(i: number): string | null } = {
		m,
		get length() {
			return m.size;
		},
		key: (i) => [...m.keys()][i] ?? null,
		getItem(k) {
			if (fail.read) throw new DOMException('blocked', 'SecurityError');
			return m.get(k) ?? null;
		},
		setItem(k, v) {
			if (fail.write?.(k)) throw new DOMException('full', 'QuotaExceededError');
			m.set(k, v);
		},
		removeItem(k) {
			m.delete(k);
		}
	};
	return kv;
}

const at = (day: number, h = 10) => `2026-12-${String(day).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;
const NOW = at(13, 12);
const score = (total: number, when: string, investigation: number | null = 15): Score => ({
	total,
	investigation,
	answers: 40,
	synthesis: 20,
	at: when
});

/** Starts, opens a cut and completes a case the way the workspace does. */
function play(kv: KV, slug: string, startDay: number, total: number) {
	const t0 = at(startDay, 9);
	let a = newAttempt(1, t0);
	saveAttempt(kv, slug, a);
	markActive(kv, slug, 1, t0);
	a = openCut(a, 'platform', 4, at(startDay, 9))!;
	saveAttempt(kv, slug, a);
	return completeAttempt(kv, slug, a, score(total, at(startDay, 10)));
}

const backups = (kv: { m: Map<string, string> }) => [...kv.m.keys()].filter((k) => k.includes(':backup:'));

describe('readSnapshot', () => {
	it('reads what the workspace writes', () => {
		const kv = memory();
		play(kv, 'alpha', 1, 60);
		play(kv, 'alpha', 2, 80);
		play(kv, 'beta', 2, 70);
		saveAttempt(kv, 'gamma', newAttempt(1, at(3)));
		markActive(kv, 'gamma', 1, at(3));
		const { snap, backups: b, available } = readSnapshot(kv, ['alpha', 'beta', 'gamma'], NOW);
		expect(available).toBe(true);
		expect(b).toEqual([]);
		expect(snap.progress.alpha).toMatchObject({ status: 'completed', completions: 2, first: { total: 60 }, best: { total: 80 } });
		expect(snap.progress.gamma.status).toBe('in-progress');
		expect(snap.history.alpha.map((h) => h.score.total)).toEqual([80, 60]);
		expect(snap.attempts).toEqual({ gamma: expect.objectContaining({ step: 'investigate' }) });
		expect(snap.activity[localDay(at(2, 10))]).toEqual({ completed: 2, started: 2 });
		expect(snap.activity[localDay(at(3))]).toEqual({ completed: 0, started: 1 });
		// Nothing was rewritten.
		expect(backups(kv)).toEqual([]);
	});

	it('backs up unreadable values, repairs them, and does it once', () => {
		const kv = memory();
		kv.setItem(KEYS.progress, '{oops');
		kv.setItem(KEYS.activity, '[1,2]');
		kv.setItem(KEYS.history('alpha'), '"nope"');
		kv.setItem(KEYS.attempt('alpha'), 'garbage');
		const first = readSnapshot(kv, ['alpha'], NOW);
		expect(first.snap.progress).toEqual({});
		expect(first.backups).toHaveLength(3);
		expect(first.backups.map((k) => JSON.parse(kv.m.get(k)!).raw).sort()).toEqual(['"nope"', '[1,2]', '{oops']);
		// The broken keys are gone; the attempt is left for the workspace to back up when it opens.
		expect(kv.m.has(KEYS.progress) || kv.m.has(KEYS.activity) || kv.m.has(KEYS.history('alpha'))).toBe(false);
		expect(kv.m.get(KEYS.attempt('alpha'))).toBe('garbage');
		expect(readSnapshot(kv, ['alpha'], NOW).backups).toEqual([]);
		expect(backups(kv)).toHaveLength(3);
	});

	it('keeps the readable parts of a partly broken file', () => {
		const kv = memory();
		const good: CaseProgress = { status: 'completed', caseVersion: 1, best: score(70, at(1)), completions: 1, startedAt: at(1), lastActiveAt: at(1) };
		kv.setItem(KEYS.progress, JSON.stringify({ version: 1, cases: { alpha: good, beta: 'x', gamma: { status: 'completed', caseVersion: 1 } } }));
		kv.setItem(KEYS.activity, JSON.stringify({ '2026-12-01': { completed: 1, started: 1 }, 'not-a-day': { completed: 1 }, '2026-12-02': { completed: -1 } }));
		const { snap, backups: b } = readSnapshot(kv, [], NOW);
		expect(Object.keys(snap.progress)).toEqual(['alpha', 'gamma']);
		// "completed" with no score can't be shown as completed.
		expect(snap.progress.gamma.status).toBe('in-progress');
		expect(snap.activity).toEqual({ '2026-12-01': { completed: 1, started: 1 } });
		expect(b).toHaveLength(2);
		expect(JSON.parse(kv.m.get(KEYS.progress)!).cases.alpha).toEqual(good);
	});

	it('reports storage that cannot be read', () => {
		expect(readSnapshot(null, ['a'], NOW).available).toBe(false);
		const r = readSnapshot(memory({ read: true }), ['a'], NOW);
		expect(r.available).toBe(false);
		expect(r.snap.progress).toEqual({});
	});

	it('lists the slugs that have keys', () => {
		const kv = memory();
		kv.setItem(KEYS.history('alpha'), '[]');
		kv.setItem(KEYS.attempt('beta'), '{}');
		kv.setItem(KEYS.progress, '{}');
		kv.setItem('sql-atlas:v1:history:gamma', '[]');
		expect(storedSlugs(kv).sort()).toEqual(['alpha', 'beta']);
		expect(storedSlugs({ getItem: () => null, setItem() {}, removeItem() {} })).toEqual([]);
	});
});

describe('export and import', () => {
	it('round-trips into an empty browser, and a second import changes nothing', () => {
		const a = memory();
		play(a, 'alpha', 1, 60);
		play(a, 'alpha', 3, 90);
		play(a, 'beta', 2, 50);
		saveAttempt(a, 'gamma', newAttempt(1, at(4)));
		const file = JSON.parse(JSON.stringify(toExport(readSnapshot(a, ['alpha', 'beta', 'gamma'], NOW).snap, NOW)));
		expect(file).toMatchObject({ app: 'case-atlas', format: 1, exportedAt: NOW });
		expect(file).not.toHaveProperty('attempts');

		const b = memory();
		b.setItem(PREFS_KEY, '{"theme":"dark"}');
		expect(importInto(b, [], file, NOW)).toEqual({ added: 2, updated: 0, unchanged: 0, attempts: 3, activityDays: 3, drills: 0 });
		const got = readSnapshot(b, ['alpha', 'beta', 'gamma'], NOW).snap;
		const want = readSnapshot(a, ['alpha', 'beta', 'gamma'], NOW).snap;
		expect(got).toEqual({ ...want, attempts: {} });
		expect(b.m.get(PREFS_KEY)).toBe('{"theme":"dark"}');

		expect(importInto(b, [], file, NOW)).toEqual({ added: 0, updated: 0, unchanged: 2, attempts: 0, activityDays: 0, drills: 0 });
	});

	it('rejects files that are not exports', () => {
		expect(() => parseExport(null)).toThrow(ImportError);
		expect(() => parseExport({ app: 'sql-atlas', format: 1 })).toThrow("isn't a Case Atlas progress file");
		expect(() => parseExport({ app: 'case-atlas', format: 2 })).toThrow('newer version');
		// Damaged parts are dropped, the rest read.
		expect(parseExport({ app: 'case-atlas', format: 1, progress: 'x', history: { alpha: [{ bad: 1 }] }, activity: { '2026-12-01': { completed: 2 } } })).toEqual({
			progress: {},
			history: {},
			activity: { '2026-12-01': { completed: 2, started: 0 } },
			drills: {}
		});
	});
});

describe('merge rules', () => {
	const entry = (o: Partial<CaseProgress>): CaseProgress => ({
		status: 'completed',
		caseVersion: 1,
		completions: 1,
		startedAt: at(1),
		lastActiveAt: at(1),
		...o
	});

	it('takes the higher best, the earlier first, the newer latest', () => {
		const here = entry({ first: score(50, at(2)), best: score(70, at(4)), latest: score(60, at(6)), completions: 3, startedAt: at(2), lastActiveAt: at(6) });
		const there = entry({ first: score(40, at(1)), best: score(80, at(3)), latest: score(80, at(3)), completions: 2, startedAt: at(1), lastActiveAt: at(3) });
		expect(mergeEntry(here, there)).toEqual({
			status: 'completed',
			caseVersion: 1,
			first: score(40, at(1)),
			best: score(80, at(3)),
			latest: score(60, at(6)),
			completions: 3,
			startedAt: at(1),
			lastActiveAt: at(6)
		});
		// Ties keep this browser's.
		const tie = entry({ best: score(70, at(9)) });
		expect(mergeEntry(here, tie).best).toBe(here.best);
		// An in-progress entry gains the other's scores.
		expect(mergeEntry(entry({ status: 'in-progress', completions: 0 }), there).status).toBe('completed');
	});

	it('lets the newer case version win whole', () => {
		const v1 = entry({ best: score(95, at(1)) });
		const v2 = entry({ caseVersion: 2, best: score(40, at(2)) });
		expect(mergeEntry(v1, v2)).toBe(v2);
		expect(mergeEntry(v2, v1)).toBe(v2);
	});

	it('unions histories by completion time, newest five; activity by the larger count', () => {
		const a = memory();
		const b = memory();
		for (const d of [1, 2, 3, 4]) play(a, 'alpha', d, 50 + d);
		for (const d of [3, 4, 5, 6]) play(b, 'alpha', d, 50 + d);
		const sa = readSnapshot(a, ['alpha'], NOW).snap;
		const sb = readSnapshot(b, ['alpha'], NOW).snap;
		const { merged, report } = mergePortable(sa, sb as Portable);
		expect(merged.history.alpha.map((h) => h.score.total)).toEqual([56, 55, 54, 53, 52]);
		expect(report.attempts).toBe(2);
		expect(report.updated).toBe(1);
		expect(merged.activity[localDay(at(3, 10))]).toEqual({ completed: 1, started: 1 });
		expect(Object.keys(merged.activity)).toHaveLength(6);
		expect(report.activityDays).toBe(2);
	});
});

describe('startOver', () => {
	it('backs everything up first, clears it, and keeps prefs and old backups', () => {
		const kv = memory();
		kv.setItem(PREFS_KEY, '{"theme":"dark","introSeen":true}');
		kv.setItem(KEYS.backup('old'), 'kept');
		play(kv, 'alpha', 1, 70);
		saveAttempt(kv, 'beta', newAttempt(1, at(2)));
		markActive(kv, 'beta', 1, at(2));
		// A history for a case this build doesn't know is found by listing keys.
		kv.setItem(KEYS.history('retired'), '[]');
		// Notes go too, into the backup first (found by listing keys, like the retired history).
		const note = '{"version":1,"text":"check Android","updatedAt":"t"}';
		kv.setItem(KEYS.notes('gamma'), note);
		const key = startOver(kv, ['alpha'], NOW);
		const saved = JSON.parse(kv.m.get(key)!);
		expect(saved).toMatchObject({ app: 'case-atlas', format: 1 });
		expect(Object.keys(saved.progress.cases).sort()).toEqual(['alpha', 'beta']);
		expect(saved.history.alpha).toHaveLength(1);
		expect(Object.keys(saved.attempts)).toEqual(['beta']);
		expect(saved.notes).toEqual({ gamma: note });
		expect([...kv.m.keys()].sort()).toEqual([KEYS.backup('old'), key, PREFS_KEY].sort());
	});

	it('clears nothing when the backup cannot be written', () => {
		const kv = memory({ write: (k) => k.includes(':backup:') });
		play(kv, 'alpha', 1, 70);
		const before = new Map(kv.m);
		expect(() => startOver(kv, ['alpha'], NOW)).toThrow('nothing was cleared');
		expect(kv.m).toEqual(before);
	});
});
