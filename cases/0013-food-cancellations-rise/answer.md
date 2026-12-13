## In 30 seconds

Cancellations rose {{cr.changeBps}}, and {{decomp.hitBps}} of that is lunch in East and South, the
two zones where the new pay plan cut the lunchtime boost of {{pay.boostCut}} a delivery. Couriers
there accepted {{hit.accAfter}} of lunch offers against {{hit.accBefore}} last week, so more orders
timed out with no courier found: {{hit.ncAfter}} of lunch orders there, up from {{hit.ncBefore}}.
That cost about {{pay.ordersLost}} completed orders this week. Put the boost back in those two
zones and watch lunch acceptance recover. Kitchens, weather and the new restaurants are flat, so
there is nothing to fix there.

## The working

The city's cancellation rate went from {{cr.before}} to {{cr.after}}. Split by zone and time of day,
using the site's convention (each row's share this week times the change in its rate):

| Part | How | Basis points |
|---|---|---|
| Lunch, East and South | Σ share this week × change in rate, two rows | {{decomp.hitBps}} |
| Every other row | the same sum over the other six rows | {{decomp.restBps}} |
| Total | the two together, plus a mix part near zero | {{cr.changeBps}} |

By reason, the whole rise is "no courier found" ({{nc.before}} of orders to {{nc.after}}); customer
and restaurant cancellations held. The mechanism is in the courier offers: acceptance fell only at
lunch, only in East and South, the week the boost was cut. Run the same week without the cut and
about {{pay.ordersLost}} more orders complete.

## What a strong answer avoids

Blaming kitchens because restaurants complained: prep times ({{prep.before}} and {{prep.after}}
minutes) didn't move. And answering with a citywide boost, which pays couriers in zones that never
lost them.
