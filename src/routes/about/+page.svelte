<script lang="ts">
	import { resolve } from '$app/paths';
	import PageMeta from '#lib/components/PageMeta.svelte';
	import { REPO_URL } from '#lib/site.ts';
</script>

<PageMeta
	title="About · Case Atlas"
	description="What Case Atlas is, how a case works, how scoring works and what is saved in your browser."
/>

<article class="wrap wrap--read about prose">
	<h1 class="page-title">About Case Atlas</h1>

	<p>
		Case Atlas is a free site for practising business and analytics cases: diagnose a metric that
		moved, read an experiment, tune a policy, design a metric, size a market. There is no sign-up;
		your progress stays in this browser.
	</p>

	<h2>How a case works</h2>
	<ol>
		<li><strong>Brief.</strong> Read the situation, the headline numbers and the ask.</li>
		<li>
			<strong>Investigate.</strong> Open data cuts, one at a time, up to a budget. You can't read
			everything, so choosing the cut that tells the explanations apart is the skill.
		</li>
		<li><strong>Answer.</strong> Answer the questions in order. Each one is checked when you lock it in.</li>
		<li>
			<strong>Review.</strong> Give your summary, then see the score, the model answer and how your
			investigation went.
		</li>
	</ol>

	<h2>How scoring works</h2>
	<p>
		A case scores out of 100. Up to 20 points come from your investigation: how much the cuts you
		opened told you, compared with the best set the budget allowed. Up to 50 come from the checked
		answers. The last 30 are yours to give: you grade your own summary against a rubric, next to the
		model answer. Prose is never graded by the site.
	</p>

	<h2>Quick-maths drills</h2>
	<p>
		<a href={`${resolve('/drills')}/`}>Drills</a> are one-question exercises on the sums cases lean on:
		break-even volume, weighted averages, mix against rate and more. Each has new numbers every time, a
		worked solution and no timer. They are tallied by skill and never count towards a case score.
	</p>

	<h2>Numbers that add up</h2>
	<p>
		Every number in a case is computed from a seeded model of the company's data, never typed in.
		The build checks that decompositions sum, funnels multiply through and the answer key follows
		from the figures you are shown. The companies are fictional.
	</p>

	<h2>What is saved</h2>
	<p>
		Your attempts, scores, drill tallies and theme choice are saved in this browser's local storage, under keys that
		start with <code>case-atlas:v1:</code>. Nothing is sent anywhere: there is no server and no
		analytics.
	</p>

	<h2>Siblings and feedback</h2>
	<p>
		Case Atlas sits beside <a href="https://yaksh-patel.github.io/ml-guide/">ML Atlas</a> and
		<a href="https://yaksh-patel.github.io/sql-atlas/">SQL Atlas</a>. Found a mistake or have an idea?
		<a href="{REPO_URL}/issues">Open an issue on GitHub</a>.
	</p>

	<p><a class="btn btn--primary" href={`${resolve('/cases')}/`}>Browse cases</a></p>
</article>

<style>
	.about {
		padding-top: var(--sp-6);
		padding-bottom: var(--sp-7);
		font-size: var(--fs-16);
	}
	h1 {
		margin-bottom: var(--sp-4);
	}
	.about :global(h2) {
		font-size: var(--fs-20);
		margin-top: var(--sp-6);
	}
</style>
