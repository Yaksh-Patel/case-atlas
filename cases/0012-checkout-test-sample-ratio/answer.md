## In 30 seconds

Don't ship on this. Treatment logged only {{srm.treatmentShare}} of sessions against a planned half,
and a gap that size is not chance (p {{srm.pText}}). The server split pages evenly, so the loss is in
the logging: on older versions of the in-app checkout, the new page never sends its assignment event,
so about {{srm.missing}} treatment sessions are missing. Those payers convert lowest
({{old.convControl}}), so dropping them makes treatment look better. Where both arms logged sessions,
the gap is within noise. Fix the event, check the split is even, and rerun the test.

## The working

The dashboard reads {{conv.control}} against {{conv.treatment}}, a lift of {{conv.lift}}
({{conv.diffPp}}), p {{conv.pText}}. But the arms don't match:

| Check | Control | Treatment |
|---|---|---|
| Pages served (server) | {{served.control}} | {{served.treatment}} |
| Sessions logged (analytics) | {{sessions.control}} | {{sessions.treatment}} |
| Share of pages logged | {{logged.shareControl}} | {{logged.shareTreatment}} |

Missing treatment sessions = pages served × control's logged share − sessions logged =
{{srm.missing}}. By device, every one is from older in-app versions: control logged
{{old.sessionsControl}} of those ({{old.shareControl}} of the arm), treatment none. Within the groups
both arms logged, conversion matches within noise ({{logged.convControl}} against
{{logged.convTreatment}} over the three together): desktop web {{desktop.convControl}} against
{{desktop.convTreatment}}, phone web {{mobile.convControl}} against {{mobile.convTreatment}}, current
app versions {{appNew.convControl}} against {{appNew.convTreatment}}.

## What a strong answer avoids

Reading the p-value before checking the split. A tiny p from unbalanced arms is still meaningless.
Patching the result by reweighting or by dropping older versions from control: the missing payers'
treatment results are unknown, and the bug may hide other gaps.
