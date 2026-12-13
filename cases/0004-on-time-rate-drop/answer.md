## In 30 seconds

The on-time rate moved {{decomp.totalBps}}, but part of that isn't a problem. About
{{decomp.mixShare}} of it ({{decomp.mixBps}}) is mix: the new client sends {{client.ruralShare}} of
its parcels to rural addresses, so rural's share of parcels rose from {{rural.shareBefore}} to
{{rural.shareAfter}}, and rural has always been the least on time. Within each zone the client's
parcels are as on time as anyone's. The real problem is the rest, {{decomp.rateBps}}: since the new
sort plan went live, the Eastern depot loads {{sort.missAfter}} of parcels onto the wrong route,
against {{sort.missBefore}} before. That cost about {{sort.lateLost}} on-time deliveries this week.
Roll the sort plan back now. Don't hand off the rural parcels: it would lift the rate but lose
{{drop.onTimeLost}} on-time deliveries.

## The working

Network on-time rate: {{ontime.before}} → {{ontime.after}}, a change of {{decomp.totalBps}}.

| Part | How | Basis points |
|---|---|---|
| Mix | Σ (share this week − share last week) × last week's rate, by zone | {{decomp.mixBps}} |
| Rate | Σ share this week × (rate this week − rate last week) | {{decomp.rateBps}} |
| Total | mix + rate | {{decomp.totalBps}} |

Every zone fell by a similar amount, and the depot table says why: Eastern moved {{east.changeBps}},
while the worst of the others moved {{others.worstChangeBps}}, about the mix effect. Eastern's sort
scans show {{sort.excess}} extra missorts over last week's rate. Some were re-sorted in time, so
the on-time deliveries lost (the model with the sort problem against without it) are
{{sort.lateLost}}. Switched off one at a time, the client costs {{client.effectBps}} and the sort
problem {{sort.effectBps}}.

## What a strong answer avoids

Blaming the storm or the new client. Minutes per stop never moved, even on {{storm.day}}, and the
client's parcels are on time zone for zone. And "fixing" the rate by giving away the rural volume.
