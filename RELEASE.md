# Spool 0.7.71

You can now keep IP addresses, user details and selected fields out of new browser error records for one project. The extra protections start off. Existing identity choices stay in effect. New projects still keep the user ID, email, username and IP address supplied by Sentry by default.

Spool also strips queries and fragments from more recognizable URLs in error messages and breadcrumbs, including relative paths. Check free text and encoded data separately. A field name cannot find every copy of a value.

Spool can now accept a short-lived Business Open request for the active owner who claimed the installation. Opening a workspace still requires that same claim at sign-in. A different signed-in account stays signed in. Transferring ownership or erasing the owner gives the successor no automatic access through Business.

### Updating from 0.7.69

Keep automatic Open off and use manual sign-in. Pause writes and save the serving Worker, bindings, database and migration history together. Apply `0132_business_open.sql` and then `0133_business_open_erasure.sql` to the same D1 before updating the Worker. Keep older writers off that database. The migrations add single-use grants and erasure protections. Archives omit grants and a successful restore clears pending grants at the destination. Before enabling Open separately, verify the installation, original claimant, current consent, serving Worker, route and database.

### Browser error capture

In Settings → Privacy & filtering → Server scrubbing rules, select Project. Under Browser error capture, choose **Prevent storing IP addresses**, **Omit user ID, email and username**, or enter field names and selectors in **Browser fields to scrub**. Preview, save and reload to check your choices.

These settings filter future errors at the server. They do not change what clients send. Spool needs browser signals such as Origin, Referer or recognized browser SDK metadata to classify a JavaScript error. A relay that strips them can leave an error unclassified. Earlier events, issue titles, packets and archives can still expose original values. Clearing a rule can expose future values again. Removed values cannot be recovered.

### Rollback

Return Platform to manual sign-in first. Stop issuing grants, settle in-flight requests and let outstanding grants expire, up to 60 seconds after the last issue. Pause writes and preserve a consistent copy of the latest Worker, bindings, data, migration ledger, mailbox and import checkpoints, erasure journals, fences and database sidecars including WAL and SHM.

Before any older reader opens data from this version, use 0.7.71 to clear both browser checkboxes and empty the field list for **each enabled project**. Preview, save and reload each project. Verify that the saved scrubbing policy has no `browserErrors` key. Stop if you cannot verify this. Older readers reject an active browser policy. Check restored archives the same way.

Keep both migrations and compatible readers and writers on the upgraded database. Use 0.7.69 only with its isolated frozen 0.7.69 state. Never replace later data with that copy. To return forward, resume with the matching newer Worker and preserved newer state. Reconcile later writes and erasures and check each project's protections before resuming intake.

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
