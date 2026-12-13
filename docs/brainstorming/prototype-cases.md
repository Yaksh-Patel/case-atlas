# The prototype's three cases, as content (2026-12-13)

The starting prototype (see `prototype-review.md`) is not in the repo. This file keeps its case
content so chunk 2 can port case 1 and later batches can reuse the ideas. Company names are made
generic here. **Numbers are the prototype's and are known to be inconsistent** (case 1 checked:
`prototype-review.md` §1): treat them as the intended *story*, and regenerate every figure from a
seeded model.

Mechanics shared by all three: a 4-token budget over 6–7 data cuts; each cut shows a table or
bars plus a "takeaway"; cuts are tagged High signal / Medium / Rule-out; a synthesis form; a
score out of 100 = slicing (25) + diagnosis (40) + action (35); tiers ≥ 85 strong, ≥ 60 solid,
else "needs deeper slicing"; a 30-second model answer.

## Case 1: checkout conversion drop (RCA, marketplace)

**Brief:** checkout CVR (orders / checkout sessions) fell 14.20 % → 13.66 % (−3.8 % relative,
−54 bps) while sessions rose +12 % WoW; orders +7.7 %; "$3.1M weekly GMV at risk".

**Intended story:** two effects. (1) Mix shift: an Android push campaign raised Android sessions
+38 %, moving its share 34 % → ~42 %; Android converts lowest, so blended CVR falls although
desktop/iOS are flat. (2) A real regression: an Android WebView release makes 3-D Secure
challenges time out (2.1 % → 14.8 %, p95 auth latency +5.4 s), concentrated on orders > $150
where step-up is mandatory. Repeat buyers (saved tokens) unaffected; new/reactivated buyers hit.

**Cuts:** 1 platform mix (shares, CVR by platform: desktop 18.50→18.52, iOS 13.80→13.78,
Android 10.00→9.55) · 2 funnel by step (only payment-auth → confirm drops) · 3 gateway logs by
client build (the WebView regression) · 4 new vs. repeat buyers (repeat 19.3→19.2; new 8.1→5.4,
volume +44 %) · 5 order-value tier (> $150 carries ~72 % of the Android loss) · 6 seller supply /
shipping SLA (**rule-out**, flat) · 7 seasonality / competitor index (**rule-out**, flat).

**Questions:** A primary statistical driver (mix shift ✓ vs. seller stockouts / macro / desktop
regression); B genuine friction (Android 3DS timeouts on high-AOV ✓ vs. coupon / address API /
"none"); C action: hotfix 3DS + judge the campaign on incremental orders, not blended CVR ✓ (vs.
pause the campaign — Goodharting, loses incremental orders; vs. sitewide coupon).

**Lesson to keep:** don't "fix" a ratio by killing incremental volume; decompose mix vs. rate.

## Case 2: item-not-as-described refund abuse vs. buyer trust (POL, marketplace)

**Brief:** INAD refund claims +22 % QoQ in electronics and sneakers, ~$1.4M/month losses, seller
churn up; blanket denials alienate good buyers and trigger chargebacks.

**Story:** a small slice of claims (14 %, linked device/address rings, tenure < 30 days, 86 %
confirmed abuse) carries ~48 % of dollar loss; claims bunch in the $250–499 band just under a
$500 authentication-inspection threshold (4.5× rate); claims filed < 15 min after delivery scan
(91 % precision) and return parcels < 40 % of outbound weight (94 % precision) are strong signals;
false positives on loyal buyers are costly (−$620 future GMV + $20 chargeback fee vs. −$385 for a
missed fraud); auto-denials without evidence triple chargebacks; 30 % of claims are genuine
defects from low-quality listings (< 3 photos); geography is a **rule-out**.

**Simulator:** threshold slider 0.20–0.95 on a risk score (hold refunds for weight/photo check
above it), plus two toggles: fast-track refunds for high-tenure buyers; lower the inspection
gate $500 → $250. Prototype formulas ($K/month), illustrative only:
`held% = max(4, round((1−t)·80))`; `fraud_saved = min(1080, 672·min(1,(1.05−t)·1.45) + (gate?240:0))`;
`friction = max(0, 0.75−t)·950·(vip?0.35:1)`; `chargebacks = max(0, 0.68−t)·420`;
`net = saved − friction − chargebacks`. Scored "sweet spot" t ∈ [0.60, 0.78].

**Rebuild note:** derive the curves from a simulated claim population with scores and labels
(precision/recall at each threshold × the cost matrix), so the optimum is computed, not asserted.

## Case 3: promoted-listing bidding and organic cannibalization (EXP, marketplace ads)

**Brief:** a new reserve-price / bid-shading algorithm tested with a 50/50 **listing-level**
split: ad revenue +9.4 % (p < 0.001) but total category GMV flat; organic clicks −16 % on treated
listings; small-seller ROAS −19 %.

**Story:** treated listings gain +18 % sponsored clicks and lose −16 % organic; total orders
+0.3 %. SUTVA is violated: treatment and control compete in the same auctions, so treatment steals
slots and raises clearing prices for control (control −4.2 % vs. pre-period), inflating the
naive difference. Cannibalization is concentrated on exact/branded head queries (~85 %, −0.2 %
incremental GMV) while broad discovery queries show +6.2 % incremental GMV. Small sellers' ad fee
share 8.2 % → 10.2 %, relisting −1.4 pp. Buyer session CVR flat (11.41 vs. 11.39). SRM check
(50.01/49.99, p = 0.84) is the **rule-out**.

**Questions:** A why the test overstated lift (cannibalization + SUTVA ✓ vs. SRM / novelty /
seasonality); B redesign unit (category-geo clusters or switchback, measuring total GMV ✓ vs.
90/10 listing split / buyer-level with ad revenue as north star / pre-post); C rollout: gate by
query intent (skip head queries where the listing already ranks top 3), track seller ROAS ✓ (vs.
ship 100 % / remove ads).
