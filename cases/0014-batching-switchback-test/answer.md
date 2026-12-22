## In 30 seconds

Batching works, but the readout overstates it and hides a cost. The {{dph.lift}} gain is inflated
by carry-over: control blocks that follow a batching block start with couriers out of position, and
run {{carry.dip}} slower in their first twenty minutes. Leave those minutes out of every block and
the gain is {{wash.lift}}, still clear (p {{wash.pText}}). The late rate looked flat at
{{late.diffPp}}, but at the lunch and dinner rushes it rose {{lateRush.diffPp}}, past the guardrail
of {{guard.pp}}, while off-peak it fell. Ship batching off-peak now. At the rushes, fix lateness
first, and test the fix with the washout built in.

## The working

| Read | Control | Batching | Lift |
|---|---|---|---|
| Readout, whole blocks | {{dph.control}} | {{dph.batching}} | {{dph.lift}} |
| Washout, last forty minutes | {{wash.control}} | {{wash.batching}} | {{wash.lift}} |

Deliveries per hundred active courier-hours, averaged over blocks. Carry-over added {{bias.pp}} to
the readout. The true effect (batching all the time against never, no switching) is
{{true.lift}}, which the washout recovers. Against the week before the test, control ran
{{control.vsPre}}; with the washout, {{control.washVsPre}}, in line with it. The damage was
in control, not a boost in batching.

Lateness: over both rushes the late rate went from {{lateRush.control}} to {{lateRush.batching}}
({{lateRush.diffPp}}); off-peak it moved {{lateOff.diffPp}}. All hours together: {{late.control}}
to {{late.batching}}. Lateness is read on whole blocks: hour for hour, control blocks that follow a
batching block were late on {{lateCarry.after}} of deliveries against {{lateCarry.clean}} for other
control blocks: no sign that the carry-over reached the late rate. The schedule was balanced, week two matched week one, and both arms completed
the same share of orders.

## What a strong answer avoids

Trusting a tiny p-value from a design with a bias in it: more data makes a biased number more
precise, not more right. And signing off a guardrail on an average that mixes a rush-hour rise with
an off-peak fall.
