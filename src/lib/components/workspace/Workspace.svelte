<script lang="ts">
	// The case workspace (PRODUCT.md → The case flow; DESIGN.md §3): Brief, Investigate, Answer and
	// Review.
	//
	// One DOM for every width; CSS arranges it. ≥ 1280: three pane cards (Case file · Evidence ·
	// Desk), each scrolling itself. 1024–1279: Brief / Evidence tabs on the left, Desk on the right.
	// < 1024: the page scrolls, one step at a time, with the bottom dock and a primary action bar.
	// `mode` (from matchMedia) only decides behaviour and ARIA roles, never layout, so the
	// prerendered page is laid out right before any script runs. Two exceptions at ≥ 1280: on the
	// Brief step the Case file takes the centre as well, and later the learner can fold it to a rail.
	// `data-boot` (a tiny inline script) picks the right one of those before hydration on a resume.
	//
	// The step on screen (`view`) is separate from how far the attempt has got (`current`): you can
	// look back at earlier steps, never undo them. Each step change is a history entry (#brief,
	// #investigate, #answer, #review) so Back returns to the previous step; a step not reached
	// falls back to the current one.
	//
	// What's on show is `session.record`: the attempt in progress, or else the completed one (just
	// finished here, or the latest from history when a completed case is opened: its Review,
	// read-only, with Retry).
	import { onMount, tick } from 'svelte';
	import { fly } from 'svelte/transition';
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import type { CaseJson } from '#lib/cases/data.ts';
	import { cases, industryName, typeInfo } from '#lib/cases/data.ts';
	import { AttemptSession } from '#lib/attempt/session.svelte.ts';
	import { NotesSession } from '#lib/notes.svelte.ts';
	import { currentStep, firstOpen, isReached, parseHash, resolveView, type Mark } from '#lib/attempt/store.ts';
	import { ms, reducedMotion } from '#lib/motion.ts';
	import { PREFS_KEY, readPrefs, writePrefs } from '#lib/prefs.ts';
	import { KEYS, STEPS, type Step } from '#lib/progress/types.ts';
	import {
		fmtPoints,
		bestSetting,
		isChoice,
		isNumeric,
		isPolicy,
		isRanking,
		keyWithUnit,
		settingFrom,
		settingText,
		orderables,
		parseDraft,
		questionCredit,
		verdictKind,
		validOrder,
		VERDICT_WORD,
		wrongSign,
		type AnswerValue
	} from '#lib/questions/logic.ts';
	import { scoreParts, SHARES, tier } from '#lib/scoring/score.ts';
	import ChoiceQuestion from '#lib/components/questions/ChoiceQuestion.svelte';
	import EvidenceSheet from '#lib/components/questions/EvidenceSheet.svelte';
	import NumericQuestion from '#lib/components/questions/NumericQuestion.svelte';
	import PolicySimulator from '#lib/components/questions/PolicySimulator.svelte';
	import QuestionShell, { type Pip } from '#lib/components/questions/QuestionShell.svelte';
	import RankingQuestion from '#lib/components/questions/RankingQuestion.svelte';
	import VerdictBlock from '#lib/components/questions/VerdictBlock.svelte';
	import HypothesisBoard from '#lib/components/review/HypothesisBoard.svelte';
	import ModelAnswerCard from '#lib/components/review/ModelAnswerCard.svelte';
	import NextActions from '#lib/components/review/NextActions.svelte';
	import RubricCard from '#lib/components/review/RubricCard.svelte';
	import ScoreCard from '#lib/components/review/ScoreCard.svelte';
	import SummaryBox from '#lib/components/review/SummaryBox.svelte';
	import YourAnswers from '#lib/components/review/YourAnswers.svelte';
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import BrandMark from '#lib/components/BrandMark.svelte';
	import EmptyCut from '#lib/components/EmptyCut.svelte';
	import ThemeToggle from '#lib/components/ThemeToggle.svelte';
	import TypeIcon from '#lib/components/TypeIcon.svelte';
	import SliceCard from '#lib/components/views/SliceCard.svelte';
	import BottomDock from './BottomDock.svelte';
	import BudgetMeter from './BudgetMeter.svelte';
	import CommitBar from './CommitBar.svelte';
	import CutCard from './CutCard.svelte';
	import KpiStrip from './KpiStrip.svelte';
	import NotesField from './NotesField.svelte';
	import Stepper from './Stepper.svelte';
	import WorkspaceMenu from './WorkspaceMenu.svelte';
	import { STEP_LABEL } from './steps.ts';

	let { c }: { c: CaseJson } = $props();

	// The route keys this component by slug, so the case never changes under it.
	const session = makeSession();
	function makeSession() {
		return new AttemptSession({
			slug: c.slug,
			version: c.version,
			budget: c.budget,
			cutIds: c.cuts.map((x) => x.id),
			questionIds: c.questions.map((q) => q.id),
			orders: orderables(c.questions),
			scoring: c
		});
	}

	// Scratch notes: a card under the case file at ≥ 1024, a sheet from the bar's Notes button below.
	const notes = makeNotes();
	function makeNotes() {
		return new NotesSession(c.slug);
	}
	// Folded on a first visit, so the brief gets the room; after that, open, or as last left.
	let notesFolded = $state(true);
	let notesSheet = $state(false);
	/** What opened the sheet: the bar's button, or the rail's. */
	let notesTrigger = $state<HTMLElement | null>(null);
	function openNotes(e: MouseEvent) {
		notesTrigger = e.currentTarget as HTMLElement;
		notesSheet = true;
	}
	function foldNotes() {
		notesFolded = !notesFolded;
		writePrefs({ notesFolded });
	}

	type Mode = 'three' | 'two' | 'stack';
	let mode = $state<Mode>('three');
	let viewReq = $state<Step>('brief');
	let leftTab = $state<'brief' | 'evidence'>('brief');
	let expanded = $state<Record<string, boolean>>({});
	let justOpened = $state<string | null>(null);
	let popped = $state(-1);
	let announcement = $state('');
	let keyboardOpen = $state(false);
	let showIntro = $state(false);
	let actionH = $state(0);
	/** The action bar is showing the unspent-token warning. */
	let warning = $state(false);
	let narrow = $state(false);

	/** ≥ 1280: the Case file is folded to a rail (never on the Brief step, where it is the page). */
	let fileFolded = $state(false);
	/** Prerendered page, before hydration: 'steps' (or 'rail') when a later step will open. */
	let boot = $state(typeof document === 'undefined' ? undefined : document.querySelector<HTMLElement>('[data-ws]')?.dataset.boot);
	const bootScript = makeBootScript();
	function makeBootScript() {
		const [attemptKey, historyKey, prefsKey] = [KEYS.attempt(c.slug), KEYS.history(c.slug), PREFS_KEY].map((k) => JSON.stringify(k));
		return `<script>(function(w){try{var g=function(k){return JSON.parse(localStorage.getItem(k)||'null')},a=g(${attemptKey})||(g(${historyKey})||[])[0];if(a&&a.caseVersion===${c.version}&&location.hash!=='#brief')w.dataset.boot=(g(${prefsKey})||{}).fileFolded?'rail':'steps'}catch(e){}})(document.currentScript.parentElement)<\/script>`;
	}

	const attempt = $derived(session.record);
	const current = $derived(currentStep(attempt));
	const view = $derived(resolveView(viewReq, attempt));
	const rail = $derived(fileFolded && view !== 'brief');
	const left = $derived(session.left);
	const committed = $derived(!!attempt?.committedAt);
	const byId = $derived(new Map(c.cuts.map((x) => [x.id, x])));
	const opened = $derived((attempt?.cuts ?? []).map((id) => byId.get(id)).filter((x) => !!x));
	const unopened = $derived(c.cuts.filter((x) => !attempt?.cuts.includes(x.id)));
	const type = $derived(typeInfo(c.type));
	const difficulty = $derived(c.difficulty.charAt(0).toUpperCase() + c.difficulty.slice(1));
	// The brief's ask, extracted at build time (case-kit/build.ts); the Desk repeats it beside Start.
	const ask = $derived(c.ask);
	const tokens = (n: number) => `${n} token${n === 1 ? '' : 's'}`;

	// ── Answer ──
	const qids = $derived(c.questions.map((q) => q.id));
	/** A question picked by its pip (or kept on screen after Lock in until Next); else the next open one. */
	let qPick = $state<number | null>(null);
	let qError = $state<string | null>(null);
	let sheetOpen = $state(false);
	let sheetTrigger = $state<HTMLElement | null>(null);
	const openId = $derived(attempt ? firstOpen(attempt, qids) : null);
	const openIdx = $derived(openId ? qids.indexOf(openId) : -1);
	const qIdx = $derived(qPick ?? (openIdx >= 0 ? openIdx : qids.length - 1));
	const q = $derived(c.questions[qIdx]);
	const qLocked = $derived(attempt?.answers[q.id]);
	const qDraft = $derived(attempt?.drafts[q.id]);
	const answerShare = $derived((c.cuts.length ? SHARES.withCuts : SHARES.noCuts).answers);
	const questionPoints = $derived(c.questions.reduce((s, x) => s + x.points, 0) || 1);
	const maxPoints = (points: number) => (answerShare * points) / questionPoints;
	/** Lock in → Next question → … → Continue to review: one button, so focus stays on it. */
	const answerStep = $derived<'lock' | 'next' | 'review'>(!qLocked ? 'lock' : openIdx >= 0 ? 'next' : 'review');
	const ANSWER_LABEL = { lock: 'Lock in', next: 'Next question', review: 'Continue to review' } as const;
	const rankOrder = $derived.by(() => {
		if (!isRanking(q)) return [];
		const ids = q.items.map((i) => i.id);
		if (validOrder(qDraft, ids)) return qDraft;
		const stored = attempt?.optionOrder[q.id];
		return validOrder(stored, ids) ? stored : ids;
	});
	const pips = $derived<Pip[]>(
		c.questions.map((x, i) => {
			const a = attempt?.answers[x.id];
			return a ? { state: 'locked', kind: verdictKind(a.credit) } : i === openIdx ? { state: 'open' } : { state: 'ahead' };
		})
	);

	// ── Review ──
	const parts = $derived(attempt ? scoreParts(c, attempt) : null);
	const revealed = $derived(!!attempt?.revealedAt);
	/** The record on show is completed (no attempt in progress). */
	const done = $derived(!session.attempt && !!session.completed);
	/** The score was shown in this visit: the score card plays its reveal. */
	let revealedNow = $state(false);
	/** Every-cut cards in the debrief, collapsed until opened. */
	let reviewOpen = $state<Record<string, boolean>>({});
	/** ≥ 1024, once the score is shown: the Evidence pane is the debrief column. */
	const debriefShown = $derived(view === 'review' && revealed && mode !== 'stack');
	const nextCase = $derived.by(() => {
		const sorted = [...cases].sort((a, b) => a.id.localeCompare(b.id));
		const at = sorted.findIndex((x) => x.slug === c.slug);
		const n = at >= 0 ? sorted[at + 1] : undefined;
		return n ? { slug: n.slug, id: n.id, title: n.title } : null;
	});
	/** "First attempt 62 · Best 81", on any attempt after the first completion. */
	const scoreHistory = $derived.by(() => {
		const p = session.progress;
		if (!p?.first || !p.best || p.caseVersion !== c.version) return null;
		if (done && session.completed && p.first.at === session.completed.score.at) return null;
		return { first: Math.round(p.first.total), best: Math.round(p.best.total) };
	});
	// Confetti plays once: the flag drops after the burst, so a re-render doesn't throw it again.
	$effect(() => {
		if (!session.celebrate) return;
		const t = setTimeout(() => (session.celebrate = false), 1500);
		return () => clearTimeout(t);
	});

	/** The stack layout's primary action for the step on screen, if it has one. */
	const action = $derived.by(() => {
		if (view === 'brief') return attempt ? 'back' : 'start';
		if (view === 'investigate') return committed ? 'to-answer' : opened.length ? 'commit' : null;
		if (view === 'answer') return 'answer';
		return !revealed ? 'reveal' : done ? 'next' : null;
	});

	onMount(() => {
		session.load();
		notes.load();
		notesFolded = readPrefs().notesFolded ?? (session.firstEver && !notes.text.trim());
		fileFolded = readPrefs().fileFolded ?? false;
		showIntro = !readPrefs().introSeen && session.firstEver;

		const three = matchMedia('(min-width: 1280px)');
		const two = matchMedia('(min-width: 1024px)');
		const phone = matchMedia('(max-width: 599px)');
		const setMode = () => {
			mode = three.matches ? 'three' : two.matches ? 'two' : 'stack';
			narrow = phone.matches;
		};
		setMode();
		three.addEventListener('change', setMode);
		two.addEventListener('change', setMode);
		phone.addEventListener('change', setMode);

		const a = session.record;
		if (a?.cuts.length) {
			leftTab = 'evidence';
			expanded = Object.fromEntries(a.cuts.map((id, i) => [id, mode !== 'stack' || i === a.cuts.length - 1]));
		}

		// The first history entry gets its step in the hash, so Back from the next step lands on it.
		const h = parseHash(location.hash);
		if (h && 'cut' in h && a?.cuts.includes(h.cut)) {
			viewReq = mode === 'stack' ? 'investigate' : currentStep(a);
			history.replaceState(history.state, '', location.href);
			tick().then(() => showCut(h.cut));
		} else {
			viewReq = resolveView(h && 'step' in h ? h.step : null, a);
			history.replaceState(history.state, '', `#${resolveView(viewReq, a)}`);
		}
		boot = undefined;

		// Stack layout: the sticky bar and budget bar, and the dock and action bar, must not cover
		// what focus or scrollIntoView brings into view. Landscape phones' bar scrolls away.
		const root = document.documentElement.style;
		const short = matchMedia('(max-height: 499px)');
		const pad = () => {
			root.scrollPaddingTop = short.matches ? '48px' : 'calc(var(--bar-h) + 48px)';
			root.scrollPaddingBottom = short.matches ? '76px' : 'calc(var(--dock-h) + 88px)';
		};
		pad();
		short.addEventListener('change', pad);

		const vv = window.visualViewport;
		const onViewport = () => {
			const field = document.activeElement?.matches('input, textarea, select, [contenteditable="true"]') ?? false;
			keyboardOpen = !!vv && field && innerHeight - vv.height > 150;
		};
		vv?.addEventListener('resize', onViewport);
		const flush = () => {
			session.flush();
			notes.flush();
		};
		addEventListener('pagehide', flush);
		document.addEventListener('visibilitychange', flush);

		return () => {
			three.removeEventListener('change', setMode);
			two.removeEventListener('change', setMode);
			phone.removeEventListener('change', setMode);
			vv?.removeEventListener('resize', onViewport);
			removeEventListener('pagehide', flush);
			document.removeEventListener('visibilitychange', flush);
			short.removeEventListener('change', pad);
			root.scrollPaddingTop = '';
			root.scrollPaddingBottom = '';
			session.flush();
			notes.flush();
		};
	});

	// ───────────────────────── Moving between steps ─────────────────────────

	async function go(step: Step) {
		const next = resolveView(step, session.record);
		// After a Retry the view already resolves to the new step; the URL still needs it.
		if (next !== view || location.hash !== `#${next}`) {
			const play = paneMove();
			viewReq = next;
			tick().then(play);
			try {
				await goto(`#${next}`, { shallow: true, state: { step: next } });
			} catch {
				history.pushState(history.state, '', `#${next}`);
			}
		}
		await settle(next);
	}

	/** After a step change: the top of the stack, and focus on the new step's heading. */
	async function settle(step: Step) {
		await tick();
		if (mode === 'stack') scrollTo({ top: 0 });
		// Where the brief is the page (the stack, and the centre at ≥ 1280), focus starts there.
		const id = step === 'brief' && mode !== 'two' ? 'casefile-h' : step === 'investigate' && mode === 'stack' ? 'evidence-h' : 'desk-h';
		document.getElementById(id)?.focus({ preventScroll: mode === 'stack' });
	}

	/**
	 * ≥ 1280, entering or leaving the Brief step: the Case file slides between the centre and its
	 * column while Evidence fades in. Call before the change; run what it returns once the DOM has it.
	 */
	function paneMove(): () => void {
		const ws = document.querySelector<HTMLElement>('[data-ws]');
		const file = document.getElementById('pane-casefile');
		if (mode !== 'three' || !ws || !file) return () => {};
		const was = ws.dataset.view === 'brief';
		const from = file.getBoundingClientRect();
		return () => {
			const now = ws.dataset.view === 'brief';
			if (was === now) return;
			file.scrollTop = 0;
			if (reducedMotion()) return;
			const easing = 'cubic-bezier(0.22, 0.61, 0.36, 1)';
			if (now) {
				file.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing });
				return;
			}
			const to = file.getBoundingClientRect();
			const dx = from.left + from.width / 2 - to.left - to.width / 2;
			if (to.width) file.animate([{ opacity: 0.4, transform: `translateX(${dx}px)` }, { opacity: 1, transform: 'none' }], { duration: 320, easing });
			document.getElementById('pane-evidence')?.animate([{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing });
		};
	}

	/** Folds the Case file to its rail and back. The rail's button goes as it opens: focus the file. */
	async function foldFile(fromRail = false) {
		fileFolded = !fileFolded;
		writePrefs({ fileFolded });
		if (!fromRail) return;
		await tick();
		document.getElementById('casefile-h')?.focus();
	}

	// Back / Forward (and a hash typed into the address bar). Locked state never rolls back:
	// only the step on screen follows the URL.
	function onPop() {
		const h = parseHash(location.hash);
		if (h && 'cut' in h) {
			if (session.record?.cuts.includes(h.cut)) {
				if (mode === 'stack') viewReq = 'investigate';
				tick().then(() => showCut(h.cut));
			}
			return;
		}
		const next = resolveView(h?.step ?? null, session.record);
		if (next !== view) {
			const play = paneMove();
			viewReq = next;
			tick().then(play);
			settle(next);
		}
	}

	function showCut(id: string) {
		if (mode === 'two') leftTab = 'evidence';
		expanded[id] = true;
		tick().then(() => document.getElementById(`cut-${id}`)?.scrollIntoView({ block: 'start' }));
	}

	/** An open exhibit's own card in Evidence: scroll to it, focus its title, flash its border. */
	async function showInEvidence(id: string) {
		if (mode === 'two') leftTab = 'evidence';
		const folded = !expanded[id];
		expanded[id] = true;
		await tick();
		// Unfolding (280 ms) can still be making the room to scroll into.
		if (folded) await new Promise((r) => setTimeout(r, ms(300)));
		const card = document.getElementById(`cut-${id}`);
		if (!card) return;
		document.getElementById(`cut-${id}-h`)?.focus({ preventScroll: true });
		await scrollToTop(card);
		flash(card);
	}

	/** A border highlight for a moment; under reduced motion it shows and goes without a fade. */
	function flash(el: HTMLElement) {
		const on = { borderColor: 'var(--accent)', boxShadow: '0 0 0 3px var(--accent-line)' };
		el.animate([on, { ...on, offset: 0.6 }, {}], { id: 'flash', duration: 1400, easing: reducedMotion() ? 'steps(1, end)' : 'ease-out' });
	}

	/**
	 * Scrolls `el` to the top of its pane (or of the page, clear of the sticky bars, in the stack
	 * layout). Resolves when the scroll has ended; at once under reduced motion or with nothing to
	 * scroll, and after 1.2 s whatever happens.
	 */
	async function scrollToTop(el: HTMLElement, gap = 12): Promise<void> {
		const pane = mode === 'stack' ? null : el.closest<HTMLElement>('.desk-body, .pane');
		const box = pane ?? document.scrollingElement;
		if (!box) return;
		let top = box.scrollTop + el.getBoundingClientRect().top - gap;
		if (pane) top -= pane.getBoundingClientRect().top;
		else for (const bar of document.querySelectorAll<HTMLElement>('.bar, .sticky-meter')) if (getComputedStyle(bar).position === 'sticky') top -= bar.offsetHeight;
		top = Math.round(Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight)));
		if (Math.abs(top - box.scrollTop) < 2) return;
		const instant = reducedMotion();
		box.scrollTo({ top, behavior: instant ? 'instant' : 'smooth' });
		if (instant) return;
		await new Promise<void>((done) => {
			const cap = setTimeout(done, 1200);
			let last = box.scrollTop;
			let still = performance.now();
			const look = () => {
				const now = performance.now();
				if (box.scrollTop !== last) [last, still] = [box.scrollTop, now];
				// There, or stopped short (the learner scrolled).
				if (Math.abs(last - top) < 2 || now - still > 200) {
					clearTimeout(cap);
					done();
				} else requestAnimationFrame(look);
			};
			requestAnimationFrame(look);
		});
	}

	// Shortcuts at ≥ 1024 only (DESIGN.md §8): 1–4 go to a reached step, never while typing;
	// ⌘/Ctrl+Enter locks in.
	function onKey(e: KeyboardEvent) {
		if (mode === 'stack' || e.altKey || e.defaultPrevented) return;
		if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && view === 'answer' && answerStep === 'lock') {
			e.preventDefault();
			lockIn();
			return;
		}
		if (e.metaKey || e.ctrlKey) return;
		const t = e.target as HTMLElement | null;
		if (t?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
		const n = ['1', '2', '3', '4'].indexOf(e.key);
		if (n < 0 || !isReached(session.record, STEPS[n])) return;
		e.preventDefault();
		go(STEPS[n]);
	}

	// ───────────────────────── Actions ─────────────────────────

	function announce(text: string) {
		announcement = '';
		requestAnimationFrame(() => (announcement = text));
	}

	function start() {
		if (session.start()) {
			writePrefs({ introSeen: true });
			showIntro = false;
		}
		go('investigate');
	}

	async function open(id: string) {
		const before = session.left;
		const from = visibleMeter()?.querySelector(`[data-pip="${before - 1}"]`)?.getBoundingClientRect();
		if (!session.open(id)) return;
		const ids = session.attempt?.cuts ?? [];
		expanded = mode === 'stack' ? Object.fromEntries(ids.map((x) => [x, x === id])) : { ...expanded, [id]: true };
		if (mode === 'two') leftTab = 'evidence';
		justOpened = id;
		popped = before - 1;
		await tick();
		const heading = document.getElementById(`cut-${id}-h`);
		if (heading) {
			heading.focus({ preventScroll: true });
			heading.closest(`#cut-${id}`)?.scrollIntoView({ block: mode === 'stack' ? 'start' : 'nearest' });
		}
		announce(`Opened: ${byId.get(id)?.title}. ${session.left ? tokens(session.left) + ' left' : 'No tokens left'}.`);
		if (from && heading) flyToken(from, heading.getBoundingClientRect());
	}

	function visibleMeter() {
		return [...document.querySelectorAll<HTMLElement>('[data-budget-meter]')].find((m) => m.offsetParent !== null);
	}

	/** DESIGN.md §6, opening a cut: the token leaves the meter and arcs to the new card (320 ms). */
	function flyToken(from: DOMRect, to: DOMRect) {
		const duration = ms(320);
		if (!duration || reducedMotion()) return;
		const dot = document.createElement('span');
		dot.setAttribute('aria-hidden', 'true');
		Object.assign(dot.style, {
			position: 'fixed',
			left: `${from.left}px`,
			top: `${from.top}px`,
			width: `${from.width}px`,
			height: `${from.height}px`,
			borderRadius: '50%',
			background: 'var(--token)',
			zIndex: '80',
			pointerEvents: 'none'
		});
		document.body.append(dot);
		const dx = to.left - from.left;
		const dy = to.top + to.height / 2 - from.top - from.height / 2;
		const lift = Math.min(140, Math.abs(dx) * 0.35 + 48);
		const frames = Array.from({ length: 9 }, (_, i) => {
			const t = i / 8;
			return {
				transform: `translate(${dx * t}px, ${dy * t - lift * 4 * t * (1 - t)}px) scale(${1 - 0.35 * t})`,
				opacity: t > 0.85 ? (1 - t) / 0.15 : 1
			};
		});
		dot.animate(frames, { duration, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)' }).finished.finally(() => dot.remove());
	}

	function commit() {
		if (!session.commit()) return;
		announce('Committed. No more cuts can be opened.');
		go('answer');
	}

	/** The Data tab's sticky bar: what's worth going to from here, or null. */
	const jump = $derived.by(() => {
		if (committed || !opened.length) return null;
		if (left === 0) return 'commit';
		return unopened.length ? 'cuts' : null;
	});
	function takeJump() {
		if (jump === 'cuts') {
			const h = document.getElementById('desk-h');
			h?.focus({ preventScroll: true });
			if (h) scrollToTop(h);
			return;
		}
		const button = document.querySelector<HTMLElement>('[data-action-bar] button');
		button?.focus();
		if (button) flash(button);
	}

	function restart() {
		session.restart();
		afterClear('Attempt restarted.');
	}
	function reset() {
		notes.clear();
		session.reset();
		afterClear('This case was reset.');
	}
	/** After restart or reset: Brief, or a completed case's Review (a retry thrown away). */
	function afterClear(text: string) {
		const to = currentStep(session.record);
		const play = paneMove();
		expanded = {};
		leftTab = to === 'review' ? 'evidence' : 'brief';
		viewReq = to;
		resetAnswerState();
		tick().then(play);
		history.replaceState(history.state, '', `#${to}`);
		announce(text);
		settle(to);
	}
	function resetAnswerState() {
		qPick = null;
		qError = null;
		revealedNow = false;
		sheetOpen = false;
	}

	// ───────────────────────── Answer ─────────────────────────

	// A policy's net curve draws once `[data-policy-reveal]` has the class `revealed`: after Lock in
	// that waits for the scroll to it; on an answer already locked it's there at once.
	let revealHeld = $state(false);
	$effect(() => {
		if (view !== 'answer' || !qLocked || !isPolicy(q) || revealHeld) return;
		document.querySelector('[data-policy-reveal]')?.classList.add('revealed');
	});

	function draft(value: unknown) {
		qError = null;
		session.draft(q.id, value);
	}

	/** Lock in: refuses input that isn't an answer (not scored as wrong), else checks it at once. */
	async function lockIn() {
		if (!session.attempt || view !== 'answer' || qLocked) return;
		let value: AnswerValue | null = null;
		if (isNumeric(q)) value = parseDraft(typeof qDraft === 'string' ? qDraft : '');
		else if (isChoice(q)) value = typeof qDraft === 'string' ? qDraft : null;
		else if (isRanking(q)) value = rankOrder;
		// A policy always has a setting: today's rule until the first change.
		else if (isPolicy(q)) value = settingFrom(qDraft, q.policy);
		const credit = value === null ? null : questionCredit(q, value);
		if (value === null || credit === null) {
			qError = isNumeric(q) ? 'Enter a number' : 'Pick an answer';
			announce(`${qError}.`);
			await tick();
			document.querySelector<HTMLElement>(isNumeric(q) ? '[data-numeric-input]' : '[data-choice] input')?.focus();
			return;
		}
		const at = qIdx;
		const policy = isPolicy(q);
		revealHeld = policy;
		if (!session.lock(q.id, value, credit)) {
			revealHeld = false;
			return;
		}
		qPick = at;
		qError = null;
		const kind = verdictKind(credit);
		announce(`${VERDICT_WORD[kind]}. ${fmtPoints(credit * maxPoints(q.points))} of ${fmtPoints(maxPoints(q.points))} points.`);
		// Enter in the numeric field locks in and the field goes: keep focus on the action.
		await tick();
		if (!document.activeElement || document.activeElement === document.body) visibleAction()?.focus({ preventScroll: true });
		if (policy) {
			// Net, verdict and curve on one screen, then the curve draws.
			try {
				const reveal = document.querySelector<HTMLElement>('[data-policy-reveal]');
				if (reveal) await scrollToTop(reveal);
			} finally {
				revealHeld = false;
			}
			return;
		}
		document.querySelector('[data-verdict]')?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'instant' : 'smooth' });
	}

	function visibleAction() {
		return [...document.querySelectorAll<HTMLElement>('[data-answer-action]')].find((b) => b.offsetParent !== null);
	}

	async function nextQuestion() {
		qPick = null;
		qError = null;
		await tick();
		if (mode === 'stack') scrollTo({ top: 0 });
		document.getElementById('q-h')?.focus({ preventScroll: mode === 'stack' });
	}

	function answerAction() {
		if (answerStep === 'lock') lockIn();
		else if (answerStep === 'next') nextQuestion();
		else go('review');
	}

	async function pickQuestion(i: number) {
		qPick = i === openIdx ? null : i;
		qError = null;
		await tick();
		document.getElementById('q-h')?.focus();
	}

	function openSheet(opener: HTMLElement) {
		sheetTrigger = opener;
		sheetOpen = true;
	}

	/** Why a numeric answer missed, when the sign is the reason. */
	function signNote(): string | null {
		if (!isNumeric(q) || typeof qLocked?.value !== 'number') return null;
		const w = wrongSign(q, qLocked.value);
		if (!w) return null;
		const want = (q.key as number) < 0 ? 'negative' : 'positive';
		return w.nearMiss ? `Right size, wrong sign: the answer is ${want}.` : `The sign is wrong too: the answer is ${want}.`;
	}

	// ───────────────────────── Review ─────────────────────────

	async function showScore() {
		if (!session.reveal()) return;
		revealedNow = true;
		if (mode === 'two') leftTab = 'evidence';
		const p = session.attempt ? scoreParts(c, session.attempt) : null;
		if (p) announce(scoreSentence(p));
		await tick();
		// The Evidence pane is now the debrief: start it at the model answer.
		document.getElementById('pane-evidence')?.scrollTo({ top: 0 });
		document.getElementById('score-h')?.focus({ preventScroll: true });
		document.getElementById('score-h')?.scrollIntoView({ block: 'nearest' });
	}

	function scoreSentence(p: NonNullable<typeof parts>): string {
		const inv = p.investigation === null ? '' : `investigation ${fmtPoints(p.investigation)} of ${p.shares.investigation}, `;
		const open = p.synthesisOpen > 0 ? `, and up to ${fmtPoints(p.synthesisOpen)} more from your self-grade` : '';
		return `Your score: ${p.total} out of 100, ${tier(p.total)}. ${inv[0]?.toUpperCase() ?? ''}${inv.slice(1)}${inv ? 'checked' : 'Checked'} answers ${fmtPoints(p.answers)} of ${p.shares.answers}, self-grade ${fmtPoints(p.synthesis)} of ${p.shares.synthesis}${open}.`;
	}

	function mark(id: string, value: Mark) {
		const r = session.mark(id, value);
		if (r === 'completed' && session.completed) {
			const t = session.completed.score.total;
			announce(`Case completed. Your score: ${t} out of 100, ${tier(t)}.`);
			// In the panes the score card is above the rubric: bring the finished score into view.
			// Focus stays on the mark, so it can still be changed.
			if (mode !== 'stack') {
				tick().then(() => {
					const card = document.querySelector<HTMLElement>('[data-score-card]');
					if (card) scrollToTop(card);
				});
			}
		}
	}

	async function retry() {
		if (!session.retry()) return;
		expanded = {};
		leftTab = 'brief';
		resetAnswerState();
		announce('New attempt started. Everything is closed again.');
		await go('investigate');
	}

	function onTabKey(e: KeyboardEvent) {
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
		e.preventDefault();
		leftTab = leftTab === 'brief' ? 'evidence' : 'brief';
		tick().then(() => document.getElementById(`tab-${leftTab}`)?.focus());
	}
</script>

<svelte:window onpopstate={onPop} onkeydown={onKey} />

<!-- Review pieces: the Desk holds summary → score → rubric; the Evidence pane the rest (model
     answer, hypothesis board, every cut, your answers). The stack layout is one column in
     DESIGN.md §3's order, so the Desk renders them all there. -->
{#snippet modelAnswer()}
	<ModelAnswerCard html={c.answerHtml} />
{/snippet}
{#snippet debrief()}
	<HypothesisBoard hypotheses={c.hypotheses} {opened} />
	<section class="all-cuts" aria-labelledby="all-cuts-h">
		<h3 id="all-cuts-h" class="kicker-h">Every cut</h3>
		<p class="muted small">With its takeaway and role, opened or not. Unopened cuts are free to read here.</p>
		<div class="slices">
			{#each c.cuts as cut (cut.id)}
				<SliceCard
					{cut}
					order={attempt?.cuts.includes(cut.id) ? attempt.cuts.indexOf(cut.id) + 1 : undefined}
					periods={c.periods}
					mode="review"
					level={4}
					notOpened={!attempt?.cuts.includes(cut.id)}
					collapsible
					idPrefix="rv-"
					bind:expanded={() => !!reviewOpen[cut.id], (v) => (reviewOpen[cut.id] = v)}
				/>
			{/each}
		</div>
	</section>
	<YourAnswers questions={c.questions} answers={attempt?.answers ?? {}} share={answerShare} />
{/snippet}

<!-- Without JavaScript only the brief can work: show it as a plain reading page. -->
<noscript>
	<style>
		[data-ws] { height: auto !important; overflow: visible !important; }
		[data-ws-panes] { display: block !important; max-width: calc(var(--read) + 2 * var(--gutter)); margin: 0 auto; padding: var(--sp-5) var(--gutter) var(--sp-7) !important; }
		[data-ws-left] { display: block !important; background: none !important; border: 0 !important; box-shadow: none !important; }
		[data-ws-pane] { display: block !important; border: 0 !important; box-shadow: none !important; background: none !important; overflow: visible !important; padding: 0 !important; }
		[data-ws-h1] { position: static !important; width: auto !important; height: auto !important; clip-path: none !important; white-space: normal !important; margin-bottom: var(--sp-4); font-size: var(--fs-34); }
		[data-js-only], [data-ws-pane][data-js-only] { display: none !important; }
	</style>
</noscript>

<div
	class="ws"
	class:kb={keyboardOpen}
	class:warning
	data-ws
	data-view={view}
	data-ltab={leftTab}
	data-mode={mode}
	data-ready={session.loaded || undefined}
	data-rail={rail || undefined}
	data-boot={boot}
	style:--action-h="{action ? actionH : 0}px"
>
	<!-- Our own string, not user input: runs while the prerendered page is parsed. -->
	{@html bootScript}
	<header class="bar">
		<a class="home" href={resolve('/')} aria-label="Case Atlas home"><span class="mark"><BrandMark /></span></a>
		<a class="back" href={`${resolve('/cases')}/`}><span aria-hidden="true">‹</span><span class="back-label" data-clip-ok>Cases</span></a>
		<!-- The full title is the page h1 (visually hidden); this line may clip (DESIGN.md §5.4). -->
		<p class="title" data-clip-ok aria-hidden="true"><span class="id">{c.id}</span> · {c.title}</p>
		<span class="type" title={type?.name}><TypeIcon type={c.type} size={18} /><span aria-hidden="true">{c.type}</span><span class="visually-hidden" data-clip-ok>{type?.name}</span></span>
		<span class="pill pill--{c.difficulty} diff">{difficulty}</span>
		<div class="steps" data-js-only><Stepper {view} {current} ongo={go} /></div>
		<div class="tools" data-js-only>
			<button
				type="button"
				class="notes-btn"
				aria-label={notes.text.trim() ? 'Notes (has notes)' : 'Notes'}
				aria-haspopup="dialog"
				onclick={openNotes}
				data-notes-open
			>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h9l3.5 3.5v13.5H6z" /><path d="M14.5 3.5V7.5h4" /><path d="M9 11.5h6M9 15h6" /></svg>
				{#if notes.text.trim()}<span class="notes-dot" aria-hidden="true"></span>{/if}
			</button>
			<WorkspaceMenu canRestart={!!session.attempt} onrestart={restart} onreset={reset} />
			<span class="bar-theme"><ThemeToggle /></span>
		</div>
	</header>

	{#if session.unsaved || session.notice}
		<div class="banners">
			{#if session.notice}
				<div class="banner" role="status" data-banner="notice">
					<p>{session.notice}</p>
					<button type="button" class="btn dismiss" onclick={() => (session.notice = null)}>Dismiss</button>
				</div>
			{/if}
			{#if session.unsaved}
				<div class="banner warn" role="status" data-banner="storage">
					<p>Progress can't be saved in this browser. The case still works until you close this tab.</p>
				</div>
			{/if}
		</div>
	{/if}

	<main id="main" class="panes" data-ws-panes>
		{#if attempt && view === 'investigate'}
			<div class="sticky-meter" data-js-only>
				<BudgetMeter budget={c.budget} {left} {committed} {popped} />
				{#if jump}
					<button type="button" class="jump" onclick={takeJump} data-meter-jump>
						{jump === 'cuts' ? `${unopened.length} more cut${unopened.length === 1 ? '' : 's'}` : 'Commit'}<span aria-hidden="true">↓</span>
					</button>
				{/if}
			</div>
		{/if}

		<div class="left" data-ws-left>
			<div class="ltabs" role="tablist" aria-label="Case file and evidence" data-js-only>
				<button
					type="button"
					role="tab"
					id="tab-brief"
					aria-selected={leftTab === 'brief'}
					aria-controls="pane-casefile"
					tabindex={leftTab === 'brief' ? 0 : -1}
					onclick={() => (leftTab = 'brief')}
					onkeydown={onTabKey}>Brief</button
				>
				<button
					type="button"
					role="tab"
					id="tab-evidence"
					aria-selected={leftTab === 'evidence'}
					aria-controls="pane-evidence"
					tabindex={leftTab === 'evidence' ? 0 : -1}
					onclick={() => (leftTab = 'evidence')}
					onkeydown={onTabKey}>{debriefShown ? 'Debrief' : `Evidence (${opened.length})`}</button
				>
			</div>

			<!-- ≥ 1280, folded: the Case file's rail, with Notes in reach. -->
			<div class="rail" data-rail-bar data-js-only>
				<button type="button" class="rail-open" aria-label="Show case file" aria-expanded="false" aria-controls="pane-casefile" onclick={() => foldFile(true)}>
					<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4" /></svg>
					<span aria-hidden="true">Case file</span>
				</button>
				<button type="button" class="rail-notes" aria-label={notes.text.trim() ? 'Notes (has notes)' : 'Notes'} aria-haspopup="dialog" onclick={openNotes} data-rail-notes>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h9l3.5 3.5v13.5H6z" /><path d="M14.5 3.5V7.5h4" /><path d="M9 11.5h6M9 15h6" /></svg>
					{#if notes.text.trim()}<span class="notes-dot" aria-hidden="true"></span>{/if}
				</button>
			</div>

			<section
				class="pane casefile"
				id="pane-casefile"
				data-ws-pane
				role={mode === 'two' ? 'tabpanel' : undefined}
				aria-labelledby={mode === 'two' ? 'tab-brief' : 'casefile-h'}
			>
				<h1 class="visually-hidden" data-clip-ok data-ws-h1>{c.title}</h1>
				<div class="pane-head" data-js-only data-clip-ok>
					<h2 id="casefile-h" tabindex="-1">Case file</h2>
				</div>
				{#if showIntro}
					<aside class="intro" aria-labelledby="intro-h">
						<h3 id="intro-h">How a case works</h3>
						<ol>
							<li>Read the brief and its headline numbers.</li>
							<li>Open data cuts: {tokens(c.budget)} for {c.cuts.length} cuts, so pick what tells the explanations apart.</li>
							<li>Answer the questions, then compare your read with the model answer.</li>
						</ol>
					</aside>
				{/if}
				<p class="company"><strong>{c.company}</strong> · {industryName(c.industry)}</p>
				<p class="blurb">{c.companyBlurb}</p>
				<KpiStrip kpis={c.kpis} />
				<!-- Built from the case's own markdown at build time (tools/build-cases.ts), not user input. -->
				<div class="prose brief">{@html c.briefHtml}</div>
				{#if c.definitions.length}
					<section class="defs" aria-labelledby="defs-h">
						<h3 id="defs-h">Definitions</h3>
						<dl>
							{#each c.definitions as d (d.term)}
								<dt>{d.term}</dt>
								<dd>{d.text}</dd>
							{/each}
						</dl>
					</section>
				{/if}
				<noscript><p class="note">The investigation and questions need JavaScript.</p></noscript>
			</section>

			<section
				class="pane evidence"
				id="pane-evidence"
				data-ws-pane
				data-js-only
				role={mode === 'two' ? 'tabpanel' : undefined}
				aria-labelledby={mode === 'two' ? 'tab-evidence' : 'evidence-h'}
			>
				<div class="pane-head" data-clip-ok>
					<h2 id="evidence-h" tabindex="-1">{debriefShown ? 'Debrief' : 'Evidence'}</h2>
					<span class="count">{debriefShown ? 'Model answer and every cut' : `${opened.length} opened`}</span>
					<button type="button" class="widen" aria-expanded={!rail} aria-controls="pane-casefile" onclick={() => foldFile()} data-widen>
						<svg viewBox="0 0 16 16" aria-hidden="true"><path d={rail ? 'M2.5 3v10M6 8h7M10.5 5l3 3-3 3' : 'M2.5 3v10M13 8H6M8.5 5l-3 3 3 3'} /></svg>
						{rail ? 'Show case file' : 'Hide case file'}
					</button>
				</div>
				{#if debriefShown}
					<div class="review-col" data-review-column>
						{@render modelAnswer()}
						{@render debrief()}
					</div>
				{:else if opened.length}
					<div class="slices">
						{#each opened as cut, i (cut.id)}
							<SliceCard {cut} order={i + 1} periods={c.periods} mode="open" collapsible animate={cut.id === justOpened} bind:expanded={expanded[cut.id]} />
						{/each}
					</div>
				{:else}
					<div class="empty" data-empty-evidence>
						<div class="empty-art"><EmptyCut title="Opened cuts" /></div>
						<p>
							Nothing opened yet. You have {tokens(c.budget)} for {c.cuts.length} cuts: choose what would tell the explanations
							apart.
						</p>
					</div>
				{/if}
			</section>

			<section class="notes" data-js-only data-notes aria-labelledby="notes-h">
				<div class="notes-head">
					<h2 id="notes-h">Notes</h2>
					{#if notesFolded && notes.text.trim()}<span class="notes-has">Has notes</span>{/if}
					<button type="button" class="notes-fold" aria-expanded={!notesFolded} aria-controls="notes-body" onclick={foldNotes}>
						{notesFolded ? 'Show' : 'Hide'}
					</button>
				</div>
				<div id="notes-body" class="notes-body" hidden={notesFolded}>
					<NotesField {notes} id="notes-card" grow />
				</div>
			</section>
		</div>

		<section class="pane desk" data-ws-pane data-js-only aria-labelledby="desk-h">
			{#key view}
				<div class="desk-step" in:fly={{ y: 12, duration: ms(240) }}>
					{#if view === 'brief'}
						<div class="desk-body">
							<!-- ≥ 1280 the brief, with its ask, is in the centre: the Desk doesn't repeat it. -->
							<div class="pane-head">
								<h2 id="desk-h" tabindex="-1"><span class="under-1280">The ask</span><span class="from-1280">Your move</span></h2>
							</div>
							{#if ask}<p class="ask under-1280">{@html ask}</p>{/if}
							<p class="budget-line">
								{tokens(c.budget)} to spend on {c.cuts.length} data cuts, then {c.questions.length} questions.
							</p>
						</div>
						<div class="desk-foot">
							{#if attempt}
								<button type="button" class="btn btn--primary wide" onclick={() => go(current)}>Back to {STEP_LABEL[current]}<span aria-hidden="true">→</span></button>
							{:else}
								<button type="button" class="btn btn--primary wide" onclick={start}>Start investigating<span aria-hidden="true">→</span></button>
							{/if}
						</div>
					{:else if view === 'investigate'}
						<div class="desk-body">
							<div class="pane-head">
								<h2 id="desk-h" tabindex="-1">Investigate</h2>
								<span class="desk-meter"><BudgetMeter budget={c.budget} {left} {committed} {popped} /></span>
							</div>
							{#if unopened.length}
								<ul class="cut-list" aria-label={committed ? 'Cuts not opened' : 'Cuts to open'}>
									{#each unopened as cut (cut.id)}
										<li><CutCard {cut} {left} {committed} onopen={open} /></li>
									{/each}
								</ul>
							{:else}
								<p class="muted">Every cut is open.</p>
							{/if}
						</div>
						{#if committed}
							<div class="desk-foot">
								<button type="button" class="btn wide" onclick={() => go('answer')}>Go to Answer<span aria-hidden="true">→</span></button>
							</div>
						{:else if opened.length}
							<div class="desk-foot"><CommitBar {left} oncommit={commit} /></div>
						{/if}
					{:else if view === 'answer'}
						<div class="desk-body">
							<div class="pane-head"><h2 id="desk-h" tabindex="-1">Answer</h2></div>
							{#key q.id}
								<QuestionShell
									qid={q.id}
									index={qIdx}
									total={c.questions.length}
									prompt={q.prompt}
									{pips}
									exhibits={q.exhibits.flatMap((id) => {
										const cut = byId.get(id);
										return cut ? [{ cut, opened: !!attempt?.cuts.includes(id) }] : [];
									})}
									periods={c.periods}
									compact={narrow}
									paned={mode !== 'stack'}
									onshow={showInEvidence}
									evidenceCount={mode === 'stack' && opened.length ? opened.length : null}
									onevidence={openSheet}
									onpip={pickQuestion}
								>
									{#if isNumeric(q)}
										<NumericQuestion
											{q}
											draft={typeof qDraft === 'string' ? qDraft : ''}
											locked={qLocked}
											error={qError}
											ondraft={draft}
											onsubmit={lockIn}
										/>
									{:else if isChoice(q)}
										<ChoiceQuestion
											{q}
											order={validOrder(attempt?.optionOrder[q.id], q.options.map((o) => o.id)) ? attempt!.optionOrder[q.id] : q.options.map((o) => o.id)}
											draft={typeof qDraft === 'string' ? qDraft : null}
											locked={qLocked}
											ondraft={draft}
										/>
										{#if qError}<p class="q-err" data-choice-error>{qError}</p>{/if}
									{:else if isRanking(q)}
										<RankingQuestion {q} order={rankOrder} locked={qLocked} ondraft={draft} {announce} />
									{:else if isPolicy(q)}
										<PolicySimulator {q} setting={settingFrom(qDraft, q.policy)} locked={qLocked} ondraft={draft} max={maxPoints(q.points)} />
									{/if}
									{#snippet verdict()}
										{#if qLocked}
											<!-- The simulator draws a policy's verdict itself, beside the net figure. -->
											<VerdictBlock
												head={!isPolicy(q)}
												kind={verdictKind(qLocked.credit)}
												earned={qLocked.credit * maxPoints(q.points)}
												max={maxPoints(q.points)}
												keyText={isNumeric(q) ? keyWithUnit(q) : isPolicy(q) ? settingText(q.policy, bestSetting(q.policy)) : null}
												keyLabel={isPolicy(q) ? 'Best rule' : 'Answer'}
												keyProse={isPolicy(q)}
												note={signNote()}
												why={q.why}
											/>
										{/if}
									{/snippet}
								</QuestionShell>
							{/key}
						</div>
						<div class="desk-foot">
							<button type="button" class="btn btn--primary wide" onclick={answerAction} data-answer-action>
								{ANSWER_LABEL[answerStep]}{#if answerStep !== 'lock'}<span aria-hidden="true">→</span>{/if}
							</button>
							{#if answerStep === 'lock'}<p class="kbd-hint"><kbd>⌘</kbd>/<kbd>Ctrl</kbd> + <kbd>Enter</kbd> locks in</p>{/if}
						</div>
					{:else}
						<div class="desk-body">
							<div class="pane-head">
								<h2 id="desk-h" tabindex="-1">Review</h2>
								{#if done}<span class="count" data-completed>{session.readOnly ? 'Completed' : 'Case completed'}</span>{/if}
							</div>
							<div class="review-desk">
								<SummaryBox prompt={c.synthesis.prompt} value={attempt?.summary ?? ''} {revealed} onchange={(t) => session.summary(t)} />
								{#if revealed && parts}
									<ScoreCard
										{parts}
										complete={done}
										animate={revealedNow}
										celebrate={session.celebrate && mode !== 'stack'}
										history={scoreHistory}
									/>
									{#if mode === 'stack'}{@render modelAnswer()}{/if}
									<RubricCard
										items={c.synthesis.rubric}
										share={parts.shares.synthesis}
										marks={attempt?.rubric ?? {}}
										readOnly={session.readOnly}
										summaryEmpty={!attempt?.summary?.trim()}
										total={parts.total}
										tier={tier(parts.total)}
										celebrate={session.celebrate && mode === 'stack'}
										onmark={mark}
									/>
									{#if mode === 'stack'}{@render debrief()}{/if}
								{/if}
							</div>
						</div>
						<div class="desk-foot">
							{#if !revealed}
								<button type="button" class="btn btn--primary wide" onclick={showScore} data-show-score>Show the score</button>
							{:else if done}
								<NextActions next={nextCase} onretry={retry} />
							{:else}
								<p class="muted small foot-note">Mark every statement to finish the case.</p>
							{/if}
						</div>
					{/if}
				</div>
			{/key}
		</section>
	</main>

	{#if action}
		<div class="actionbar" bind:offsetHeight={actionH} data-action-bar data-js-only>
			{#if action === 'start'}
				<button type="button" class="btn btn--primary wide" onclick={start}>Start investigating<span aria-hidden="true">→</span></button>
			{:else if action === 'back'}
				<button type="button" class="btn btn--primary wide" onclick={() => go(current)}>Back to {STEP_LABEL[current]}<span aria-hidden="true">→</span></button>
			{:else if action === 'to-answer'}
				<button type="button" class="btn btn--primary wide" onclick={() => go('answer')}>Go to Answer<span aria-hidden="true">→</span></button>
			{:else if action === 'answer'}
				<button type="button" class="btn btn--primary wide" onclick={answerAction} data-answer-action>
					{ANSWER_LABEL[answerStep]}{#if answerStep !== 'lock'}<span aria-hidden="true">→</span>{/if}
				</button>
			{:else if action === 'reveal'}
				<button type="button" class="btn btn--primary wide" onclick={showScore} data-show-score>Show the score</button>
			{:else if action === 'next'}
				<NextActions next={nextCase} onretry={retry} />
			{:else}
				<CommitBar {left} oncommit={commit} onconfirming={(on) => (warning = on)} />
			{/if}
		</div>
	{/if}

	<div class="dock-wrap" data-js-only>
		<BottomDock
			{view}
			{current}
			badge={attempt ? `${attempt.cuts.length}/${c.budget}` : null}
			badgeLabel={attempt ? `${attempt.cuts.length} of ${tokens(c.budget)} spent` : ''}
			ongo={go}
		/>
	</div>

	<div class="visually-hidden" data-clip-ok aria-live="polite" data-announce>{announcement}</div>
</div>

{#if mode === 'stack' && view === 'answer'}
	<EvidenceSheet bind:open={sheetOpen} cuts={opened} periods={c.periods} trigger={sheetTrigger} />
{/if}
{#if mode === 'stack' || (mode === 'three' && rail)}
	<BottomSheet bind:open={notesSheet} id="notes" title="Notes" trigger={notesTrigger} onclosed={() => notes.flush()}>
		<NotesField {notes} id="notes-sheet" rows={10} />
	</BottomSheet>
{/if}

<style>
	/* ───────── Frame ───────── */
	.ws {
		--ws-bar: var(--bar-h);
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
	}

	.bar {
		position: sticky;
		top: 0;
		z-index: 50;
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		height: calc(var(--ws-bar) + env(safe-area-inset-top));
		padding: env(safe-area-inset-top) max(var(--sp-4), env(safe-area-inset-right)) 0 max(var(--sp-4), env(safe-area-inset-left));
		background: var(--header-bg);
		backdrop-filter: saturate(150%) blur(12px);
		border-bottom: 1px solid var(--border-soft);
	}
	.home {
		flex: none;
		display: grid;
		place-items: center;
	}
	.mark {
		width: 32px;
		height: 32px;
		display: grid;
		place-items: center;
		padding: 5px;
		border-radius: var(--radius-sm);
		background: var(--mark-bg);
		color: var(--mark-fg);
		border: 1px solid var(--mark-border);
		transition:
			background var(--dur-feedback) var(--ease),
			color var(--dur-feedback) var(--ease);
	}
	.home:hover .mark {
		background: var(--mark-hov-bg);
		color: var(--mark-hov-fg);
	}
	.back {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: 32px;
		font-size: var(--fs-14);
		font-weight: 500;
		white-space: nowrap;
	}
	.back > span[aria-hidden] {
		font-size: 1.25em;
		line-height: 1;
	}
	.title {
		flex: 1 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-family: var(--font-display);
		font-size: var(--fs-16);
		font-weight: 500;
		line-height: 1.3;
		letter-spacing: -0.01em;
	}
	.id {
		font-family: var(--font-mono);
		font-size: 0.875em;
		color: var(--text-muted);
	}
	.type {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.diff {
		flex: none;
	}
	.steps {
		flex: none;
		display: flex;
		align-items: center;
	}
	.tools {
		flex: none;
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}

	@media (max-width: 1023px) {
		.home {
			display: none;
		}
		.bar {
			gap: var(--sp-2);
			padding-left: max(var(--sp-2), env(safe-area-inset-left));
			padding-right: max(var(--sp-2), env(safe-area-inset-right));
		}
		.back {
			min-height: var(--tap);
			min-width: var(--tap);
			padding: 0 var(--sp-2);
		}
	}
	@media (max-width: 599px) {
		.title {
			font-size: var(--fs-14);
		}
		.back {
			justify-content: center;
			padding: 0;
		}
		.back-label {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
		.type,
		.diff,
		.bar-theme {
			display: none;
		}
	}
	/* Landscape phones: a 44 px bar that scrolls away; the dock stays, sharing its row with the
	   action (DESIGN.md §3). */
	@media (max-width: 1023px) and (max-height: 499px) {
		.ws {
			--ws-bar: 44px;
		}
		.bar {
			position: relative;
		}
	}

	.banners {
		display: grid;
		gap: var(--sp-2);
		padding: var(--sp-2) max(var(--sp-2), env(safe-area-inset-right)) 0 max(var(--sp-2), env(safe-area-inset-left));
	}
	.banner {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: var(--sp-2) var(--sp-4);
		padding: var(--sp-2) var(--sp-4);
		border: 1px solid var(--accent-line);
		border-radius: var(--radius);
		background: var(--accent-soft);
		font-size: var(--fs-14);
	}
	.banner.warn {
		border-color: color-mix(in srgb, var(--warn) 35%, transparent);
		background: var(--warn-soft);
	}
	.dismiss {
		height: 32px;
		padding: 0 12px;
	}
	@media (max-width: 1023px) {
		.banners {
			padding: var(--sp-3) max(var(--gutter), env(safe-area-inset-right)) 0 max(var(--gutter), env(safe-area-inset-left));
		}
		.dismiss {
			height: var(--tap);
		}
	}

	/* ───────── Panes: shared ───────── */
	.pane-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: var(--sp-2) var(--sp-3);
		margin-bottom: var(--sp-4);
	}
	.pane-head h2 {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 500;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.pane-head h2:focus {
		outline: none;
	}
	.pane-head h2:focus-visible {
		outline: 2px solid var(--accent);
	}
	.count {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}

	.intro {
		margin-bottom: var(--sp-5);
		padding: var(--sp-3) var(--sp-4);
		border-left: 3px solid var(--accent);
		border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
		background: var(--accent-soft);
	}
	.intro h3 {
		font-size: var(--fs-14);
		font-weight: 600;
		letter-spacing: 0;
		margin-bottom: var(--sp-1);
	}
	.intro ol {
		padding-left: 1.2em;
		font-size: var(--fs-14);
		line-height: 1.5;
	}
	.company {
		font-size: var(--fs-14);
		color: var(--text-muted);
	}
	.company strong {
		color: var(--text);
		font-weight: 600;
	}
	.blurb {
		margin: var(--sp-1) 0 var(--sp-4);
		font-size: var(--fs-14);
		line-height: 1.5;
		color: var(--text-muted);
	}
	.brief {
		margin-top: var(--sp-5);
		font-size: var(--fs-16);
		line-height: 1.6;
		max-width: var(--measure);
	}
	.defs {
		margin-top: var(--sp-5);
		padding-top: var(--sp-4);
		border-top: 1px solid var(--border-soft);
	}
	.defs h3 {
		font-size: var(--fs-16);
		font-weight: 600;
		margin-bottom: var(--sp-2);
	}
	dt {
		margin-top: var(--sp-3);
		font-size: var(--fs-14);
		font-weight: 600;
	}
	dd {
		font-size: var(--fs-14);
		line-height: 1.5;
		color: var(--text-muted);
	}
	.note {
		margin-top: var(--sp-5);
		color: var(--text-muted);
	}

	.slices {
		display: grid;
		gap: var(--sp-3);
	}
	.empty {
		display: grid;
		gap: var(--sp-4);
		justify-items: start;
		max-width: 460px;
	}
	.empty p {
		color: var(--text-muted);
		line-height: 1.55;
	}

	.desk-step {
		display: flex;
		flex-direction: column;
		min-height: 100%;
	}
	.ask {
		font-family: var(--font-display);
		font-size: var(--fs-20);
		font-weight: 500;
		line-height: 1.35;
		letter-spacing: -0.01em;
	}
	.budget-line,
	.muted {
		margin-top: var(--sp-3);
		font-size: var(--fs-14);
		color: var(--text-muted);
	}
	.lede {
		font-size: var(--fs-16);
	}
	.cut-list {
		list-style: none;
		display: grid;
		gap: var(--sp-3);
	}

	/* ── Answer and Review ── */
	.q-err {
		margin-top: var(--sp-2);
		font-size: var(--fs-14);
		font-weight: 500;
		color: var(--fail);
	}
	.kbd-hint {
		margin-top: var(--sp-2);
		font-size: var(--fs-12);
		color: var(--text-muted);
		text-align: center;
	}
	.kbd-hint kbd {
		padding: 0 4px;
		border: 1px solid var(--border);
		border-radius: 4px;
		background: var(--surface);
		font-size: 0.95em;
	}
	.foot-note {
		margin: 0;
		text-align: center;
	}
	.small {
		font-size: var(--fs-13);
	}
	.review-desk,
	.review-col {
		display: grid;
		gap: var(--sp-5);
		min-width: 0;
	}
	.all-cuts {
		display: grid;
		gap: var(--sp-2);
	}
	.all-cuts .muted {
		margin-top: 0;
	}
	.kicker-h {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 500;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.wide {
		width: 100%;
		justify-content: center;
	}
	.sticky-meter,
	.actionbar,
	.ltabs,
	.rail,
	.widen,
	.from-1280,
	.notes {
		display: none;
	}

	/* Notes: the bar's button opens the sheet under 1024; the card takes over from 1024. */
	.notes-btn {
		position: relative;
		width: 34px;
		height: 34px;
		display: grid;
		place-items: center;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
	}
	.notes-btn:hover {
		border-color: var(--accent);
		color: var(--accent);
	}
	.notes-btn svg {
		width: 18px;
		height: 18px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.7;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.notes-dot {
		position: absolute;
		top: 5px;
		right: 5px;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--accent);
	}
	.notes-head {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		margin-bottom: var(--sp-2);
	}
	.notes-head h2 {
		margin: 0;
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 500;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.notes-has {
		font-size: var(--fs-12);
		color: var(--accent);
	}
	.notes-fold {
		margin-left: auto;
		min-height: 28px;
		padding: 0 var(--sp-2);
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--text-muted);
		font-size: var(--fs-13);
		cursor: pointer;
	}
	.notes-fold:hover {
		color: var(--accent);
	}
	.notes:has(.notes-body[hidden]) .notes-head {
		margin-bottom: 0;
	}
	@media (min-width: 1024px) {
		.notes-btn {
			display: none;
		}
		.notes {
			display: block;
			flex: none;
			padding: var(--sp-2) var(--sp-4);
		}
	}
	@media (max-width: 1023px) {
		.notes-btn {
			width: var(--tap);
			height: var(--tap);
		}
	}

	/* ───────── ≥ 1024: panes fill the window and scroll themselves ───────── */
	@media (min-width: 1024px) {
		.ws {
			height: 100dvh;
			overflow: hidden;
		}
		.panes {
			flex: 1;
			min-height: 0;
			display: grid;
			gap: 8px;
			padding: 8px max(8px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left));
		}
		.pane,
		.left {
			min-height: 0;
			background: var(--surface);
			border: 1px solid var(--pane-border);
			border-radius: var(--radius);
			box-shadow: var(--pane-depth);
		}
		.pane {
			/* Positioned, so visually hidden (absolute) text inside stays in the pane's scroll
			   instead of stretching the document, which focus could then scroll. */
			position: relative;
			overflow: auto;
			padding: var(--sp-4) var(--sp-5) var(--sp-5);
		}
		.desk {
			padding: 0;
			overflow: hidden;
		}
		.desk-step {
			height: 100%;
		}
		.desk-body {
			position: relative;
			flex: 1;
			min-height: 0;
			overflow: auto;
			padding: var(--sp-4) var(--sp-5) var(--sp-5);
		}
		.desk-foot {
			padding: var(--sp-3) var(--sp-5);
			border-top: 1px solid var(--border-soft);
			background: var(--surface-2);
			border-radius: 0 0 var(--radius) var(--radius);
		}
		.casefile {
			padding-left: var(--sp-4);
			padding-right: var(--sp-4);
		}
	}

	/* Two panes (1024–1279): Brief / Evidence tabs on the left, Desk 380 px. */
	@media (min-width: 1024px) and (max-width: 1279px) {
		.panes {
			grid-template-columns: minmax(0, 1fr) 380px;
		}
		.left {
			display: flex;
			flex-direction: column;
			overflow: hidden;
		}
		.left .pane {
			flex: 1;
			border: 0;
			border-radius: 0 0 var(--radius) var(--radius);
			box-shadow: none;
		}
		.ltabs {
			display: flex;
			gap: var(--sp-1);
			padding: 0 var(--sp-4);
			border-bottom: 1px solid var(--border-soft);
		}
		.ltabs button {
			position: relative;
			min-height: 44px;
			padding: 0 var(--sp-3);
			border: 0;
			background: transparent;
			color: var(--text-muted);
			font-size: var(--fs-14);
			font-weight: 500;
			cursor: pointer;
		}
		.ltabs button[aria-selected='true'] {
			color: var(--text);
		}
		.ltabs button[aria-selected='true']::after {
			content: '';
			position: absolute;
			left: var(--sp-2);
			right: var(--sp-2);
			bottom: -1px;
			height: 2px;
			border-radius: 2px;
			background: var(--accent);
		}
		.ws[data-ltab='brief'] .evidence,
		.ws[data-ltab='evidence'] .casefile {
			display: none;
		}
		.notes {
			border-top: 1px solid var(--border-soft);
			background: var(--surface-2);
			border-radius: 0 0 var(--radius) var(--radius);
		}
		/* The tab already names the pane. */
		.left .pane-head {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
		.casefile {
			padding-left: var(--sp-5);
			padding-right: var(--sp-5);
		}
	}

	/* Three panes (≥ 1280): Case file 320 · Evidence (min 480) · Desk 400; 340 / 440 at 1440. */
	@media (min-width: 1280px) {
		.ws {
			--file-w: 320px;
			--desk-w: 400px;
		}
		.ws:is([data-rail], [data-boot='rail']) {
			--file-w: 48px;
		}
		.panes {
			grid-template-columns: var(--file-w) minmax(480px, 1fr) var(--desk-w);
			transition: grid-template-columns var(--dur-entry) var(--ease);
		}
		.under-1280 {
			display: none;
		}
		.from-1280 {
			display: inline;
		}
		/* The case file and the Notes card share column 1; Evidence spans both rows of column 2. */
		.left {
			display: grid;
			grid-column: 1 / span 2;
			grid-template-columns: subgrid;
			grid-template-rows: minmax(0, 1fr) auto;
			gap: 8px;
			background: none;
			border: 0;
			border-radius: 0;
			box-shadow: none;
		}
		.casefile {
			grid-column: 1;
			grid-row: 1;
		}
		.evidence {
			grid-column: 2;
			grid-row: 1 / span 2;
		}
		.notes {
			grid-column: 1;
			grid-row: 2;
			min-height: 0;
			background: var(--surface);
			border: 1px solid var(--pane-border);
			border-radius: var(--radius);
			box-shadow: var(--pane-depth);
		}

		/* The Brief step: the Case file is the page, centred over the first two columns. `data-boot`
		   is a resume at a later step, before hydration. */
		.ws[data-view='brief']:not([data-boot]) .evidence {
			display: none;
		}
		.ws[data-view='brief']:not([data-boot]) .casefile,
		.ws[data-view='brief']:not([data-boot]) .notes {
			grid-column: 1 / span 2;
			padding-left: max(var(--sp-5), calc((100% - 42rem) / 2));
			padding-right: max(var(--sp-5), calc((100% - 42rem) / 2));
		}
		.ws[data-view='brief']:not([data-boot]) .casefile {
			padding-top: var(--sp-5);
		}

		/* Folded: a 48 px rail, the whole of it the way back, with Notes at its foot. */
		.widen {
			display: inline-flex;
			align-items: center;
			gap: 6px;
			min-height: 32px;
			margin: -6px 0;
			padding: 0 var(--sp-2);
			border: 1px solid var(--border);
			border-radius: var(--radius-sm);
			background: transparent;
			color: var(--text-muted);
			font-size: var(--fs-13);
			cursor: pointer;
		}
		.evidence .pane-head .count {
			margin-left: auto;
		}
		.widen:hover {
			border-color: var(--accent);
			color: var(--accent);
		}
		.widen svg,
		.rail-open svg {
			width: 16px;
			height: 16px;
			fill: none;
			stroke: currentColor;
			stroke-width: 1.6;
			stroke-linecap: round;
			stroke-linejoin: round;
		}
		.ws:is([data-rail], [data-boot='rail']) :is(.casefile, .notes) {
			display: none;
		}
		.ws:is([data-rail], [data-boot='rail']) .rail {
			grid-column: 1;
			grid-row: 1 / span 2;
			display: grid;
			grid-template-rows: minmax(0, 1fr) auto;
			gap: 8px;
			animation: rail-in var(--dur-entry) var(--ease);
		}
		.rail button {
			position: relative;
			width: 48px;
			padding: 0;
			border: 1px solid var(--pane-border);
			border-radius: var(--radius);
			background: var(--surface);
			box-shadow: var(--pane-depth);
			color: var(--text-muted);
			cursor: pointer;
		}
		.rail button:hover {
			border-color: var(--accent);
			color: var(--accent);
		}
		.rail-open {
			display: flex;
			align-items: center;
			gap: var(--sp-3);
			writing-mode: vertical-rl;
			font-family: var(--font-mono);
			font-size: var(--fs-12);
			font-weight: 500;
			letter-spacing: 0.08em;
			text-transform: uppercase;
		}
		.rail .rail-open {
			padding-top: var(--sp-4);
		}
		.rail-notes {
			display: grid;
			place-items: center;
			height: 48px;
		}
		.rail-notes svg {
			width: 18px;
			height: 18px;
			fill: none;
			stroke: currentColor;
			stroke-width: 1.7;
			stroke-linecap: round;
			stroke-linejoin: round;
		}
		.rail .notes-dot {
			top: 11px;
			right: 11px;
		}
	}
	@media (min-width: 1440px) {
		.ws:not([data-rail], [data-boot='rail']) {
			--file-w: 340px;
		}
		.ws {
			--desk-w: 440px;
		}
	}
	@keyframes rail-in {
		from {
			opacity: 0;
		}
	}

	/* ───────── < 1024: one step at a time, the page scrolls ───────── */
	@media (max-width: 1023px) {
		.panes {
			flex: 1;
			display: flex;
			flex-direction: column;
			gap: var(--sp-6);
			padding: var(--sp-4) max(var(--gutter), env(safe-area-inset-right))
				calc(var(--dock-h) + var(--action-h, 0px) + env(safe-area-inset-bottom) + var(--sp-5))
				max(var(--gutter), env(safe-area-inset-left));
		}
		.left {
			display: contents;
		}
		.ws[data-view='brief'] .evidence,
		.ws[data-view='brief'] .desk,
		.ws[data-view='investigate'] .casefile,
		.ws[data-view='answer'] .casefile,
		.ws[data-view='answer'] .evidence,
		.ws[data-view='review'] .casefile,
		.ws[data-view='review'] .evidence {
			display: none;
		}
		.casefile {
			max-width: var(--read);
		}
		.desk-meter,
		.desk-foot {
			display: none;
		}
		.desk-step {
			min-height: 0;
		}
		.desk {
			min-width: 0;
		}
		/* The rubric's "3 of 5 marked" line sticks under the workspace bar. */
		.review-desk {
			--rubric-top: calc(var(--ws-bar) + env(safe-area-inset-top));
			--rubric-bg: var(--bg);
			gap: var(--sp-6);
		}
		.empty-art {
			display: none;
		}
		.jump {
			display: inline-flex;
			align-items: center;
			gap: 6px;
			height: var(--tap);
			margin: -2px calc(-1 * var(--sp-2)) -2px auto;
			padding: 0 var(--sp-2);
			border: 0;
			border-radius: var(--radius-sm);
			background: none;
			color: var(--accent);
			font-size: var(--fs-14);
			font-weight: 500;
			white-space: nowrap;
			cursor: pointer;
		}
		.sticky-meter {
			position: sticky;
			top: calc(var(--ws-bar) + env(safe-area-inset-top));
			z-index: 30;
			display: flex;
			align-items: center;
			height: 40px;
			margin: calc(-1 * var(--sp-4)) calc(-1 * max(var(--gutter), env(safe-area-inset-right))) calc(-1 * var(--sp-3))
				calc(-1 * max(var(--gutter), env(safe-area-inset-left)));
			padding: 0 max(var(--gutter), env(safe-area-inset-right)) 0 max(var(--gutter), env(safe-area-inset-left));
			background: var(--bg);
			border-bottom: 1px solid var(--border-soft);
		}
		.actionbar {
			display: block;
			position: fixed;
			left: 0;
			right: 0;
			bottom: calc(var(--dock-h) + env(safe-area-inset-bottom));
			z-index: 40;
			padding: var(--sp-2) max(var(--gutter), env(safe-area-inset-right)) var(--sp-2) max(var(--gutter), env(safe-area-inset-left));
			background: var(--surface);
			border-top: 1px solid var(--border);
		}
		.actionbar :global(.btn) {
			height: 48px;
		}
		.ws.kb .actionbar {
			bottom: env(safe-area-inset-bottom);
		}
		.ws.kb .dock-wrap {
			display: none;
		}
	}
	@media (min-width: 600px) and (max-width: 1023px) {
		.cut-list {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	@media (max-width: 1023px) and (max-height: 499px) {
		.sticky-meter {
			top: 0;
		}
		.review-desk {
			--rubric-top: 0px;
		}
		.actionbar :global(.btn) {
			height: var(--tap);
		}
		/* One 52 px bar: the dock's three icons on the left, the step's action on the right. */
		.ws {
			--dock-h: 52px;
			--action-h: 0px !important;
		}
		.actionbar {
			left: calc(3 * 64px + env(safe-area-inset-left));
			bottom: env(safe-area-inset-bottom);
			z-index: 41;
			height: var(--dock-h);
			padding-top: 4px;
			padding-bottom: 4px;
			padding-left: var(--sp-3);
			border-top-color: transparent;
			background: none;
		}
		/* The unspent-token warning needs the width: a strip above the bar. */
		.ws.warning {
			--action-h: 56px !important;
		}
		.ws.warning .actionbar {
			left: 0;
			bottom: calc(var(--dock-h) + env(safe-area-inset-bottom));
			height: auto;
			padding: 6px max(var(--gutter), env(safe-area-inset-right)) 6px max(var(--gutter), env(safe-area-inset-left));
			border-top-color: var(--border);
			background: var(--surface);
		}
		.ws.kb .actionbar {
			left: 0;
			padding-left: max(var(--gutter), env(safe-area-inset-left));
			border-top-color: var(--border);
			background: var(--surface);
		}
	}
	@media (min-width: 1024px) {
		.dock-wrap {
			display: none;
		}
	}
</style>
