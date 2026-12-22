import { describe, expect, it } from 'vitest';
import { toExport } from './store.ts';
import { decodeTransfer, encodeTransfer, TransferError, transferPayload } from './transfer.ts';

const NOW = '2026-12-13T10:00:00.000Z';
const file = toExport(
	{
		progress: {
			alpha: {
				status: 'completed',
				caseVersion: 1,
				best: { total: 82, investigation: 16, answers: 44, synthesis: 22, at: NOW },
				completions: 1,
				startedAt: NOW,
				lastActiveAt: NOW
			}
		},
		history: {},
		activity: { '2026-12-13': { completed: 1, started: 1 } },
		drills: { mix: { attempts: 3, right: 2, lastAt: NOW } }
	},
	NOW
);

describe('transfer links', () => {
	it('round-trips an export through a URL-safe payload', async () => {
		const payload = await encodeTransfer(file);
		expect(payload).toMatch(/^1[A-Za-z0-9_-]+$/);
		expect(await decodeTransfer(payload)).toEqual(file);
		expect(transferPayload(`#t=${payload}`)).toBe(payload);
	});

	it('explains a cut-off or damaged link', async () => {
		const payload = await encodeTransfer(file);
		await expect(decodeTransfer('')).rejects.toThrow(TransferError);
		await expect(decodeTransfer('2abc')).rejects.toThrow("isn't complete");
		await expect(decodeTransfer(payload + '%')).rejects.toThrow("isn't complete");
		await expect(decodeTransfer(payload.slice(0, payload.length / 2))).rejects.toThrow('damaged');
	});

	it('finds the payload only in a #t= hash', () => {
		expect(transferPayload('')).toBeNull();
		expect(transferPayload('#review')).toBeNull();
		expect(transferPayload('t=abc')).toBe('abc');
	});
});
