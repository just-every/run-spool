# Spool 0.7.57

On a paired installation, a manager can verify the active native owner and read the stored import setting with a signed request to `POST /api/rer/owner-claim-status`.

Sentry status reads the selected job’s custody and summarizes inherited projects and native bytes in D1. Catch-up apply uses smaller batches, resumes use the existing job, and plan responses reuse the checked snapshot.

Project erasure clears the retained Sentry CSV and door snapshot. The CLI completes interrupted rollback. The import door can replan from sanitized records after it withdraws a credential-bearing original. Use the 0.7.57 CLI for paged owner and Business import reports.

Spool 0.7.57 evaluates Business agent policy under its catalogue listing ID (`errors-workbench`). Rules scoped to `spool` still apply. Tool names and granted scopes retain the `spool` namespace, signed policy documents stay intact, and applicable usage under either identity counts toward the UTC-day limit.

After upgrading or restoring, the owner mail check reports unverified and sends nothing until the owner confirms their mailbox on this installation. Sign in through an emailed link or a linked identity provider that verifies the owner's address. Managed relay and Cloudflare mail use the same check.

### Updating

Save a private native archive before updating. Apply the additive migration migrations/core/0128_import_record_verification.sql before starting Spool 0.7.57. Use rer 0.2.194 with the existing installation settings and deployment receipt.

On the first reads after upgrading, Spool verifies large pre-0.7.56 import snapshots a few layers per request. Use the Spool 0.7.57 CLI to retry “verification pending” (import_lineage_verification_pending) responses until verification finishes. The 0.7.56 CLI stops at the first such response.

### Rollback

Before switching Workers, the installation owner uses **Pause agents** on the 0.7.57 Agents page, verifies `paused.local` is `true` in `GET /agents/api/state`, and lets in-flight decisions finish. Record the D1 database identity and recovery bookmark, and save the 0.7.57 audit export and policy revision. Redeploy the retained signed 0.7.56 Worker on the same D1 database. Keep migration `0128_import_record_verification.sql` and its migration ledger in place on 0.7.56 and 0.7.55. Preserve the original signed policy documents, audit history, usage rows and pending approvals. On 0.7.56, confirm **Agents are paused** and check that `paused.local` is `true` in `GET /agents/api/state`.

Older Workers skip `errors-workbench` rules, so broader rules can admit actions that 0.7.57 restricts or requires approval for. If D1 contains usage rows under both identities, an older Worker counts only the `spool` rows against a `spool`-scoped daily cap and can overstate the remaining allowance. Resume on an older Worker only after the owner verifies equivalent restrictions, approval requirements and remaining UTC-day allowance across `spool` and `errors-workbench`. Otherwise keep agents paused until a listing-aware Worker is restored and its policy, usage and audit are checked.

The older Worker replays audit decisions under `spool`, so the audit API's `differs_from_policy` count can rise for decisions that depended on the listing identity. This read-only comparison leaves original audit records and completed actions intact.

Version 0.7.56 resumes its earlier owner-mail rules, including acceptance of a completed provider claim. Keep mail off on that version if fresh confirmation is required, and use `rer signin` from the deploying checkout for access. On return to .57, a retained unpublished .56 import keeps the previous confirmation. If .56 also purged its transfer history, an interrupted restore can look identical to a committed one. The owner must confirm a fresh native email link or a verified linked sign-in in that case. Before returning to 0.7.55, undo new imports newest first as described in the 0.7.56 changelog.

### Known limits

- `rer signin --mail` is not available in 0.7.57: the installation answers the request with 404 and sends nothing. To sign in without receiving mail, run `rer signin` from the deploying checkout.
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

Release notes by Run Edit Run fleet, 2026-12-04 (UTC).
