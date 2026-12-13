# Industries × case types (draft, 2026-12-13)

Two axes. A case is one cell: an industry's data and vocabulary applied to one case type.
v1 should cover every **case type** at least twice and the first five industries; the rest follow.

## Case types (the skill being practised)

| Code | Type | Core skill | Interaction |
|---|---|---|---|
| RCA | Metric diagnosis | mix shift vs. real rate change, funnel step isolation, rule-outs | query budget + numeric decomposition |
| EXP | Experiment readout & design | SRM, novelty, interference/SUTVA, guardrails, power | read a result, spot the flaw, pick a unit |
| POL | Policy / threshold tuning | asymmetric costs, precision–recall, segment carve-outs | live simulator with a cost model |
| MET | Metric design | north star, input metrics, guardrails, Goodhart | build a metric tree, critique bad metrics |
| SIZ | Sizing & estimation | top-down vs. bottom-up, sanity bounds | numeric answer with tolerance |
| FCT | Forecasting & capacity | seasonality, trend breaks, planning under uncertainty | pick a forecast, set capacity, see cost |
| PRC | Pricing & promotion | elasticity, cannibalization, incrementality | simulator (price → volume → margin) |

## Industries (fictional companies, generic vocabulary)

1. **E-commerce / marketplace**: checkout conversion, returns abuse, promoted listings, seller quality.
2. **Logistics & delivery**: on-time rate drops, courier utilisation, route density, failed deliveries, SLA vs. cost.
3. **Lending & credit risk**: approval-rate vs. default trade-off, vintage curves, roll rates, policy cut-offs, reject inference. *(Yaksh's domain: keep it generic; no employer data or methods.)*
4. **Payments & fraud**: auth rates by issuer, 3DS friction, chargebacks, rules vs. model thresholds.
5. **Ride-hailing & food delivery** (two-sided): surge, ETA accuracy, supply–demand balance, switchback tests.
6. **SaaS / subscriptions**: churn, activation, trial conversion, pricing tiers, NRR.
7. **Ads & marketing**: attribution, incrementality/geo tests, CAC/LTV, budget allocation.
8. **Media & streaming**: engagement metrics, recommendations, content ROI, cold start.
9. **Insurance**: claims frequency/severity, loss ratio, fraud triage, pricing segments.
10. **Retail & grocery (offline)**: inventory, markdowns, store-level A/B, basket analysis.
11. **Travel & hospitality**: overbooking, dynamic pricing, cancellations.
12. **Gaming**: retention cohorts, monetisation, live-ops events.
13. **Healthcare operations**: no-shows, capacity, triage (no clinical claims).
14. **Telecom / utilities**: churn, network incidents, plan migration.

## First release target (proposal)

~15 cases: industries 1–5 × three case types each, chosen so RCA, EXP, POL, MET and SIZ each
appear at least twice. Content batches then add an industry at a time.
