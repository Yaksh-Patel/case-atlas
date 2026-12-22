// The whole picture of this browser's progress (PRODUCT.md → What is saved): read it, repair it,
// export it, merge an import into it, and Start over. Pure over a KV, so every rule is unit-tested
// in node; the home and progress pages call these with localStorage after mount. What the pages
// show from a snapshot (averages, streaks, Continue / Start) is in stats.ts.
//
// Drill tallies (drills/progress.ts) travel with the rest but never enter a case score.
//
// Stored data may be from an older build, hand-edited, or half-written, so reading is tolerant:
// a value that can't be read at all, or that had parts dropped while cleaning, is first copied to
// a backup key (never silently lost), then replaced by its cleaned form so the backup is taken
// once, not on every page view. Unfinished attempts are read but never repaired here: the
// workspace backs up and removes a broken one when its case opens (attempt/store.ts → loadAttempt).
import { backup, parseAttempt, type KV } from '#lib/attempt/store.ts';
import { cleanDrills, drillsFile, mergeDrill, type DrillLog } from '#lib/drills/progress.ts';
import { HISTORY_MAX } from './complete.ts';
import { KEYS, type Attempt, type CaseProgress, type CompletedAttempt, type ProgressFile, type Score } from './types.ts';
import { STORAGE_PREFIX } from '#lib/prefs.ts';

export interface DayActivity {
	completed: number;
	started: number;
}
/** Local day ("2026-12-13") → counts. */
export type ActivityLog = Record<string, DayActivity>;

/** Everything stored about progress, cleaned. */
export interface Snapshot {
	progress: Record<string, CaseProgress>;
	/** Per case, newest first, at most HISTORY_MAX. */
	history: Record<string, CompletedAttempt[]>;
	activity: ActivityLog;
	/** Quick-maths drills: a tally per kind. */
	drills: DrillLog;
	/** Unfinished attempts, by case. */
	attempts: Record<string, Attempt>;
}

export const emptySnapshot = (): Snapshot => ({ progress: {}, history: {}, activity: {}, drills: {}, attempts: {} });

// ───────────────────────── Cleaning untrusted values ─────────────────────────

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const time = (s: string | undefined) => (s ? Date.parse(s) || 0 : 0);
const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function cleanScore(v: unknown): Score | undefined {
	if (!isObj(v) || !isNum(v.total) || !isTime(v.at)) return undefined;
	if (v.investigation !== null && !isNum(v.investigation)) return undefined;
	if (!isNum(v.answers) || !isNum(v.synthesis)) return undefined;
	return {
		total: Math.max(0, Math.min(100, v.total)),
		investigation: v.investigation as number | null,
		answers: v.answers,
		synthesis: v.synthesis,
		at: v.at
	};
}

/** One case's entry, or undefined when it can't be one. `lossy` when a field had to be dropped. */
export function cleanEntry(v: unknown): { entry?: CaseProgress; lossy: boolean } {
	if (!isObj(v) || (v.status !== 'in-progress' && v.status !== 'completed')) return { lossy: true };
	let lossy = false;
	const score = (k: 'first' | 'best' | 'latest') => {
		if (v[k] === undefined) return undefined;
		const s = cleanScore(v[k]);
		if (!s) lossy = true;
		return s;
	};
	const [first, best, latest] = [score('first'), score('best'), score('latest')];
	const fix = <T>(ok: boolean, value: T, fallback: T): T => {
		if (!ok) lossy = true;
		return ok ? value : fallback;
	};
	// "completed" without a best score can't be shown as completed; it's a case that was opened.
	const completed = v.status === 'completed' && !!best;
	if (v.status === 'completed' && !best) lossy = true;
	const entry: CaseProgress = {
		status: completed ? 'completed' : 'in-progress',
		caseVersion: fix(isCount(v.caseVersion) && (v.caseVersion as number) >= 1, v.caseVersion as number, 1),
		...(first && { first }),
		...(best && { best }),
		...(latest && { latest }),
		completions: fix(isCount(v.completions), v.completions as number, completed ? 1 : 0),
		startedAt: fix(isTime(v.startedAt), v.startedAt as string, ''),
		lastActiveAt: fix(isTime(v.lastActiveAt), v.lastActiveAt as string, '')
	};
	return { entry, lossy };
}

export function cleanProgress(v: unknown): { cases: Record<string, CaseProgress>; lossy: boolean } {
	const cases: Record<string, CaseProgress> = {};
	if (!isObj(v) || v.version !== 1 || !isObj(v.cases)) return { cases, lossy: true };
	let lossy = false;
	for (const [slug, raw] of Object.entries(v.cases)) {
		const { entry, lossy: l } = cleanEntry(raw);
		lossy ||= l || !SLUG.test(slug);
		if (entry && SLUG.test(slug)) cases[slug] = entry;
	}
	return { cases, lossy };
}

export function cleanCompleted(v: unknown): CompletedAttempt | undefined {
	if (!isObj(v) || !isTime(v.completedAt)) return undefined;
	const score = cleanScore(v.score);
	const a = parseAttempt(JSON.stringify(v));
	if (!score || !a) return undefined;
	return { ...a, step: 'review', completedAt: v.completedAt, score };
}

/** Newest first, one per `completedAt`, at most HISTORY_MAX. */
export function sortHistory(list: CompletedAttempt[]): CompletedAttempt[] {
	const seen = new Set<string>();
	return [...list]
		.sort((a, b) => time(b.completedAt) - time(a.completedAt))
		.filter((h) => !seen.has(h.completedAt) && !!seen.add(h.completedAt))
		.slice(0, HISTORY_MAX);
}

export function cleanHistory(v: unknown): { list: CompletedAttempt[]; lossy: boolean } {
	if (!Array.isArray(v)) return { list: [], lossy: true };
	const clean = v.map(cleanCompleted).filter((h): h is CompletedAttempt => !!h);
	return { list: sortHistory(clean), lossy: clean.length !== v.length };
}

export function cleanActivity(v: unknown): { log: ActivityLog; lossy: boolean } {
	const log: ActivityLog = {};
	if (!isObj(v)) return { log, lossy: true };
	let lossy = false;
	for (const [day, d] of Object.entries(v)) {
		const ok = DAY.test(day) && !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) && isObj(d);
		const completed = ok && d.completed !== undefined ? d.completed : 0;
		const started = ok && d.started !== undefined ? d.started : 0;
		if (!ok || !isCount(completed) || !isCount(started)) {
			lossy = true;
			continue;
		}
		if (completed || started) log[day] = { completed, started };
	}
	return { log, lossy };
}

// ───────────────────────── Reading storage ─────────────────────────

export interface ReadResult {
	snap: Snapshot;
	/** Backup keys written while reading (unreadable or partly unreadable values). */
	backups: string[];
	/** False when storage couldn't be read at all (blocked, or no localStorage). */
	available: boolean;
}

/**
 * Reads progress, activity, drill tallies, and each case's history and unfinished attempt, for `slugs` (pass
 * the site's cases plus `storedSlugs(kv)`, so results for cases no longer on the site still go
 * into an export).
 */
export function readSnapshot(kv: KV | null, slugs: Iterable<string>, now: string): ReadResult {
	const snap = emptySnapshot();
	const backups: string[] = [];
	if (!kv) return { snap, backups, available: false };

	/** Reads and cleans one key; backs up and rewrites it when cleaning lost something. */
	function read<T>(key: string, clean: (x: unknown) => { value: T; lossy: boolean }, empty: (v: T) => boolean): T | undefined {
		const raw = kv!.getItem(key);
		if (raw === null) return undefined;
		let parsed: unknown;
		try {
			parsed = JSON.parse(raw);
		} catch {
			parsed = undefined;
		}
		const { value, lossy } = clean(parsed);
		if (lossy) {
			const b = backup(kv!, key, raw, now);
			if (b) backups.push(b);
			try {
				if (empty(value)) kv!.removeItem(key);
				else kv!.setItem(key, JSON.stringify(value));
			} catch {
				// Storage refuses writes: show the cleaned copy; the backup (if any) has the text.
			}
		}
		return value;
	}

	try {
		const cases = read(
			KEYS.progress,
			(x) => {
				const r = cleanProgress(x);
				return { value: { version: 1, cases: r.cases } as ProgressFile, lossy: r.lossy };
			},
			(f) => Object.keys(f.cases).length === 0
		);
		snap.progress = cases?.cases ?? {};
		snap.activity =
			read(
				KEYS.activity,
				(x) => {
					const r = cleanActivity(x);
					return { value: r.log, lossy: r.lossy };
				},
				(l) => Object.keys(l).length === 0
			) ?? {};
		snap.drills =
			read(
				KEYS.drills,
				(x) => {
					const r = cleanDrills(x);
					return { value: drillsFile(r.log), lossy: r.lossy };
				},
				(f) => Object.keys(f.kinds).length === 0
			)?.kinds ?? {};
		for (const slug of new Set([...slugs, ...Object.keys(snap.progress)])) {
			const h = read(
				KEYS.history(slug),
				(x) => {
					const r = cleanHistory(x);
					return { value: r.list, lossy: r.lossy };
				},
				(l) => l.length === 0
			);
			if (h?.length) snap.history[slug] = h;
			const raw = kv.getItem(KEYS.attempt(slug));
			const a = raw === null ? null : parseAttempt(raw);
			if (a) snap.attempts[slug] = a;
		}
	} catch {
		return { snap: emptySnapshot(), backups, available: false };
	}
	return { snap, backups, available: true };
}

/** Case slugs that have a history, attempt or notes key, when the storage can list its keys
 * (localStorage can; the test fakes may not). */
export function storedSlugs(kv: KV | null): string[] {
	const list = kv as (KV & { length?: number; key?: (i: number) => string | null }) | null;
	if (!list || typeof list.length !== 'number' || typeof list.key !== 'function') return [];
	const out = new Set<string>();
	try {
		for (let i = 0; i < list.length; i++) {
			const k = list.key(i) ?? '';
			for (const kind of ['history:', 'attempt:', 'notes:']) {
				const prefix = STORAGE_PREFIX + kind;
				if (k.startsWith(prefix) && SLUG.test(k.slice(prefix.length))) out.add(k.slice(prefix.length));
			}
		}
	} catch {
		// Can't list: the known slugs will have to do.
	}
	return [...out];
}

// ───────────────────────── Export, import, merge ─────────────────────────

/** Bump with a reader for the old format in parseExport. */
export const EXPORT_FORMAT = 1;
export const EXPORT_APP = 'case-atlas';

/** The export file and the transfer link's payload: progress, history, activity and drill
 * tallies, never unfinished attempts or prefs (PRODUCT.md → What is saved). `drills` was added
 * within format 1: files without it still read, and an older build ignores it. */
export interface ExportFile {
	app: typeof EXPORT_APP;
	format: typeof EXPORT_FORMAT;
	exportedAt: string;
	progress: ProgressFile;
	history: Record<string, CompletedAttempt[]>;
	activity: ActivityLog;
	drills: DrillLog;
}

export type Portable = Omit<Snapshot, 'attempts'>;

export function toExport(snap: Portable, now: string): ExportFile {
	return {
		app: EXPORT_APP,
		format: EXPORT_FORMAT,
		exportedAt: now,
		progress: { version: 1, cases: snap.progress },
		history: snap.history,
		activity: snap.activity,
		drills: snap.drills
	};
}

export class ImportError extends Error {
	override name = 'ImportError';
}

/** An export file's contents, cleaned. Throws ImportError when it isn't one this build reads. */
export function parseExport(x: unknown): Portable {
	if (!isObj(x) || x.app !== EXPORT_APP || !isCount(x.format))
		throw new ImportError("This isn't a Case Atlas progress file.");
	if (x.format > EXPORT_FORMAT)
		throw new ImportError('This file was made by a newer version of Case Atlas. Reload the page and try again.');
	const progress = cleanProgress(x.progress).cases;
	const history: Record<string, CompletedAttempt[]> = {};
	if (isObj(x.history))
		for (const [slug, list] of Object.entries(x.history)) {
			const h = cleanHistory(list).list;
			if (SLUG.test(slug) && h.length) history[slug] = h;
		}
	return { progress, history, activity: cleanActivity(x.activity).log, drills: cleanDrills({ version: 1, kinds: x.drills }).log };
}

const earlier = (a: Score | undefined, b: Score | undefined) => (!a ? b : !b ? a : time(b.at) < time(a.at) ? b : a);
const newer = (a: Score | undefined, b: Score | undefined) => (!a ? b : !b ? a : time(b.at) > time(a.at) ? b : a);
const higher = (a: Score | undefined, b: Score | undefined) => (!a ? b : !b ? a : b.total > a.total ? b : a);
const minTime = (a: string, b: string) => (!a ? b : !b ? a : time(b) < time(a) ? b : a);
const maxTime = (a: string, b: string) => (time(b) > time(a) ? b : a);

/**
 * One case's entries merged (PRODUCT.md: the higher best, the earlier first, the newer latest).
 * Scores belong to a case version, so when the versions differ the entry on the newer version
 * wins whole: the older one's scores are "earlier version" results. Ties keep `a` (this browser).
 */
export function mergeEntry(a: CaseProgress | undefined, b: CaseProgress): CaseProgress {
	if (!a) return b;
	if (a.caseVersion !== b.caseVersion) return b.caseVersion > a.caseVersion ? b : a;
	const best = higher(a.best, b.best);
	const first = earlier(a.first, b.first);
	const latest = newer(a.latest, b.latest);
	return {
		status: best ? 'completed' : 'in-progress',
		caseVersion: a.caseVersion,
		...(first && { first }),
		...(best && { best }),
		...(latest && { latest }),
		// The two counts may cover the same completions (a file exported, then imported back), so
		// they can't be added; the larger is the most that is known for sure.
		completions: Math.max(a.completions, b.completions),
		startedAt: minTime(a.startedAt, b.startedAt),
		lastActiveAt: maxTime(a.lastActiveAt, b.lastActiveAt)
	};
}

/**
 * Activity merges per day by the larger of each count, not the sum: the same days come back
 * when progress moves phone → computer → phone, and summing would count them twice. A day done
 * on both devices undercounts instead, which only softens a shade on the calendar.
 */
export function mergeDay(a: DayActivity | undefined, b: DayActivity): DayActivity {
	return a ? { completed: Math.max(a.completed, b.completed), started: Math.max(a.started, b.started) } : { ...b };
}

export interface MergeReport {
	/** Cases this browser had no record of. */
	added: number;
	/** Cases whose record changed. */
	updated: number;
	/** Cases in the file this browser already had in full. */
	unchanged: number;
	/** Completed attempts added to histories. */
	attempts: number;
	/** Days of activity added or raised. */
	activityDays: number;
	/** Drill kinds whose tally was added or raised. */
	drills: number;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function mergePortable(local: Portable, incoming: Portable): { merged: Portable; report: MergeReport } {
	const report: MergeReport = { added: 0, updated: 0, unchanged: 0, attempts: 0, activityDays: 0, drills: 0 };
	const progress = { ...local.progress };
	const history = { ...local.history };
	const activity = { ...local.activity };
	const drills = { ...local.drills };
	const slugs = new Set([...Object.keys(incoming.progress), ...Object.keys(incoming.history)]);
	for (const slug of slugs) {
		const had = local.progress[slug];
		const inc = incoming.progress[slug];
		const entry = inc ? mergeEntry(had, inc) : had;
		const before = local.history[slug] ?? [];
		const h = sortHistory([...before, ...(incoming.history[slug] ?? [])]);
		const known = new Set(before.map((x) => x.completedAt));
		const added = h.filter((x) => !known.has(x.completedAt)).length;
		report.attempts += added;
		if (entry) progress[slug] = entry;
		if (h.length) history[slug] = h;
		if (!had && entry) report.added++;
		else if (!same(had, entry) || added) report.updated++;
		else report.unchanged++;
	}
	for (const [day, d] of Object.entries(incoming.activity)) {
		const m = mergeDay(activity[day], d);
		if (!same(activity[day], m)) report.activityDays++;
		activity[day] = m;
	}
	for (const [kind, t] of Object.entries(incoming.drills)) {
		const m = mergeDrill(drills[kind], t);
		if (!same(drills[kind], m)) report.drills++;
		drills[kind] = m;
	}
	return { merged: { progress, history, activity, drills }, report };
}

/** Writes progress, histories, activity and drill tallies (attempts and prefs are not touched). */
function writePortable(kv: KV, p: Portable, before: Portable) {
	kv.setItem(KEYS.progress, JSON.stringify({ version: 1, cases: p.progress } satisfies ProgressFile));
	for (const [slug, h] of Object.entries(p.history))
		if (!same(h, before.history[slug])) kv.setItem(KEYS.history(slug), JSON.stringify(h));
	kv.setItem(KEYS.activity, JSON.stringify(p.activity));
	if (!same(p.drills, before.drills)) kv.setItem(KEYS.drills, JSON.stringify(drillsFile(p.drills)));
}

/** Merges an export file (already JSON-parsed, still untrusted) into storage. Throws ImportError,
 * or whatever storage throws when it's full. */
export function importInto(kv: KV, slugs: Iterable<string>, file: unknown, now: string): MergeReport {
	const incoming = parseExport(file);
	const all = new Set([...slugs, ...Object.keys(incoming.progress), ...Object.keys(incoming.history)]);
	const { snap } = readSnapshot(kv, all, now);
	const { merged, report } = mergePortable(snap, incoming);
	writePortable(kv, merged, snap);
	return report;
}

// ───────────────────────── Start over ─────────────────────────

/**
 * Clears progress, histories, activity, drill tallies, unfinished attempts and notes; prefs and earlier backups stay.
 * A backup of everything cleared is written first, and nothing is cleared if that write fails.
 * Returns the backup key.
 */
export function startOver(kv: KV, slugs: Iterable<string>, now: string): string {
	const all = new Set([...slugs, ...storedSlugs(kv)]);
	const { snap } = readSnapshot(kv, all, now);
	const key = KEYS.backup(`${now}:start-over`);
	const notes: Record<string, string> = {};
	for (const slug of all) {
		const raw = kv.getItem(KEYS.notes(slug));
		if (raw !== null) notes[slug] = raw;
	}
	try {
		kv.setItem(key, JSON.stringify({ ...toExport(snap, now), attempts: snap.attempts, notes }));
	} catch {
		throw new ImportError("Couldn't keep a backup copy (storage may be full), so nothing was cleared. Export first, then try again.");
	}
	kv.removeItem(KEYS.progress);
	kv.removeItem(KEYS.activity);
	kv.removeItem(KEYS.drills);
	for (const slug of all) {
		kv.removeItem(KEYS.history(slug));
		kv.removeItem(KEYS.attempt(slug));
		kv.removeItem(KEYS.notes(slug));
	}
	return key;
}

/** For the import summary: "3 cases (2 completed)". */
export function describeIncoming(p: Portable): { cases: number; completed: number; attempts: number; drills: number } {
	const entries = Object.values(p.progress);
	return {
		cases: entries.length,
		completed: entries.filter((e) => e.status === 'completed').length,
		attempts: Object.values(p.history).reduce((s, h) => s + h.length, 0),
		drills: Object.values(p.drills).reduce((s, d) => s + d.attempts, 0)
	};
}
