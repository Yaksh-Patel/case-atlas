<script lang="ts">
	// Quick-maths drills (PRODUCT.md → Drills, DESIGN.md §4 → Drills): pick a skill or Mixed, answer
	// one short question with a typed number, see the verdict and this question's working, take
	// another. Questions come from a random seed after mount, so the prerendered page holds the
	// card's place. The kind of a Mixed question is named only once it is checked: spotting which
	// sum is wanted is part of the drill.
	import { onMount, tick } from 'svelte';
	import NumericQuestion from '#lib/components/questions/NumericQuestion.svelte';
	import VerdictBlock from '#lib/components/questions/VerdictBlock.svelte';
	import PageMeta from '#lib/components/PageMeta.svelte';
	import StorageBanner from '#lib/components/StorageBanner.svelte';
	import { canWrite } from '#lib/attempt/store.ts';
	import { drillCredit, KIND_LABEL, makeDrill, mixedKind, wrongMethod } from '#lib/drills/generate.ts';
	import { isMoney } from '#lib/drills/format.ts';
	import { addAnswer, readDrills, recordDrill, type DrillLog } from '#lib/drills/progress.ts';
	import { DRILL_KINDS, type Drill, type DrillKind } from '#lib/drills/types.ts';
	import { browserKV } from '#lib/progress/local.ts';
	import type { LockedAnswer } from '#lib/progress/types.ts';
	import { keyWithUnit, parseDraft, VERDICT_WORD, verdictKind, wrongSign } from '#lib/questions/logic.ts';

	type Skill = DrillKind | 'mixed';
	const SKILLS: { id: Skill; label: string }[] = [
		{ id: 'mixed', label: 'Mixed' },
		...DRILL_KINDS.map((id) => ({ id, label: KIND_LABEL[id] }))
	];

	let skill: Skill = $state('mixed');
	let drill = $state.raw<Drill | null>(null);
	let draft = $state('');
	let error: string | null = $state(null);
	let locked = $state.raw<LockedAnswer | undefined>(undefined);
	let log = $state.raw<DrillLog>({});
	let unsaved = $state(false);
	let announcement = $state('');

	let heading: HTMLElement | undefined = $state();
	let result: HTMLElement | undefined = $state();

	const q = $derived(drill && { unit: drill.unit, key: drill.answer, keyText: drill.answerText, tolerance: drill.tolerance });
	const money = $derived(!!drill && isMoney(drill));
	/** The key as shown: money carries its own "$", everything else gets its unit. */
	const keyShown = $derived(!q ? '' : money ? q.keyText : keyWithUnit(q));
	const total = $derived(
		DRILL_KINDS.reduce((s, k) => ({ attempts: s.attempts + (log[k]?.attempts ?? 0), right: s.right + (log[k]?.right ?? 0) }), {
			attempts: 0,
			right: 0
		})
	);
	const tallyOf = (id: Skill) => (id === 'mixed' ? null : (log[id] ?? { attempts: 0, right: 0 }));
	const title = $derived(skill === 'mixed' && !locked ? 'Mixed' : drill ? KIND_LABEL[drill.kind] : 'Mixed');

	/** What the typed number suggests went wrong: a sign slip, or a named wrong method. */
	const note = $derived.by(() => {
		if (!drill || !q || !locked || locked.credit > 0) return null;
		const value = locked.value as number;
		const named = wrongMethod(drill, value);
		if (named) return named.message;
		const sign = wrongSign(q, value);
		return sign?.nearMiss ? `Right size, wrong sign: the answer is ${drill.answer < 0 ? 'negative' : 'positive'}.` : null;
	});

	const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

	function deal() {
		const seed = randomSeed();
		drill = makeDrill(skill === 'mixed' ? mixedKind(seed, drill?.kind ?? null) : skill, seed);
		draft = '';
		error = null;
		locked = undefined;
		announcement = '';
	}

	/** A new question, with focus on its heading so it is read from the top. */
	async function another() {
		deal();
		await tick();
		heading?.focus({ preventScroll: true });
		heading?.scrollIntoView({ block: 'nearest' });
	}

	function choose(id: Skill) {
		skill = id;
		another();
	}

	async function check() {
		if (!drill || !q || locked) return;
		// The field already shows the "$", but typing one is fine too.
		const value = parseDraft(money ? draft.replace('$', '') : draft);
		if (value === null) {
			error = 'Enter a number';
			document.querySelector<HTMLElement>('[data-numeric-input]')?.focus();
			return;
		}
		const at = new Date().toISOString();
		const credit = drillCredit(drill, value);
		locked = { value, credit, at };
		const right = credit === 1;
		try {
			const kv = browserKV();
			if (!kv) throw new Error('no storage');
			log = recordDrill(kv, drill.kind, right, at);
			unsaved = false;
		} catch {
			log = addAnswer(log, drill.kind, right, at);
			unsaved = true;
		}
		announcement = `${VERDICT_WORD[verdictKind(credit)]}. The answer is ${keyShown}.`;
		await tick();
		// The field has gone; the verdict takes the focus and comes into view.
		result?.focus({ preventScroll: true });
		result?.querySelector('[data-verdict]')?.scrollIntoView({ block: 'nearest' });
	}

	function refresh() {
		const kv = browserKV();
		unsaved = !canWrite(kv);
		try {
			if (kv) log = readDrills(kv).log;
		} catch {
			unsaved = true;
		}
	}

	onMount(() => {
		refresh();
		deal();
		const onStorage = (e: StorageEvent) => {
			if (e.key === null || e.key === 'case-atlas:v1:drills') refresh();
		};
		addEventListener('storage', onStorage);
		return () => removeEventListener('storage', onStorage);
	});
</script>

<PageMeta
	title="Quick-maths drills · Case Atlas"
	description="One-question practice for the sums behind analytics cases: break-even volume, attach rates, weighted averages, mix against rate and expected value. New numbers every time."
/>

<div class="wrap drills" data-ready={drill ? 'true' : undefined}>
	<div class="title-row">
		<h1 class="page-title">Quick-maths drills</h1>
		<p class="sub">One short question at a time. New numbers every time, and no timer.</p>
	</div>

	{#if unsaved}<StorageBanner what="Drills" />{/if}

	<div class="grid">
		<div class="main">
			<label class="pick">
				<span>Skill</span>
				<select value={skill} onchange={(e) => ((skill = e.currentTarget.value as Skill), deal())} data-skill-select>
					{#each SKILLS as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
				</select>
				<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" /></svg>
			</label>

			<section class="card question" aria-labelledby="drill-h" data-drill={drill?.kind} data-seed={drill?.seed}>
				<h2 id="drill-h" class="kind" tabindex="-1" bind:this={heading}>{title}</h2>
				{#if drill && q}
					{#key drill}
						<div class="q">
							<p class="setup">{drill.setup}</p>
							{#if drill.table}
								<table data-drill-table>
									<caption class="visually-hidden">{drill.table.caption}</caption>
									<thead>
										<tr>{#each drill.table.head as h (h)}<th scope="col">{h}</th>{/each}</tr>
									</thead>
									<tbody>
										{#each drill.table.rows as row (row[0])}
											<tr>
												<th scope="row">{row[0]}</th>
												{#each row.slice(1) as cell, i (i)}<td>{cell}</td>{/each}
											</tr>
										{/each}
									</tbody>
								</table>
							{/if}
							<p class="ask">{drill.ask}</p>

							<NumericQuestion
								{q}
								{draft}
								{locked}
								{error}
								{money}
								ondraft={(t) => {
									draft = t;
									error = null;
								}}
								onsubmit={check}
							/>

							{#if locked}
								<div class="result" role="group" aria-label="Result" tabindex="-1" bind:this={result}>
									<VerdictBlock kind={verdictKind(locked.credit)} keyText={keyShown} {note} why={drill.rule} />
									<h3>Worked solution</h3>
									<ol class="steps" data-steps>
										{#each drill.steps as s (s.text)}
											<li><span class="what">{s.text}</span> <span class="calc">{s.calc}</span></li>
										{/each}
									</ol>
								</div>
								<div class="actions">
									<button type="button" class="btn btn--primary" onclick={another}>Another one</button>
								</div>
							{:else}
								<div class="actions">
									<button type="button" class="btn btn--primary" onclick={check}>Check</button>
									<button type="button" class="btn" onclick={another}>Skip</button>
								</div>
							{/if}
						</div>
					{/key}
				{:else}
					<div class="hold">
						<noscript><p>The questions need JavaScript.</p></noscript>
					</div>
				{/if}
			</section>
			<div class="visually-hidden" aria-live="polite" data-announce>{announcement}</div>
		</div>

		<section class="card skills" aria-labelledby="skills-h">
			<h2 id="skills-h">Skills</h2>
			<ul>
				{#each SKILLS as s (s.id)}
					{@const t = tallyOf(s.id)}
					<li>
						<button type="button" aria-pressed={skill === s.id} onclick={() => choose(s.id)} data-skill={s.id}>
							<span class="name">{s.label}</span>
							{#if t}
								<span class="tally" data-tally>
									<span class="visually-hidden">{t.attempts ? `${t.right} of ${t.attempts} right` : 'not tried yet'}</span>
									<span aria-hidden="true" data-tally-text>{t.attempts ? `${t.right}/${t.attempts}` : '–'}</span>
								</span>
							{/if}
						</button>
					</li>
				{/each}
			</ul>
			<p class="foot" data-total>
				{#if total.attempts}<b>{total.right} of {total.attempts}</b> right so far.{:else}Right answers are counted here.{/if}
				“Close” doesn’t count as right. Drills are saved in this browser and never change a case score.
			</p>
		</section>
	</div>
</div>

<style>
	.drills {
		padding-top: var(--sp-6);
		padding-bottom: var(--sp-7);
	}
	.title-row {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--sp-2) var(--sp-4);
		margin-bottom: var(--sp-5);
	}
	.sub {
		font-size: var(--fs-16);
		color: var(--text-muted);
	}
	/* Question 8 columns, skills 4; one column under 1024 with a select above the question. */
	.grid {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
		align-items: start;
		gap: 20px;
	}
	.main {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--sp-4);
	}
	.card {
		min-width: 0;
		padding: var(--sp-5);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--card-depth);
	}

	/* ── Skill select (under 1024) ── */
	.pick {
		position: relative;
		display: none;
		align-items: center;
		height: var(--tap);
		border-radius: var(--radius-sm);
		box-shadow: inset 0 0 0 1px var(--border);
		background: var(--surface);
	}
	.pick span {
		padding-left: var(--sp-3);
		font-size: var(--fs-14);
		color: var(--text-muted);
	}
	.pick select {
		flex: 1;
		min-width: 0;
		height: 100%;
		padding: 0 var(--sp-6) 0 var(--sp-2);
		appearance: none;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--text);
		font: inherit;
		font-size: var(--fs-16);
		font-weight: 500;
	}
	.pick select option {
		background: var(--surface);
		color: var(--text);
	}
	.pick svg {
		position: absolute;
		right: var(--sp-3);
		width: 12px;
		height: 12px;
		fill: none;
		stroke: var(--text-muted);
		stroke-width: 1.6;
		pointer-events: none;
	}

	/* ── The question ── */
	.kind {
		margin-bottom: var(--sp-3);
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		font-weight: 500;
		letter-spacing: 0.04em;
		color: var(--text-muted);
		scroll-margin-top: calc(var(--header-h) + var(--sp-5));
	}
	.kind:focus,
	.result:focus {
		outline: none;
	}
	.kind:focus-visible {
		outline: 2px solid var(--accent);
	}
	.q {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--sp-4);
	}
	.setup {
		max-width: var(--measure);
		font-size: var(--fs-16);
	}
	.ask {
		max-width: var(--measure);
		font-family: var(--font-display);
		font-size: var(--fs-20);
		font-weight: 500;
		line-height: 1.38;
		letter-spacing: -0.01em;
	}
	/* Holds the card's place until the first question is drawn. */
	.hold {
		min-height: 340px;
	}
	table {
		width: 100%;
		max-width: 620px;
		border-collapse: collapse;
		font-size: var(--fs-14);
	}
	th,
	td {
		padding: var(--sp-2) var(--sp-3);
		border-bottom: 1px solid var(--border-soft);
		text-align: right;
		vertical-align: bottom;
	}
	td {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}
	thead th {
		background: var(--surface-2);
		font-size: var(--fs-13);
		font-weight: 500;
		line-height: 1.35;
		color: var(--text-muted);
	}
	th:first-child {
		text-align: left;
	}
	tbody th {
		font-weight: 500;
	}

	.result {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--sp-3);
	}
	.result :global([data-verdict]) {
		scroll-margin: calc(var(--header-h) + var(--sp-3)) 0 var(--sp-4);
	}
	h3 {
		margin-top: var(--sp-2);
		font-size: var(--fs-16);
	}
	.steps {
		display: grid;
		gap: var(--sp-2);
		padding-left: 1.4em;
		font-size: var(--fs-14);
	}
	.steps li::marker {
		color: var(--text-muted);
	}
	.what {
		display: block;
		color: var(--text-muted);
	}
	.calc {
		display: block;
		font-family: var(--font-mono);
		overflow-wrap: anywhere;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-2);
	}

	/* ── Skills and tallies ── */
	.skills h2 {
		margin-bottom: var(--sp-3);
		font-size: var(--fs-20);
	}
	.skills ul {
		display: grid;
		gap: 2px;
		list-style: none;
	}
	.skills button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-3);
		width: 100%;
		min-height: 40px;
		padding: 0 var(--sp-3);
		border: 1px solid transparent;
		border-radius: var(--radius-sm);
		background: none;
		font-size: var(--fs-14);
		text-align: left;
		cursor: pointer;
		transition:
			background var(--dur-feedback) var(--ease),
			border-color var(--dur-feedback) var(--ease);
	}
	.skills button:hover {
		background: var(--bg-alt);
	}
	/* Pressed: outlined and bold, so the state isn't colour alone. */
	.skills button[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--accent-soft);
		font-weight: 600;
	}
	.tally {
		flex: none;
		font-family: var(--font-mono);
		font-size: var(--fs-13);
		font-weight: 500;
		font-variant-numeric: tabular-nums;
		color: var(--text-muted);
	}
	.skills button[aria-pressed='true'] .tally {
		color: var(--text);
	}
	.foot {
		margin-top: var(--sp-4);
		padding-top: var(--sp-3);
		border-top: 1px solid var(--border-soft);
		font-size: var(--fs-13);
		line-height: 1.5;
		color: var(--text-muted);
	}
	.foot b {
		color: var(--text);
	}

	@media (max-width: 1023px) {
		.grid {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--sp-4);
		}
		.pick {
			display: flex;
		}
		.skills button {
			min-height: 48px;
		}
	}
	@media (min-width: 600px) and (max-width: 1023px) {
		.skills ul {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: var(--sp-1) var(--sp-3);
		}
	}
	@media (max-width: 599px) {
		.drills {
			padding-top: var(--sp-5);
		}
		.title-row {
			margin-bottom: var(--sp-4);
		}
		.card {
			padding: var(--sp-4);
		}
		.ask {
			font-size: 1.125rem;
		}
		th,
		td {
			padding: var(--sp-2) 6px;
		}
		.actions .btn {
			flex: 1;
			height: 48px;
			justify-content: center;
		}
		.actions .btn--primary {
			flex: 2;
		}
	}

	@media (prefers-reduced-motion: no-preference) {
		.q {
			animation: rise var(--dur-entry) var(--ease) backwards;
		}
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
	}
</style>
