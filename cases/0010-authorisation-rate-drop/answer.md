## In 30 seconds

The blended rate moved {{decomp.totalBps}}, but most of that isn't a fault. About {{decomp.mixShare}} of it
({{decomp.mixBps}}) is mix: the outdoor-gear merchant's new sales abroad took cross-border cards from
{{cross.shareBefore}} to {{cross.shareAfter}} of attempts, and cross-border cards have always
authorised lower. Those are extra approvals, not lost ones. The real problem is the rest,
{{decomp.rateBps}}: since {{routing.day}}, Issuer C declines its cards on the South connection as
do not honour. They approve at {{route.southC}} there against {{route.northC}} on North. That cost
about {{route.excessDeclines}} approvals and {{routing.valueLost}} of payments this week. South's
lower cost per payment doesn't make up for that: a declined payment earns Corvelle no fee and costs
its merchant the sale. Send Issuer C back through North now. Don't slow the merchant's sales abroad.

## The working

Blended rate: {{auth.before}} → {{auth.after}}, a change of {{decomp.totalBps}}.

| Part | How | Basis points |
|---|---|---|
| Mix | Σ (share this week − share last week) × last week's rate | {{decomp.mixBps}} |
| Rate | Σ share this week × (rate this week − rate last week) | {{decomp.rateBps}} |
| Total | mix + rate | {{decomp.totalBps}} |

Cross-border cards held their rate ({{cross.rateBefore}} → {{cross.rateAfter}}); domestic cards
fell from {{domestic.rateBefore}} to {{domestic.rateAfter}}, all of it at Issuer C
({{issuerC.rateBefore}} → {{issuerC.rateAfter}}). By connection, Issuer C's
{{route.southCAttempts}} attempts on South approved at {{route.southC}}, against {{route.northC}}
for its cards still on North, so about {{route.excessDeclines}} approvals were lost. Do-not-honour declines on domestic cards
rose from {{dnh.domBefore}} to {{dnh.domAfter}}; suspected-fraud and technical declines, and the
gateway's health, did not move.

## What a strong answer avoids

Reading the whole fall as a fault, or "fixing" the ratio by slowing sales that added
{{outdoor.incrementalApprovals}} approvals. Chasing the card-testing alert or the maintenance notice:
both are flat in the data.
