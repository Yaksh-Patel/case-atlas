## In 30 seconds

No. End the offer. At {{price.offer}} the add-on earned {{contribution.after}} after costs, against
{{contribution.before}} last month at {{price.list}}. The costs of {{cost.unit}} an account didn't
move, so what we keep fell from {{margin.list}} to {{margin.offer}} an account. We needed
{{breakEven.pct}}% more accounts to stand still and got {{accounts.growth|pct1}}. Revenue rose, but it is
the wrong test. Go back to {{price.list}}: that is worth {{policy.listGain}} a month. A curve
through the price test puts the best price near {{policy.bestPrice}}, but the gain over list is well
inside the test's noise.

## The working

Break-even growth is old margin ÷ new margin − one: {{margin.list}} ÷ {{margin.offer}} − one =
{{breakEven.pct}}%, or {{breakEven.accounts}} accounts. The offer reached {{accounts.after}}.

| Price | Attach rate | Accounts | Kept per account | Contribution a month |
|---|---|---|---|---|
| Offer: {{price.offer}} | {{attach.after}} | {{accounts.after}} | {{margin.offer}} | {{policy.offerNet|usd0}} |
| List: {{price.list}} | {{policy.listAttach}} | {{policy.listAccounts}} | {{margin.list}} | {{policy.listNet|usd0}} |
| Best: {{policy.bestPrice}} | {{policy.bestAttach}} | {{policy.bestAccounts}} | {{policy.bestMargin}} | {{policy.bestNet|usd0}} |

At this month's account numbers, the offer won {{split.extra}} extra accounts, worth
{{split.extraMargin}}. But {{split.anyway}} accounts would have paid list price, and each paid
{{price.cut}} less: {{split.givenUp}} given up. The held-back group stayed near its old attach rate
({{held.before}} to {{held.after}}), so the offer did cause the rise, not the help page.

One month is short, but the price test ran for a whole quarter and agrees: {{test.attachLow}} of
accounts had the add-on at {{test.priceLow}} and {{test.attachList}} at {{price.list}}. Per hundred
accounts that is {{test.earnLow}} after costs against {{test.earnList}}.

## What a strong answer avoids

Assuming the margin percentage survives a price cut. It fell from {{margin.listPct}} to
{{margin.offerPct}}. Holding it fixed gives a break-even of only {{revenueBreakEven.pct}}%, which the
offer beat. And chasing the attach rate: {{price.lowest}} would bring {{policy.lowestAccounts}}
accounts and earn just {{policy.lowestNet}}.
