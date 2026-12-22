<script lang="ts">
	// Progress (PRODUCT.md → Progress, DESIGN.md §3). The prerendered page is the empty state
	// (dashed ring, empty tracks, "No attempts yet"); this browser's progress fills in after mount.
	// Your data: export a file, import one (merge), copy a transfer link, Start over. A transfer
	// link opened here (`#t=…`) asks before importing.
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { resolve } from '$app/paths';
	import { replaceState } from '$app/navigation';
	import ActivityCalendar from '#lib/components/ActivityCalendar.svelte';
	import AttemptList from '#lib/components/AttemptList.svelte';
	import EmptyCut from '#lib/components/EmptyCut.svelte';
	import GroupRows from '#lib/components/GroupRows.svelte';
	import PageMeta from '#lib/components/PageMeta.svelte';
	import PartBars from '#lib/components/PartBars.svelte';
	import ProgressSummary from '#lib/components/ProgressSummary.svelte';
	import StorageBanner from '#lib/components/StorageBanner.svelte';
	import { cases, caseTypes, industries } from '#lib/cases/data.ts';
	import { ms } from '#lib/motion.ts';
	import { allSlugs, browserKV, readLocal, type LocalProgress } from '#lib/progress/local.ts';
	import { byIndustry, byType, overview, plural, recentAttempts } from '#lib/progress/stats.ts';
	import {
		describeIncoming,
		emptySnapshot,
		importInto,
		parseExport,
		startOver,
		toExport,
		type MergeReport
	} from '#lib/progress/store.ts';
	import { decodeTransfer, encodeTransfer, transferPayload } from '#lib/progress/transfer.ts';

	const MAX_FILE = 5 * 1024 * 1024;

	let local = $state.raw<LocalProgress | null>(null);
	const ready = $derived(!!local);
	const snap = $derived(local?.snap ?? emptySnapshot());
	const o = $derived(local ? overview(cases, snap) : null);
	const types = $derived(byType(cases, snap, caseTypes));
	const inds = $derived(byIndustry(cases, snap, industries));
	const recent = $derived(local ? recentAttempts(cases, snap) : []);

	const list = `${resolve('/cases')}/`;
	const refresh = () => (local = readLocal());

	/** The last action's outcome, shown under the buttons. */
	let note: { kind: 'ok' | 'error'; text: string } | null = $state(null);
	let link = $state('');
	let fileInput: HTMLInputElement | undefined = $state();

	/** A transfer link opened on this page, waiting for a yes. */
	let incoming: { file: unknown; cases: number; completed: number; attempts: number; drills: number } | null = $state(null);

	function describe(r: MergeReport): string {
		const parts = [
			r.added && `${plural(r.added, 'new case')}`,
			r.updated && `${plural(r.updated, 'case')} updated`,
			r.attempts && `${plural(r.attempts, 'past attempt')}`,
			r.activityDays && `${plural(r.activityDays, 'day')} of activity`,
			r.drills && `the tally of ${plural(r.drills, 'drill skill')}`
		].filter(Boolean);
		if (!parts.length) return 'Nothing new: this browser already had everything in it.';
		const same = r.unchanged ? ` (${plural(r.unchanged, 'case')} already up to date)` : '';
		return `Imported ${parts.join(', ')}${same}.`;
	}

	function importFile(raw: unknown) {
		const kv = browserKV();
		if (!kv) {
			note = { kind: 'error', text: "Progress can't be saved in this browser, so there's nowhere to import it." };
			return;
		}
		try {
			note = { kind: 'ok', text: describe(importInto(kv, allSlugs(kv), raw, new Date().toISOString())) };
		} catch (e) {
			const quota = e instanceof DOMException;
			note = { kind: 'error', text: quota ? "This browser's storage is full, so the import didn't finish." : (e as Error).message };
		}
		refresh();
	}

	/** A fresh read, so an export made after another tab's changes includes them. */
	const exportNow = () => toExport(readLocal().snap, new Date().toISOString());

	function exportFile() {
		const file = exportNow();
		const blob = new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' });
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = `case-atlas-progress-${local?.today ?? 'export'}.json`;
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
		note = { kind: 'ok', text: `Downloaded ${a.download} (${plural(Object.keys(file.progress.cases).length, 'case')}).` };
	}

	async function onFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0];
		input.value = ''; // so choosing the same file again still fires
		if (!f) return;
		if (f.size > MAX_FILE) {
			note = { kind: 'error', text: "That file is too large to be a Case Atlas progress file." };
			return;
		}
		let raw: unknown;
		try {
			raw = JSON.parse(await f.text());
		} catch {
			note = { kind: 'error', text: `${f.name} isn't a Case Atlas progress file (it isn't JSON).` };
			return;
		}
		importFile(raw);
	}

	async function copyLink() {
		link = `${location.origin}${resolve('/progress')}/#t=${await encodeTransfer(exportNow())}`;
		try {
			await navigator.clipboard.writeText(link);
			note = { kind: 'ok', text: 'Transfer link copied. Open it in the other browser to import.' };
		} catch {
			note = { kind: 'ok', text: 'Copy the transfer link below and open it in the other browser.' };
		}
	}

	async function readTransfer() {
		const payload = transferPayload(location.hash);
		if (payload === null) return;
		// The hash has done its job: don't offer it again on reload or keep it in history.
		replaceState(`${location.pathname}${location.search}`, {});
		try {
			const file = await decodeTransfer(payload);
			incoming = { file, ...describeIncoming(parseExport(file)) };
		} catch (e) {
			note = { kind: 'error', text: (e as Error).message };
		}
	}

	function confirmIncoming() {
		if (!incoming) return;
		importFile(incoming.file);
		incoming = null;
	}

	// ---- Start over (typed confirm) ----
	const RESET_WORD = 'reset';
	let resetText = $state('');
	const resetReady = $derived(resetText.trim().toLowerCase() === RESET_WORD);
	function resetAll(e: SubmitEvent) {
		e.preventDefault();
		const kv = browserKV();
		if (!resetReady || !kv) return;
		try {
			startOver(kv, allSlugs(kv), new Date().toISOString());
			resetText = '';
			link = '';
			note = { kind: 'ok', text: 'Started over. Your scores, history, activity and drill tallies are cleared; a backup copy stays in this browser.' };
		} catch (err) {
			note = { kind: 'error', text: (err as Error).message };
		}
		refresh();
	}

	onMount(() => {
		refresh();
		readTransfer();
		const onStorage = (e: StorageEvent) => {
			if (e.key === null || e.key.startsWith('case-atlas:v1:')) refresh();
		};
		// A transfer link pasted into the address bar while already here.
		const onHash = () => readTransfer();
		addEventListener('storage', onStorage);
		addEventListener('hashchange', onHash);
		return () => {
			removeEventListener('storage', onStorage);
			removeEventListener('hashchange', onHash);
		};
	});
</script>

<!-- Browser-local data: nothing here for search engines. -->
<PageMeta title="Your progress · Case Atlas" description="Your Case Atlas progress, saved in this browser." noindex />

<div class="wrap prog" data-ready={ready ? 'true' : undefined}>
	<div class="title-row">
		<h1 class="page-title">Your progress</h1>
		<p class="sub" data-sub>
			{#if o?.started}{o.completed} of {plural(o.total, 'case')} completed{:else}Saved in this browser only{/if}
		</p>
	</div>

	{#if local && !local.writable}<StorageBanner />{/if}

	{#if incoming}
		<section class="incoming" aria-labelledby="incoming-h" transition:fade={{ duration: ms(160) }} data-incoming>
			<h2 id="incoming-h">Import from a transfer link?</h2>
			<p>
				This link carries {plural(incoming.cases, 'case')} ({incoming.completed} completed){incoming.attempts
					? ` and ${plural(incoming.attempts, 'past attempt')}`
					: ''}{incoming.drills ? `, plus ${plural(incoming.drills, 'drill answer')}` : ''}. Importing merges it into this browser: nothing here is lost, and the higher best score is kept.
			</p>
			<div class="actions">
				<button type="button" class="btn btn--primary" onclick={confirmIncoming}>Import</button>
				<button type="button" class="btn" onclick={() => (incoming = null)}>Not now</button>
			</div>
		</section>
	{/if}

	<div class="grid">
		<section class="card block summary" style:--i={0} aria-labelledby="sum-h">
			<h2 id="sum-h" class="visually-hidden">Summary</h2>
			<ProgressSummary {o} total={cases.length} />
			<h3 class="parts-h">Score by part</h3>
			<PartBars parts={o && o.completed ? o.parts : null} />
		</section>

		<div class="col-r">
			<div class="card block activity" style:--i={1}>
				{#if local}
					<ActivityCalendar log={snap.activity} today={local.today} />
				{:else}
					<!-- Holds the calendar's place until mount (the prerender doesn't know today's date). -->
					<h2 class="cal-h">Activity</h2>
					<div class="cal-slot" aria-hidden="true"></div>
				{/if}
			</div>
			<section class="card block recent" style:--i={2} aria-labelledby="recent-h">
				<h2 id="recent-h">Recent attempts</h2>
				{#if recent.length && local}
					<AttemptList attempts={recent} today={local.today} />
				{:else}
					<div class="empty" data-empty>
						<EmptyCut title="Completed attempts" />
						<div>
							<p><b>No attempts yet.</b> Finish a case and its score shows up here, with a link back to its review.</p>
							<a class="btn btn--primary" href={list}>Browse cases</a>
						</div>
					</div>
				{/if}
			</section>
		</div>

		<div class="card block half" style:--i={3}>
			<GroupRows title="By case type" groups={types} href={(k) => `${list}?type=${k.toLowerCase()}`} {ready} />
		</div>
		<div class="card block half" style:--i={4}>
			<GroupRows title="By industry" groups={inds} href={(k) => `${list}?industry=${k}`} {ready} />
		</div>

		<section class="card block full" style:--i={5} aria-labelledby="data-h" data-your-data>
			<h2 id="data-h">Your data</h2>
			<div class="tools">
				<div class="tool">
					<button type="button" class="btn" onclick={exportFile}>Export progress</button>
					<p>Downloads a file with your scores, the last five attempts of each case, your activity and your drill tallies.</p>
				</div>
				<div class="tool">
					<button type="button" class="btn" onclick={() => fileInput?.click()}>Import a file</button>
					<input
						bind:this={fileInput}
						hidden
						type="file"
						accept=".json,application/json"
						onchange={onFile}
						data-import-input
					/>
					<p>Merges an exported file into this browser. The higher best score always wins.</p>
				</div>
				<div class="tool">
					<button type="button" class="btn" onclick={copyLink}>Copy transfer link</button>
					<p>A link holding the same, to open on your phone or computer and import there.</p>
				</div>
			</div>

			<p class="note-slot" role="status">
				{#if note}<span class="note note--{note.kind}" data-note={note.kind}>{note.text}</span>{/if}
			</p>
			{#if link}
				<label class="link">
					<span>Transfer link ({Math.ceil(link.length / 1024)} KB)</span>
					<input type="text" readonly value={link} onfocus={(e) => e.currentTarget.select()} data-link />
				</label>
			{/if}

			<form class="danger" onsubmit={resetAll}>
				<h3>Start over</h3>
				<p>
					Clears every score, past attempt, unfinished attempt, case note, drill tally and day of activity in this browser. Your theme
					and list settings stay, and a backup copy is kept, but it can't be restored from here: export first if you
					might want it back.
				</p>
				<div class="confirm">
					<label>
						<span>Type <b>{RESET_WORD}</b> to confirm</span>
						<input type="text" bind:value={resetText} autocomplete="off" autocapitalize="off" spellcheck="false" data-reset-input />
					</label>
					<button type="submit" class="btn btn--danger" disabled={!resetReady} aria-disabled={!resetReady}>Start over</button>
				</div>
			</form>
		</section>
	</div>

	<p class="storage-note">
		Progress is saved in this browser only. Clearing site data, private windows, or (on Safari) not visiting for 7
		days can erase it. Export to keep a copy.
	</p>
</div>

<style>
	.prog {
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
		margin: 0;
		font-size: var(--fs-16);
		color: var(--text-muted);
	}
	h2 {
		margin: 0 0 var(--sp-3);
		font-size: var(--fs-20);
	}
	h3 {
		margin: 0 0 var(--sp-3);
		font-size: var(--fs-16);
	}

	/* Summary 5 + activity 7 (DESIGN.md §3), with recent attempts under the calendar so the two
	   columns come out about level; by type 6 + by industry 6; your data. */
	.grid {
		display: grid;
		grid-template-columns: repeat(12, minmax(0, 1fr));
		gap: 20px;
	}
	.summary {
		grid-column: span 5;
	}
	.col-r {
		grid-column: span 7;
		display: flex;
		flex-direction: column;
		gap: 20px;
		min-width: 0;
	}
	.recent {
		flex: 1;
		container-type: inline-size;
	}
	.half {
		grid-column: span 6;
	}
	.full {
		grid-column: 1 / -1;
	}
	@media (max-width: 1023px) {
		.grid {
			gap: var(--sp-4);
		}
		.summary,
		.col-r {
			grid-column: 1 / -1;
		}
		.col-r {
			gap: var(--sp-4);
		}
	}
	@media (max-width: 599px) {
		.half {
			grid-column: 1 / -1;
		}
	}

	.card {
		min-width: 0;
		padding: var(--sp-5);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--card-depth);
	}
	.block {
		animation: rise var(--dur-entry) var(--ease) calc(var(--i) * 60ms) backwards;
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
	}
	.parts-h {
		margin-top: var(--sp-5);
		padding-top: var(--sp-4);
		border-top: 1px solid var(--border-soft);
	}
	.cal-h {
		margin-bottom: var(--sp-3);
	}
	.cal-slot {
		height: 180px;
	}

	.empty {
		display: grid;
		grid-template-columns: minmax(0, 360px) minmax(0, 1fr);
		align-items: center;
		gap: var(--sp-5);
	}
	.empty p {
		margin: 0 0 var(--sp-3);
		max-width: 46ch;
	}
	/* The empty card and its sentence stack when the card is narrow (the right-hand column at
	   1024, and phones). */
	@container (max-width: 640px) {
		.empty {
			grid-template-columns: 1fr;
			gap: var(--sp-4);
		}
	}

	.incoming {
		margin-bottom: var(--sp-5);
		padding: var(--sp-4) var(--sp-5);
		border: 1px solid var(--accent-line);
		border-radius: var(--radius);
		background: var(--accent-soft);
	}
	.incoming h2 {
		margin-bottom: var(--sp-2);
	}
	.incoming p {
		margin: 0 0 var(--sp-3);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-2);
	}

	.tools {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: var(--sp-4);
	}
	.tool {
		display: grid;
		align-content: start;
		gap: var(--sp-2);
	}
	.tool .btn {
		justify-self: start;
	}
	.tool p {
		margin: 0;
		font-size: var(--fs-14);
		color: var(--text-muted);
	}
	.note-slot {
		margin: var(--sp-3) 0 0;
	}
	.note-slot:empty {
		margin: 0;
	}
	.note {
		display: block;
		padding: var(--sp-2) var(--sp-3);
		border-radius: var(--radius-sm);
		border-left: 3px solid;
		font-size: var(--fs-14);
	}
	.note--ok {
		background: var(--pass-soft);
		border-color: var(--pass);
	}
	.note--error {
		background: var(--fail-soft);
		border-color: var(--fail);
	}
	.link {
		display: grid;
		gap: var(--sp-1);
		margin-top: var(--sp-3);
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	input[type='text'] {
		min-width: 0;
		height: 40px;
		padding: 0 var(--sp-3);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		color: var(--text);
		font-family: var(--font-mono);
		font-size: var(--fs-16);
	}
	.link input {
		font-size: var(--fs-14);
	}
	@media (max-width: 1023px) {
		input[type='text'] {
			height: var(--tap);
		}
	}

	.danger {
		display: grid;
		gap: var(--sp-3);
		margin-top: var(--sp-5);
		padding: var(--sp-4);
		border: 1px solid var(--fail-soft);
		border-left: 3px solid var(--fail);
		border-radius: var(--radius-sm);
	}
	.danger h3 {
		margin: 0;
	}
	.danger p {
		margin: 0;
		max-width: var(--measure);
		font-size: var(--fs-14);
		color: var(--text-muted);
	}
	.confirm {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: var(--sp-3);
	}
	.confirm label {
		display: grid;
		gap: var(--sp-1);
		font-size: var(--fs-14);
		color: var(--text-muted);
	}
	.confirm b {
		font-family: var(--font-mono);
		color: var(--text);
	}
	.confirm input {
		width: 14rem;
		max-width: 100%;
	}
	.confirm input:focus-visible {
		outline: 2px solid var(--fail);
		outline-offset: 0;
	}
	.btn--danger {
		border-color: var(--fail);
		color: var(--fail);
	}
	.btn--danger:hover:not(:disabled) {
		background: var(--fail);
		border-color: var(--fail);
		color: var(--on-accent);
	}
	.btn--danger:disabled {
		opacity: 0.55;
		cursor: not-allowed;
	}

	.storage-note {
		margin-top: var(--sp-6);
		max-width: var(--measure);
		font-size: var(--fs-14);
		color: var(--text-muted);
	}

	@media (max-width: 767px) {
		.tools {
			grid-template-columns: 1fr;
		}
	}
	@media (max-width: 599px) {
		.prog {
			padding-top: var(--sp-5);
		}
		.card {
			padding: var(--sp-4);
		}
		.confirm label,
		.confirm input {
			width: 100%;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.block {
			animation: none;
		}
	}
</style>
