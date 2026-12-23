# What a month of Pennywhistle's errors showed

Measured on the built Spool at `e0e02830`, with three histories and 55 cases: 38 traps and 17 ordinary ones. The old service did better in 14, Spool in 5 and neither in 5. In 7 nobody can tell, and 24 came out the same.

## What an owner would not expect

- After a deploy that moves lines, known faults are mailed as new. A failed fix is called a new fault, not a returned one.
- A fault first seen in staging is never mailed when it reaches production.
- Mail held in quiet hours is not sent in the morning. It waits until an owner lets it go by hand.
- Counting rules run from clock mark to clock mark. Sixty failures across a mark paged nobody at a limit of fifty.
- Spool keeps 120 events a minute for each project. A resolved fault that returned during a burst was lost.
- "Resolve" on the page and "resolve" through the API mean different things.
- Spool has no rota and no check for a job that stays silent.
- A rule about people cannot be switched on until an event with a user has arrived.

## Faults in Spool, and the smallest cure

1. **An ignored fault that escalates reopens without telling anyone.** `src/domain/suppression/schedule.ts:20` reopens it but leaves no reactivation marker, so the "reactivation" rule never fires. Cure: insert the `alert_reactivation_markers` row in the same batch, as `src/domain/api.ts:245` does.
2. **"New" is judged once for each issue, before the rule's filters.** `src/domain/alerts/admission.ts:11`. Cure: judge it for each environment.
3. **Returning faults get no reserved place in a burst.** `src/domain/admission.ts:109` and the trigger in `migrations/core/0135_unseen_error_reserve.sql:4` keep places for unseen errors only. Cure: let resolved issues use them too, in both places.
4. **The API's unsaid resolve is "current release".** `src/domain/releases/resolution.ts:7`; the page starts at "plain". Cure: make "plain" the default in both.
5. **Line numbers decide grouping, and columns do not.** `src/domain/sentry/grouping.ts:20`. One deploy splits a fault and one minified line merges two. The cure is not small: existing issues would need their old keys kept.

## Where a dry run will most likely go wrong

1. `deploy-moves-lines` and `back-after-moved-lines`: it takes the old service's grouping and reports one issue and a return.
2. `night-failure`: it counts a held mail as sent, or as sent at seven.
3. `burst-over-the-line`: it counts any five minutes and says the pager rang.
4. `return-inside-burst`: it forgets the limit of 120, or gives the reserve to every fault.
5. `staging-first`: it mails on the first production event, as the old service did.

## Not certain

Sentry's documentation site could not be reached. The forms come from its published API description and its grouping page, both on GitHub; the CSV columns come from Spool's own importer, which reads the file. The old service's side is told by its documented rules, not measured. Starting with the old issues moved in first was not run; it would carry the ignored double charge over in silence (a reading).
