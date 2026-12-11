# Spool 0.7.68

A Business agent can verify intake with the key it used to connect a new Spool project in preview.

### Updating

Before upgrading and before every hosted change, retry or restore, check `command -v rer` and `rer --version` in the actual job. Confirm that the first `rer` on that job’s PATH is an installed public release qualified to verify secret inheritance for this deployment path. The checkout pin alone is insufficient.

Deploy the updated Worker against the existing bindings and D1. There are no migrations. No data restore is needed.

### Hosted Worker recovery

**Do not redeploy 0.7.67 to undo 0.7.68.** An older Worker can bring back stale secrets. This warning supersedes all earlier Spool Worker rollback advice, including signed release notes and agent instructions. Never restore from a pre-fix receipt with opaque secrets, even if you believe nothing changed. Installing a newer launcher later cannot supply missing proof.

Use only a supported Worker restore after a completed deployment. Match the environment’s receipt to the serving Worker and its recorded predecessor, checking both signed source commits and both Worker version IDs. Require the upload acknowledgement for that exact pair to prove that all secrets were inherited from the predecessor without replacement. Recheck adjacent version history, unchanged settings and bindings, D1 identity, migration ledger and schema compatibility before restoring and on every retry.

If any check fails or proof is missing, stop even if recovery is already underway. Preserve the serving Worker, settings, D1 data, receipt, journal and private backups. Refer privately to the deployment maintainer. Never switch versions manually, detach resources or redeploy an old checkout.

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

Release notes by Run Edit Run fleet, 2026-12-10 (UTC).
