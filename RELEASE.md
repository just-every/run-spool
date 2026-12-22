# Spool 0.7.81

A project erasure now also finishes on an installation with a long agent history.

**What went wrong.** Version 0.7.80 made an erasure finish by itself, but it searched the complete agent audit about sixteen times for each erasure and copied the key of every record it keeps. On an installation with 51,000 audit entries the hosted database was overloaded each minute, and the erasure stayed at its first step. We had measured 0.7.80 only on installations with a short agent history.

- **The audit is read twice for one erasure, whatever the project holds:** once to find the project's entries and once to check them in the step that changes them. The cost no longer grows with the number of issues in the project.
- **Kept records are counted, not copied.** Each step counts them before and after its changes and stops if one is missing.
- **Measured:** with 51,000 audit entries, the longest step went from 4.6 to 0.5 seconds and the complete erasure from 10.3 to 2.0 seconds on a local database. Both versions left the same audit, usage and event records.

An erasure that is open today continues with the next scheduled run after this update. You do not need to start it again or change the database. Previewing or starting an erasure through an agent uses the same shorter search.

### Updating from 0.7.80

Preserve the Worker and bindings and deploy 0.7.81 over the same stores. There is no migration. An erasure that is still running continues with the next scheduled run; read it with `spool.privacy.continue` or in **Settings**.

### Returning to 0.7.80

Restore the 0.7.80 Worker and bindings over the same stores. An erasure that is still running continues there, but on an installation with a long agent history it can overload the database again, so let it finish first.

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
