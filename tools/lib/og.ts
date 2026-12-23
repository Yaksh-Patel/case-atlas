/**
 * Open Graph cards (1200×630 PNG): satori lays out a React-like element tree as SVG, resvg
 * rasterises it. Fonts come from the static @fontsource packages (satori reads .woff, not the
 * .woff2 the site uses), so nothing depends on system fonts and CI renders the same pixels.
 * Colours are the light theme's tokens (src/lib/styles/tokens.css, docs/DESIGN.md).
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Resvg } from '@resvg/resvg-js';
import satori, { type Font } from 'satori';
import { OG_IMAGE } from '../../src/lib/site.ts';

export type Difficulty = 'easy' | 'medium' | 'hard';

const T = {
	bg: '#f6f8f9',
	surface: '#ffffff',
	border: '#dce3e8',
	text: '#0c1317',
	muted: '#56676f',
	faint: '#616d75',
	accent: '#00786a',
	accentLine: 'rgba(0, 120, 106, 0.22)',
	mesh: 'rgba(12, 19, 23, 0.055)',
	markBg: '#0c1317',
	markFg: '#33d6bb'
};

const DIFF: Record<Difficulty, { label: string; fg: string; soft: string; line: string }> = {
	easy: { label: 'Easy', fg: '#127538', soft: 'rgba(18, 117, 56, 0.1)', line: 'rgba(18, 117, 56, 0.3)' },
	medium: { label: 'Medium', fg: '#925a00', soft: 'rgba(146, 90, 0, 0.1)', line: 'rgba(146, 90, 0, 0.3)' },
	hard: { label: 'Hard', fg: '#be3236', soft: 'rgba(190, 50, 54, 0.1)', line: 'rgba(190, 50, 54, 0.3)' }
};

const DISPLAY = 'Space Grotesk';
const BODY = 'IBM Plex Sans';
const MONO = 'JetBrains Mono';

export function loadFonts(): Font[] {
	const require = createRequire(import.meta.url);
	const font = (pkg: string, file: string, name: string, weight: Font['weight']): Font => ({
		name,
		weight,
		style: 'normal',
		data: readFileSync(require.resolve(`@fontsource/${pkg}/files/${file}`))
	});
	return [
		font('space-grotesk', 'space-grotesk-latin-500-normal.woff', DISPLAY, 500),
		font('space-grotesk', 'space-grotesk-latin-700-normal.woff', DISPLAY, 700),
		font('ibm-plex-sans', 'ibm-plex-sans-latin-400-normal.woff', BODY, 400),
		font('ibm-plex-sans', 'ibm-plex-sans-latin-500-normal.woff', BODY, 500),
		font('ibm-plex-sans', 'ibm-plex-sans-latin-600-normal.woff', BODY, 600),
		font('jetbrains-mono', 'jetbrains-mono-latin-500-normal.woff', MONO, 500),
		font('jetbrains-mono', 'jetbrains-mono-latin-700-normal.woff', MONO, 700)
	];
}

// ---- A tiny element builder (satori takes React-like objects; no JSX needed) ----

type Style = Record<string, string | number>;
type Child = Node | string;
interface Node {
	type: string;
	props: Record<string, unknown> & { style?: Style; children?: Child | Child[] };
}

function h(type: string, style: Style, ...children: Child[]): Node {
	return { type, props: { style: { display: 'flex', ...style }, children } };
}

function svg(attrs: Record<string, unknown>, ...children: Node[]): Node {
	return { type: 'svg', props: { xmlns: 'http://www.w3.org/2000/svg', ...attrs, children } };
}
const el = (type: string, attrs: Record<string, unknown>): Node => ({ type, props: attrs });

/** The bars-and-magnifier mark (BrandMark / favicon.svg), on its dark tile. */
const markParts = (stroke: string, bar: string, lens: string): Node[] => [
	el('rect', { x: 12, y: 34, width: 8, height: 18, rx: 2, fill: bar }),
	el('rect', { x: 24, y: 24, width: 8, height: 28, rx: 2, fill: bar }),
	el('rect', { x: 36, y: 40, width: 8, height: 12, rx: 2, fill: bar }),
	el('circle', { cx: 36, cy: 24, r: 12, fill: lens, stroke, 'stroke-width': 4 }),
	el('path', { d: 'M44.5 32.5 53 41', stroke, 'stroke-width': 5, 'stroke-linecap': 'round' })
];

function brandTile(size: number): Node {
	return h(
		'div',
		{
			width: size,
			height: size,
			borderRadius: size / 4,
			background: T.markBg,
			alignItems: 'center',
			justifyContent: 'center'
		},
		svg({ width: size, height: size, viewBox: '0 0 64 64' }, ...markParts(T.markFg, 'rgba(51, 214, 187, 0.55)', 'none'))
	);
}

/** Large faint bars under a magnifier, bleeding off the right edge. */
function backdropMark(): Node {
	const line = { fill: 'rgba(0, 120, 106, 0.05)', stroke: T.accentLine, 'stroke-width': 0.35 };
	return h(
		'div',
		{ position: 'absolute', right: -60, top: 170, width: 620, height: 520 },
		svg(
			{ width: 620, height: 520, viewBox: '0 0 62 52' },
			el('rect', { x: 4, y: 30, width: 9, height: 30, rx: 1.5, ...line }),
			el('rect', { x: 17, y: 16, width: 9, height: 44, rx: 1.5, ...line }),
			el('rect', { x: 30, y: 36, width: 9, height: 24, rx: 1.5, ...line }),
			el('rect', { x: 43, y: 22, width: 9, height: 38, rx: 1.5, ...line }),
			el('circle', { cx: 34, cy: 19, r: 15, ...line, 'stroke-width': 0.6 }),
			el('path', { d: 'M44.8 29.8 56 41', fill: 'none', stroke: T.accentLine, 'stroke-width': 1.4, 'stroke-linecap': 'round' })
		)
	);
}

function header(host: string): Node {
	return h(
		'div',
		{ alignItems: 'center', justifyContent: 'space-between', width: '100%' },
		h(
			'div',
			{ alignItems: 'center', gap: 18 },
			brandTile(56),
			h(
				'div',
				{ fontFamily: MONO, fontWeight: 700, fontSize: 32, color: T.text, letterSpacing: -0.5 },
				h('span', { color: T.accent }, 'Case'),
				h('span', { marginLeft: 12 }, 'Atlas')
			)
		),
		h('div', { fontFamily: MONO, fontWeight: 500, fontSize: 20, color: T.faint }, host)
	);
}

function pill(text: string, fg: string, bg: string, border = 'transparent'): Node {
	return h(
		'div',
		{
			fontFamily: BODY,
			fontWeight: 600,
			fontSize: 24,
			color: fg,
			background: bg,
			border: `2px solid ${border}`,
			borderRadius: 999,
			padding: '8px 22px',
			whiteSpace: 'nowrap'
		},
		text
	);
}

const chip = (text: string) => pill(text, T.muted, T.surface, T.border);

function frame(...children: Node[]): Node {
	return h(
		'div',
		{
			position: 'relative',
			width: OG_IMAGE.width,
			height: OG_IMAGE.height,
			background: T.bg,
			overflow: 'hidden'
		},
		// Grid, as on the personal site's hero, fading out towards the text on the left.
		h('div', {
			position: 'absolute',
			inset: 0,
			backgroundImage: `linear-gradient(${T.mesh} 1px, transparent 1px), linear-gradient(90deg, ${T.mesh} 1px, transparent 1px)`,
			backgroundSize: '44px 44px'
		}),
		h('div', {
			position: 'absolute',
			inset: 0,
			backgroundImage: `linear-gradient(90deg, ${T.bg} 18%, rgba(246, 248, 249, 0.55) 62%, rgba(246, 248, 249, 0) 100%)`
		}),
		h('div', {
			position: 'absolute',
			inset: 0,
			backgroundImage: 'radial-gradient(circle at 92% 8%, rgba(0, 120, 106, 0.13), rgba(0, 120, 106, 0) 46%)'
		}),
		backdropMark(),
		// Accent rule along the top edge.
		h('div', { position: 'absolute', left: 0, top: 0, width: '100%', height: 8, background: T.accent }),
		h(
			'div',
			{
				position: 'absolute',
				inset: 0,
				flexDirection: 'column',
				justifyContent: 'space-between',
				padding: '64px 76px 68px'
			},
			...children
		)
	);
}

export interface CaseCard {
	id: string;
	title: string;
	difficulty: Difficulty;
	/** Type and industry names, and the minutes a case takes. */
	type: string;
	industry: string;
	minutes: number;
}

export function caseCard(c: CaseCard, host: string): Node {
	const d = DIFF[c.difficulty];
	const size = c.title.length > 40 ? 66 : c.title.length > 28 ? 74 : 82;
	return frame(
		header(host),
		h(
			'div',
			{ flexDirection: 'column', gap: 18, maxWidth: 980 },
			h(
				'div',
				{ fontFamily: MONO, fontWeight: 500, fontSize: 26, color: T.accent, letterSpacing: 3 },
				`CASE ${c.id} · ${c.type.toUpperCase()}`
			),
			h(
				'div',
				{
					fontFamily: DISPLAY,
					fontWeight: 700,
					fontSize: size,
					lineHeight: 1.08,
					letterSpacing: -size * 0.025,
					color: T.text,
					// Even lines, so a title never ends on the tail of a hyphenated word.
					textWrap: 'balance'
				},
				c.title
			)
		),
		h('div', { alignItems: 'center', gap: 14 }, pill(d.label, d.fg, d.soft, d.line), chip(c.industry), chip(`${c.minutes} min`))
	);
}

export interface SiteCard {
	cases: number;
	types: number;
	industries: number;
}

export function siteCard(s: SiteCard, host: string): Node {
	return frame(
		header(host),
		h(
			'div',
			{ flexDirection: 'column', gap: 22, maxWidth: 900 },
			h(
				'div',
				{
					fontFamily: DISPLAY,
					fontWeight: 700,
					fontSize: 80,
					lineHeight: 1.04,
					letterSpacing: -2,
					color: T.text,
					flexWrap: 'wrap'
				},
				'Practise',
				h('span', { color: T.accent, margin: '0 22px' }, 'analytics'),
				'cases.'
			),
			h(
				'div',
				{ fontFamily: BODY, fontWeight: 400, fontSize: 30, lineHeight: 1.4, color: T.muted, maxWidth: 800 },
				'Pick which data to open, commit to an answer, then see how the numbers work out. Free, no sign-up.'
			)
		),
		h(
			'div',
			{ alignItems: 'center', gap: 14 },
			chip(`${s.cases} cases`),
			chip(`${s.types} case types`),
			chip(`${s.industries} industries`)
		)
	);
}

/** Lays out and rasterises one card. */
export async function renderPng(node: Node, fonts: Font[]): Promise<Buffer> {
	const markup = await satori(node as Parameters<typeof satori>[0], {
		width: OG_IMAGE.width,
		height: OG_IMAGE.height,
		fonts
	});
	return new Resvg(markup, { fitTo: { mode: 'original' }, font: { loadSystemFonts: false } })
		.render()
		.asPng();
}
