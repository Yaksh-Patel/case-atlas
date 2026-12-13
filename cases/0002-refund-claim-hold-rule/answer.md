## In 30 seconds

Claims rose {{claims.growth}}, and order growth explains only {{rise.fromOrders}} of the
{{claims.extra}} extra claims. Two things drive the rest. A ring of linked new accounts files
{{linked.claimShare}} of claims but {{linked.abuseShare}} of the abuse, priced just under the
{{gate.current}} gate. And new sellers' thin listings draw real complaints: {{few.genuineShare}} of
their claims are genuine. Hold claims scoring {{policy.bestThreshold}} or more and refund buyers of
two years or more at once: that nets {{policy.bestNet}} a month, against {{policy.currentNet}} for
today's rule. Don't lower the gate; at that threshold it would cost {{policy.gateCostAtBest}} a
month in inspections and honest buyers held. Take the listings up with the sellers.

## The working

Volume against rate, holding each category's claims per order at last month's level:

| Part | How | Claims |
|---|---|---|
| Order growth | Σ (orders this month − last month) × last month's claims per order | {{rise.fromOrders}} |
| More claims per order | the rest | {{rise.fromRate}} |
| Total | this month − last month | {{claims.extra}} |

A held claim pays when its chance of being abusive times {{value.caught}} beats its chance of being
genuine times {{cost.heldOther}}, plus the {{cost.check}} check: a break-even of {{breakEven.pct}}%
abusive. For a buyer of two years or more it is {{breakEven.loyalPct}}%, which almost none of their
claims reach, so the simplest rule is not to hold them at all.

| Rule | Held a month | Abusive among held | Abuse caught | Net a month |
|---|---|---|---|---|
| Today: {{policy.currentThreshold}} or more | {{policy.currentHeld}} | {{policy.currentPrecision}} | {{policy.currentRecall}} | {{policy.currentNet}} |
| Best: {{policy.bestThreshold}} or more, fast-track on | {{policy.bestHeld}} | {{policy.bestPrecision}} | {{policy.bestRecall}} | {{policy.bestNet}} |

Net is abuse stopped minus checks, honest buyers held and chargebacks, over this month's
{{policy.population}} claims under the gate. Fast-track is worth {{policy.fastTrackGain}} a month:
without it the best threshold is {{policy.noFastTrackThreshold}}, and nets that much less. One stop
below {{policy.bestThreshold}}, the extra claims are only {{policy.marginBelow}} abusive.

## What a strong answer avoids

Chasing abuse stopped. Holding everything scoring {{policy.lowestThreshold}} or more with the gate
lowered stops {{policy.lowestStopped}} abusive claims against {{policy.bestStopped}}, but nets
{{policy.lowestNet}} a month, because most of the extra holds are honest buyers. And blaming
carriers or one region: both are flat.
