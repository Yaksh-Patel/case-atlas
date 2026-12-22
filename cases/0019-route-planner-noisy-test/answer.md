## In 30 seconds

Buy the planner. The first readout was too noisy to call: a gap of {{raw.diff}} stops a shift, with
an interval from {{raw.lo}} to {{raw.hi}}. Most of that noise is couriers who were always fast or
always slow. Compare each courier with their own four weeks before the test, and the gain is
{{pre.diff}} stops, from {{pre.lo}} to {{pre.hi}}. All of that is above the {{worth}} stops that pay
for the licence, and service at the door held. Ignore the reading adjusted for driving time. The
planner works by cutting driving, so that adjustment removes the very gain we are looking for. Next
time, write the adjustment into the plan before the test starts.

## The working

| Adjusted for | Variance removed | Gain | Interval |
|---|---|---|---|
| Nothing | none | {{raw.diff}} | {{raw.lo}} to {{raw.hi}} |
| Months in the job | {{tenure.removed}} | {{tenure.diff}} | {{tenure.lo}} to {{tenure.hi}} |
| Stops in the four weeks before | {{pre.removed}} | {{pre.diff}} | {{pre.lo}} to {{pre.hi}} |
| Driving minutes in the test | {{drive.removed}} | {{drive.diff}} | {{drive.lo}} to {{drive.hi}} |

Two things happen in the third row. The interval gets {{pre.narrowerPct}} narrower, which would
otherwise take about {{pre.equivalent}} couriers. And the estimate rises, because the planner arm
happened to start {{pre.short}} stops behind: {{raw.diff}} − {{pre.theta}} × ({{pre.gap}}) gives
{{pre.diff}}, before rounding.

The fourth row removes the most variance and is wrong. Driving on the planner went from
{{time.planner0}} to {{time.planner1}} minutes a shift, while control went from {{time.control0}} to
{{time.control1}}. Holding driving equal compares the arms as if the planner had not done its job.

## What a strong answer avoids

Reading "not significant" as "no effect". And choosing an adjustment by how much variance it
removes: first ask whether the treatment could have changed it.
