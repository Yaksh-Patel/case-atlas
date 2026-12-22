import { describe, expect, it } from 'vitest';
import type { KV } from '#lib/attempt/store.ts';
import { importInto, parseExport, readSnapshot, startOver, toExport } from '#lib/progress/store.ts';
import { decodeTransfer, encodeTransfer } from '#lib/progress/transfer.ts';
import { KEYS } from '#lib/progress/types.ts';
import { cleanDrills, mergeDrill, readDrills, recordDrill } from './progress.ts';

function memory() {
	const m = new Map<string, string>();
	const kv: KV & { m: Map<string, string> } = {
		m,
		getItem: (k) => m.get(k) ?? null,
		setItem: (k, v) => void m.set(k, v),
		removeItem: (k) => void m.delete(k)
	};
	return kv;
}
const T1 = '2026-12-20T10:00:00.000Z';
const T2 = '2026-12-21T10:00:00.000Z';

describe('drill tallies', () => {
	it('count answers per kind under their own key', () => {
		const kv = memory();
		recordDrill(kv, 'mix', true, T1);
		recordDrill(kv, 'mix', false, T2);
		recordDrill(kv, 'fee', true, T1);
		expect([...kv.m.keys()]).toEqual(['case-atlas:v1:drills']);
		expect(readDrills(kv).log).toEqual({ mix: { attempts: 2, right: 1, lastAt: T2 }, fee: { attempts: 1, right: 1, lastAt: T1 } });
	});

	it('back up unreadable data before writing over it, and keep the readable part', () => {
		const kv = memory();
		kv.setItem(KEYS.drills, JSON.stringify({ version: 1, kinds: { mix: { attempts: 1, right: 5, lastAt: T1 }, fee: { attempts: 3, right: 2, lastAt: T1 } } }));
		expect(recordDrill(kv, 'fee', false, T2)).toEqual({ fee: { attempts: 4, right: 2, lastAt: T2 } });
		expect([...kv.m.keys()].filter((k) => k.includes(':backup:'))).toHaveLength(1);
		kv.setItem(KEYS.drills, '{oops');
		expect(readDrills(kv)).toMatchObject({ log: {}, lossy: true });
		const { snap, backups } = readSnapshot(kv, [], T2);
		expect(snap.drills).toEqual({});
		expect(backups).toHaveLength(1);
		expect(kv.m.has(KEYS.drills)).toBe(false);
	});

	it('drop malformed tallies', () => {
		expect(cleanDrills(null)).toEqual({ log: {}, lossy: true });
		expect(cleanDrills({ version: 1, kinds: { mix: { attempts: -1, right: 0, lastAt: T1 }, '../x': { attempts: 1, right: 1, lastAt: T1 } } })).toEqual({ log: {}, lossy: true });
	});

	it('merge without counting the same answers twice', () => {
		const a = { attempts: 5, right: 3, lastAt: T1 };
		const b = { attempts: 2, right: 2, lastAt: T2 };
		expect(mergeDrill(undefined, b)).toEqual(b);
		expect(mergeDrill(a, b)).toEqual({ attempts: 5, right: 3, lastAt: T2 });
		expect(mergeDrill(b, a)).toEqual({ attempts: 5, right: 3, lastAt: T2 });
		expect(mergeDrill(a, a)).toEqual(a);
	});

	it('travel in the export file and the transfer link, and leave case progress alone', async () => {
		const a = memory();
		recordDrill(a, 'average', true, T1);
		const file = await decodeTransfer(await encodeTransfer(toExport(readSnapshot(a, [], T2).snap, T2)));
		const b = memory();
		expect(importInto(b, [], file, T2)).toMatchObject({ added: 0, drills: 1 });
		const { snap } = readSnapshot(b, [], T2);
		expect(snap.drills).toEqual({ average: { attempts: 1, right: 1, lastAt: T1 } });
		expect(snap.progress).toEqual({});
		expect(snap.activity).toEqual({});
		expect(importInto(b, [], file, T2)).toMatchObject({ drills: 0 });
	});

	it('a file or link made before drills existed still imports, and keeps the tallies here', () => {
		const old = { app: 'case-atlas', format: 1, exportedAt: T1, progress: { version: 1, cases: {} }, history: {}, activity: {} };
		expect(parseExport(old).drills).toEqual({});
		const kv = memory();
		const before = recordDrill(kv, 'share', false, T1);
		importInto(kv, [], old, T2);
		expect(readDrills(kv).log).toEqual(before);
	});

	it('are cleared by Start over, into its backup', () => {
		const kv = memory();
		recordDrill(kv, 'expected', true, T1);
		const key = startOver(kv, [], T2);
		expect([...kv.m.keys()]).toEqual([key]);
		expect(JSON.parse(kv.m.get(key)!).drills).toEqual({ expected: { attempts: 1, right: 1, lastAt: T1 } });
	});
});
