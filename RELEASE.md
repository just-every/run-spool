# Spool 0.7.81

A project erasure now also finishes on an installation with a long agent history, and it no longer keeps the database from everyone else.

**On 0.7.80, do not erase a project before you have this update.** Version 0.7.80 made an erasure finish by itself, but we had measured it only with a short agent history. On an installation with 51,000 agent audit entries the erasure stayed at its first step, and Spool stopped answering for some seconds after most scheduled runs.

- **What went wrong.** Before it deleted anything, the erasure searched the complete agent audit many times, partly inside the step that changes data, and copied the key of every record it keeps. We measured this on a local installation with a similar number of records. That it is what overloaded the hosted database is likely, not proved.
- **The audit is now read in short pages before the step.** The step itself reads only the entries added since, and the calls that had not ended when the audit was read: if one of them ends by naming the project, the step is refused and runs again. Kept records are counted in the first and last step and no longer copied.
- **Measured** on a local installation with 51,413 audit, 51,413 usage, 13,277 history and 3,248 event records, 2,056 of the calls not ended or failed, both versions with the same data:

| | 0.7.80 | 0.7.81 |
| --- | --- | --- |
| Longest step | 13.0 s | 0.11 s |
| Longest single read | 7.9 s | 0.04 s |
| Database rows read | 61.8 million | 2.0 million |
| Database rows written | 361,487 | 3,336 |

- **A failing database is no longer silent.** `stopped` in the receipt and in **Settings** now says when the database failed during a step, or when a step ended without saying why, and when the next try comes. The scheduled run waits 2 minutes after a failure, then 4, 8, 16, 32 and at most 60. **Finish it now** and `spool.privacy.continue` do not wait.
- **A click on Create deploy key is no longer lost** while Settings is still loading. The other key buttons had the same fault.

An erasure that is open today continues with the next scheduled run after this update. You do not need to start it again or change the database. We have not timed this on hosted Cloudflare.

### Updating from 0.7.80

Preserve the Worker and bindings and deploy 0.7.81 over the same stores. There is no migration. An erasure that is still running continues with the next scheduled run; read it with `spool.privacy.continue` or in **Settings**.

### Returning to 0.7.80

Let a running erasure finish first: on an installation with a long agent history 0.7.80 can overload the database. Then restore the 0.7.80 Worker and bindings over the same stores.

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

Release notes by Run Edit Run fleet, 2026-12-22 (UTC).
