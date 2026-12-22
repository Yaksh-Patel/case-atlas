## In 30 seconds

The readout says treated listings earn {{naive.adrevLift|pct1}} more ad revenue, but treatment and
control bid in the same auctions. Treatment took slots from control, whose sponsored clicks fell
{{control.clicksDrop}} while its cost per click rose. Counting both arms as one market, total ad
revenue rose only {{market.adrevChange|pct1}} with half the listings treated; in the model, treating every
listing adds {{world.adrevLift|pct1}}. GMV barely moved because on head queries
{{cannibal.headPer100}} of every hundred extra sponsored clicks replace an organic click the
listing had for free. Broad queries add real sales. Run it on broad queries only, re-test with
category-and-region clusters judged on total GMV, and watch small sellers' ad costs. Don't ship it
everywhere on this readout.

## The working

Three ways to read the same test:

| Estimate | How | Ad revenue | GMV |
|---|---|---|---|
| Readout | treatment against control, per listing, test period | {{naive.adrevLift}} | {{naive.gmvLift}} |
| One market, half treated | both arms together, test period against pre-period | {{market.adrevChange}} | {{gmv.change}} |
| Corrected (world-diff) | the model with every listing treated against none | {{world.adrevLift}} | {{world.gmvLift}} |

The readout overstates the real ad revenue effect by a factor of {{naive.overstate}}. Untreated
control listings lost sponsored clicks ({{control.clicksChange}}) and paid more per click
({{control.cpcChange}}); their lost clicks equal {{control.lossShare}} of treatment's gain.

Where the corrected gain comes from: {{world.adrevHeadShare}} of the extra ad revenue at full
rollout is from head queries, where sellers simply pay more for the same clicks and GMV does not
move. All of the {{world.gmvGain}} of extra GMV a fortnight comes from broad queries, where only
{{cannibal.broadPer100}} organic clicks are lost per hundred extra sponsored ones. At full
rollout small sellers' ad spend would rise from {{world.smallShareNone}} to
{{world.smallShareAll}} of their GMV, against {{world.largeShareNone}} to {{world.largeShareAll}}
for large sellers.

The rule-outs hold: the split is clean (a split this uneven turns up {{srm.p}} of the time by
chance), the daily gap does not fade, buyers searched and bought at the same rates, and demand was
flat through the banner.

## What a strong answer avoids

Trusting a clean split: a sample ratio that passes says nothing about interference. And treating ad
revenue as the goal: on head queries it rises because sellers pay for clicks they used to get free.
