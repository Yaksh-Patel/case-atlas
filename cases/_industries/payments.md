# Payments

**Company:** Corvelle, a payment processor for online merchants: card payments through a hosted
checkout and an API, routed to card networks and issuing banks. Searched 2026-12-13 (no such
company; nearest names, Corepay and Corvia, are different).

**Cases:** 0010 authorisation rate drop (RCA), 0011 fraud-block threshold (POL), 0012 checkout
test with a sample-ratio mismatch (EXP).

## Vocabulary
- *Merchant*, *customer* or *cardholder*, *issuer* (the cardholder's bank), *acquirer*, *network*.
- *Authorisation rate*: approved authorisations ÷ authorisation attempts. State whether retries
  count as new attempts (default: they do not; count the first attempt only).
- *Decline code* (generic: insufficient funds, do not honour, suspected fraud, technical),
  *soft decline*, *retry*, *routing* (which acquiring connection a payment takes).
- *Cross-border* (card issued in another country from the merchant's), *domestic*.
- *3-D Secure* (an issuer check before approval; *frictionless* or *challenge*), *step-up*
  (asking for 3-D Secure on a risky payment instead of blocking it).
- *Chargeback* (a disputed payment reversed), *fraud chargeback*, *chargeback fee*, *fraud rate
  in basis points of volume*, *false decline* (a genuine payment blocked).
- Issuers are named generically: "Issuer A", "a large domestic issuer". Never a real bank.

## Typical ranges
- Authorisation rate 85–93 % domestic, 70–82 % cross-border.
- Fraud chargebacks 5–40 bps of volume; chargeback fee $15–$25 plus the amount.
- 3-D Secure challenge abandonment 5–20 %; frictionless share 60–85 %.
- Average payment $40–$120.

## Recurring people
Head of Payments, the risk team, merchant success, an engineering on-call.

## Avoid
Real processors, networks, banks, wallets and card brands (say "card", "the network").
