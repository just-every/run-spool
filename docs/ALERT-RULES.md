# Alert rules

The owner configures rules in Alerts → Rules. New issue, regression and reactivation rules route accepted transitions; a plain Resolve regresses on the next accepted event, in the same release or with no release. An ignored issue counts as reactivated when a person reopens it or its ignore condition ends: its next accepted event alerts once. Window rules evaluate complete aligned windows and retain fired and withheld decisions.

Filters select environment, severity, a named release or no release, and exact values for owner-approved tag keys. The same filters run in preview and admission. A new issue rule that names an environment also hears of an open issue already seen elsewhere, once, with its first event there; rules without an environment are not told again. Only retained events can show that an issue is new to an environment, so one that retention has reached, or that an import already held, is not announced. Session percentage supports environment and release because sessions do not carry event severity or tags.

A rule's count fires at or above its number, so a Sentry condition of “more than 10” imports as 11; a distinct-users rule fires above its number. The number can be 1: the rule then fires once per window in which an error happens at all, also when it is long known. A member alert target must be an active member with access to the project: members who are still only invited are refused with “Target has no authorized access to this project”.

Affected users are distinct retained SDK-008 user keys. Events without a key are named and counted separately. A user condition is refused when policy drops all keys or no retained key exists. Session percentage uses observed SDK-005 individual and aggregate sessions: affected sessions divided by all observed sessions in the window. No session data means refusal, not zero. Session percentage currently needs a matching retained issue to anchor its alert.

## Fixed errors that come back

The rule Spool makes for a first project, and the one **Add an email alert** makes, tell of new errors and of a fixed error that comes back. A rule that already exists keeps its events. When a rule that is on tells of new errors only, **Alerts → Rules** says so and offers **Add returning errors**. An agent sees `misses_returns` in `spool.alerts.read` and adds returns with one `spool.alerts.update`, where company policy lets it change rules. This one change needs no new test or preview, because the rule already sends to that place. It keeps the destination, filters and timing, and alerts already waiting or held are still sent. As with any rule an agent changes, its alerts are then sent under that agent's connection, and stop while the agent is paused or once it is disconnected. When the owner presses the button, they do not depend on an agent.

## Preview and enabling

Preview shows retained matches, transitions and their windows, the installation owner and destination. Transition and decision responses keep the issue identity for API clients and add `issue_short_id` and `issue_title` for display. Recorded decisions include the same names. It samples at most 100 retained issue/windows over 90 days and names this coverage bound. Enabling requires the exact reviewed draft and current identity-policy revision. Any edit or policy revision invalidates the preview. Adding returns to a rule that is on is the one edit that needs none. Enabling starts future complete windows; history is never dispatched.

Rules and their filters travel in owner archives, disabled. Queues, previews, cursors and decision work records are operational and excluded. Fired decisions remain with safe historical alert payloads. Project and owner erasure remove configuration and operational stores.

## Historical baseline

Historical baseline compares an issue's sample-scaled share of accepted project event traffic with the matching window in the same hour of the week over eight previous weeks. SDK-supplied sample rates scale the observed counts; the decision shows the recorded rate and actual accepted traffic denominator. This is an event-traffic rate, not an inferred session or request rate.

At least two comparable windows and ten observed events per window are required. Recorded capture loss, client-report error discards and retention gaps exclude historical windows and are named. Current capture loss, low traffic, zero baseline or insufficient history withhold firing and retain the reason. A fixed occurrence threshold is labelled fixed threshold.

Alert and delivery identities bind the rule, revision, issue and window. Re-evaluation and restart cannot route the same transition twice. Team/priority filters, broader session crash-rate rules, transaction/span and web-vital metrics, and Sentry metric-rule migration remain outside this implementation.
