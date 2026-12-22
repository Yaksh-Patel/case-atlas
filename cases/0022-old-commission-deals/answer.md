## In 30 seconds

Move the old deals to {{policy.bestRate}}, not the full standard rate, and leave chains alone where we
are weak. Those chains lost {{chainWeak.midLost}} of their orders even at {{rate.mid}}: most of their
delivery trade is on other apps, so they can walk away. The other types lost far less at that rate, but
their losses speed up near {{rate.standard}}. This plan is worth {{policy.bestGain}} a month. Finance
expects {{finance.gain}} from moving everyone to the standard rate; the real figure is
{{policy.allGain}}, because the trial region had few of these chains and the other regions have many.

## The working

A hundred orders earn {{left.old100}} after costs at the old rate, {{left.mid100}} at the in-between one
and {{left.std100}} at the standard one. So, before counting orders that move to others, a rise from the old rate pays until a restaurant loses
{{breakOldMid.pct}}% of its orders at {{rate.mid}}, or {{breakOldStd.pct}}% at {{rate.standard}}.

| Type | Lost at {{rate.mid}} | Lost at {{rate.standard}} | Monthly change at {{policy.bestRate}} | Monthly change at {{rate.standard}} |
|---|---|---|---|---|
| Independents, strong areas | {{indStrong.midLost}} | {{indStrong.stdLost}} | {{indStrong.gain}} | {{indStrong.gainStd}} |
| Independents, weak areas | {{indWeak.midLost}} | {{indWeak.stdLost}} | {{indWeak.gain}} | {{indWeak.gainStd}} |
| Chains, strong areas | {{chainStrong.midLost}} | {{chainStrong.stdLost}} | {{chainStrong.gain}} | {{chainStrong.gainStd}} |
| Chains, weak areas | {{chainWeak.midLost}} | {{chainWeak.stdLost}} | {{chainWeak.gain}} | {{chainWeak.gainStd}} |

The changes count lost orders that move to a standard-rate restaurant on Hustlebee ({{avg.moved}} of
them overall). The plan is the first three rows at {{policy.bestRate}}. Going on to the standard rate
with the same exception is worth {{policy.stdGain}}: the step from {{rate.mid}} breaks even at a loss of
{{breakLast.pct}}% of orders, and those three types would lose {{others.lastLoss}}.

Finance's sum went wrong on the mix: chains in weak areas were {{weakChain.trialShare}} of trial orders
but are {{weakChain.bookShare}} of old-deal orders in the other regions.

The finding on those chains rests on only {{weakChain.arm}} restaurants at each rate, but it is not
close. Their losses were {{weakChain.marginMid}} percentage points past break-even at {{rate.mid}} and
{{weakChain.marginStd}} at {{rate.standard}}. In the standard-rate half, about {{weakChain.flips}} of the
{{weakChain.arm}} would have had to lose nothing at all for the move to pay.

In the trial region, total orders fell {{region.fall}} while standard-rate restaurants grew
{{std.growth}} and went from {{std.shareBefore}} to {{std.shareAfter}} of orders. Their growth is mostly
orders that moved from old-deal restaurants, not new trade.

## What a strong answer avoids

Using one average response for every restaurant, or treating the standard rate as the only choice.
Sparing independents because they are small: at the same rate, leaving them alone too cuts the plan to
{{policy.keepIndGain}}. And reading a rising share as success when the total is shrinking.
