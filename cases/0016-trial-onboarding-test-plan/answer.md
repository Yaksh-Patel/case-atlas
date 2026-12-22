## In 30 seconds

Yes, if far more trials get the guided set-up. Half and half is quickest. The draft needs {{draft.total}} trials because only one in ten
gets the guided set-up, so that small group takes {{draft.enrolDays}} days to fill. Half and half needs
{{even.total}} trials for the same {{plan.mdePp}}-point gain, the same error rates and the same traffic.
At {{starts.this}} self-serve trials a day that is {{even.enrolDays}} days, plus {{days.window}} for
the last trial to finish: a result on day {{even.readDays}}, with {{even.spare}} days to spare. The pilot,
though firms chose to join it, showed no sign of harm, so the cautious split buys little. No earlier change
reached {{plan.mdePp}} points either (the best was {{earlier.bestPp}}), so "no gain big enough to pay for
itself" is a likely result. That is still a decision, because the {{plan.mdePp}}-point bar comes from the
cost of running the guided set-up. Don't fix the date by hoping for a bigger
effect or by stopping early.

## The working

| Plan | Guided | Current | Both | Days to enrol | Result on day |
|---|---|---|---|---|---|
| Draft: one in ten guided | {{draft.guided}} | {{draft.current}} | {{draft.total}} | {{draft.enrolDays}} | {{draft.readDays}} |
| Even split | {{even.arm}} | {{even.arm}} | {{even.total}} | {{even.enrolDays}} | {{even.readDays}} |

Days to enrol = trials needed ÷ self-serve trials a day, rounded up. Sales-assisted trials don't
count, because a person sets those accounts up. Then add the {{days.window}}-day window.
The split needn't be exactly even: three in ten guided still gives a result on day {{three.readDays}}, inside
the {{days.left}} days left, but one in five takes until day {{five.readDays}} and misses.

The test compares two rates, and the comparison is only as steady as the shakier one. In the draft the
guided rate rests on few trials, and piling more into the current set-up can't make up for that. It
needs {{split.ratio}} times as many trials as the even split.

The other suspects don't hold. Self-serve sign-ups are steady ({{starts.change}} a day) and so is
activation ({{act.change}}). The change in trial-to-paid ({{paid.change}}) is within ordinary noise. In the pilot {{pilot.ticketGuided}} of guided trials raised a ticket, against
{{pilot.ticketCurrent}} on the current set-up. Even if the guided set-up were {{plan.mdePp}} points
worse, an even test would cost about {{even.worstCase}} activations in all.

## What a strong answer avoids

Bending the plan to fit the date. Aiming for {{plan.doublePp}} points would let the draft split finish,
but it would find a real {{plan.mdePp}}-point gain only {{coarse.power}} of the time. Keeping the draft and
reading it at the end of the quarter would find it only {{draft.powerInTime}} of the time. Either way, "no
difference" would tell the team very little.
