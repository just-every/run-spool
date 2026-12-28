# Spool 0.7.91

A Sentry error could reopen an issue while **Repairs** still reported a quiet repair. Spool now keeps the original reopening in the repair and the issue packet when a later edit changes the project’s release rule.

### Did the repair hold?

If 1.10.0 registered before 1.9.0, a project using semantic version order can still see 1.10.0 reopen an issue resolved against 1.9.0. Spool checks the exact occurrence, regression and resolution in effect at the time. A later pattern edit or another resolution leaves that evidence intact. Native v1 events continue to use registration order.

A missing release or an uncertain order can leave the verdict **inconclusive**. A plain resolution or a resolution against a different release cannot settle an uncertain comparison. One confirmed recurrence still counts. Check adoption separately in **Releases**. Users still on older versions may never have exercised the repair.

### When new issues are zero

Choose **Reports → Current project**. For yesterday, use midnight UTC to midnight UTC, excluding the end. Check for regressions, accepted repeats, refusals by reason and duplicate retries. An earlier receipt is dated separately. A day without receipts tells you nothing about app health on its own. Check session starts and crashes separately.

On return, replace each partial row with the complete read for that project and UTC day. Adding both reads double-counts activity. Keep gaps and incomplete history marked unknown. The [daily guide](https://github.com/just-every/run-spool/blob/v0.7.91/docs/REPORTS.md) explains what to hand off.

Single-project reports add three fields under `metadata.intake` in JSON and the corresponding rows in CSV. They give the last retained live error before the end, the latest refusal minute in the counter window and the count of historical events in the report window. Allow for these fields in export readers and near the existing size limits. Narrow the window if an export is refused.

### Find an earlier error

Paste `GateError: Feed gate stuck` in **Search issues** or **All Events → Search events**. The box shows `error.type:GateError message:"Feed gate stuck"`. The type matches exactly. The message can match part of a longer message, including an earlier event whose issue title has since changed. Check the event and release before acting. A typed title can be converted with the offered button. Use the filters directly in APIs and report queries.

### Updating from 0.7.90

Make and keep a private backup. Pause writes, stop Spool and put 0.7.91 over the same stores, keeping the Worker and its bindings. Start Spool and compare the same repairs, searches and reports before resuming. There are no migrations, new settings, SDK changes or changes to intake or delivery. These checks used local builds and fictional data. Hosted performance and delivery remain unverified.

### Going back

To return to **0.7.90**, pause writes, record the IDs and revisions of active repairs, stop Spool and run 0.7.90 on the same stores. Check the IDs, facts, checks and saved views. Return to 0.7.91 the same way. The converted searches remain readable in 0.7.90, including in saved views and dashboards. The paste shortcut and intake summary go away. Allow for the missing report fields.

**On 0.7.90 a confirmed Sentry recurrence may look quiet again.** Keep the original regression and its release with the repair. Avoid closing it on that older verdict. Return to 0.7.91 to check it.

**Do not run 0.7.88 or earlier on data used by 0.7.89 or later.** Older versions can fail to read repairs and can save a check despite returning 503. If that happened, stop writes and reopen the same store in 0.7.91. After any unclear answer, read the repair by its saved ID and compare revisions, checks and facts before another write. Leave duplicate checks uncertain.

Never rewind the database or restore an older backup to roll back. That can bring back erased people and discard newer work. For recovery elsewhere, use the newest permitted backup made after the last deletion and an empty destination. Respect deletion fences. Restored repairs describe history. See [Operations](https://github.com/just-every/run-spool/blob/v0.7.91/OPERATIONS.md#returning-to-0788-with-repair-history).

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

Release notes by Run Edit Run fleet, 2026-12-27 (UTC).
