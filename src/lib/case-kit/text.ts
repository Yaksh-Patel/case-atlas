import { display, type Fmt } from './format.ts';
import type { Fact } from './types.ts';

const PLACEHOLDER = /\{\{\s*([\w.-]+)\s*(?:\|\s*(\w+)\s*)?\}\}/g;

/** Replace {{fact}} / {{fact|fmt}}; unknown facts are collected, not thrown. */
export function render(text: string, facts: Record<string, Fact>, missing: string[] = []): string {
	return text.replace(PLACEHOLDER, (_, name: string, fmt?: string) => {
		const f = facts[name];
		if (!f) {
			missing.push(name);
			return `{{${name}}}`;
		}
		return display(f.value, (fmt as Fmt) ?? f.format);
	});
}

export function placeholders(text: string): string[] {
	return [...text.matchAll(PLACEHOLDER)].map((m) => m[1]);
}

/**
 * The numeral lint: prose may not contain a typed digit. Placeholders are removed first, then
 * each allowed phrase (e.g. "3-D Secure"). Returns the offending snippets.
 */
export function bareNumerals(text: string, allow: string[] = []): string[] {
	let s = text.replace(PLACEHOLDER, ' ');
	for (const a of allow) s = s.split(a).join(' ');
	const hits: string[] = [];
	for (const m of s.matchAll(/\d/g)) {
		const i = m.index ?? 0;
		hits.push(s.slice(Math.max(0, i - 20), i + 20).replace(/\s+/g, ' ').trim());
	}
	return hits;
}
