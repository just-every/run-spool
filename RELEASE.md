# Spool 0.7.42

Spool 0.7.42 makes an imported Sentry issue recognisable as the one in Sentry. In 0.7.41 it was named only by Spool's own short ID (`SENTRY-<32 hex>-7`), and its occurrence count was the events Spool copied (1 or 2), not Sentry's total. Now it shows Sentry's short ID (`Sentry CHARGEDESK-WEB-DC`) and Sentry's total beside the copied events (`1,205 in Sentry · 2 copied`). Search, issue links and the agent CLI also find it by Sentry's short ID.

### What changed

- **Sentry's short ID.** An imported Sentry issue keeps Sentry's short ID from the capture of Sentry's issue list. The issue list, issue view and evidence rail show it marked as Sentry's, with Spool's own short ID beside it. Search, issue links, packets and the agent CLI find the issue by Sentry's ID, in any case, within its own project only. Reads return it as `sentry_short_id`. `short_id` stays Spool's, and commits, alerts and exports keep using Spool's ID, because a Sentry short ID can equal a native project's.
- **Sentry's total.** Reads return Sentry's event total as `sentry_count`, and the list and issue view show it beside the events copied. The native `count`, which undo, archive restore and release watermarks read, is unchanged.
- **Mapping v6.** Both values live in the issue's import record. The first catch-up on this release rewrites every imported issue in place: no duplicates, an issue edited in Spool kept as a native-edit conflict, and a repeated part changes nothing. Undo restores the earlier values, and archives carry them. A short ID the title scrubber would change is not kept.
- **Neutral copy.** The sidebar tagline reads "Errors, in context", not "JavaScript errors" for every project. The event search placeholder no longer reads like a tenant's data. An imported issue's commit timeline says that imported history never links to commits.

### Test results

A synthetic organization shaped like Sentry's issue-list JSON ran locally. Its issue has `shortId` `CHARGEDESK-WEB-DC`, `count` `"4312"` and one copied event.

| | 0.7.41 | 0.7.42 |
|---|---|---|
| Name shown | `SENTRY-5A58…-1` | `Sentry CHARGEDESK-WEB-DC` (Spool's ID beside it) |
| Occurrences | 1 | 4,312 in Sentry · 1 copied |
| Search `CHARGEDESK-WEB-DC` | 0 issues | 1 issue |
| Open `/issues/CHARGEDESK-WEB-DC` | 404 | the issue |
| Same ID in another project | 404 | 404 |
| Sidebar tagline | JavaScript errors, in context | Errors, in context |

A catch-up in parts over 8 issues imported without these values wrote Sentry's short ID and total onto each existing issue and created none. Across 160 issues, every one was found by its Sentry ID. Undoing the catch-ups newest first restored the issues without the values.

### Updating

If you are updating from 0.7.41, back up first. Download a private archive in Settings, or stop local dev and run `rer export --output exports/spool.jsonl`. On main, run `git pull --ff-only` and `rer dev --host localhost`. From a tagged checkout, run `git fetch --tags`, check out `v0.7.42`, then run `rer dev --host localhost`. For a hosted installation, follow the update steps in docs/HOSTED.md from the original deploying checkout. Keep the existing D1 database, private settings, project keys and deployment receipt. Import private archives into an empty destination. This release adds no D1 or Durable Object migrations. Spool pins rer to 0.2.135. The Spool SDK has its own release process. To show Sentry's short IDs and totals on a Sentry organization imported before this release, capture it again, export it with `scripts/sentry-export.mjs` and import its parts as a catch-up with the owner session (docs/SENTRY-SWITCHING.md). The catch-up rewrites every imported issue in place.

### Rollback

Redeploy 0.7.41. This release changes no D1 tables, Durable Object classes or bindings. A 0.7.41 installation refuses to restore an archive taken after a 0.7.42 catch-up, because the import records carry the new values. Undo this release's catch-up plans, newest first, before rolling back, or keep using an archive taken before the catch-up. Never roll back below 0.7.35.

### Known limits

- Alert bursts are paced: six emails a minute per installation. Webhook alert delivery is not batched yet; once the run's allowance is used, one webhook attempt runs per minute. Cold split proposals can still exceed a single Workers Free invocation’s CPU budget.
- Native error intake, Sentry transactions, feedback and located logs can still return HTTP 403 on a project’s first identity-key collision when scrubbing rules are active.
- Transaction measurements retain bounded observations. Spool does not store spans, transaction tags or request data.
- Imported rules that target issue owners stay disabled because they require native ownership rules. Rules that use Sentry’s unsupported `EventAttributeCondition` also stay disabled. The import names each skipped rule and its reason. Issue-owner notification selection uses its explicit fallback until verified issue ownership is available. Live provider delivery needs separate qualification. Deliberately mail-off hosted installations send no sign-in links, invitations or email alerts.
- Passkey enrollment and sign-in are available to the local owner on `localhost`. Keep the private terminal sign-in link as a recovery option.
- Local development sends no email. Email verification for ownership transfer remains unavailable there; only an owner session opened through the local access link uses local confirmation.
- Browser restore is limited to 16 MiB. Use the CLI for larger current JSONL archives. Legacy JSON uploads over 16 MiB are refused and can end in a connection reset after the restore engine has begun reading.
- Agent setup requires an owner to save all six policy answers, choose Yes or No for paid AI and create a project agent key. The agent CLI runs from a Spool checkout; it is not an npm-published package. Local agent calls also require the private dev gate described in the panel.
- Erasing the owner is held while other stored agent text contains a different address that ends with the owner's address. The erasure match is case-sensitive.
- Before the first project is created, opening a missing project URL as the owner redirects to setup instead of showing a not-found page.
- Retained hosted archives still require separate Managed-to-native release qualification. If an archive is refused with `schema_mismatch`, restore into the release you exported from. Retrying a cut-off hosted restore can be refused until its five-minute lease expires; wait before retrying.
- Bugsnag and Rollbar imports remain bounded to 2 MiB and 500 records. One Sentry organization upload accepts up to 1,000 parsed records within 2 MiB; the exporter cuts a larger export into parts, imported one after another as catch-ups. A catch-up reads the organization's whole imported set in one 2 MiB read (an event's payload counts through its digest), so a much larger imported history still meets `import_door_too_large`. The full text of a shortened title stays in the import's private source record and is not shown in Spool. Real-account migration and live provider delivery remain unqualified.
- End-user erasure matches supported retained identities and attributable captured copies. Unknown aliases, partial identifiers, grouping-sensitive text, exception/stack/context copies, anonymous aggregates and external copies remain outside its matcher. Consented feedback contact, screenshots and replies are not matched by that contact; the owner must withdraw the report in the feedback inbox. Deleting matching events also deletes feedback attached to those exact occurrences.

Product screenshot: .github/assets/release/spool-issue-page-1600.png

Release notes by Run Edit Run fleet, 2026-11-29 (UTC).
