# Case Atlas

Free practice for business and analytics cases. Read a brief, choose which data to open with a
limited budget, commit to an answer, then see how the numbers work out. No sign-up; your progress
stays in your browser.

**Live at [yaksh-patel.github.io/case-atlas](https://yaksh-patel.github.io/case-atlas/)**, on phones
and desktops. Third in a series with [ML Atlas](https://yaksh-patel.github.io/ml-guide/) (learn) and
[SQL Atlas](https://yaksh-patel.github.io/sql-atlas/) (practise).

## How a case works

1. **Brief.** A fictional company, its headline numbers and a question from the business.
2. **Investigate.** Each case offers more data cuts than you can afford. Every cut costs a token, so
   you pick the ones that tell the explanations apart.
3. **Answer.** Type a number, choose, rank, or set a rule on a simulator and see what it earns.
4. **Review.** Your score, a model answer, what each cut could have told you, and a rubric for
   grading your own written recommendation.

There are six kinds of case, across industries from lending to food delivery:

| Type | The question |
|---|---|
| Metric diagnosis | Why did this number move, and how much of it is real? |
| Experiment readout and design | Can you trust this test, or plan a better one? |
| Policy and threshold tuning | Where should the cut-off sit, given what each mistake costs? |
| Pricing and promotion | Did the discount pay for itself? |
| Metric design | Which number should the team be judged on? |
| Sizing and estimation | How big is it, from two directions? |

**[Quick-maths drills](https://yaksh-patel.github.io/case-atlas/drills/)** are one-question
exercises (break-even volume, mix against rate, expected value and others) with new numbers every
time and a worked solution.

## Why the numbers can be trusted

Every figure in a case is computed, never typed. A case is a small seeded model of a business; its
headline numbers, data cuts, answer key and model answer all come from the same generated data.
The build fails if:

- segments don't add up to totals, or a mix and rate split doesn't sum to the change;
- a figure is typed into the text instead of taken from the model;
- the evidence stops supporting the answer on any of four seeds. Before a case ships it is also run
  on 300 seeds.

Companies and data are fictional.

## Run it locally

Needs Node 22 or newer. The end-to-end tests use your installed Google Chrome, plus WebKit
(`npx playwright install webkit`).

```
npm ci
npm run dev
```

| Command | What |
|---|---|
| `npm run build:cases -- --check` | Validate every case and print its figures |
| `npm run probe:cases -- --case 0004` | Run one case on 300 seeds |
| `npm test` | Unit tests |
| `npm run check` | Type check |
| `BASE_PATH=/case-atlas npm run build` | The site as GitHub Pages serves it, in `build/` |
| `npm run test:e2e` | Playwright on that build, in seven screen sizes |

## Found a mistake, or want to add a case?

[Open an issue](https://github.com/Yaksh-Patel/case-atlas/issues). Each case is a folder:

```
cases/0001-checkout-conversion-drop/
  case.yaml     title, type, hypotheses, data cuts, questions, rubric
  model.ts      the seeded model every number comes from
  brief.md      what you read first
  answer.md     the model answer
```

[`docs/CONTENT.md`](docs/CONTENT.md) explains how to write one and what the build checks. Cases must
be original, with fictional companies. [`docs/PRODUCT.md`](docs/PRODUCT.md) and
[`docs/DESIGN.md`](docs/DESIGN.md) cover the pages and the design.

## Licence

- **Code**: [MIT](LICENSE).
- **Case content** (everything in `cases/`): [CC BY 4.0](LICENSE-CONTENT). Reuse it freely, with
  credit.
