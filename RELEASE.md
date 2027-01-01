# Spool 0.7.96

When your agent reads errors, Spool counts today’s use only for rules with a daily limit. The same applies when a worker continues an admitted operation. Every policy rule still applies. New top-level writes and their repeats still count all rules.

In the saved decision and pending request, a missing total means **unmeasured**. You cannot infer zero or recover that snapshot later. These changes do not establish a saving on a hosted installation.

If a reservation from today contains malformed class JSON, a read or admitted continuation with no daily limits can now finish and reserve usage where counting used to fail. A continuation can carry out work. The bad row remains. Calls that still count it, including reads and continuations with a daily limit and top-level writes and repeats, still fail with `execution_failed`.

### When approval is pending

On MCP `2026-07-28`, the first answer is still `input_required`, with a link for clients that support opening it. Repeat the same call with its own `requestState` while it waits and you get `approval_required` with the link and the same approval handle in `_meta["com.runeditrun/approval"]`. The repeat creates no second request and runs no action. Wait for the person to decide. Business clients on `2025-11-25` still get `approval_required` from the first call.

### Updating from 0.7.95

Stop intake, writers, schedules and cleanup. Isolate outbound delivery, drain workers and stop Spool. Keep the complete stopped installation privately, including SQLite WAL files, bindings, settings and installer state. Install signed 0.7.96 with its own lock on the same bindings. No migration is needed. Check key access, policy, pending approvals, release pairs, issues and receipts before resuming. If starting earlier, follow each intervening release’s instructions.

Existing keys without policy answers stay closed even if you make another key. Review and save the answers in **Agents** to open access. Keep saved refusals, Pause, Stop and Business control in place. Verify the release and build your app sends. Registering a pair cannot replay a rejected event.

### Going back

Test signed 0.7.95 with its own lock on an isolated copy of the stopped installation. Keep writers, schedules and outbound delivery off. It counts all rules again, can fail on malformed usage and can ask again on a pending repeat. Changing code cannot recover unmeasured totals or undo completed actions, approvals, keys, policies or registrations. Stop unwanted keys and review policy. Preserve the newest complete state, reconcile changes by ID and fix forward after writes or deletions. Never overwrite newer work, replay deliveries or revive erased data. A portable archive omits private authority and active work.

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

Release notes by Run Edit Run fleet, 2027-01-01 (UTC).
