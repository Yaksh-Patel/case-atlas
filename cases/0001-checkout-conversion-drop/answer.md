## In 30 seconds

Conversion fell {{decomp.totalBps}}, but most of that isn't a problem. {{decomp.mixShare}} of
it ({{decomp.mixBps}}) is mix: the Android campaign grew Android's share of checkout from
{{android.shareBefore}} to {{android.shareAfter}}, and Android converts lowest. Those
are extra orders, not lost ones (taking the campaign's orders as extra, not pulled forward from
next week). The real problem is the rest, {{decomp.rateBps}}: on the new
Android build, 3-D Secure challenges time out {{gateway.rateNew}} of the time against
{{gateway.rateOld}} on the old build. That cost about {{regression.ordersLost}} orders and
{{regression.gmvLost}} of GMV this week; {{regression.highTierShare}} of those orders were baskets
over {{tier.high}}. Ship a hotfix now. Don't pause the campaign: it would lift the rate but lose {{campaign.incrementalOrders}} orders
a week.

## The working

Blended conversion: {{cvr.before}} → {{cvr.after}}, a change of {{decomp.totalBps}}.

| Part | How | Basis points |
|---|---|---|
| Mix | Σ (share this week − share last week) × last week's rate | {{decomp.mixBps}} |
| Rate | Σ share this week × (rate this week − rate last week) | {{decomp.rateBps}} |
| Total | mix + rate | {{decomp.totalBps}} |

Android alone contributes {{decomp.androidRateBps}} to the rate part; desktop and iOS moved
within noise. Android conversion went from
{{android.cvrBefore}} to {{android.cvrAfter}}, and its funnel only drops at payment authorisation.
The gateway logs put the cause on the new build: {{gateway.challengedNew}} challenges at
{{gateway.rateNew}} timing out, against {{gateway.rateOld}} on the old build, about
{{gateway.excessTimeouts}} extra failures. Some of those would have been declined anyway, so the
orders lost (the model with the bug against without it) are {{regression.ordersLost}}.

## What a strong answer avoids

Reading the whole drop as a checkout problem, or "fixing" the ratio by switching off the campaign
that brought in {{campaign.incrementalOrders}} incremental orders. Supply and seasonality are worth
one look each, and both are flat.
