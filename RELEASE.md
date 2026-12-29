# Spool 0.7.92

When the last issue on a page leaves a filtered queue, Spool returns to the first page of remaining matches. A copied search stays with the project it came from.

### Hand off a queue

Use **Copy search link** to share the filters, including quoted text. The link starts on page one. Check the project, matching total and number on this page. Opening an issue and choosing **All issues** keeps the search. Switching projects restores each project’s own filters. Back can restore a draft you edited. Reload the copied address to use the original filters again.

If counts become unavailable offline, reconnect and choose **Retry search**. Check which issues remain before acting. A failed search tells you nothing about whether the queue is empty.

### Who tried the fix?

In **Reproduce and fix → Fix branches**, refresh the workflows. Compare the previously affected clients who reported the flow with capture, the clients who ever reported the fix or later and their latest sessions. A late report of the older flow can change the baseline. Spool matches it to a failure received before deployment from the same client, release and build in that environment.

**Exposure criterion met** describes the captured sample. It can happen with only 1 of 6 affected clients represented. All 12 reporting clients could have tried the fix and all 12 could then report an older version. That leaves 12 of 12 ever and 0 of 12 latest on the fix or later. Reports can arrive late or stop. **Current use is unknown. Leave the repair open on this evidence alone.** Check continued use and coverage independently.

Exposure starts at manifest deployment in that environment. **Repairs** and the issue packet check recurrence from release registration across environments. Keep the exact recurring event and its release even when exposure looks quiet. See [how Spool counts reports](https://github.com/just-every/run-spool/blob/v0.7.92/docs/REPRODUCE-AND-FIX.md#3-who-tried-the-fix-and-what-did-they-report-last).

For one decision, read the workflow by ID with `spool.fixes.read`. Each deployed workflow can add substantial database reads. In one local test with 10,000 events and 20,000 exposure rows, the exposure query read 360,025 rows versus 55,018 on 0.7.91. Hosted cost and latency remain unmeasured.

### Updating from 0.7.91

Keep a private backup. Pause writes, record active issue, workflow and repair IDs and revisions, then stop Spool. Run 0.7.92 with the same stores and bindings. Check the queue, saved searches, repair facts, checks and workflow history before resuming. No migration, new setting, SDK or intake change is required. The existing [SDK availability limits](https://github.com/just-every/run-spool/blob/v0.7.92/docs/REPRODUCE-AND-FIX.md) still apply.

### Going back

Pause writes and stop Spool. Run the complete **0.7.91** release over the same stores and bindings. Check the recorded IDs and later work. Return to 0.7.92 the same way. On 0.7.91, reopen each project from its own address, reapply filters and check the first page. A stale filter or empty last page can hide issues. The older exposure view can count unrelated failures, omits latest sessions and can overstate adoption. Keep repairs open until checked independently.

**Do not run 0.7.88 or earlier on stores used by 0.7.89 or later.** After an unclear write, read the repair by ID and check its revision, facts and checks before another write. Leave duplicates uncertain. Never rewind the database or restore an older backup to roll back. That can revive erased people and discard newer work. For separate recovery, use an empty destination and the newest permitted backup after the last deletion. Respect deletion fences. Restored repairs describe history. See [Operations](https://github.com/just-every/run-spool/blob/v0.7.92/OPERATIONS.md#returning-to-0788-with-repair-history).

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
