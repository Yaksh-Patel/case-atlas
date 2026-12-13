import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// WCAG 2.x contrast checks for the colour pairs the UI actually uses, in both themes (copied from
// SQL Atlas, editor pairs removed, Case Atlas pairs added). Reads tokens.css itself so the CSS
// stays the only source of the values.

type Rgb = [number, number, number];
type Theme = Record<string, string>;

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

function block(selector: string): Theme {
	const start = css.indexOf(`${selector} {`);
	if (start < 0) throw new Error(`no ${selector} block in tokens.css`);
	const body = css.slice(start, css.indexOf('\n}', start));
	const out: Theme = {};
	for (const m of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
	return out;
}

const light = block(':root');
const dark = { ...light, ...block("[data-theme='dark']") };
const themes: [string, Theme][] = [
	['light', light],
	['dark', dark]
];

/** Resolve a token to an opaque colour; translucent colours are blended over `under`. */
function colour(theme: Theme, name: string, under?: Rgb): Rgb {
	let value = theme[name];
	for (let i = 0; value?.startsWith('var('); i++) {
		if (i > 5) throw new Error(`var() loop at ${name}`);
		value = theme[value.slice(4, -1).trim()];
	}
	if (!value) throw new Error(`token ${name} not defined`);
	const hex = value.match(/^#([0-9a-f]{6})$/i);
	if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) as Rgb;
	const rgba = value.match(/^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/);
	if (!rgba) throw new Error(`can't read ${name}: ${value}`);
	const [r, g, b, a] = rgba.slice(1).map(Number);
	const base = under ?? colour(theme, '--surface');
	return [r, g, b].map((v, i) => Math.round(v * a + base[i] * (1 - a))) as Rgb;
}

function luminance([r, g, b]: Rgb): number {
	const lin = (c: number) => {
		const s = c / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: Rgb, b: Rgb): number {
	const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
	return (x + 0.05) / (y + 0.05);
}

/** [foreground, background, minimum ratio]. Backgrounds that are translucent sit on --surface. */
const pairs: [string, string, number][] = [
	['--text', '--bg', 7],
	['--text', '--surface', 7],
	['--text', '--surface-2', 7],
	['--text-muted', '--surface', 4.5],
	['--text-muted', '--surface-2', 4.5],
	['--text-muted', '--bg', 4.5],
	['--text-muted', '--bg-alt', 4.5],
	['--text-faint', '--surface', 4.5],
	['--text-faint', '--bg', 4.5],
	['--text-faint', '--bg-alt', 4.5],
	['--text-faint', '--code-bg', 4.5],
	['--accent', '--surface', 4.5],
	['--accent', '--bg', 4.5],
	['--accent', '--bg-alt', 4.5],
	['--accent', '--accent-soft', 4.5],
	['--on-accent', '--accent', 4.5],
	['--on-pass', '--pass', 4.5],
	['--text', '--band', 7],
	// Difficulty and verdict text, on the page, on cards and on their own pill backgrounds.
	...['easy', 'medium', 'hard', 'pass', 'fail', 'warn'].flatMap((k): [string, string, number][] => [
		[`--${k}`, '--surface', 4.5],
		[`--${k}`, '--bg', 4.5],
		[`--${k}`, `--${k}-soft`, 4.5]
	]),
	// Graphics (WCAG 1.4.11, 3:1): chart series, budget tokens, the accent-2 second series, on the
	// surfaces they are drawn on (DESIGN.md §1).
	...['--series-before', '--series-after', '--series-alt', '--token'].flatMap((k): [string, string, number][] => [
		[k, '--surface', 3],
		[k, '--surface-2', 3],
		[k, '--bg', 3]
	])
];

describe('theme tokens meet WCAG AA', () => {
	for (const [name, theme] of themes) {
		for (const [fg, bg, min] of pairs) {
			it(`${name}: ${fg} on ${bg} ≥ ${min}`, () => {
				const back = colour(theme, bg);
				const ratio = contrast(colour(theme, fg, back), back);
				expect(ratio, `${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(min);
			});
		}
	}
});

describe('the two chart series stay apart', () => {
	// Before and after sit side by side in every paired bar; they need to differ by more than hue.
	for (const [name, theme] of themes) {
		it(`${name}: --series-before vs --series-after ≥ 1.4`, () => {
			const r = contrast(colour(theme, '--series-before'), colour(theme, '--series-after'));
			expect(r, `${r.toFixed(2)}:1`).toBeGreaterThanOrEqual(1.4);
		});
	}
});

describe('pills stay readable on a hovered row', () => {
	// Hovered rows turn --bg-alt; a pill's translucent background then blends over that.
	for (const [name, theme] of themes) {
		for (const k of ['easy', 'medium', 'hard', 'pass', 'fail', 'warn']) {
			it(`${name}: --${k} on --${k}-soft over --bg-alt ≥ 4.5`, () => {
				const back = colour(theme, `--${k}-soft`, colour(theme, '--bg-alt'));
				const ratio = contrast(colour(theme, `--${k}`, back), back);
				expect(ratio, `${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
			});
		}
	}
});

describe('difficulty colours stay apart from the accent', () => {
	for (const [name, theme] of themes) {
		it(`${name}: easy and accent differ in hue`, () => {
			const hue = ([r, g, b]: Rgb) => {
				const max = Math.max(r, g, b);
				const min = Math.min(r, g, b);
				const d = max - min;
				if (d === 0) return 0;
				if (max === r) return (60 * ((g - b) / d) + 360) % 360;
				if (max === g) return 60 * ((b - r) / d) + 120;
				return 60 * ((r - g) / d) + 240;
			};
			const gap = Math.abs(hue(colour(theme, '--easy')) - hue(colour(theme, '--accent')));
			expect(gap).toBeGreaterThanOrEqual(20);
		});
	}
});

describe('Case Atlas layout tokens', () => {
	it('has the type scale, spacing and touch sizes DESIGN.md §1 lists', () => {
		const px = (k: string) => {
			const v = light[k];
			if (!v) throw new Error(`${k} missing`);
			return v.endsWith('rem') ? parseFloat(v) * 16 : parseFloat(v);
		};
		expect([12, 13, 14, 16, 20, 26, 34, 44].map((n) => px(`--fs-${n}`))).toEqual([12, 13, 14, 16, 20, 26, 34, 44]);
		expect([1, 2, 3, 4, 5, 6, 7].map((n) => px(`--sp-${n}`))).toEqual([4, 8, 12, 16, 24, 32, 48]);
		expect(px('--tap')).toBe(44);
		expect(px('--dock-h')).toBe(56);
		expect(px('--bar-h')).toBe(52);
		expect(light['--dur-reveal']).toBe('480ms');
		expect(light['--dur-count']).toBe('600ms');
	});
});
