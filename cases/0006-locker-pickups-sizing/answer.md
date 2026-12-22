## In 30 seconds

About {{answer.round}} pickups a year. The new city's {{households.new}} households get about
{{fhParcels.new}} Fernhollow parcels a year. They say they would collect {{stated.new}} from a
locker, but pilot households collected only {{follow}} of what they said, so the real share is
nearer {{locker.shareNew}}. The pilot's throughput on the {{banks.new}} planned banks gives
about {{bottomUp.round}}, within ×{{routes.ratio}} of the first route. Both lean on the same pilot, so
that shows the {{banks.new}} banks are sized to the demand, not that the pilot will repeat. It works
out at {{answer.turns}} pickups per compartment per week, inside what a bank can handle. Don't
plan on the survey as it stands: that says about {{wrong.statedRound}}.

## The working

| Households route (top-down) | New city |
|---|---|
| Households | {{households.new}} |
| × share shopping online every month | {{online.new}} |
| × parcels a year per online household | {{perHh.new}} |
| × Fernhollow's share of those parcels | {{fh.new}} |
| × stated locker share | {{stated.new}} |
| × pilot follow-through ({{actual.pilot}} actual ÷ {{stated.pilot}} stated) | {{follow}} |
| = pickups a year | {{topDown}} |

| Throughput route (bottom-up) | New city |
|---|---|
| Planned banks | {{banks.new}} |
| × compartments per bank | {{compartments}} |
| × pilot pickups per compartment per week | {{turns.pilot}} |
| × weeks a year | {{weeks}} |
| = pickups a year | {{bottomUp}} |

Factors are shown rounded; each total is worked from the unrounded figures.

Sanity bounds: the pilot's pickups per household, scaled to the new city, give
{{bound.scaledPilot}}, and the estimate sits within a factor of two of it ({{bound.pilotLo}} to
{{bound.pilotHi}}). The planned banks could handle anything from {{bound.capLo}} (two pickups per
compartment a week) to {{bound.capHi}} (seven a week, one a day).

## What a strong answer avoids

Taking stated intent at face value, or trimming the pilot for a launch offer that never propped it
up: use rose after the offer ended. Fernhollow's parcels per household grew no faster with lockers than without, so there is no growth
to add.
