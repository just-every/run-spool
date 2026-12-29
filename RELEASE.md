# Spool 0.7.93

A **No** or an expired request now ends that attempt to send an agent’s alert email, webhook or follow-up. Changing policy later must not bring it back. Spool keeps the outcome on the queue and drops the temporary link to the question. If it can tell that a decision is missing, it holds the message as `approval_unavailable`. Check the original request and destination history before deciding on any new work. Never replay the old attempt.

### What reached the project?

Call `spool.projects.list` with `{}` and read each project’s `intake.status`. A fresh empty project reports `no_intake`. An empty project older than 24 hours with no surviving evidence reports `unknown`. Check the exact allowed origin in Capture and connect the website’s error relay if needed. Keep the ingest key private. No test event is needed.

### Reading yesterday’s queue

Reports and CSV now count an ignored issue through the time Spool actually reopened it. A deadline alone does not prove it reopened. Check the named exclusions before using a backlog count. Missing or inconsistent history can leave a count incomplete.

### Moving a discussion

An empty installation can restore a 0.7.92 archive containing human and agent comments. Imported authors appear as **Former member** or **Agent**. When the new owner edits an agent comment, the original author stays attached and the edit is credited to the owner. Imported subscriptions stay inactive.

### Updating from 0.7.92

1. **Before retiring any evidence**, stop intake, schedules, cleanup and writes. Drain approval and delivery workers, block outbound traffic and stop the old runtime. Pause alone cannot stop a rule already approved to send. Keep the whole stopped original privately, including SQLite WAL files, bindings, local settings and installer state. Record the current IDs, revisions, waiting questions, decisions, deadlines and delivery outcomes. Keep hosted recovery points and non-database state separately.
2. Install the complete 0.7.93 release with migration `0143_standing_messages.sql` on the same bindings. If interrupted, keep writers stopped and rerun migration installation. Confirm the migration ledger and the `standing_messages_v1` row in `spool_work_gates`. The scheduler can finish an interrupted import once the schema is installed. Keep dispatch isolated while checking queued messages, refusals, expiries and unresolved outcomes.
3. If both the link and the evidence of a question were already lost, Spool cannot reconstruct the decision. Keep affected work stopped. Reconcile before resuming or cleaning up. Check for later changes, deliveries and erasures by ID. Never infer permission from a missing answer or reuse an earlier approval. Independent new work follows the current policy.

### Going back

Keep the stopped original untouched. **Use the complete signed 0.7.92 only on an isolated pre-upgrade copy while the freeze still holds**, with no schedules, writers or outbound delivery. It can reconsider refused messages, change closed days and reject mixed discussions. Do not run it against a migrated store or use it to send.

**After any later write or deletion, preserve the latest complete state and fix forward.** Never rewind the store, replace later work with a backup or bring back erased records. Read back an uncertain write before acting. Portable archives move retained history into an empty installation. They omit private authority and active follow-up, including reminders and timed-ignore execution. Reconcile those separately and respect deletion fences. Local SQL restore alone is unproven.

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
