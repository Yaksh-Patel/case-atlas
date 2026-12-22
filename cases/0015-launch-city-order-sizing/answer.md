## In 30 seconds

About {{size.answer}} orders a week. From people: {{said.launch}} of smartphone adults say they would
order monthly, but in the pilot only {{ratio.all}} of that intent turned into real ordering, so about
{{mature.share}} will order, {{freq.all}} times a month. That gives {{size.topDown}}. From
restaurants: only {{pilot.joinRate}} of the pilot's restaurants joined, mostly quick service, and
each did about {{pilot.opw}} orders a week. That gives {{size.bottomUp}}. The two agree within
×{{size.ratio}}. Both lean on the one pilot, so their agreement checks the launch-city inputs, not
the pilot itself. Don't halve it: the pilot levelled off inside its first year. And the growth lead's
{{size.faceValue}} is the survey taken at face value.

## The working

| Route | How | Orders a week |
|---|---|---|
| Top-down | {{adults.launch}} adults × {{phone.launch}} × {{said.launch}} × {{ratio.all}} × {{freq.all}} a month × twelve ÷ fifty-two | {{size.topDown}} |
| Bottom-up | Σ by type: launch restaurants × pilot share on Hustlebee × pilot orders a week per partner, scaled by adults per restaurant against the pilot ({{density.rel}}) | {{size.bottomUp}} |
| Estimate | geometric mean of the two | {{size.answer}} |

Sanity bounds. If {{bound.shareLo}} to {{bound.shareHi}} of adults ordered monthly at the pilot's
frequency, the city would do {{bound.industryLo}} to {{bound.industryHi}} a week. At the pilot's
orders per adult it would do {{pilot.perAdultScaled}}; the estimate sits inside a band from
{{bound.pilotLo}} to {{bound.pilotHi}} around that. The pilot reached {{ramp.month9}} of its year-one
level by month nine, and the two cities' incomes and eating-out spend match, so no ramp haircut and
no richer-city premium.

## What a strong answer avoids

Taking survey intent at face value (×{{slip.faceValue}} too high) or counting every restaurant as a
partner (×{{slip.allRestaurants}} too high). And halving the figure for a slow ramp the pilot never
had.
