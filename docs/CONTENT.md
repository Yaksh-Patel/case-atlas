# Content guide

How a case is put together, how its questions are written and scored, and what the build must
prove before a case ships. The numbers are the product: a case whose decomposition doesn't add
up is worse than no case. **Every number is computed from the case's seeded model, never typed.**

The running example is case 0001, the prototype's checkout-conversion drop
(`brainstorming/prototype-cases.md`). Its story is kept; **all its figures are to be regenerated**
in chunk 2. Nothing below quotes the prototype's numbers as true: they don't reconcile
(`brainstorming/prototype-review.md` §1). Where a number would go, this doc writes `{{fact}}`.

## 1. Case anatomy

| Part | What it is | Size |
|---|---|---|
| **Header** | id, slug, version, title, type, industry, difficulty, minutes, skill tags, seed | |
| **Company** | a fictional company and one line on what it does | 1 line |
| **Brief** | the situation, the headline change, the ask | 90–160 words |
| **KPIs** | the headline numbers, before → after | 3–4 |
| **Definitions** | the metric's exact definition, the two periods, any term a reader could misread | 2–5 |
| **Hypotheses** | every explanation a good analyst would consider: the true causes and the plausible wrong ones | 4–6 |
| **Cuts** | views of the data the solver can spend tokens on; each says which hypotheses it speaks to | 5–8, budget usually 4 |
| **Questions** | checked questions, in order | 3–5 |
| **Synthesis** | the spoken-summary prompt and its self-grade rubric | 4–6 rubric items |
| **Model answer** | the 30-second answer, the working, what a strong answer avoids | 120–200 words + working |

### Worked example: header and brief

Brindlemart, a general-merchandise marketplace (fictional). Type RCA, industry e-commerce,
difficulty Medium, 15 minutes, budget 4 of 7 cuts. Brief, in outline: checkout conversion
(orders ÷ checkout sessions) fell from `{{cvr.before}}` to `{{cvr.after}}` week on week while
checkout sessions rose `{{sessions.growth}}`; orders still grew `{{orders.growth}}`. A push
campaign to Android app users ran all week, and an Android app release shipped on day
`{{release.day}}`. The ask: "What is driving the drop, how much of it is a real problem, and what
should the team do this week?" KPIs: checkout conversion, checkout sessions, orders, GMV.

## 2. Hypotheses

Hidden from the solver until Review. Each has an id, one sentence, `truth` (true cause / false)
and a **weight**: 3 for a true cause, 2 for a plausible wrong explanation that the data must
actively rule out, 1 for a long shot. Rules: at least one false hypothesis of weight 2 (a decoy
with real surface plausibility); at most two true causes; every hypothesis is resolvable by at
least one cut.

Worked example:

| id | Hypothesis | Truth | Weight |
|---|---|---|---|
| `mix` | Traffic mix moved toward a lower-converting platform (the Android campaign) | true | 3 |
| `android-pay` | Something broke in payment on Android (3-D Secure timeouts after the release) | true | 3 |
| `sitewide` | Checkout got worse on every platform | false | 2 |
| `low-intent` | The campaign brought buyers who were never going to finish | false | 2 |
| `supply` | Sellers ran short of stock or shipping promises slipped | false | 1 |
| `season` | The week is seasonally weak, or a competitor ran a sale | false | 1 |

## 3. Cuts

A cut is one view: a title, a line on what it breaks down (shown before opening), a view type
(`table`, `funnel`, `bars`, `tiles`, `trend`), the data (a named export of the model), a neutral
caption, and, for Review only, a **takeaway** and a **role**.

**Evidence.** For each hypothesis the cut declares a strength: 0 silent, 1 partial (consistent
with or against it, but another reading survives), 2 decisive (confirms or rules it out on its
own). Every non-zero strength names a **signal**: a predicate the model exports and the build
checks (`androidShareUp`, `desktopRateFlat`). An evidence claim with no true signal fails the
build. Role is derived, not typed: *decisive* if it has a 2 on a true cause, *rule-out* if its
only non-zero evidence is on false hypotheses, else *partial*.

**Null / rule-out cuts.** Every case with cuts has 1–2 cuts that show nothing happened. They must
look worth opening from the title alone, and their flatness is a checked signal (change smaller
than the model's stated noise level). They earn their hypothesis's weight, which is small.

**Rules.** No cut may resolve everything alone (the best single cut reaches < 60 % of the
best-in-budget information). The best-in-budget set must not be unique in spirit: at least two
different sets reach ≥ 90 %. Titles never hint at usefulness ("Gateway logs by app build", not
"The 3-D Secure regression"). Tables: ≤ 8 rows, ≤ 3 metric groups (`DESIGN.md` §5).

Worked example, evidence matrix, **as built in chunk 2** (every strength is backed by a signal the
build checks; see `cases/0001-checkout-conversion-drop/case.yaml`):

| Cut | View | `mix` | `android-pay` | `sitewide` | `low-intent` | `supply` | `season` | Role |
|---|---|---|---|---|---|---|---|---|
| `platform` Sessions and conversion by platform | table | 2 | | 2 | 1 | | | decisive |
| `funnel` Checkout funnel by step and platform | funnel | | 1 | 2 | 2 | | | partial |
| `gateway` Payment gateway logs by app build | table | | 2 | | | | | decisive |
| `buyers` New against repeat buyers | bars | | 1 | | 1 | | | partial |
| `tiers` Conversion by basket value | bars | | 1 | | | | | partial |
| `supply` Seller stock and delivery promises | tiles | | | | | 2 | | rule-out |
| `demand` Category demand and competitor promotions | trend | | | | | | 2 | rule-out |

Total weight 12; partials don't stack. With budget 4 the best reachable is 11, by exactly three
sets, all containing `platform` + `gateway`: {platform, funnel, gateway, supply or demand} and
{platform, gateway, supply, demand}. {platform, funnel, supply, demand} (no payment data) reaches
10.5 (19.1 / 20); {platform, funnel, gateway, buyers} 10 (18.2); the worst set, {buyers, tiers,
supply, demand}, 4.5 (8.2). `platform` alone reaches 6 (55 %, under the 60 % limit). The funnel is
by platform (a switcher), so it is decisive on `sitewide` too. `npm run build:cases -- --check`
prints this table and the best sets for every case.

**Lesson from building it:** signals are tested on hundreds of seeds, not one. The first draft's
"baskets over $150 drop the most" compared basis points across tiers that convert at different levels
and failed on ~5 % of seeds; comparing relative drops holds on all 300 tried. Thresholds for
"flat" are in noise units (4 standard errors; draws are capped at ±2.5 sd so a true zero can't
fail), and an effect must be big enough that its signal clears noise with a margin.
The scoring rule is in `PRODUCT.md` → Scoring.

## 4. Questions

Order them as an interviewer would: size it, find it, decide. Feedback follows each question, so
**question n may rely on the answers to 1…n−1 being known**, and must not be answerable from
their wording alone. Each question has `points` (default 10; the part is scaled to its share), a
one-or-two-line `why`, and optional `exhibits` (cut ids shown with it; required whenever the
answer can't be worked out from the brief alone).

### Numeric

- The key is a model fact; the prompt states unit, sign convention and rounding ("in basis
  points, as a negative number, to the nearest whole number").
- If the answer depends on a method (mix vs rate), **the prompt states the method** in plain
  words ("holding each platform's conversion at last week's level").
- Tolerance, one of: `abs` (rates, pp, bps), `rel` (counts, money), `factor` (sizing: within ×/÷).
  Declare `full` and `half`. Defaults: rel 2 % / 5 %; abs = 2 / 5 units of the last displayed
  digit; factor 1.25 / 2.
- Checked by the build: the answer recomputed **from the rounded figures the exhibits display**
  lands inside `full`; and every named wrong method (e.g. the other decomposition convention,
  forgetting the denominator changed) lands outside `half`, unless the author marks it
  `acceptable`, which widens `full` to include it, with a tenth to spare for rounding.
- Credit 1 / 0.5 / 0. A right magnitude with the wrong sign is 0, and the feedback says so.

### Ranking

- 4–6 items ranked by a model quantity (contribution to the drop, orders recovered by an action,
  information from a cut). The prompt names the quantity and the direction.
- Adjacent items must differ by ≥ 10 % of the larger, or be declared a **tie group** (any order
  within it is right). At most one tie group.
- Credit = max(0, 1 − 2 × discordant pairs / comparable pairs): perfect 1, one adjacent swap
  among five 0.8, the reverse order 0, a random order about 0.2 on average.
- The reveal shows each item's value, so the ranking teaches the sizes, not only the order.

### Multiple choice

- One answer, four options, no "all / none of the above", no joke options.
- **Every distractor is a named mistake** (`mistake:` id + one line shown after Lock in), e.g.
  *blames the biggest segment*, *reads a mix shift as a rate change*, *fixes the ratio by cutting
  volume*, *trusts a p-value from a broken design*. If a distractor carries a number, it is the
  number that mistake produces, computed by the model.
- **Equal length:** the longest option is ≤ 1.25 × the shortest (characters), all in the same
  grammatical form, the same level of detail, no option the only one with a number or a hedge.
- Options are shuffled per attempt. Credit 1 or 0.

### Policy (POL and PRC cases)

- One slider (≤ 31 stops) and up to two toggles; the model exports every outcome at every
  stop × toggle combination, so the browser only looks values up.
- The brief states the cost of each outcome and the current policy. The net is not shown before
  Lock in. Credit by regret (`PRODUCT.md` → Scoring).
- `readout` is the line under the slider, in the case's own words: tokens `{flagged}` `{population}`
  `{precision}` `{recall}` (POL) or `{volume}` `{price}` `{extra}` `{displaced}` (PRC), `**bold**`
  marks figures. `rows` names the bar's two rows (default Saved / Spent) and `per` the net's period
  (default "a month").
- PRC: build each outcome with `pricingOutcome(trade, components)`. Demand never rises with price.
- **Limited capacity** (a team that can work N items) needs no special rule: below the cut that
  fills the team they work a random N of those above it, above it they sit idle, so the best cut is
  interior. State both in the brief.
- Follow with at least one numeric or choice question on *why* the optimum sits where it does.

### Synthesis and rubric (self-graded, never auto-graded)

- Prompt: a spoken answer to a named person, with a time limit ("Give the VP of Product your
  30-second read").
- 4–6 rubric items, each **observable in the answer**, one idea each, with a weight (sum 10):
  "Separated the mix effect from the real regression", "Put a number on each", "Named the
  mechanism, not only the segment", "Recommended fixing the regression first", "Did not propose
  pausing the campaign to lift the ratio". No "was clear and structured" items.
- At least one item rewards *not* doing the tempting wrong thing.

### Worked example: questions

| # | Type | Prompt (outline) | Key | Exhibit |
|---|---|---|---|---|
| 1 | Numeric, abs | Holding each platform's conversion at last week's level, how many bps of the blended drop come from the change in platform mix? | `{{decomp.mix_bps}}` | cut 1 |
| 2 | Choice | Which statement about the rest of the drop does the data support? (distractors: blames Android as a whole, reads lower new-buyer conversion as low intent, calls it sitewide noise) | `android-pay` | cuts 2, 4 |
| 3 | Numeric, rel | How many orders did the payment failure cost this week? | `{{effect.regression.orders_lost}}` | cuts 3, 5 |
| 4 | Ranking | Rank four actions by orders gained next week (hotfix; pause the campaign; sitewide coupon; route high-value Android orders to web checkout) | model world-diffs | none |

## 5. The seeded model and the case folder

**As built (chunk 2):** the format below is live. Shared code is in `src/lib/case-kit/` (rng,
formats, decomposition, information, scoring, text, validate, build); `tools/build-cases.ts` builds
and checks every case and writes `generated/cases/` (gitignored). Differences from the proposal:
`model.ts` default-exports `{ build(seed) }`, which returns `{ cuts, facts, signals, methods,
checks, cells, report }` (types in `case-kit/types.ts`); `methods[questionId]` holds each numeric
question's working *from displayed figures* and its named wrong methods as functions; evidence in
`case.yaml` is `hypothesis: [strength, signal, …]`; KPIs name `before`, `after` and `change` facts;
facts can be text (`release.day`). Extra check seeds are `seed + 1000/2000/3000`.

```
cases/0001-checkout-conversion-drop/
  case.yaml    header, company, kpis, definitions, hypotheses, cuts, questions, synthesis
  model.ts     the generative model: parameters, effects, exports
  brief.md     the brief, with {{placeholders}}
  answer.md    the model answer: ## In 30 seconds · ## The working · ## What a strong answer avoids
```

### What `model.ts` must expose

| Export | What | Why |
|---|---|---|
| `dimensions` | the segmenting dimensions and their levels (platform, buyer type, order-value tier, app build, period) | every cut is a roll-up of the same cells |
| `cells(seed, opts)` | one **cell table** at the full cross of the dimensions: counts at each funnel step, money | cuts can't contradict each other: each is a GROUP BY of this table |
| `effects` | named, switchable injected effects (`campaign-mix`, `webview-regression`), each with its parameters | attribution = the difference between the world with and without an effect, never a typed claim |
| `cuts` | per cut id, the roll-up that produces its rows, columns, formats and display rounding | data for the view components |
| `series` | data that isn't a roll-up of the cells (a demand index, a daily trend), with its noise level | rule-out cuts, trends |
| `facts` | every number that appears in prose, a KPI, a key or a distractor, by name | placeholders and answer keys read from here |
| `signals` | named booleans | evidence claims and the story's assertions |
| `checks` | the identities of §6 for this case | run in Vitest and in the build |
| `policy` (POL / PRC) | the outcome table per stop × toggles, the objective, the current policy | simulator and regret |
| `plans` (EXP) | test plans: baseline, smallest effect, alpha, power, split, daily units, the total and days | planning identities (§6) |
| `did` (EXP) | per reading: both groups' series, period means, the effect, whether the pre-period is parallel | difference-in-differences identities (§6) |
| `experiments` (EXP) | per experiment: arm units and planned split, the SRM test, each metric's arm counts, its `compareArms` result, optional segments / daily rows and fact links | EXP identities (§6) |
| `metrics` (MET) | the metric tree (values per period, combine rule), candidate metrics with a role, scenarios that break each `bad` one | MET identities (§6) |
| `sizing` (SIZ) | routes (top-down, bottom-up) as sums of factor products, the answer fact, sanity bounds | SIZ identities (§6) |

**As built (chunk 9):** the three type exports above are typed in `case-kit/types.ts` and checked
by `case-kit/typechecks.ts`; all statistics come from `case-kit/stats.ts` (`compareArms`,
`srmTest`), never typed. MET and SIZ cases still carry cuts in v1 (facts you can buy), because the
workspace has no no-cuts flow yet. `npm run probe:cases` builds every case on 300 seeds.

Seeded randomness gives base volumes and rates realistic, non-round values and sampling noise;
the story comes from the declared effects, not from luck. The same seed always builds the same
case. Counts are integers; rates are derived from counts at display time.

### Proposed `case.yaml` fields

`id`, `slug`, `version`, `title`, `type`, `industry`, `difficulty`, `minutes`, `skills[]`, `seed`,
`currency`, `company{name, blurb}`, `budget`, `kpis[]{id, label, fact, was, format, goodWhen}`,
`definitions[]{term, text}`, `hypotheses[]{id, text, truth, weight}`,
`cuts[]{id, title, breaksDown, view, data, caption, evidence{hyp: 0|1|2}, signals[], takeaway}`,
`questions[]{id, type, prompt, points, exhibits[], why, …type fields}`,
`synthesis{prompt, rubric[]{id, text, weight}}`, `allowNumerals[]`.

### Placeholders and the numeral lint

Every figure in `brief.md`, `answer.md` and any YAML string is `{{fact.name | format}}`. The build
fails on an unresolved placeholder **and on a bare numeral in prose** unless it is listed in
`allowNumerals` (names such as "3-D Secure", "30-second", small counting words are spelt out).
Formats are fixed (`en-US`, one currency per case), with largest-remainder rounding for shares.

### Build output and hooks

The build writes `index.json` (the list) and one JSON per case (rendered brief and answer, cut
data, keys, evidence matrix, best-in-budget information, policy table), loaded only when the case
opens. **Phase 2 hook (SQL mode):** the cell table is the future queryable table; keep its
dimension and measure names query-friendly. **Variants hook:** nothing may depend on a specific
seed; `--seed` must be able to rebuild a case and pass every check.

## 6. Identity checks (the build fails on any)

**Every case**
1. Each cut's totals equal the headline KPIs (segments sum to the total, per period).
2. Displayed shares sum to 100.0; displayed rates equal their displayed numerator ÷ denominator
   within rounding.
3. Every placeholder resolves; the numeral lint passes; every `signals[]` entry is true.
4. Every non-zero evidence strength has a signal; every hypothesis is resolvable; rule-out cuts
   are flat within the stated noise; the headline change is at least 3 × that noise.
5. Best-in-budget information is computed; budget < number of cuts; the single-cut and
   two-sets rules of §3 hold.
6. Question checks of §4 (answerable from displayed figures, wrong methods land outside
   tolerance, ranking gaps, option lengths, exactly one correct option).
7. Every figure in the model answer is a fact; rubric weights sum to 10.
8. The case rebuilds identically from its seed, and passes with three other seeds.

**By type**

| Type | Checks |
|---|---|
| RCA | mix effect + rate effect = total change exactly, with mix = Σ Δshare × old rate and rate = Σ new share × Δrate (the site's one convention); segment contributions sum to the total; funnels are monotone, step rates multiply to the overall rate, the last step equals the orders KPI, segment funnels sum to the total funnel; each effect's world-diff is reported, and the effects plus their interaction equal the total |
| EXP | arm counts sum to the enrolled total; lift, interval and p-value are computed from counts by the shared stats module (never typed) and agree with any word like "significant"; the sample-ratio test is computed; segment effects weight back to the overall effect; daily series aggregate to the totals; where interference is the story, the control arm's shift against the pre-period is computed and the corrected effect is the world-diff |
| POL | at every stop TP + FP + TN + FN = population; flagged count is monotone in the threshold; precision and recall come from the counts; net = the sum of the money components; the optimum is interior, the current policy is outside the full-credit band, and the band covers ≤ 20 % of stops; a scored toggle moves the optimum or the net by a stated minimum |
| PRC | volume is non-increasing in price; revenue = price × volume; margin = (price − unit cost) × volume − fixed; own + cannibalised = total; optimum interior, as for POL. **As built:** each outcome's `trade` gives net = (price − unit cost) × volume − fixed + other, and displaced + extra = volume (`pricingChecks`) |
| EXP designs | sample size and days recomputed from baseline, effect, alpha, power and split; the false-positive rate of repeated looks from their bounds; an interaction test recomputed from segment counts, with the number of segments looked at declared and the p corrected for it; the pre-period adjustment recomputed from sums, its variance cut = ρ²; difference-in-differences means and effect from the series, with the "parallel" claim tested (all in `design.ts`, checked by `designchecks.ts`) |
| MET | every metric-tree parent equals the stated combination of its children on the model's numbers; each "bad metric" has a computed scenario where it improves while the goal worsens |
| SIZ | the answer is the product / sum of the model's stated factors; a top-down and a bottom-up route are both computed and agree within ×1.5; the sanity bounds quoted in the answer hold |

`npm run build:cases -- --check` prints each case's computed figures, its evidence matrix, the
best-in-budget sets and, for each numeric question, where each wrong method lands.

## 7. Difficulty

| Level | Story | Cuts / budget | Questions | Minutes |
|---|---|---|---|---|
| **Easy** | one cause; rule-outs are plainly flat; one decoy | 5–6 / 3 | 3, one numeric | 8–10 |
| **Medium** | two effects to separate (a mix shift and a real change), or one cause behind a confound | 6–7 / 4 | 4, two numeric | 12–15 |
| **Hard** | effects that interact or reverse on aggregation (Simpson's paradox, interference, a real but irrelevant change as a decoy); the first obvious cut misleads on its own | 7–8 / 4 | 5 | 18–25 |

Difficulty is about the reasoning, never about harder arithmetic or longer text.

## 8. Taxonomy

Kept in `cases/_taxonomy.yaml`; the build fails on an unknown slug. A case has exactly one type
and one industry, and 1–3 skill tags.

**Case types** (v1 builds the first six; FCT waits for its own widget)

| Code | Type | Core skill | Cuts | Signature question |
|---|---|---|---|---|
| RCA | Metric diagnosis | mix vs rate, funnel isolation, rule-outs | required | numeric decomposition |
| EXP | Experiment readout & design | SRM, novelty, interference, guardrails, power | required | choice: the flaw; choice: the right unit |
| POL | Policy / threshold tuning | asymmetric costs, precision–recall, carve-outs | required | policy on the simulator |
| PRC | Pricing & promotion | elasticity, cannibalisation, incrementality | optional | policy on the simulator |
| MET | Metric design | north star, inputs, guardrails, Goodhart | optional | ranking and choice on candidate metrics |
| SIZ | Sizing & estimation | top-down vs bottom-up, sanity bounds | optional (facts you can buy) | numeric with a factor tolerance |
| FCT | Forecasting & capacity | seasonality, trend breaks | later | later |

**Industries** (slugs; order = release order): `ecommerce`, `logistics`, `lending`, `payments`,
`ride-food` (two-sided), then `saas`, `ads`, `media`, `insurance`, `retail`, `travel`, `gaming`,
`health-ops`, `telecom`. Topics per industry are in `brainstorming/industries.md`. Each industry
gets a house-style note (`cases/_industries/<slug>.md`): vocabulary, typical metric ranges, the
fictional companies in use, so its cases read as one world.

**First release (15 cases):** industries 1–5 × 3 cases each: RCA × 5 (one per industry), EXP × 3,
POL × 3, MET × 2, SIZ × 2; PRC arrives in batch 2. Difficulty 5 Easy / 7 Medium / 3 Hard.

## 9. Writing rules

1. **Original and fictional.** Invent the company and the scenario. No real company or product
   names, no "asked at", no interview-round framing, no employer data, schemas or methods.
   Lending and credit cases use textbook vocabulary only. Search an invented company name before
   shipping it; rename if a real firm in that industry has it.
2. **Never type a number.** If a sentence needs a figure, add a fact to the model.
3. **The brief states, it doesn't hint.** Say what happened and what is asked. Don't name the trap
   or the technique. Mention every event the true story needs (the campaign, the release) and
   at least one event that turns out not to matter.
4. **One metric definition, used everywhere.** Numerator, denominator, period. Deltas say
   "percentage points", "basis points" or "% relative"; never a bare "%" for a change in a rate.
5. **Cut captions are neutral.** Interpretation lives in the takeaway (Review only).
6. **Model answer.** "In 30 seconds" is written to be spoken: the finding with its number, the
   cause, the action, the thing not to do. "The working" shows the computed bridge. Then one or
   two lines on what a strong answer avoids.
7. **Plain words.** Short sentences, no consultancy jargon, British spelling as on the sibling
   sites. A term of art gets a definition the first time.
8. **Fair.** If two reasonable readings of a question give different answers, the question is
   wrong. Fix the wording or widen the tolerance on purpose (`acceptable`).
9. **The lesson is one sentence** and the case earns it (case 0001: don't fix a ratio by killing
   incremental volume; separate mix from rate first).

## 10. Quick-maths drills

A drill is a small generator, not a case: `src/lib/drills/scenarios.ts` holds seven kinds with at
least two situations each. `makeDrill(kind, seed)` is pure: the same pair always gives the same
question. A situation draws its numbers, returns `null` if they don't come out clean, and returns:

| Field | What |
|---|---|
| `setup`, `table?`, `ask` | the situation, at most one small table, and the question with its sign convention and rounding in words |
| `unit`, `answer`, `answerText`, `tolerance` | §4's numeric rules: rel 2 % / 5 % for counts and money, abs 0.2 / 0.5 for rates and points to one decimal, abs $0.05 / $0.15 for an average in cents |
| `steps` | the working, one sum per line, ending at the answer |
| `rule` | the lesson in a sentence or two, without figures |
| `wrong` | one or two named wrong methods: the value each gives and what to say when it is typed |
| `given` | every figure the question shows, exactly as displayed |

- **Numbers suit paper**: draw round inputs and reject a draw whose answer isn't exact at the
  precision asked for. The generator also rejects a zero answer, a wrong method inside half credit
  and two wrong methods too close to tell apart.
- Mix and rate follow the site's one convention (§6); the question states which side is held still.
- §9 applies: invented situations, no company names, plain words, no typed figures.
- **Checked on 300 seeds per kind** (`generate.test.ts`): the answer worked again by another route
  from the displayed figures is inside full credit; every figure shown is in `given`; each wrong
  method is outside half credit and gets its own message; every printed sum is right; the answer
  is in a sensible range; the same seed gives the same drill. A new situation needs a solver and a
  range there.
