# Spool 0.7.62

An agent can write a note on an issue's timeline through Spool's agent door, and Spool's set-up guide for agents says what a Worker on the same Cloudflare account as Spool needs to reach it.

- `spool.issues.comment` adds a note to an issue's timeline: an issue and up to 4,000 characters of text. It is the workbench's own comment, so people see it in the issue's Discussion with the agent named as its author ("<sponsor>'s agent") and the timeline entry marked as an agent's. It needs the `spool:issues` scope that acknowledge and resolve already need, is a standard-class change, and follows the same Pause, approval, replay and audit rules. `spool.issues.discussion`, read-only under `spool:evidence`, returns the issue's comments and timeline. A Business policy that already allows the standard class covers both. The installer triage grant is unchanged and does not include either.
- The agent set-up guides (`docs/capture.md`, `docs/WITH-YOUR-AGENT.md`) now say that a sending Worker on the same Cloudflare account as Spool needs `compatibility_flags = ["global_fetch_strictly_public"]` in its wrangler config, otherwise its events get a 404.
- Repair notes over 1000 characters (check notes over 300) are refused with an error naming the field and limit; put longer text in spool.issues.comment (Kettle fault #15).

### Updating

Save a private native archive before updating. Use rer 0.2.209 with the existing Worker, bindings and D1, and record the serving Worker version and the immediate pre-upgrade D1 Time Travel bookmark. Preserve the installation's import setting. Version 0.7.62 adds no migration over 0.7.61. From 0.7.59 or earlier, first follow the 0.7.60 update steps, which add `0130_agent_door_effect_head.sql` and `0131_agent_door_receiver_qualification.sql`.

An agent sees the two new tools the next time it lists the door's tools. A grant that carries `spool:issues` can comment, and one that carries `spool:evidence` can read the discussion; reissue nothing.

### Rollback

To put back 0.7.61, redeploy the retained signed 0.7.61 Worker to the same D1 and bindings. There is no D1 step: 0.7.62 adds no table or column and keeps its notes in the issue comments the workbench already stores. 0.7.61 shows an agent's note in the Discussion like any other comment, with its sponsor as author, and the agent door no longer lists the two new tools. For a release older than 0.7.61, follow that release's put-back steps. Use 0.7.62 or 0.7.61 for archives and erasure.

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
