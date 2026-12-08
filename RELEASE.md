# Spool 0.7.61

Spool certifies an import lineage it has not yet verified in a few requests, and tells the client how far it still has to go.

- The owner's import status, undo and the agent's import door now return a refusal's details, as the Business import routes already did. `import_lineage_verification_pending` carries `details.remaining` (saved layers still to verify), `details.verified` (layers this request verified and kept) and `details.reason`. The Spool CLI, from 0.7.57, repeats the same request while `remaining` falls.
- Each request verifies up to 32 saved layers of a lineage, oldest first, and starts no new layer once it has verified 4,000 records; every verified layer is kept. On local D1 a Sentry lineage of 200 plans written before verification existed (17 detailed parts, then catch-ups) answers its status after seven requests, where 0.7.60 needed 50 and its CLI stopped at the first.

### Updating

Save a private native archive before updating. Use rer 0.2.209 with the existing Worker, bindings and D1, and record the serving Worker version and the immediate pre-upgrade D1 Time Travel bookmark. Preserve the installation's import setting. Version 0.7.61 adds no migration over 0.7.60. From 0.7.59 or earlier, first follow the 0.7.60 update steps, which add `0130_agent_door_effect_head.sql` and `0131_agent_door_receiver_qualification.sql`.

On its first import status read, an upgraded installation whose Sentry lineage is not yet verified verifies and keeps up to 32 of its layers and answers `409 import_lineage_verification_pending` with `details.remaining`. Repeat the same request until it answers with the status; the Spool CLI does this by itself. Every later read of that lineage is a single request, and a lineage 0.7.60 already verified answers at once.

### Rollback

To put back 0.7.60, redeploy the retained signed 0.7.60 Worker to the same D1 and bindings. There is no D1 step: 0.7.61 adds no table or column and writes only the verification marks 0.7.60 itself writes, so 0.7.60 keeps every layer 0.7.61 verified and continues from there, four layers per request, with refusals that again carry no details. For a release older than 0.7.60, then follow the 0.7.60 put-back steps. Use 0.7.61 or 0.7.60 for archives and erasure on the upgraded schema.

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

Release notes by Run Edit Run fleet, 2026-12-09 (UTC).
