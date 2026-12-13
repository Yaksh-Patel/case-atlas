# Case Atlas: project context

> Name confirmed 2026-12-13. Mobile and desktop both, on every page (Yaksh, 2026-12-13).
> Under git on `main`, remote `Yaksh-Patel/case-atlas`. Siblings: ML Atlas
> (`Yaksh-Patel/ml-guide`), SQL Atlas (`Yaksh-Patel/sql-atlas`). Stage explicit paths, never `git add -A`.

A free, public site for practising business / analytics **cases** across industries: diagnose a
metric drop under a data-cut budget, read an experiment, tune a risk policy, design a metric,
size a market. Each case has a brief, a set of data cuts, questions, a score and a model answer.
No sign-in; progress lives in the browser. Hosted on GitHub Pages at `yaksh-patel.github.io/case-atlas`.

## The one content rule

**Every number in a case is computed, never typed.** A case is a seeded generative model
(segments, volumes, rates, injected effects); KPIs, slices, decompositions and the model answer's
figures are derived from it at build time, and identity checks fail the build if anything stops
adding up. (Why: the starting prototype's own numbers contradicted its answer key; see
`docs/brainstorming/prototype-review.md`.)

## Stack

SvelteKit + adapter-static (from chunk 3), TypeScript, Vitest, Playwright: the same as SQL Atlas so
its theme tokens, components and CI can be copied. Case engine in `src/lib/case-kit/`; cases in
`cases/NNNN-slug/` (`case.yaml`, `model.ts`, `brief.md`, `answer.md`). `npm run build:cases -- --check`
validates every case on four seeds; `npm test` runs Vitest. A case's signals must hold on hundreds of
seeds, not one (probe before trusting).

## Non-negotiables

1. Cases, companies and data are **original and fictional**. No real company names, no "asked at
   <company>", no interview-round framing.
2. No employer data, schemas, names or methods. The repo is public. Lending/credit cases stay generic.
3. Local storage keys are namespaced `case-atlas:v1:…` (github.io origin is shared with the other sites).
4. No auto-grading of free text: prose answers are self-graded against a rubric beside the model answer.
5. No secrets in this folder. `private/` is gitignored (local-only material such as the original prototype).

## Where things are

- `STATUS.md`: handoff log. **Read first**; it names the current chunk.
- `docs/PLAN.md`: the chunked plan. **Read only the current chunk.**
- `docs/brainstorming/`: `prototype-review.md` (what to keep / change from the starting file),
  `prototype-cases.md` (its three cases as content; numbers known-inconsistent, regenerate them),
  `industries.md` (industries × case types), `decisions.md` (decided + open questions).
- `docs/PRODUCT.md` (pages, flow, scoring, storage), `docs/DESIGN.md` (tokens, layouts per breakpoint,
  components, motion, test viewports), `docs/CONTENT.md` (case anatomy, model contract, identity checks).

## Session ritual

Read STATUS → read the current chunk in PLAN → work (Opus 5.5, or Fable 5.2 where the chunk names
it) → verify → update STATUS → commit by explicit paths → `/clear`.
