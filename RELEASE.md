# Spool 0.7.73

You can now choose which Sentry projects to export on your computer before sending issue and event history to Spool. The selected export leaves out other projects’ records, including records embedded in breadcrumb data or stack frame variables. **Without `--project-id`, the exporter still exports the whole organization capture.**

This release keeps the selector from the 0.7.72 prerelease. The SDK compatibility tests now open a fresh connection for each local API check so that a closed connection cannot interrupt the next read. SDK behavior is unchanged.

### Select projects before export

Keep the complete capture in a private directory. Run `node scripts/sentry-export.mjs CAPTURE.json --list-projects` locally. Choose by project ID, then run `node scripts/sentry-export.mjs CAPTURE.json NEW_PARTS RECEIPT.json --project-id ID` with a fresh output directory. Repeat `--project-id ID` for each additional project. Omitting all project flags exports the whole capture.

**Before preview**, check the organization, project IDs, slugs and parts in the receipt against your choices and destination. Inspect the files locally. Selection includes all captured issues in each chosen project. It cannot separate applications sharing a project. Free text in messages, tags, stacks and breadcrumbs can still contain sensitive details or mention other projects.

Keep the capture and receipt local. Send only the new numbered parts in order. Even a dry-run preview uploads and retains the file. Earlier uploads stay unchanged. Review each plan for conflicts, rejections and unexpected replacements before applying it. Reconcile each part before continuing. Use catch-up for every part after the first import, including the first part if the organization already has history.

### Updating from 0.7.71 or the 0.7.72 prerelease

Keep Sentry in place, automatic Open off and manual sign-in in use. No SDK update or new database migration is needed. Keep migrations 0132 and 0133 and the existing browser masking settings. Browser rules still filter future storage only. They do not change what clients send or scrub import files.

### Rollback

Stop exports and settle outstanding imports. Preserve the current data, migration ledger, import checkpoints and erasure records. Return to 0.7.71 with the same settings and migrations. Its exporter lacks project selection. Keep mixed captures local. Rolling back cannot recall uploads or undo applied changes. For an import undo, review each plan in reverse part order and reconcile the result.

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

Release notes by Run Edit Run fleet, 2026-12-16 (UTC).
