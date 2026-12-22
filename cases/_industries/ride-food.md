# Ride-hailing and food delivery (two-sided)

**Company:** Hustlebee, a two-sided app for rides and restaurant food delivery in mid-sized
cities; drivers and couriers are independent and can switch between rides and deliveries.
Searched 2026-12-13 (no such company).

**Cases:** 0013 food order cancellations (RCA), 0014 order-batching switchback test (EXP),
0015 launch-city order sizing (SIZ), 0017 pickup-screen test stopped early (EXP), 0022 restaurant
commission change (PRC).

## Vocabulary
- *Rider* (books a ride), *eater* or *customer* (orders food), *driver*, *courier*, *restaurant*.
- *Order*, *completed order*, *cancellation* (by customer, by restaurant, or no courier found),
  *cancellation rate* (cancelled ÷ placed).
- *ETA* (the promised arrival time shown at ordering), *delivery time* (order to door), *late*
  (delivered more than a stated number of minutes after the ETA), *prep time*, *pickup wait*.
- *Supply hours* (courier hours online), *utilisation* (share of online time on a job),
  *acceptance rate* (offers accepted ÷ offers sent), *surge* or *boost* (extra pay in busy times).
- *Batching*: one courier carries two orders picked up close together.
- *Switchback test*: the whole city (or zone) flips between treatment and control in time blocks;
  *carry-over* (a block affected by the one before), *washout* (the first minutes of a block,
  left out).

## Typical ranges
- Food cancellation rate 3–7 %; late rate 8–15 %; delivery time 28–40 minutes.
- Courier acceptance 60–85 %; utilisation 45–70 %.
- Orders per active customer 2–5 a month; average basket $22–$35; 15–25 % of adults in a served
  city order at least once a month once mature.

## Recurring people
City general manager, the marketplace team (pricing, dispatch), operations, the data science team.

## Avoid
Real ride-hailing and delivery companies and their feature names, named real cities (use "City
A", "the launch city", "the pilot city").
