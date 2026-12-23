# Spool 0.7.83

Before a company leaves its old error tracker, it can now see what Spool would have done with the same errors. And Spool now speaks up about errors that used to come back unheard.

**See the switch before you make it**

- **An agent replays the old service's history.** `spool.projects.dry_run` takes up to 500 problems with 2,000 events, and uses the errors a Sentry import already brought in. Spool runs them through its live grouping, filters, release rules and alert rules in a temporary copy. It sends nothing, and changes no issue, count or alert.
- **The answer goes problem by problem:** what each service did, whom it told and when, which did better, and what cannot be compared. It comes with a page the team can open. Spool keeps the ten newest dry runs of a project.
- [The guide](docs/AGENT-DOOR.md#dry-run-over-the-old-services-history) says what to send. Connect the app key and switch on the alert rules first, or the answer says that nobody would be told.

**Errors that return are heard**

- **An ignored error that comes back on its own raises an alert.** When the time, count or other condition you ignored it with has ended, its next event alerts once, as it already did when a person reopened it.
- **A rule for one environment hears of a known error there.** An open error first seen in staging now reaches a new-issue rule for production with its first event in production.
- **Resolving says what will reopen the error.** The answer names the release it was resolved in and which events bring it back. An app that sends no release needs `{"mode":"plain"}`, or the error never reopens.
- **A resolved error that returns during a flood of another is kept.** It shares the 20 extra places a minute that Spool keeps for errors it has never seen. Its repeats in that minute are refused like any others.
- **Quiet hours end.** Alerts they held are sent within minutes of their end. Until now they waited until someone released them. Snoozes and maintenance still hold what they cover.

**Check your rules.** A rule only for new errors still says nothing when an error returns. The rule of a first project and the one-click email rule are of that kind. To hear of returns, tick **Regression** and **Reactivation** on a rule in **Alerts → Rules**. A dry run shows which returns no rule passes on.

**Scheduled jobs are watched by Uptime, not by Spool.** Spool tells nobody that a job failed or did not run. The move-in guide, the check-in settings and the dry run now say so. Before you switch Sentry off, [set up each job and website check in Uptime](docs/SENTRY-MOVE-IN.md#scheduled-jobs-and-uptime-checks), with whom it tells.

**Not tried yet:** a dry run with a real Sentry export, with another service's history, or close to 2,000 events; and this update and the way back on a hosted copy.

### Updating from 0.7.82

**Alerts will go out.** If quiet hours are over, alerts they held in the last 25 hours are sent within minutes of the update, to the company's own alert places: the email addresses, channels and webhooks in its rules. Look at the held alerts in **Alerts** first, and tell the people who will get them. If quiet hours are still running, the alerts go when they end. Older ones stay listed until someone releases them. An active snooze or maintenance still holds what it covers. The update sends nothing else and changes no rule or setting.

Make an archive first and keep it for the way back. Preserve the Worker and bindings, apply `0136_dry_runs.sql` and `0137_returning_error_reserve.sql`, and deploy 0.7.83 over the same stores. The first migration adds one table, the second changes one trigger; no rows change. Refresh tool discovery with `tools/list`. If agent grants name single tools, approve `spool.projects.dry_run` for the agents that should have it. An archive made by 0.7.82 loads into 0.7.83.

### Returning to 0.7.82

Let a running erasure finish first. Then restore the 0.7.82 Worker and bindings over the same stores, keep the migrated database and leave migrations 0136 and 0137 in place. Issues, events, rules and settings stay. We checked this way back by reading the code, not on a hosted copy.

While 0.7.82 runs on the migrated database:

- It refuses to erase a project, because it does not know the new table. Update to 0.7.83 again to erase one.
- Quiet hours hold alerts until someone releases them, as before.
- A resolved error that returns in a full minute is refused again, and dry-run pages do not open. They are kept and open again after the next update.

An archive made after the update loads only into 0.7.83 or later, never into 0.7.82. To load an archive into 0.7.82, use one made before the update.

### Known limits

- `rer signin --mail` remains unavailable. With the mail option, the installation answers the request with 404 and sends nothing. To sign in without receiving mail, run `rer signin` from the deploying checkout.
- Alert bursts are paced: six emails a minute per installation. Webhook alert delivery is not batched yet; once the run's allowance is used, one webhook attempt runs per minute. Cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- With a bounded sign-in budget, traffic from many addresses can use up one kind's 300 attempts for the rest of a 15-minute window; sign-in then answers "too many attempts" until the window ends.
- Manual setup without project answers leaves project creation and agent settings available to the owner. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. One Sentry organization upload accepts up to 1,000 parsed records within 2 MiB; the exporter cuts a larger export into parts, imported one after another as catch-ups. The full text of a shortened title stays in the import's private source record and is not shown in Spool. Real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-12-23 (UTC).
