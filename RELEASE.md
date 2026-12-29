# Spool 0.7.94

An error saved offline can reach Spool after a repair. If the device dates it before the repair release was registered or after Spool received it, **Repairs** now shows the apparent repeat under **Uncertain timing**. A newly seen release can still reopen the issue. That report alone leaves the repair **Inconclusive**, even after retries. A separate fresh failure on the fixed release or later can establish a recurrence. Exposure uses deployment in the selected environment as its starting point.

### Which event proves the failure?

Follow the event ID from **Repairs**. In **All Events**, compare the release, build, **Client time** and **Received**. The Sentry event timestamp comes from an unverified clock. A bad clock and a delayed upload can look alike. A retry can change the envelope send time. Identical retries keep the first receipt. **Latest**, filters and retention still use receipt time.

Older records without a client timestamp stay unknown. The release rule still applies when the time is missing or invalid, so an old delayed error can still look fresh. In exports, keep the row with the event. A null `reportedAt` means `event.timestamp` uses receipt time. Otherwise `reportedAt` is the client time in milliseconds and the event timestamp is in seconds. Unmatched historical releases keep sequence zero.

### Updating from 0.7.93

Stop intake, writers, schedules and cleanup. Isolate outbound delivery, drain workers and stop Spool. Keep the complete stopped installation privately, including SQLite WAL files, bindings, settings and installer state. Install the complete signed 0.7.94 on the same bindings. There is no new migration. Compare retained event IDs, builds, receipts and repair evidence before resuming. Check earlier release instructions if starting before 0.7.93.

### Going back

Use signed 0.7.93 only on an isolated copy of the stopped pre-update installation with writers, schedules and outbound delivery disabled. It can misread a late report as a new failure. Keep the original and all later state separately. After any write or deletion, preserve the newest complete state, reconcile changes by ID and fix forward. Never restore over newer work, replay deliveries or revive erased data. A portable archive omits private authority and active work and cannot replace a full stopped copy.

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

Release notes by Run Edit Run fleet, 2026-12-29 (UTC).
