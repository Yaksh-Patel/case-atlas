## In 30 seconds

Approving pays while fewer than {{breakEven.pct}}% of a group go bad: {{money.margin}} of margin
against {{money.loss}} of loss. Today's lowest approved band goes bad {{band.lowRate}} of the time,
so the cut-off is too low. Raise it to {{policy.bestCutoff}}, and send thin files to manual review:
their score understates them, and review is worth {{policy.reviewGain}} a month. Together that nets
{{policy.bestNet}} a month against {{policy.currentNet}} today. Don't make counter-offers: a smaller
loan earns far less margin and shows no sign of being safer, and would cost {{policy.counterCost}} a month.
Fraud and score drift are both flat.

## The working

A group of applicants pays when its bad rate is below margin ÷ (margin + loss) =
{{money.margin}} ÷ ({{money.margin}} + {{money.loss}}) = {{breakEven.pct}}%. A hundred loans in the
band starting at {{policy.currentCutoff}} net {{band.lowValue}}.

| Rule | Approved a month | Bad rate of approved | Net a month |
|---|---|---|---|
| Today: {{policy.currentCutoff}} or more, no review | {{policy.currentApproved}} | {{policy.currentBadRate}} | {{policy.currentNet}} |
| Best: {{policy.bestCutoff}} or more, thin files reviewed | {{policy.bestApproved}} | {{policy.bestBadRate}} | {{policy.bestNet}} |

At the best cut-off, thick-file applicants just under it go bad {{policy.marginBelow}} of the time
and those just above it {{policy.marginAbove}}: the line sits where the bad rate crosses
break-even. Review handles {{policy.bestReviews}} thin-file applications a month. Without it, the
best cut-off is {{policy.noReviewCutoff}} and nets {{policy.reviewGain}} less. Review alone at
today's cut-off nets {{policy.reviewAtCurrent}}.

A counter-offer's break-even is only {{breakEven.smallPct}}% ({{money.marginSmall}} ÷
({{money.marginSmall}} + {{money.lossSmall}})), and applicants under the cut-off go bad more often
than the full-size break-even. A smaller loan would have to roughly halve their bad rate to pay,
and among funded loans small ones go bad as often as large ones. Every counter-offer loses money.

## What a strong answer avoids

Chasing approval rate. Approving everyone from {{policy.lowestCutoff}} with counter-offers nets
{{policy.lowestNet}} a month. And reading the losses as drift or fraud: both are flat.
