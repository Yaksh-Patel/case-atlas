## In 30 seconds

The new screen hasn't earned its place. Over the full test the gap is {{final.gapPp}}, and the interval tops out
at {{final.hiPp}}, below the {{plan.mdePp}} we built the test to find. Day four was chance. We checked
every morning against a bar meant for one check, and that calls {{fp.daily}} of do-nothing changes
real, not {{fp.once}}. The riders who came after day four show {{late.gapPp}}. Keep the old screen,
and don't run on until it turns green: that is the same mistake again. Next time, set the check days
before we start, with a much stricter bar for the early ones.

## The working

| Riders who entered | Old screen | New screen | Gap |
|---|---|---|---|
| By day four | {{early.old}} | {{early.new}} | {{early.gapPp}} |
| After day four | {{late.old}} | {{late.new}} | {{late.gapPp}} |
| Whole test | {{final.old}} | {{final.new}} | {{final.gapPp}} |

Each rider counts once, so the later riders are fresh evidence. They were also new to the screen, so a
novelty gain would have shown in them. Commuters on the later weekdays show no clear gain either
({{commuteLate.gapPp}}), the screen kept working, and the split was even.

| Checking routine | False results | Bar on day four |
|---|---|---|
| Once, on the last day | {{fp.once}} | no check |
| Every day, same bar | {{fp.daily}} | {{bar.ordinary}} |
| Four planned days, bar easing | {{fp.planned}} | {{bar.planned}} |
| Every day, higher bar | {{fp.flat}} | {{bar.flat}} |

The day-four result was {{early.z}} standard errors from zero. It clears the ordinary bar and neither of
the two that allow for repeated checks. Across {{tests.noEffect}} tests of changes that do nothing,
daily checks would add about {{tests.extra}} false results.

## What a strong answer avoids

Saying "just wait". Waiting is only a rule if it says until when. "Until it turns green" is daily
checking with no end. And looking for a story, such as novelty or commuters, to rescue an early result
that later riders don't repeat.
