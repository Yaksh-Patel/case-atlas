// Transfer links (PRODUCT.md → URL scheme): the export file, deflated and base64url-encoded into
// the hash of `/progress/#t=<data>`, to move progress between a phone and a computer. The hash
// never reaches a server. The payload's first character is the link format, so the encoding can
// change without breaking links already sent. Ported from SQL Atlas's transfer.ts.
import type { ExportFile } from './store.ts';

export const TRANSFER_PARAM = 't';
const FORMAT = '1';

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
	const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
	return new Uint8Array(await new Response(out).arrayBuffer());
}

function toBase64Url(bytes: Uint8Array): string {
	let bin = '';
	for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array {
	const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
	return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** The hash payload (without `#t=`). */
export async function encodeTransfer(file: ExportFile): Promise<string> {
	const json = new TextEncoder().encode(JSON.stringify(file));
	return FORMAT + toBase64Url(await pipe(json, new CompressionStream('deflate-raw')));
}

export class TransferError extends Error {
	override name = 'TransferError';
}

/** The parsed (still untrusted) file inside a payload. Throws TransferError. */
export async function decodeTransfer(payload: string): Promise<unknown> {
	if (!payload.startsWith(FORMAT) || !/^[A-Za-z0-9_-]+$/.test(payload.slice(1)))
		throw new TransferError("This transfer link isn't complete. Copy the whole link and try again.");
	try {
		const bytes = await pipe(fromBase64Url(payload.slice(1)), new DecompressionStream('deflate-raw'));
		return JSON.parse(new TextDecoder().decode(bytes));
	} catch {
		throw new TransferError('This transfer link is damaged. Copy the whole link and try again.');
	}
}

/** The payload in a location hash like `#t=…`, or null. */
export function transferPayload(hash: string): string | null {
	return new URLSearchParams(hash.replace(/^#/, '')).get(TRANSFER_PARAM);
}
