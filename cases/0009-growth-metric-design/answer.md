## In 30 seconds

Margin on new loans went from {{ram.before}} to {{ram.after}} because the growth team bought volume
with loans that lose money.
Approvals were widened in bands D and E, and those loans earn less than their expected loss plus
funding: together they made {{weak.ram}} this quarter. With last quarter's approval rules, this
quarter's applications would have made {{keep.ram}}: the widening cost about {{keep.gain}}. Applicants didn't get weaker, prices weren't cut, and funding costs are flat.
Measure the team on risk-adjusted margin on each quarter's new loans, which falls when a
loss-making loan is approved. Guard it with 30+ DPD at month 3 by band, the earliest check that
the loss forecasts hold. Don't swing to minimising loss rate: that rewards turning good loans away.

## The working

Risk-adjusted margin = principal × margin per dollar lent, and margin per dollar = interest and
fees − (expected loss + funding cost).

| Part | How | Amount |
|---|---|---|
| Volume | last quarter's margin × growth in principal ({{principal.growth}}) | {{volume.only}} |
| Margin per dollar | {{marginRate.before}} → {{marginRate.after}}, on this quarter's principal | {{volume.marginEffect}} |
| Total | {{ram.before}} → {{ram.after}} | {{ram.change}} |

Interest and fees per dollar rose from {{yield.before}} to {{yield.after}}, but expected loss rose
from {{lossRate.before}} to {{lossRate.after}}. Bands D and E went from {{weak.shareLoansBefore}} to
{{weak.shareLoansAfter}} of loans funded, at {{weak.perLoanD}} and {{weak.perLoanE}} per loan. With
last quarter's approval rates, this quarter's applications would have made {{keep.ram}}.

| Metric | Role | Why |
|---|---|---|
| Risk-adjusted margin on new loans | North star | Moves with the value each approval adds |
| Applications; margin per dollar by band | Inputs | Show whether growth comes from demand or from risk |
| 30+ DPD at month 3 by band | Guardrail | First outcome, months before charge-offs |
| Marketing cost per funded loan | Guardrail | The margin doesn't count what the team spends to win a loan |
| Approval rate; loans funded | Not targets | Rise when loss-making loans are approved |
| Expected loss per dollar | Not a target | Falls when profitable loans are turned away: {{bandA.lossRate}} on band A alone, for a margin of {{bandA.ram}} |

## What a strong answer avoids

Swapping one bad target for another: a loss-rate target fixes this quarter by shrinking the book.
And blaming marketing or pricing: the band mix of applications and the price within every band are
flat.
