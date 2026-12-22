<script lang="ts">
	// Your answers (PRODUCT.md → 4. Review, item 7): each question again with your answer, the key,
	// the verdict and the explanation.
	import type { Attempt } from '#lib/progress/types.ts';
	import {
		fmtNumber,
		fmtPoints,
		bestSetting,
		gainText,
		fmtMoney,
		isChoice,
		isNumeric,
		isPolicy,
		isRanking,
		isSetting,
		outcomeAt,
		settingText,
		keyWithUnit,
		withUnit,
		verdictKind,
		VERDICT_WORD,
		type Question
	} from '#lib/questions/logic.ts';

	let { questions, answers, share }: { questions: Question[]; answers: Attempt['answers']; share: number } = $props();

	const totalPoints = $derived(questions.reduce((s, q) => s + q.points, 0) || 1);
	const PILL = { pass: 'pill--pass', partial: 'pill--warn', fail: 'pill--fail' } as const;
</script>

<section class="answers" aria-labelledby="answers-h" data-your-answers>
	<h3 id="answers-h" class="kicker-h">Your answers</h3>
	<ol class="list">
		{#each questions as q, i (q.id)}
			{@const a = answers[q.id]}
			{@const kind = a ? verdictKind(a.credit) : 'fail'}
			<li class="item" data-answer={q.id}>
				<div class="top">
					<span class="qn">Question {i + 1}</span>
					{#if a}
						<span class="pill {PILL[kind]}">{VERDICT_WORD[kind]} · {fmtPoints((a.credit * q.points * share) / totalPoints)} pts</span>
					{/if}
				</div>
				<p class="prompt">{q.prompt}</p>
				<dl>
					{#if isNumeric(q)}
						<dt>You</dt>
						<dd class="mono">{typeof a?.value === 'number' ? withUnit(fmtNumber(a.value), q.unit) : 'No answer'}</dd>
						<dt>Key</dt>
						<dd class="mono">{keyWithUnit(q)}</dd>
					{:else if isChoice(q)}
						{@const yours = q.options.find((o) => o.id === a?.value)}
						{@const right = q.options.find((o) => o.correct)}
						<dt>You</dt>
						<dd>{yours?.text ?? 'No answer'}</dd>
						{#if yours && !yours.correct && yours.explain}<dd class="slip">{yours.explain}</dd>{/if}
						<dt>Key</dt>
						<dd>{right?.text}</dd>
					{:else if isRanking(q)}
						{@const byId = new Map(q.items.map((it) => [it.id, it]))}
						<dt>You</dt>
						<dd>
							<ol class="order">
								{#each Array.isArray(a?.value) ? (a.value as string[]) : [] as id (id)}<li>{byId.get(id)?.text}</li>{/each}
							</ol>
						</dd>
						<dt>Key</dt>
						<dd>
							<ol class="order">
								{#each q.order as id (id)}<li>{byId.get(id)?.text} <span class="mono v">{byId.get(id)?.valueText}</span></li>{/each}
							</ol>
						</dd>
					{:else if isPolicy(q)}
						{@const p = q.policy}
						<dt>You</dt>
						<dd>
							{#if isSetting(a?.value, p)}
								{settingText(p, a.value)}
								<span class="mono v">net {fmtMoney(outcomeAt(p, a.value).net, p.moneyFormat)}</span>
							{:else}No answer{/if}
						</dd>
						{#if isSetting(a?.value, p)}<dd class="slip" data-gain>{gainText(p, outcomeAt(p, a.value).net)}</dd>{/if}
						<dt>Key</dt>
						<dd>{settingText(p, bestSetting(p))} <span class="mono v">net {fmtMoney(p.best.net, p.moneyFormat)}</span></dd>
						<dt>Today</dt>
						<dd><span class="mono v">net {fmtMoney(p.current.net, p.moneyFormat)}</span></dd>
					{/if}
				</dl>
				<p class="why">{q.why}</p>
			</li>
		{/each}
	</ol>
</section>

<style>
	.answers {
		display: grid;
		gap: var(--sp-3);
	}
	.kicker-h {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		font-weight: 500;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.list {
		list-style: none;
		display: grid;
		gap: var(--sp-3);
	}
	.item {
		display: grid;
		gap: var(--sp-2);
		padding: var(--sp-3) var(--sp-4);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
	}
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}
	.qn {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
	}
	.prompt {
		font-size: var(--fs-14);
		font-weight: 500;
		line-height: 1.45;
	}
	dl {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: var(--sp-1) var(--sp-3);
		font-size: var(--fs-14);
		line-height: 1.45;
	}
	dt {
		font-family: var(--font-mono);
		font-size: var(--fs-12);
		color: var(--text-muted);
		padding-top: 2px;
	}
	dd {
		grid-column: 2;
		min-width: 0;
	}
	.mono {
		font-family: var(--font-mono);
	}
	.slip {
		font-size: var(--fs-13);
		color: var(--text-muted);
	}
	.order {
		padding-left: 1.2em;
	}
	.v {
		font-size: var(--fs-12);
		color: var(--text-muted);
		white-space: nowrap;
	}
	.why {
		font-size: var(--fs-13);
		line-height: 1.5;
		color: var(--text-muted);
	}
</style>
