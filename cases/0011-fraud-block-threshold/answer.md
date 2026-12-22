## In 30 seconds

Fraud rose {{fraud.growth}} on payments up only {{payments.growth}}. It is stolen cards at
digital-goods merchants: their fraud rate went from {{digital.rateBefore}} to {{digital.rateAfter}},
on cards new to Corvelle, and the score still gives {{high.shareAfter}} of fraud a score of
{{score.highFrom}} or more. So the threshold is the lever. Block payments scoring
{{policy.bestThreshold}} or more and step up to 3-D Secure from {{policy.bestBandLow}}: that costs
{{policy.bestCost}} a month in fraud and lost customers, against {{policy.currentCost}} for today's
rule. Don't block far lower: most of the extra payments stopped would be genuine.

## The working

Blocking a payment pays when its chance of fraud times {{cost.fraud}} (amount plus fee) beats its
chance of being genuine times {{cost.genuine}} (margin plus future custom): a break-even of
{{cost.genuine}} ÷ ({{cost.fraud}} + {{cost.genuine}}) = {{breakEven.pct}}% fraud.

| Rule | Fraud let through | Genuine customers lost | Total cost a month |
|---|---|---|---|
| Today: block at {{policy.currentThreshold}} | {{policy.currentPassed}} | {{policy.currentGenuine}} | {{policy.currentCost}} |
| Block at {{policy.noStepupThreshold}}, no step-up | | | {{policy.noStepupCost}} |
| Best: block at {{policy.bestThreshold}}, step up from {{policy.bestBandLow}} | {{policy.bestPassed}} | {{policy.bestGenuine}} | {{policy.bestCost}} |

Without step-up the best threshold is {{policy.noStepupThreshold}}: one stop lower, the extra payments
are fraud only {{policy.marginBelow}} of the time, under the break-even; one stop higher, the payments
let through are fraud {{policy.marginAbove}} of the time. Step-up is worth {{policy.stepupGain}} a
month: a challenge stops most fraud in the grey zone and loses only a few genuine customers, so
outright blocking moves up to where fraud is the likelier outcome. The best rule stops
{{policy.bestRecall}} of fraud, against {{policy.currentRecall}} today.

Today's threshold was too high before the rise as well: the same sums on last month's payments put
the best threshold without step-up at {{policy.lastMonthThreshold}}, against
{{policy.noStepupThreshold}} this month. The rise makes the gap dearer; it did not create it. A
separate, lower threshold for digital goods ({{policy.splitDigital}}, with {{policy.splitOther}} for
the rest) would cost {{policy.splitCost}} without step-up against {{policy.noStepupCost}} for one
threshold: a little better, at the price of a second rule to keep.

## What a strong answer avoids

Chasing fraud stopped. Blocking everything scoring {{policy.lowestThreshold}} or more turns away
{{policy.lowestGenuine}} genuine payments and costs {{policy.lowestCost}} a month. And blaming the
score or friendly fraud: the score still ranks fraud well, and disputes about real purchases are flat.
