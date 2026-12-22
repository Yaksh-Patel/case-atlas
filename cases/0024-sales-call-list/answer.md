## In 30 seconds

The new reps have too few leads to call. Only {{called.after}} leads scored {{policy.currentCut}} or
more, and the team has time for {{capacity.after}}, so {{idle.share}} of its time is idle. The score
also ignores contract value: a large firm scoring under {{policy.currentCut}} can be worth more a call
than a small firm above it. So weight the score by contract value and set the cut at
{{policy.bestCut}}, where the list just about fills the team. That nets {{policy.bestNet}} a month
against {{policy.currentNet}} today. Dropping the cut to {{policy.proposedCut}}
beats leaving reps idle, but the team can't call that many, so most of the best leads would be missed.

## The working

A call earns the chance of buying × contract value × {{money.margin}} margin. A large firm scoring
from {{policy.proposedCut}} up to today's cut buys {{rate.largeLow}} of the time and earns
{{earn.largeLow}} a call. A small firm above the cut buys {{rate.smallHigh}} of the time but earns
only {{earn.smallHigh}}.

| Rule | On the list | Called | Contracts | Net a month |
|---|---|---|---|---|
| Today: {{policy.currentCut}}, score alone | {{called.after}} | {{called.after}} | {{won.after}} | {{policy.currentNet}} |
| Proposal: {{policy.proposedCut}}, score alone | {{policy.proposedList}} | {{policy.proposedCalled}} | {{policy.proposedWon}} | {{policy.proposedNet}} |
| {{policy.chanceCut}}, score alone | {{policy.chanceList}} | {{policy.chanceCalled}} | {{policy.chanceWon}} | {{policy.chanceNet}} |
| Best: {{policy.bestCut}}, weighted by value | {{policy.bestList}} | {{policy.bestCalled}} | {{policy.bestWon}} | {{policy.bestNet}} |

The team costs {{cost.team}} a month whatever it does, so the best list is the one that fills its time
with the leads worth most. Above that cut, reps wait. Below it, weaker leads take calls from stronger
ones: at {{policy.proposedCut}}, a lead has only a {{reach.pct}}% chance of a call, however good it is.
Weighting by value is worth {{policy.weightGain}} a month on top of the best cut on the score alone.
The best cut depends on leads and team size, so reset it when either changes. If
large firms take more calls to close, weight by value per hour of rep time instead.

Even the weakest group in the firm-size table, small firms scoring from {{policy.proposedCut}} up to
today's cut, earns {{earn.smallLow}} a call, more than the {{cost.call}} a call costs. So once the list
is right, the next question is a bigger team.

## What a strong answer avoids

Treating the middle of the scale as a natural cut. The score still ranks buyers and the new reps close
about as well as the others, so neither needs fixing. And counting contracts instead of money: the
weighted list drops the small firms and wins fewer contracts than the best cut on the score alone, but
they are worth far more.
